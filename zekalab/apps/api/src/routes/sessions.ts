import { Router } from "express";
import { z } from "zod";
import { CognitiveCategorySchema, type PublicQuestionPayload, type SessionQuestionReviewItem } from "@zekalab/shared";
import { getDb } from "../db/client.js";
import { firebaseProjection } from "../firebase/admin.js";
import { authMiddleware } from "../middleware/auth.js";
import { createRateLimiter } from "../middleware/rateLimit.js";
import { env } from "../config/env.js";

const sessionStartLimiter = createRateLimiter({
  name: "sessions-start",
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_SESSION_MAX,
});
import { computeAwardedPoints, computeGlickoEloUpdate } from "../services/rating.js";
import { generateProceduralPuzzle } from "../services/proceduralEngine.js";

const UuidSchema = z.string().uuid();

const StartSessionSchema = z.object({
  mode: z.enum(["adaptive", "tournament", "category_drill"]).default("adaptive"),
  categoryFilter: CognitiveCategorySchema.optional(),
  questionCount: z.number().int().min(3).max(10).default(5),
  preferProcedural: z.boolean().optional().default(false),
});

const SubmitAnswerSchema = z.object({
  questionVersionId: z.string().uuid(),
  submittedOptionIndex: z.number().int().min(0).max(3).nullable(),
  responseMs: z.number().int().min(0).max(300_000),
});

export const sessionsRouter = Router();

/**
 * POST /api/sessions/start
 * Prioritizes UNSEEN questions first, then closest to user's current Elo.
 * Anti-spoiler: correct_option_index & explanations are NEVER returned here.
 */
sessionsRouter.post("/start", authMiddleware, sessionStartLimiter, async (req, res, next) => {
  try {
    const parsed = StartSessionSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid session start parameters", details: parsed.error.flatten() });
      return;
    }

    const { mode, categoryFilter, questionCount, preferProcedural } = parsed.data;
    const user = req.user!;
    const db = getDb();

    type SessionQuestionRow = {
      question_id: string;
      question_version_id: string;
      category: "logic" | "numeric" | "verbal" | "spatial";
      difficulty_rating: number;
      prompt_tr: string;
      prompt_en: string;
      options_tr: [string, string, string, string];
      options_en: [string, string, string, string];
      cognitive_tags: string[];
      visual_spec: Record<string, unknown> | null;
    };

    let selectedRows: SessionQuestionRow[] = [];

    if (!preferProcedural) {
      const params: unknown[] = [user.currentElo, user.id, questionCount];
      let whereClause = `WHERE q.status = 'published' AND q.active_version_id IS NOT NULL
        AND NOT EXISTS (
          SELECT 1
          FROM session_answers sa
          JOIN sessions s ON s.id = sa.session_id
          WHERE s.user_id = $2 AND sa.question_version_id = q.active_version_id
        )`;
      if (categoryFilter) {
        params.push(categoryFilter);
        whereClause += ` AND q.category = $4`;
      }

      const qRows = await db.query<SessionQuestionRow>(
        `SELECT
           q.id AS question_id,
           qv.id AS question_version_id,
           q.category,
           q.difficulty_rating,
           qv.prompt_tr,
           qv.prompt_en,
           qv.options_tr,
           qv.options_en,
           q.cognitive_tags,
           qv.visual_spec
         FROM questions q
         JOIN question_versions qv ON qv.id = q.active_version_id
         ${whereClause}
         ORDER BY
           ABS(q.difficulty_rating - $1) ASC,
           q.created_at ASC
         LIMIT $3`,
        params
      );
      selectedRows = qRows.rows;
    }

    // Automatic infinite procedural top-up when unseen questions are exhausted (or preferProcedural=true)
    const missingCount = Math.max(0, questionCount - selectedRows.length);
    if (missingCount > 0) {
      const categories: Array<"logic" | "numeric" | "verbal" | "spatial"> = [
        "logic",
        "numeric",
        "verbal",
        "spatial",
      ];
      const baseSeed = Date.now() ^ (user.currentElo * 31);
      const synthesized = await db.withTransaction(async (tx) => {
        const createdRows: SessionQuestionRow[] = [];
        for (let i = 0; i < missingCount; i++) {
          const cat = categoryFilter ?? categories[i % categories.length];
          const eloJitter = ((i % 3) - 1) * 50;
          const puzzle = generateProceduralPuzzle(cat, user.currentElo + eloJitter, baseSeed + i * 97);

          const qInsert = await tx.query<{ id: string }>(
            `INSERT INTO questions (category, difficulty_rating, status, source, cognitive_tags, created_by)
             VALUES ($1, $2, 'published', 'procedural_engine', $3::jsonb, $4)
             RETURNING id`,
            [cat, puzzle.difficultyRating, JSON.stringify(puzzle.cognitiveTags), user.id]
          );
          const questionId = qInsert.rows[0].id;

          const qvInsert = await tx.query<{ id: string }>(
            `INSERT INTO question_versions
               (question_id, version_num, prompt_tr, prompt_en, options_tr, options_en, correct_option_index, explanation_tr, explanation_en, visual_spec)
             VALUES ($1, 1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8, $9::jsonb)
             RETURNING id`,
            [
              questionId,
              puzzle.prompt.tr,
              puzzle.prompt.en,
              JSON.stringify(puzzle.options.map((o) => o.tr)),
              JSON.stringify(puzzle.options.map((o) => o.en)),
              puzzle.correctOptionIndex,
              puzzle.explanation.tr,
              puzzle.explanation.en,
              JSON.stringify(puzzle.visualSpec),
            ]
          );
          const questionVersionId = qvInsert.rows[0].id;

          await tx.query("UPDATE questions SET active_version_id = $1 WHERE id = $2", [
            questionVersionId,
            questionId,
          ]);

          createdRows.push({
            question_id: questionId,
            question_version_id: questionVersionId,
            category: cat,
            difficulty_rating: puzzle.difficultyRating,
            prompt_tr: puzzle.prompt.tr,
            prompt_en: puzzle.prompt.en,
            options_tr: [
              puzzle.options[0].tr,
              puzzle.options[1].tr,
              puzzle.options[2].tr,
              puzzle.options[3].tr,
            ],
            options_en: [
              puzzle.options[0].en,
              puzzle.options[1].en,
              puzzle.options[2].en,
              puzzle.options[3].en,
            ],
            cognitive_tags: puzzle.cognitiveTags,
            visual_spec: puzzle.visualSpec,
          });
        }
        return createdRows;
      });
      selectedRows = [...selectedRows, ...synthesized];
    }

    if (selectedRows.length === 0) {
      res.status(404).json({ error: "No published questions available for this filter" });
      return;
    }

    const versionIds = selectedRows.map((r) => r.question_version_id);
    const durationSec = selectedRows.length * 45;
    const expiresAt = new Date(Date.now() + durationSec * 1000);

    const created = await db.query<{ id: string; started_at: string; expires_at: string }>(
      `INSERT INTO sessions (user_id, mode, category_filter, question_version_ids, expires_at)
       VALUES ($1, $2, $3, $4::jsonb, $5)
       RETURNING id, started_at, expires_at`,
      [user.id, mode, categoryFilter ?? null, JSON.stringify(versionIds), expiresAt.toISOString()]
    );

    const session = created.rows[0];

    await firebaseProjection.upsertLiveSession({
      sessionId: session.id,
      uid: user.firebaseUid,
      status: "active",
      currentIndex: 0,
      totalQuestions: selectedRows.length,
      scoreSoFar: 0,
      streak: 0,
      expiresAt: new Date(session.expires_at).toISOString(),
    });

    const sanitizedQuestions: PublicQuestionPayload[] = selectedRows.map((r) => ({
      questionId: r.question_id,
      questionVersionId: r.question_version_id,
      category: r.category,
      difficultyRating: r.difficulty_rating,
      prompt: { tr: r.prompt_tr, en: r.prompt_en },
      options: [
        { tr: r.options_tr[0], en: r.options_en[0] },
        { tr: r.options_tr[1], en: r.options_en[1] },
        { tr: r.options_tr[2], en: r.options_en[2] },
        { tr: r.options_tr[3], en: r.options_en[3] },
      ],
      cognitiveTags: r.cognitive_tags,
      visualSpec: r.visual_spec,
    }));

    res.status(201).json({
      sessionId: session.id,
      mode,
      startedAt: session.started_at,
      expiresAt: session.expires_at,
      totalQuestions: sanitizedQuestions.length,
      questions: sanitizedQuestions,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/sessions/:id
 * Owner-only session recovery endpoint (survives browser refresh mid-quiz).
 * Returns sanitized questions, remaining server time, and already-answered question IDs.
 */
sessionsRouter.get("/:id", authMiddleware, async (req, res, next) => {
  try {
    const idCheck = UuidSchema.safeParse(String(req.params.id));
    if (!idCheck.success) {
      res.status(400).json({ error: "Invalid session ID format (expected UUID)" });
      return;
    }

    const sessionId = idCheck.data;
    const user = req.user!;
    const db = getDb();

    const sRows = await db.query<{
      id: string;
      user_id: string;
      mode: string;
      status: string;
      started_at: string;
      expires_at: string;
      total_score: number;
      max_streak: number;
      question_version_ids: string[];
    }>(
      `SELECT id, user_id, mode, status, started_at, expires_at, total_score, max_streak, question_version_ids
       FROM sessions WHERE id = $1`,
      [sessionId]
    );

    if (sRows.rows.length === 0) {
      res.status(404).json({ error: "Session not found" });
      return;
    }

    const session = sRows.rows[0];
    if (session.user_id !== user.id) {
      res.status(403).json({ error: "Forbidden: session belongs to another user" });
      return;
    }

    const qRows = await db.query<{
      question_id: string;
      question_version_id: string;
      category: "logic" | "numeric" | "verbal" | "spatial";
      difficulty_rating: number;
      prompt_tr: string;
      prompt_en: string;
      options_tr: [string, string, string, string];
      options_en: [string, string, string, string];
      cognitive_tags: string[];
      visual_spec: Record<string, unknown> | null;
    }>(
      `SELECT
         q.id AS question_id,
         qv.id AS question_version_id,
         q.category,
         q.difficulty_rating,
         qv.prompt_tr,
         qv.prompt_en,
         qv.options_tr,
         qv.options_en,
         q.cognitive_tags,
         qv.visual_spec
       FROM question_versions qv
       JOIN questions q ON q.id = qv.question_id
       WHERE qv.id = ANY($1::uuid[])`,
      [session.question_version_ids]
    );

    // Preserve exact session question order
    const byId = new Map(qRows.rows.map((r) => [r.question_version_id, r]));
    const orderedQuestions: PublicQuestionPayload[] = session.question_version_ids
      .map((vid) => byId.get(vid))
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .map((r) => ({
        questionId: r.question_id,
        questionVersionId: r.question_version_id,
        category: r.category,
        difficultyRating: r.difficulty_rating,
        prompt: { tr: r.prompt_tr, en: r.prompt_en },
        options: [
          { tr: r.options_tr[0], en: r.options_en[0] },
          { tr: r.options_tr[1], en: r.options_en[1] },
          { tr: r.options_tr[2], en: r.options_en[2] },
          { tr: r.options_tr[3], en: r.options_en[3] },
        ],
        cognitiveTags: r.cognitive_tags,
        visualSpec: r.visual_spec,
      }));

    const answeredRows = await db.query<{
      question_version_id: string;
      submitted_option_index: number | null;
      is_correct: boolean;
      awarded_points: number;
    }>(
      `SELECT question_version_id, submitted_option_index, is_correct, awarded_points
       FROM session_answers
       WHERE session_id = $1
       ORDER BY answered_at ASC`,
      [sessionId]
    );

    const remainingMs = Math.max(0, new Date(session.expires_at).getTime() - Date.now());

    res.json({
      sessionId: session.id,
      mode: session.mode,
      status: session.status,
      startedAt: session.started_at,
      expiresAt: session.expires_at,
      remainingMs,
      totalScore: session.total_score,
      maxStreak: session.max_streak,
      questions: orderedQuestions,
      answered: answeredRows.rows,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/sessions/:id/answer
 */
sessionsRouter.post("/:id/answer", authMiddleware, async (req, res, next) => {
  try {
    const idCheck = UuidSchema.safeParse(String(req.params.id));
    if (!idCheck.success) {
      res.status(400).json({ error: "Invalid session ID format (expected UUID)" });
      return;
    }

    const parsed = SubmitAnswerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid answer payload", details: parsed.error.flatten() });
      return;
    }

    const sessionId = idCheck.data;
    const { questionVersionId, submittedOptionIndex, responseMs } = parsed.data;
    const user = req.user!;
    const db = getDb();

    const sRows = await db.query<{
      id: string;
      user_id: string;
      status: string;
      expires_at: string;
      question_version_ids: string[];
      total_score: number;
      max_streak: number;
    }>(
      `SELECT id, user_id, status, expires_at, question_version_ids, total_score, max_streak
       FROM sessions WHERE id = $1`,
      [sessionId]
    );

    if (sRows.rows.length === 0) {
      res.status(404).json({ error: "Session not found" });
      return;
    }

    const session = sRows.rows[0];
    if (session.user_id !== user.id) {
      res.status(403).json({ error: "Forbidden: session belongs to another user" });
      return;
    }
    if (session.status !== "active") {
      res.status(409).json({ error: `Session is already ${session.status}` });
      return;
    }

    const expiresMs = new Date(session.expires_at).getTime();
    if (Date.now() > expiresMs + 2000) {
      await db.query("UPDATE sessions SET status = 'expired' WHERE id = $1", [sessionId]);
      res.status(409).json({ error: "Session timer expired" });
      return;
    }

    if (!session.question_version_ids.includes(questionVersionId)) {
      res.status(400).json({ error: "Question version does not belong to this session" });
      return;
    }

    const existingAns = await db.query(
      "SELECT id FROM session_answers WHERE session_id = $1 AND question_version_id = $2",
      [sessionId, questionVersionId]
    );
    if (existingAns.rows.length > 0) {
      res.status(409).json({ error: "Question already answered in this session" });
      return;
    }

    const qvRows = await db.query<{
      correct_option_index: number;
      explanation_tr: string;
      explanation_en: string;
      difficulty_rating: number;
    }>(
      `SELECT qv.correct_option_index, qv.explanation_tr, qv.explanation_en, q.difficulty_rating
       FROM question_versions qv
       JOIN questions q ON q.id = qv.question_id
       WHERE qv.id = $1`,
      [questionVersionId]
    );

    if (qvRows.rows.length === 0) {
      res.status(404).json({ error: "Question version not found" });
      return;
    }

    const qv = qvRows.rows[0];
    const isCorrect = submittedOptionIndex !== null && submittedOptionIndex === qv.correct_option_index;
    const flaggedAnomaly = submittedOptionIndex !== null && responseMs < 400;

    const hintRows = await db.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM session_hints WHERE session_id = $1 AND question_version_id = $2",
      [sessionId, questionVersionId]
    );
    const hintsUsed = Number(hintRows.rows[0]?.count ?? 0);

    const prevAnswers = await db.query<{ is_correct: boolean }>(
      "SELECT is_correct FROM session_answers WHERE session_id = $1 ORDER BY answered_at DESC",
      [sessionId]
    );
    let streak = 0;
    if (isCorrect) {
      streak = 1;
      for (const prev of prevAnswers.rows) {
        if (prev.is_correct) streak++;
        else break;
      }
    }

    const awardedPoints = computeAwardedPoints({
      isCorrect,
      difficultyRating: qv.difficulty_rating,
      responseMs,
      streak,
      hintsUsed,
    });

    const newTotalScore = session.total_score + awardedPoints;
    const newMaxStreak = Math.max(session.max_streak, streak);

    await db.withTransaction(async (tx) => {
      await tx.query(
        `INSERT INTO session_answers
           (session_id, question_version_id, submitted_option_index, is_correct, response_ms, hints_used, awarded_points, flagged_anomaly)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [sessionId, questionVersionId, submittedOptionIndex, isCorrect, responseMs, hintsUsed, awardedPoints, flaggedAnomaly]
      );
      await tx.query(
        "UPDATE sessions SET total_score = $1, max_streak = $2 WHERE id = $3",
        [newTotalScore, newMaxStreak, sessionId]
      );
    });

    const answeredCount = prevAnswers.rows.length + 1;
    await firebaseProjection.upsertLiveSession({
      sessionId,
      uid: user.firebaseUid,
      status: "active",
      currentIndex: answeredCount,
      totalQuestions: session.question_version_ids.length,
      scoreSoFar: newTotalScore,
      streak,
      expiresAt: new Date(session.expires_at).toISOString(),
    });

    res.json({
      isCorrect,
      correctOptionIndex: qv.correct_option_index,
      awardedPoints,
      totalScore: newTotalScore,
      streak,
      flaggedAnomaly,
      explanation: { tr: qv.explanation_tr, en: qv.explanation_en },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/sessions/:id/finish
 * Computes cumulative sessionsCompleted & accuracyPct inside TX for accurate Firestore projection.
 */
sessionsRouter.post("/:id/finish", authMiddleware, async (req, res, next) => {
  try {
    const idCheck = UuidSchema.safeParse(String(req.params.id));
    if (!idCheck.success) {
      res.status(400).json({ error: "Invalid session ID format (expected UUID)" });
      return;
    }

    const sessionId = idCheck.data;
    const user = req.user!;
    const db = getDb();

    const result = await db.withTransaction(async (tx) => {
      const sRows = await tx.query<{
        id: string;
        user_id: string;
        status: string;
        total_score: number;
        max_streak: number;
        expires_at: string;
        question_version_ids: string[];
      }>(
        "SELECT id, user_id, status, total_score, max_streak, expires_at, question_version_ids FROM sessions WHERE id = $1",
        [sessionId]
      );

      if (sRows.rows.length === 0) {
        return { errorStatus: 404, error: "Session not found" } as const;
      }
      const session = sRows.rows[0];
      if (session.user_id !== user.id) {
        return { errorStatus: 403, error: "Forbidden" } as const;
      }
      if (session.status === "finished") {
        return { errorStatus: 409, error: "Session already finished" } as const;
      }

      const uRows = await tx.query<{ current_elo: number; rating_deviation: string; streak_best: number }>(
        "SELECT current_elo, rating_deviation, streak_best FROM users WHERE id = $1",
        [user.id]
      );
      let runningElo = uRows.rows[0].current_elo;
      let runningRd = Number(uRows.rows[0].rating_deviation);
      const eloBefore = runningElo;

      const answers = await tx.query<{
        question_version_id: string;
        category: "logic" | "numeric" | "verbal" | "spatial";
        difficulty_rating: number;
        is_correct: boolean;
        response_ms: number;
        hints_used: number;
      }>(
        `SELECT sa.question_version_id, q.category, q.difficulty_rating, sa.is_correct, sa.response_ms, sa.hints_used
         FROM session_answers sa
         JOIN question_versions qv ON qv.id = sa.question_version_id
         JOIN questions q ON q.id = qv.question_id
         WHERE sa.session_id = $1
         ORDER BY sa.answered_at ASC`,
        [sessionId]
      );

      const categoryDeltas = new Map<string, { before: number; after: number; correct: number; total: number }>();
      const questionReview: SessionQuestionReviewItem[] = [];

      for (let i = 0; i < answers.rows.length; i++) {
        const ans = answers.rows[i];
        const before = runningElo;
        const update = computeGlickoEloUpdate({
          userElo: runningElo,
          userRd: runningRd,
          questionDifficulty: ans.difficulty_rating,
          isCorrect: ans.is_correct,
          responseMs: ans.response_ms,
          hintsUsed: ans.hints_used,
        });
        runningElo = update.newElo;
        runningRd = update.newRd;

        questionReview.push({
          index: i + 1,
          questionVersionId: ans.question_version_id,
          category: ans.category,
          difficultyRating: ans.difficulty_rating,
          isCorrect: ans.is_correct,
          responseMs: ans.response_ms,
          hintsUsed: ans.hints_used,
          eloBefore: before,
          runningEloEstimate: runningElo,
          eloDelta: runningElo - before,
        });

        const existing = categoryDeltas.get(ans.category);
        if (!existing) {
          categoryDeltas.set(ans.category, {
            before,
            after: runningElo,
            correct: ans.is_correct ? 1 : 0,
            total: 1,
          });
        } else {
          existing.after = runningElo;
          existing.total += 1;
          if (ans.is_correct) existing.correct += 1;
        }
      }

      for (const [category, stats] of categoryDeltas.entries()) {
        await tx.query(
          `INSERT INTO elo_history (user_id, session_id, category, elo_before, elo_after, delta)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [user.id, sessionId, category, stats.before, stats.after, stats.after - stats.before]
        );
      }

      const newBestStreak = Math.max(uRows.rows[0].streak_best, session.max_streak);
      await tx.query(
        `UPDATE users
         SET current_elo = $1, rating_deviation = $2, streak_best = $3, updated_at = NOW()
         WHERE id = $4`,
        [runningElo, runningRd, newBestStreak, user.id]
      );

      await tx.query(
        "UPDATE sessions SET status = 'finished', finished_at = NOW() WHERE id = $1",
        [sessionId]
      );

      // Compute true cumulative stats for Firestore leaderboard projection
      const cumRows = await tx.query<{
        sessions_completed: string;
        overall_accuracy: string | null;
      }>(
        `SELECT
           COUNT(DISTINCT s.id) FILTER (WHERE s.status = 'finished')::text AS sessions_completed,
           ROUND(AVG(CASE WHEN sa.is_correct THEN 100.0 ELSE 0.0 END)::numeric, 1)::text AS overall_accuracy
         FROM sessions s
         LEFT JOIN session_answers sa ON sa.session_id = s.id
         WHERE s.user_id = $1`,
        [user.id]
      );

      const totalAnswered = answers.rows.length;
      const totalCorrect = answers.rows.filter((a) => a.is_correct).length;
      const accuracyPct = totalAnswered > 0 ? Number(((totalCorrect / totalAnswered) * 100).toFixed(1)) : 0;

      return {
        errorStatus: null,
        sessionId,
        totalScore: session.total_score,
        totalQuestions: session.question_version_ids.length,
        totalAnswered,
        totalCorrect,
        accuracyPct,
        cumulativeSessionsCompleted: Number(cumRows.rows[0]?.sessions_completed ?? 1),
        cumulativeAccuracyPct:
          cumRows.rows[0]?.overall_accuracy !== null
            ? Number(cumRows.rows[0].overall_accuracy)
            : accuracyPct,
        maxStreak: session.max_streak,
        eloBefore,
        eloAfter: runningElo,
        eloDelta: runningElo - eloBefore,
        ratingDeviation: runningRd,
        expiresAt: session.expires_at,
        categoryBreakdown: Array.from(categoryDeltas.entries()).map(([category, s]) => ({
          category,
          correct: s.correct,
          total: s.total,
          eloDelta: s.after - s.before,
        })),
        questionReview,
      } as const;
    });

    if (result.errorStatus) {
      res.status(result.errorStatus).json({ error: result.error });
      return;
    }

    await firebaseProjection.upsertLiveSession({
      sessionId,
      uid: user.firebaseUid,
      status: "finished",
      currentIndex: result.totalAnswered,
      totalQuestions: result.totalQuestions,
      scoreSoFar: result.totalScore,
      streak: result.maxStreak,
      expiresAt: new Date(result.expiresAt).toISOString(),
    });

    await firebaseProjection.upsertLeaderboardEntry("all_time", {
      uid: user.firebaseUid,
      displayName: user.displayName,
      elo: result.eloAfter,
      rank: 0,
      accuracyPct: result.cumulativeAccuracyPct,
      sessionsCompleted: result.cumulativeSessionsCompleted,
      updatedAt: new Date().toISOString(),
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});
