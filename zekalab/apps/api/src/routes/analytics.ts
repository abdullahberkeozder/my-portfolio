import { Router } from "express";
import { getDb } from "../db/client.js";
import { authMiddleware, requireRole } from "../middleware/auth.js";
import { generateProceduralRavenPuzzle } from "../services/ravenGenerator.js";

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
