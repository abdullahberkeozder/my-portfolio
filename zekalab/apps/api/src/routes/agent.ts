import crypto from "node:crypto";
import { Router, type Request } from "express";
import { z } from "zod";
import { CognitiveCategorySchema, LocaleSchema } from "@zekalab/shared";
import { env } from "../config/env.js";
import { getDb } from "../db/client.js";
import { firebaseProjection } from "../firebase/admin.js";
import { authMiddleware, requireRole } from "../middleware/auth.js";

const UuidSchema = z.string().uuid();
import { runPuzzleGenerationGraph } from "../ai/puzzleGraph.js";
import { generateSocraticHint } from "../ai/socraticHint.js";

const GenerateQuestionSchema = z.object({
  category: CognitiveCategorySchema,
  targetDifficulty: z.number().int().min(800).max(2200).default(1300),
  simulateRetry: z.boolean().optional().default(true),
  interactiveMode: z.boolean().optional().default(false),
});

const HintRequestSchema = z.object({
  questionVersionId: z.string().uuid(),
  locale: LocaleSchema.default("tr"),
});

const UpdateDraftSchema = z.object({
  difficultyRating: z.number().int().min(800).max(2200),
  promptTr: z.string().trim().min(10),
  promptEn: z.string().trim().min(10),
  optionsTr: z.tuple([
    z.string().trim().min(1),
    z.string().trim().min(1),
    z.string().trim().min(1),
    z.string().trim().min(1),
  ]),
  optionsEn: z.tuple([
    z.string().trim().min(1),
    z.string().trim().min(1),
    z.string().trim().min(1),
    z.string().trim().min(1),
  ]),
  correctOptionIndex: z.number().int().min(0).max(3),
  explanationTr: z.string().trim().min(10),
  explanationEn: z.string().trim().min(10),
});

function hasValidWebhookSecret(req: Request): boolean {
  const secretHeader = req.header("x-n8n-secret") ?? req.header("authorization")?.replace(/^Bearer\s+/i, "");
  if (!secretHeader) return false;
  const a = Buffer.from(secretHeader, "utf8");
  const b = Buffer.from(env.N8N_WEBHOOK_SECRET, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export const agentRouter = Router();

/**
 * POST /api/agent/generate-question
 * Accessible by Editor/Admin OR n8n automation via X-N8N-Secret / Bearer secret.
 * Runs the LangGraph StateGraph (Generator -> Blind Verifier -> Calibrator),
 * persists telemetry in agent_generation_logs, and queues valid puzzles as pending_review.
 */
agentRouter.post("/generate-question", async (req, res, next) => {
  try {
    const isWebhook = hasValidWebhookSecret(req);
    if (!isWebhook) {
      await new Promise<void>((resolve, reject) => {
        authMiddleware(req, res, (err?: unknown) => (err ? reject(err) : resolve()));
      });
      if (res.headersSent) return;
      if (!req.user || !["editor", "admin"].includes(req.user.role)) {
        res.status(403).json({ error: "Forbidden: editor/admin role or valid n8n webhook secret required" });
        return;
      }
    }

    const parsed = GenerateQuestionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid generation payload", details: parsed.error.flatten() });
      return;
    }

    const { category, targetDifficulty, simulateRetry, interactiveMode } = parsed.data;
    const graphResult = await runPuzzleGenerationGraph({
      category,
      targetDifficulty,
      simulateRetry,
      interactiveMode,
    });
    const workflowRunId = `run-${crypto.randomUUID().slice(0, 8)}`;
    const db = getDb();

    let createdQuestionId: string | null = null;

    if (graphResult.isValid && graphResult.finalQuestion) {
      const fq = graphResult.finalQuestion;
      createdQuestionId = await db.withTransaction(async (tx) => {
        const qRes = await tx.query<{ id: string }>(
          `INSERT INTO questions (category, difficulty_rating, status, source, cognitive_tags, created_by)
           VALUES ($1, $2, 'pending_review', 'langgraph_ai', $3::jsonb, $4)
           RETURNING id`,
          [category, fq.eloRating, JSON.stringify(fq.cognitiveTags), req.user?.id ?? null]
        );
        const questionId = qRes.rows[0].id;

        const qvRes = await tx.query<{ id: string }>(
          `INSERT INTO question_versions
             (question_id, version_num, prompt_tr, prompt_en, options_tr, options_en, correct_option_index, explanation_tr, explanation_en, visual_spec)
           VALUES ($1, 1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8, $9::jsonb)
           RETURNING id`,
          [
            questionId,
            fq.stemTr,
            fq.stemEn,
            JSON.stringify(fq.optionsTr),
            JSON.stringify(fq.optionsEn),
            fq.canonicalAnswerIndex,
            fq.explanationTr,
            fq.explanationEn,
            fq.visualSpec ? JSON.stringify(fq.visualSpec) : null,
          ]
        );

        await tx.query("UPDATE questions SET active_version_id = $1 WHERE id = $2", [
          qvRes.rows[0].id,
          questionId,
        ]);

        return questionId;
      });
    }

    const logStatus = graphResult.isValid ? "completed" : "rejected";
    await db.query(
      `INSERT INTO agent_generation_logs
         (question_id, workflow_run_id, category, target_difficulty, model_name, retry_count, is_valid, quality_score, latency_ms, verifier_reasoning, trace_steps, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12)`,
      [
        createdQuestionId,
        workflowRunId,
        category,
        targetDifficulty,
        graphResult.modelName,
        graphResult.retryCount,
        graphResult.isValid,
        graphResult.finalQuestion?.qualityScore ?? 0,
        graphResult.totalLatencyMs,
        graphResult.verifierSolution?.reasoning ?? graphResult.critique ?? "",
        JSON.stringify(graphResult.traceSteps),
        logStatus,
      ]
    );

    res.status(201).json({
      workflowRunId,
      questionId: createdQuestionId,
      status: createdQuestionId ? "pending_review" : "rejected",
      isValid: graphResult.isValid,
      retryCount: graphResult.retryCount,
      qualityScore: graphResult.finalQuestion?.qualityScore ?? 0,
      latencyMs: graphResult.totalLatencyMs,
      verifierSolution: graphResult.verifierSolution,
      traceSteps: graphResult.traceSteps,
      finalQuestion: graphResult.finalQuestion,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/agent/runs (Editor/Admin)
 * Returns LangGraph execution history + aggregate telemetry (First-Pass Rate, Self-Heal Rate).
 */
agentRouter.get("/runs", authMiddleware, requireRole("editor", "admin"), async (_req, res, next) => {
  try {
    const db = getDb();
    const rows = await db.query<{
      id: string;
      question_id: string | null;
      workflow_run_id: string;
      category: string;
      target_difficulty: number;
      model_name: string;
      retry_count: number;
      is_valid: boolean;
      quality_score: number;
      latency_ms: number;
      verifier_reasoning: string | null;
      trace_steps: unknown[];
      status: string;
      created_at: string;
    }>("SELECT * FROM agent_generation_logs ORDER BY created_at DESC LIMIT 25");

    const total = rows.rows.length;
    const valid = rows.rows.filter((r) => r.is_valid).length;
    const selfHealed = rows.rows.filter((r) => r.is_valid && r.retry_count > 0).length;

    res.json({
      summary: {
        totalRuns: total,
        validRuns: valid,
        validityRatePct: total > 0 ? Number(((valid / total) * 100).toFixed(1)) : 0,
        selfHealedCount: selfHealed,
      },
      runs: rows.rows,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/agent/review-queue (Editor/Admin)
 * Lists pending_review AI puzzles with Verifier trace for Human-in-the-Loop ApprovalGate.
 */
agentRouter.get("/review-queue", authMiddleware, requireRole("editor", "admin"), async (_req, res, next) => {
  try {
    const db = getDb();
    const rows = await db.query(
      `SELECT
         q.id AS question_id,
         q.category,
         q.difficulty_rating,
         q.status,
         q.cognitive_tags,
         qv.prompt_tr,
         qv.prompt_en,
         qv.options_tr,
         qv.options_en,
         qv.correct_option_index,
         qv.explanation_tr,
         qv.explanation_en,
         qv.visual_spec,
         agl.workflow_run_id,
         agl.quality_score,
         agl.retry_count,
         agl.verifier_reasoning,
         agl.trace_steps,
         q.created_at
       FROM questions q
       JOIN question_versions qv ON qv.id = q.active_version_id
       LEFT JOIN agent_generation_logs agl ON agl.question_id = q.id
       WHERE q.status = 'pending_review'
       ORDER BY q.created_at DESC`
    );
    res.json({ items: rows.rows });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/agent/questions/:id (Editor/Admin)
 * Allows HITL editing of a pending_review or draft question's stems, options,
 * canonical answer index, explanations, and Elo difficulty rating before publishing.
 */
agentRouter.patch(
  "/questions/:id",
  authMiddleware,
  requireRole("editor", "admin"),
  async (req, res, next) => {
    try {
      const idCheck = UuidSchema.safeParse(String(req.params.id));
      if (!idCheck.success) {
        res.status(400).json({ error: "Invalid question ID format (expected UUID)" });
        return;
      }

      const parsed = UpdateDraftSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Invalid draft update payload", details: parsed.error.flatten() });
        return;
      }

      const questionId = idCheck.data;
      const body = parsed.data;
      const db = getDb();

      const outcome = await db.withTransaction(async (tx) => {
        const qRes = await tx.query<{ status: string; active_version_id: string | null }>(
          "SELECT status, active_version_id FROM questions WHERE id = $1",
          [questionId]
        );
        if (qRes.rows.length === 0) {
          return { errorStatus: 404, error: "Question not found" } as const;
        }
        const qRow = qRes.rows[0];
        if (!["draft", "pending_review"].includes(qRow.status)) {
          return {
            errorStatus: 409,
            error: `Cannot edit question in status '${qRow.status}'`,
          } as const;
        }
        if (!qRow.active_version_id) {
          return { errorStatus: 409, error: "Question has no active version to update" } as const;
        }

        await tx.query(
          "UPDATE questions SET difficulty_rating = $1, updated_at = NOW() WHERE id = $2",
          [body.difficultyRating, questionId]
        );

        await tx.query(
          `UPDATE question_versions
           SET prompt_tr = $1,
               prompt_en = $2,
               options_tr = $3::jsonb,
               options_en = $4::jsonb,
               correct_option_index = $5,
               explanation_tr = $6,
               explanation_en = $7
           WHERE id = $8`,
          [
            body.promptTr,
            body.promptEn,
            JSON.stringify(body.optionsTr),
            JSON.stringify(body.optionsEn),
            body.correctOptionIndex,
            body.explanationTr,
            body.explanationEn,
            qRow.active_version_id,
          ]
        );

        return {
          errorStatus: null,
          questionId,
          difficultyRating: body.difficultyRating,
        } as const;
      });

      if (outcome.errorStatus) {
        res.status(outcome.errorStatus).json({ error: outcome.error });
        return;
      }

      res.json({
        ok: true,
        questionId: outcome.questionId,
        difficultyRating: outcome.difficultyRating,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/agent/questions/:id/publish
 * HITL Approve & Publish (callable from Editor UI OR n8n Wait-resume webhook).
 */
agentRouter.post("/questions/:id/publish", async (req, res, next) => {
  try {
    const isWebhook = hasValidWebhookSecret(req);
    if (!isWebhook) {
      await new Promise<void>((resolve, reject) => {
        authMiddleware(req, res, (err?: unknown) => (err ? reject(err) : resolve()));
      });
      if (res.headersSent) return;
      if (!req.user || !["editor", "admin"].includes(req.user.role)) {
        res.status(403).json({ error: "Forbidden" });
        return;
      }
    }

    const idCheck = UuidSchema.safeParse(String(req.params.id));
    if (!idCheck.success) {
      res.status(400).json({ error: "Invalid question ID format (expected UUID)" });
      return;
    }
    const questionId = idCheck.data;
    const db = getDb();

    const updated = await db.withTransaction(async (tx) => {
      const qRes = await tx.query<{ id: string; status: string }>(
        "UPDATE questions SET status = 'published', updated_at = NOW() WHERE id = $1 RETURNING id, status",
        [questionId]
      );
      if (qRes.rows.length === 0) return null;

      await tx.query("UPDATE agent_generation_logs SET status = 'published' WHERE question_id = $1", [
        questionId,
      ]);
      const countRes = await tx.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM questions WHERE status = 'published'"
      );
      return { ...qRes.rows[0], publishedQuestions: Number(countRes.rows[0]?.count ?? 0) };
    });

    if (!updated) {
      res.status(404).json({ error: "Question not found" });
      return;
    }

    await firebaseProjection.updatePublicStats({
      publishedQuestions: updated.publishedQuestions,
      updatedAt: new Date().toISOString(),
    });

    res.json({ ok: true, questionId: updated.id, status: updated.status });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/agent/questions/:id/reject (Editor/Admin)
 */
agentRouter.post(
  "/questions/:id/reject",
  authMiddleware,
  requireRole("editor", "admin"),
  async (req, res, next) => {
    try {
    const idCheck = UuidSchema.safeParse(String(req.params.id));
    if (!idCheck.success) {
      res.status(400).json({ error: "Invalid question ID format (expected UUID)" });
      return;
    }
    const questionId = idCheck.data;
      const db = getDb();
      const qRes = await db.query<{ id: string }>(
        "UPDATE questions SET status = 'archived', updated_at = NOW() WHERE id = $1 RETURNING id",
        [questionId]
      );
      if (qRes.rows.length === 0) {
        res.status(404).json({ error: "Question not found" });
        return;
      }
      await db.query("UPDATE agent_generation_logs SET status = 'rejected' WHERE question_id = $1", [
        questionId,
      ]);
      res.json({ ok: true, questionId, status: "archived" });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/agent/sessions/:id/hint
 * Stateful Socratic Hint Agent (max 2 hints per question per session).
 */
agentRouter.post("/sessions/:id/hint", authMiddleware, async (req, res, next) => {
  try {
    const idCheck = UuidSchema.safeParse(String(req.params.id));
    if (!idCheck.success) {
      res.status(400).json({ error: "Invalid session ID format (expected UUID)" });
      return;
    }
    const parsed = HintRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid hint request", details: parsed.error.flatten() });
      return;
    }

    const sessionId = idCheck.data;
    const { questionVersionId, locale } = parsed.data;
    const user = req.user!;
    const db = getDb();

    const sRows = await db.query<{ user_id: string; status: string; question_version_ids: string[] }>(
      "SELECT user_id, status, question_version_ids FROM sessions WHERE id = $1",
      [sessionId]
    );
    if (sRows.rows.length === 0) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    if (sRows.rows[0].user_id !== user.id) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    if (sRows.rows[0].status !== "active") {
      res.status(409).json({ error: "Session is not active" });
      return;
    }
    if (!sRows.rows[0].question_version_ids.includes(questionVersionId)) {
      res.status(400).json({ error: "Question version does not belong to this session" });
      return;
    }

    const existingHints = await db.query<{ hint_level: number }>(
      "SELECT hint_level FROM session_hints WHERE session_id = $1 AND question_version_id = $2 ORDER BY hint_level ASC",
      [sessionId, questionVersionId]
    );

    const nextLevel = existingHints.rows.length + 1;
    if (nextLevel > 2) {
      res.status(409).json({ error: "Maximum 2 Socratic hints allowed per question" });
      return;
    }

    const qvRows = await db.query<{
      category: "logic" | "numeric" | "verbal" | "spatial";
      options_tr: [string, string, string, string];
      options_en: [string, string, string, string];
      correct_option_index: number;
      cognitive_tags: string[];
    }>(
      `SELECT q.category, qv.options_tr, qv.options_en, qv.correct_option_index, q.cognitive_tags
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
    const hint = generateSocraticHint({
      category: qv.category,
      hintLevel: nextLevel as 1 | 2,
      locale,
      options: locale === "tr" ? qv.options_tr : qv.options_en,
      correctOptionIndex: qv.correct_option_index,
      cognitiveTags: qv.cognitive_tags,
    });

    await db.query(
      `INSERT INTO session_hints (session_id, question_version_id, hint_level, hint_text)
       VALUES ($1, $2, $3, $4)`,
      [sessionId, questionVersionId, hint.hintLevel, hint.hintText]
    );

    res.json(hint);
  } catch (err) {
    next(err);
  }
});
