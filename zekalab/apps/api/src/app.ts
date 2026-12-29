import express from "express";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env.js";
import { getDb } from "./db/client.js";
import { firebaseProjection } from "./firebase/admin.js";
import { requestIdMiddleware } from "./middleware/requestId.js";
import { authMiddleware, requireRole } from "./middleware/auth.js";
import { sessionsRouter } from "./routes/sessions.js";
import { analyticsRouter } from "./routes/analytics.js";
import { agentRouter } from "./routes/agent.js";

declare global {
  namespace Express {
    interface Request {
      rawBody?: Buffer;
    }
  }
}

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
  app.use(
    express.json({
      limit: "1mb",
      verify: (req, _res, buf) => {
        (req as express.Request).rawBody = Buffer.from(buf);
      },
    })
  );
  app.use(requestIdMiddleware);

  // Health & Hybrid Stack Telemetry
  app.get("/health", async (_req, res, next) => {
    try {
      const db = getDb();
      const qCount = await db.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM questions WHERE status = 'published'"
      );
      const uCount = await db.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM users");
      res.json({
        status: "ok",
        service: "zekalab-api",
        dbMode: db.mode,
        firebaseMode: firebaseProjection.mode,
        aiMode: env.AI_MODE,
        llmProvider: env.LLM_PROVIDER,
        demoAuthEnabled: env.ENABLE_DEMO_AUTH,
        publishedQuestions: Number(qCount.rows[0]?.count ?? 0),
        registeredUsers: Number(uCount.rows[0]?.count ?? 0),
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  // Public Leaderboard (real SQL aggregation across sessions & answers)
  app.get("/api/public/leaderboard", async (_req, res, next) => {
    try {
      const db = getDb();
      const rows = await db.query<{
        firebase_uid: string;
        display_name: string;
        current_elo: number;
        sessions_completed: string;
        accuracy_pct: string | null;
      }>(
        `SELECT
           u.firebase_uid,
           u.display_name,
           u.current_elo,
           COUNT(DISTINCT s.id) FILTER (WHERE s.status = 'finished')::text AS sessions_completed,
           ROUND(
             AVG(CASE WHEN sa.is_correct THEN 100.0 ELSE 0.0 END)::numeric,
             1
           )::text AS accuracy_pct
         FROM users u
         LEFT JOIN sessions s ON s.user_id = u.id
         LEFT JOIN session_answers sa ON sa.session_id = s.id
         GROUP BY u.id
         ORDER BY u.current_elo DESC
         LIMIT 20`
      );
      const entries = rows.rows.map((r, idx) => ({
        uid: r.firebase_uid,
        displayName: r.display_name,
        elo: r.current_elo,
        rank: idx + 1,
        accuracyPct: r.accuracy_pct !== null ? Number(r.accuracy_pct) : null,
        sessionsCompleted: Number(r.sessions_completed ?? 0),
        updatedAt: new Date().toISOString(),
      }));
      res.json({ period: "all_time", entries });
    } catch (err) {
      next(err);
    }
  });

  // Current authenticated / demo user profile
  app.get("/api/me", authMiddleware, (req, res) => {
    res.json({ user: req.user });
  });

  // RBAC-protected admin health probe
  app.get("/api/admin/status", authMiddleware, requireRole("admin", "editor"), (req, res) => {
    res.json({ ok: true, role: req.user?.role, requestId: req.requestId });
  });

  // Phase 2 & Phase 3 Routes
  app.use("/api/sessions", sessionsRouter);
  app.use("/api/analytics", analyticsRouter);
  app.use("/api/agent", agentRouter);

  // JSON 404 handler
  app.use((req, res) => {
    res.status(404).json({ error: `Route not found: ${req.method} ${req.path}`, requestId: req.requestId });
  });

  // Centralized error handler
  app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const message = err instanceof Error ? err.message : "Internal server error";
    res.status(500).json({ error: message, requestId: req.requestId });
  });

  return app;
}
