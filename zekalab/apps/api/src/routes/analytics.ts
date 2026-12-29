import { Router } from "express";
import type { CognitiveCategory, DailyActivityDay, DailyQuest } from "@zekalab/shared";
import { getDb } from "../db/client.js";
import { authMiddleware, requireRole } from "../middleware/auth.js";
import { generateProceduralRavenPuzzle } from "../services/ravenGenerator.js";
import { generateProceduralPuzzle } from "../services/proceduralEngine.js";

export const analyticsRouter = Router();

/**
 * GET /api/analytics/me
 * PostgreSQL Window Functions (DISTINCT ON + DENSE_RANK + PERCENT_RANK)
 * powering the 4-axis Cognitive Radar & Elo Progression Dashboard.
 */
analyticsRouter.get("/me", authMiddleware, async (req, res, next) => {
  try {
    const user = req.user!;
    const db = getDb();

    const categoryStats = await db.query<{
      category: string;
      elo_after: number;
      category_rank: string;
      percentile: string;
      attempts: string;
      accuracy_pct: string | null;
      avg_response_ms: string | null;
    }>(
      `WITH latest_cat_elo AS (
         SELECT DISTINCT ON (user_id, category)
           user_id, category, elo_after
         FROM elo_history
         ORDER BY user_id, category, recorded_at DESC
       ),
       ranked AS (
         SELECT
           user_id,
           category,
           elo_after,
           DENSE_RANK() OVER (PARTITION BY category ORDER BY elo_after DESC) AS category_rank,
           ROUND((PERCENT_RANK() OVER (PARTITION BY category ORDER BY elo_after ASC) * 100)::numeric, 1) AS percentile
         FROM latest_cat_elo
       ),
       user_ans AS (
         SELECT
           q.category,
           COUNT(sa.id) AS attempts,
           ROUND(AVG(CASE WHEN sa.is_correct THEN 100.0 ELSE 0.0 END)::numeric, 1) AS accuracy_pct,
           ROUND(AVG(sa.response_ms)::numeric, 0) AS avg_response_ms
         FROM session_answers sa
         JOIN sessions s ON s.id = sa.session_id
         JOIN question_versions qv ON qv.id = sa.question_version_id
         JOIN questions q ON q.id = qv.question_id
         WHERE s.user_id = $1
         GROUP BY q.category
       )
       SELECT
         r.category,
         r.elo_after,
         r.category_rank::text,
         r.percentile::text,
         COALESCE(ua.attempts, 0)::text AS attempts,
         ua.accuracy_pct::text,
         ua.avg_response_ms::text
       FROM ranked r
       LEFT JOIN user_ans ua ON ua.category = r.category
       WHERE r.user_id = $1
       ORDER BY r.category ASC`,
      [user.id]
    );

    const eloTimeline = await db.query<{
      category: string;
      elo_after: number;
      delta: number;
      recorded_at: string;
    }>(
      `SELECT category, elo_after, delta, recorded_at
       FROM elo_history
       WHERE user_id = $1
       ORDER BY recorded_at ASC
       LIMIT 30`,
      [user.id]
    );

    const heatmapRows = await db.query<{
      day: string;
      answers: string;
      correct: string;
    }>(
      `WITH days AS (
         SELECT generate_series((CURRENT_DATE - 27)::timestamp, CURRENT_DATE::timestamp, INTERVAL '1 day')::date AS day
       ),
       daily AS (
         SELECT
           DATE(sa.answered_at) AS day,
           COUNT(sa.id) AS answers,
           COUNT(sa.id) FILTER (WHERE sa.is_correct) AS correct
         FROM session_answers sa
         JOIN sessions s ON s.id = sa.session_id
         WHERE s.user_id = $1
           AND DATE(sa.answered_at) >= CURRENT_DATE - 27
         GROUP BY DATE(sa.answered_at)
       )
       SELECT
         to_char(days.day, 'YYYY-MM-DD') AS day,
         COALESCE(daily.answers, 0)::text AS answers,
         COALESCE(daily.correct, 0)::text AS correct
       FROM days
       LEFT JOIN daily ON daily.day = days.day
       ORDER BY days.day ASC`,
      [user.id]
    );

    const activityHeatmap: DailyActivityDay[] = heatmapRows.rows.map((row) => {
      const answers = Number(row.answers);
      const correct = Number(row.correct);
      const accuracyPct = answers > 0 ? Math.round((correct / answers) * 100) : 0;
      const intensity: 0 | 1 | 2 | 3 | 4 =
        answers === 0 ? 0 : answers <= 2 ? 1 : answers <= 4 ? 2 : answers <= 7 ? 3 : 4;
      return {
        date: row.day,
        answers,
        correct,
        accuracyPct,
        intensity,
      };
    });

    const streakRows = await db.query<{ streak_days: string }>(
      `WITH active_days AS (
         SELECT DISTINCT DATE(sa.answered_at) AS day
         FROM session_answers sa
         JOIN sessions s ON s.id = sa.session_id
         WHERE s.user_id = $1
           AND DATE(sa.answered_at) <= CURRENT_DATE
       ),
       anchored AS (
         SELECT
           day,
           (day + (ROW_NUMBER() OVER (ORDER BY day DESC))::int) AS grp
         FROM active_days
       ),
       latest AS (
         SELECT day, grp FROM anchored ORDER BY day DESC LIMIT 1
       )
       SELECT
         CASE
           WHEN EXISTS (SELECT 1 FROM latest WHERE day >= CURRENT_DATE - 1)
           THEN (SELECT COUNT(*)::text FROM anchored WHERE grp = (SELECT grp FROM latest))
           ELSE '0'
         END AS streak_days`,
      [user.id]
    );
    const activeStreakDays = Number(streakRows.rows[0]?.streak_days ?? 0);

    const todayRows = await db.query<{
      answers_today: string;
      best_streak_today: string;
      spatial_today: string;
    }>(
      `SELECT
         COUNT(sa.id)::text AS answers_today,
         COALESCE(MAX(s.max_streak), 0)::text AS best_streak_today,
         COUNT(sa.id) FILTER (WHERE q.category = 'spatial')::text AS spatial_today
       FROM session_answers sa
       JOIN sessions s ON s.id = sa.session_id
       JOIN question_versions qv ON qv.id = sa.question_version_id
       JOIN questions q ON q.id = qv.question_id
       WHERE s.user_id = $1
         AND DATE(sa.answered_at) = CURRENT_DATE`,
      [user.id]
    );

    const answersToday = Number(todayRows.rows[0]?.answers_today ?? 0);
    const bestStreakToday = Number(todayRows.rows[0]?.best_streak_today ?? 0);
    const spatialToday = Number(todayRows.rows[0]?.spatial_today ?? 0);

    const dailyQuests: DailyQuest[] = [
      {
        id: "daily_answers",
        title: { tr: "5 Soru Çöz", en: "Solve 5 Questions" },
        current: Math.min(answersToday, 5),
        target: 5,
        completed: answersToday >= 5,
        xpReward: 50,
      },
      {
        id: "daily_combo",
        title: { tr: "3× Seri Yakala", en: "Hit a 3× Streak" },
        current: Math.min(bestStreakToday, 3),
        target: 3,
        completed: bestStreakToday >= 3,
        xpReward: 40,
      },
      {
        id: "daily_spatial",
        title: { tr: "1 Uzamsal / Raven Çöz", en: "Complete 1 Spatial Drill" },
        current: Math.min(spatialToday, 1),
        target: 1,
        completed: spatialToday >= 1,
        xpReward: 35,
      },
    ];

    res.json({
      user: {
        id: user.id,
        displayName: user.displayName,
        currentElo: user.currentElo,
        role: user.role,
      },
      categories: categoryStats.rows.map((r) => ({
        category: r.category,
        elo: r.elo_after,
        categoryRank: Number(r.category_rank),
        percentile: Number(r.percentile),
        attempts: Number(r.attempts),
        accuracyPct: r.accuracy_pct !== null ? Number(r.accuracy_pct) : null,
        avgResponseMs: r.avg_response_ms !== null ? Number(r.avg_response_ms) : null,
      })),
      eloTimeline: eloTimeline.rows,
      activeStreakDays,
      activityHeatmap,
      dailyQuests,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/analytics/calibration (Editor/Admin only)
 * Empirical question difficulty calibration using PERCENTILE_CONT(0.5).
 */
analyticsRouter.get("/calibration", authMiddleware, requireRole("editor", "admin"), async (_req, res, next) => {
  try {
    const db = getDb();
    const rows = await db.query<{
      id: string;
      category: string;
      target_elo: number;
      attempts: string;
      solve_rate_pct: string | null;
      median_ms: string | null;
    }>(
      `SELECT
         q.id,
         q.category,
         q.difficulty_rating AS target_elo,
         COUNT(sa.id)::text AS attempts,
         ROUND(AVG(CASE WHEN sa.is_correct THEN 100.0 ELSE 0.0 END)::numeric, 1)::text AS solve_rate_pct,
         ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY sa.response_ms)::numeric, 0)::text AS median_ms
       FROM questions q
       JOIN question_versions qv ON qv.id = q.active_version_id
       LEFT JOIN session_answers sa ON sa.question_version_id = qv.id
       WHERE q.status = 'published'
       GROUP BY q.id, q.category, q.difficulty_rating
       ORDER BY COUNT(sa.id) DESC, q.difficulty_rating DESC`
    );

    res.json({
      items: rows.rows.map((r) => ({
        questionId: r.id,
        category: r.category,
        targetElo: r.target_elo,
        attempts: Number(r.attempts),
        solveRatePct: r.solve_rate_pct !== null ? Number(r.solve_rate_pct) : null,
        medianResponseMs: r.median_ms !== null ? Number(r.median_ms) : null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/analytics/raven-preview
 * On-demand procedural 3x3 Raven's Progressive Matrix puzzle preview.
 */
analyticsRouter.get("/raven-preview", (req, res) => {
  const rule =
    req.query.rule === "distribution_of_3" ? "distribution_of_3" : "rotate_90_cw_and_inc_dots";
  const seed = req.query.seed ? Number(req.query.seed) || 0 : Math.floor(Math.random() * 100);
  res.json(generateProceduralRavenPuzzle(rule, seed));
});

/**
 * GET /api/analytics/procedural-preview
 * Anti-spoiler live procedural visualSpec preview for the 4-domain Arena lab.
 */
analyticsRouter.get("/procedural-preview", (req, res) => {
  const rawCat = String(req.query.category ?? "spatial");
  const category: CognitiveCategory = (
    ["logic", "numeric", "verbal", "spatial"] as const
  ).includes(rawCat as CognitiveCategory)
    ? (rawCat as CognitiveCategory)
    : "spatial";
  const elo = req.query.elo ? Math.max(1000, Math.min(1700, Number(req.query.elo) || 1320)) : 1320;
  const seed = req.query.seed ? Math.abs(Math.floor(Number(req.query.seed) || 1)) : Date.now();
  const puzzle = generateProceduralPuzzle(category, elo, seed);
  res.json({
    category: puzzle.category,
    difficultyRating: puzzle.difficultyRating,
    visualSpec: puzzle.visualSpec,
  });
});
