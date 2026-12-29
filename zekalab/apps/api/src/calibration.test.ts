import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { initDatabase, getDb } from "./db/client.js";
import { createApp } from "./app.js";
import { computeEmpiricalItemCalibration } from "./services/itemCalibration.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKFLOW_PATH = path.resolve(
  __dirname,
  "../../../n8n-workflows/weekly-item-calibration.json"
);

describe("ZekaLab Phase 4A — Closed-Loop IRT 3PL Item Calibration", () => {
  describe("computeEmpiricalItemCalibration (pure unit tests)", () => {
    it("returns insufficient_data when attempts < minAttempts or solveRatePct is null", () => {
      const belowMin = computeEmpiricalItemCalibration({
        currentElo: 1400,
        attempts: 4,
        solveRatePct: 80,
        meanSolverElo: 1400,
        minAttempts: 5,
      });
      expect(belowMin.driftStatus).toBe("insufficient_data");
      expect(belowMin.recommendedElo).toBe(1400);
      expect(belowMin.recommendedDelta).toBe(0);
      expect(belowMin.eligible).toBe(false);

      const nullRate = computeEmpiricalItemCalibration({
        currentElo: 1400,
        attempts: 12,
        solveRatePct: null,
        meanSolverElo: 1400,
        minAttempts: 5,
      });
      expect(nullRate.driftStatus).toBe("insufficient_data");
      expect(nullRate.recommendedElo).toBe(1400);
      expect(nullRate.recommendedDelta).toBe(0);
      expect(nullRate.eligible).toBe(false);
    });

    it("keeps near-midpoint 62.5% solve rate calibrated", () => {
      // With 4-option guessing floor c = 0.25, p* = (0.625 - 0.25) / 0.75 = 0.5 -> logit = 0
      const res = computeEmpiricalItemCalibration({
        currentElo: 1400,
        attempts: 20,
        solveRatePct: 62.5,
        meanSolverElo: 1400,
      });
      expect(res.driftStatus).toBe("calibrated");
      expect(res.recommendedDelta).toBe(0);
      expect(res.recommendedElo).toBe(1400);
      expect(res.eligible).toBe(false);
    });

    it("recommends lower Elo (too_easy) for 95% solve rate and higher Elo (too_hard) for 30% solve rate", () => {
      const tooEasy = computeEmpiricalItemCalibration({
        currentElo: 1400,
        attempts: 24,
        solveRatePct: 95,
        meanSolverElo: 1400,
      });
      expect(tooEasy.driftStatus).toBe("too_easy");
      expect(tooEasy.recommendedDelta).toBeLessThan(0);
      expect(tooEasy.recommendedElo).toBeLessThan(1400);
      expect(tooEasy.eligible).toBe(true);

      const tooHard = computeEmpiricalItemCalibration({
        currentElo: 1400,
        attempts: 24,
        solveRatePct: 30,
        meanSolverElo: 1400,
      });
      expect(tooHard.driftStatus).toBe("too_hard");
      expect(tooHard.recommendedDelta).toBeGreaterThan(0);
      expect(tooHard.recommendedElo).toBeGreaterThan(1400);
      expect(tooHard.eligible).toBe(true);
    });

    it("clamps extreme drift strictly to ±150", () => {
      const extremeEasy = computeEmpiricalItemCalibration({
        currentElo: 1800,
        attempts: 100,
        solveRatePct: 100,
        meanSolverElo: 1000,
      });
      expect(extremeEasy.recommendedDelta).toBe(-150);
      expect(extremeEasy.recommendedElo).toBe(1650);
      expect(extremeEasy.driftStatus).toBe("too_easy");

      const extremeHard = computeEmpiricalItemCalibration({
        currentElo: 1200,
        attempts: 100,
        solveRatePct: 0,
        meanSolverElo: 1800,
      });
      expect(extremeHard.recommendedDelta).toBe(150);
      expect(extremeHard.recommendedElo).toBe(1350);
      expect(extremeHard.driftStatus).toBe("too_hard");
    });
  });

  describe("Closed-loop calibration HTTP integration", () => {
    let app: ReturnType<typeof createApp>;

    beforeAll(async () => {
      await initDatabase();
      app = createApp();
    });

    it("excludes flagged anomalies, supports dryRun and n8n_cron commit, and enforces RBAC", async () => {
      const db = getDb();

      // Ensure demo player exists via an authenticated request
      const meRes = await request(app).get("/api/analytics/me").set("X-Demo-Role", "player");
      expect(meRes.status).toBe(200);
      const demoPlayerId = meRes.body.user.id as string;

      // Pick a published question with an active version and clean prior answers for deterministic count
      const qRes = await db.query<{
        id: string;
        active_version_id: string;
        difficulty_rating: number;
      }>(
        `SELECT id, active_version_id, difficulty_rating
         FROM questions
         WHERE status = 'published' AND active_version_id IS NOT NULL
         ORDER BY difficulty_rating DESC
         LIMIT 1`
      );
      expect(qRes.rows.length).toBe(1);
      const targetQuestion = qRes.rows[0];

      await db.query("DELETE FROM session_answers WHERE question_version_id = $1", [
        targetQuestion.active_version_id,
      ]);

      // Set a high initial Elo so 6/6 non-anomalous solves reliably triggers downward drift >= 15
      const initialElo = 1650;
      await db.query("UPDATE questions SET difficulty_rating = $1 WHERE id = $2", [
        initialElo,
        targetQuestion.id,
      ]);

      // Insert 7 synthetic sessions (UNIQUE(session_id, question_version_id) per answer)
      const sessionIds: string[] = [];
      for (let i = 0; i < 7; i++) {
        const sRes = await db.query<{ id: string }>(
          `INSERT INTO sessions (user_id, mode, status, expires_at, finished_at)
           VALUES ($1, 'adaptive', 'finished', NOW() + INTERVAL '10 minutes', NOW())
           RETURNING id`,
          [demoPlayerId]
        );
        sessionIds.push(sRes.rows[0].id);
      }

      // 6 non-anomalous correct answers
      for (let i = 0; i < 6; i++) {
        await db.query(
          `INSERT INTO session_answers
             (session_id, question_version_id, submitted_option_index, is_correct, response_ms, flagged_anomaly)
           VALUES ($1, $2, 0, true, $3, false)`,
          [sessionIds[i], targetQuestion.active_version_id, 4200 + i * 200]
        );
      }

      // 1 flagged anomalous wrong answer (must be excluded from calibration)
      await db.query(
        `INSERT INTO session_answers
           (session_id, question_version_id, submitted_option_index, is_correct, response_ms, flagged_anomaly)
         VALUES ($1, $2, 1, false, 150, true)`,
        [sessionIds[6], targetQuestion.active_version_id]
      );

      // RBAC: player role receives 403 on both endpoints
      const playerAuditRes = await request(app)
        .get("/api/analytics/calibration")
        .set("X-Demo-Role", "player");
      expect(playerAuditRes.status).toBe(403);

      const playerRunRes = await request(app)
        .post("/api/analytics/calibration/run")
        .set("X-Demo-Role", "player")
        .send({ minAttempts: 5, minDelta: 15, dryRun: true });
      expect(playerRunRes.status).toBe(403);

      // GET /api/analytics/calibration (editor) excludes the flagged anomaly
      const auditRes = await request(app)
        .get("/api/analytics/calibration")
        .set("X-Demo-Role", "editor");
      expect(auditRes.status).toBe(200);
      const item = (auditRes.body.items as Array<{
        questionId: string;
        attempts: number;
        solveRatePct: number | null;
      }>).find((i) => i.questionId === targetQuestion.id);
      expect(item).toBeDefined();
      expect(item!.attempts).toBe(6);
      expect(item!.solveRatePct).toBe(100);

      // POST /api/analytics/calibration/run (editor, dryRun: true) leaves DB unchanged
      const dryRunRes = await request(app)
        .post("/api/analytics/calibration/run")
        .set("X-Demo-Role", "editor")
        .send({ minAttempts: 5, minDelta: 15, dryRun: true });
      expect(dryRunRes.status).toBe(200);
      expect(dryRunRes.body.dryRun).toBe(true);

      const afterDryRun = await db.query<{ difficulty_rating: number }>(
        "SELECT difficulty_rating FROM questions WHERE id = $1",
        [targetQuestion.id]
      );
      expect(afterDryRun.rows[0].difficulty_rating).toBe(initialElo);

      // POST /api/analytics/calibration/run (n8n secret, dryRun: false) updates rating & logs n8n_cron
      const liveRunRes = await request(app)
        .post("/api/analytics/calibration/run")
        .set("X-N8N-Secret", "zekalab-dev-webhook-secret")
        .send({ minAttempts: 5, minDelta: 15, dryRun: false });
      expect(liveRunRes.status).toBe(200);
      expect(liveRunRes.body.dryRun).toBe(false);

      const afterLiveRun = await db.query<{ difficulty_rating: number }>(
        "SELECT difficulty_rating FROM questions WHERE id = $1",
        [targetQuestion.id]
      );
      expect(afterLiveRun.rows[0].difficulty_rating).not.toBe(initialElo);

      const logRes = await db.query<{
        elo_before: number;
        elo_after: number;
        attempts: number;
        trigger_source: string;
      }>(
        `SELECT elo_before, elo_after, attempts, trigger_source
         FROM question_calibration_logs
         WHERE question_id = $1
         ORDER BY calibrated_at DESC
         LIMIT 1`,
        [targetQuestion.id]
      );
      expect(logRes.rows.length).toBe(1);
      expect(logRes.rows[0].elo_before).toBe(initialElo);
      expect(logRes.rows[0].elo_after).toBe(afterLiveRun.rows[0].difficulty_rating);
      expect(logRes.rows[0].attempts).toBe(6);
      expect(logRes.rows[0].trigger_source).toBe("n8n_cron");
    });
  });

  describe("n8n weekly item calibration workflow", () => {
    it("contains >= 4 nodes targeting /api/analytics/calibration and /api/analytics/calibration/run", () => {
      const raw = fs.readFileSync(WORKFLOW_PATH, "utf8");
      const workflow = JSON.parse(raw) as {
        nodes: Array<{ parameters?: { url?: string } }>;
      };

      expect(Array.isArray(workflow.nodes)).toBe(true);
      expect(workflow.nodes.length).toBeGreaterThanOrEqual(4);

      const urls = workflow.nodes
        .map((n) => n.parameters?.url ?? "")
        .filter((u) => u.length > 0);

      expect(urls.some((u) => u.endsWith("/api/analytics/calibration"))).toBe(true);
      expect(urls.some((u) => u.endsWith("/api/analytics/calibration/run"))).toBe(true);
    });
  });
});
