import express from "express";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "./app.js";
import { getDb, initDatabase, listMigrationFiles } from "./db/client.js";
import { createRateLimiter, resetRateLimitStores } from "./middleware/rateLimit.js";
import {
  N8N_SIGNATURE_MAX_SKEW_SEC,
  signN8nTimestampedPayload,
  verifyN8nSignature,
} from "./services/n8nDispatcher.js";

describe("ZekaLab Phase 1 Hardening — Raw-Body HMAC, Replay Guard, Rate Limiting & Migrations", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await initDatabase();
    app = createApp();
  });

  afterEach(() => {
    resetRateLimitStores();
  });

  it("verifies raw-body HMAC signatures on non-canonical JSON formatting and rejects tampered payloads", async () => {
    const genRes1 = await request(app)
      .post("/api/agent/generate-question")
      .set("X-Demo-Role", "editor")
      .send({
        category: "logic",
        targetDifficulty: 1320,
        simulateRetry: false,
      });

    expect(genRes1.status).toBe(201);
    const questionId1 = genRes1.body.questionId as string;
    expect(questionId1).toBeTruthy();

    const nowSec = String(Math.floor(Date.now() / 1000));
    const rawJson = '{\n  "n8nExecutionId": "exec-raw-1",\n  "decision":   "approve"\n}';
    const validSig = signN8nTimestampedPayload(rawJson, nowSec);

    const decisionRes1 = await request(app)
      .post(`/api/agent/questions/${questionId1}/n8n-decision`)
      .set("Content-Type", "application/json")
      .set("X-ZekaLab-Timestamp", nowSec)
      .set("X-ZekaLab-Signature", validSig)
      .send(rawJson);

    expect(decisionRes1.status).toBe(200);
    expect(decisionRes1.body.ok).toBe(true);
    expect(decisionRes1.body.status).toBe("published");
    expect(decisionRes1.body.decisionSource).toBe("n8n_callback");

    // Generate a second pending question and send the same signature with a single-character tampered payload
    const genRes2 = await request(app)
      .post("/api/agent/generate-question")
      .set("X-Demo-Role", "editor")
      .send({
        category: "logic",
        targetDifficulty: 1320,
        simulateRetry: false,
      });

    expect(genRes2.status).toBe(201);
    const questionId2 = genRes2.body.questionId as string;
    expect(questionId2).toBeTruthy();

    const tamperedRawJson = '{\n  "n8nExecutionId": "exec-raw-2",\n  "decision":   "approve"\n}';
    const tamperedRes = await request(app)
      .post(`/api/agent/questions/${questionId2}/n8n-decision`)
      .set("Content-Type", "application/json")
      .set("X-ZekaLab-Timestamp", nowSec)
      .set("X-ZekaLab-Signature", validSig)
      .send(tamperedRawJson);

    expect(tamperedRes.status).toBe(403);
  });

  it("rejects stale and future timestamps outside replay skew window", async () => {
    const nowMs = Date.now();
    const nowSec = Math.floor(nowMs / 1000);
    const payload = JSON.stringify({ n8nExecutionId: "exec-skew-1", decision: "approve" });

    const staleTs = String(nowSec - (N8N_SIGNATURE_MAX_SKEW_SEC + 100)); // -400s
    const staleSig = signN8nTimestampedPayload(payload, staleTs);
    expect(
      verifyN8nSignature(payload, staleSig, { timestampHeader: staleTs, nowMs })
    ).toBe(false);

    const futureTs = String(nowSec + (N8N_SIGNATURE_MAX_SKEW_SEC + 100)); // +400s
    const futureSig = signN8nTimestampedPayload(payload, futureTs);
    expect(
      verifyN8nSignature(payload, futureSig, { timestampHeader: futureTs, nowMs })
    ).toBe(false);

    const genRes = await request(app)
      .post("/api/agent/generate-question")
      .set("X-Demo-Role", "editor")
      .send({
        category: "logic",
        targetDifficulty: 1300,
        simulateRetry: false,
      });

    expect(genRes.status).toBe(201);
    const questionId = genRes.body.questionId as string;

    const staleHttpRes = await request(app)
      .post(`/api/agent/questions/${questionId}/n8n-decision`)
      .set("Content-Type", "application/json")
      .set("X-ZekaLab-Timestamp", staleTs)
      .set("X-ZekaLab-Signature", staleSig)
      .send(payload);

    expect(staleHttpRes.status).toBe(403);
  });

  it("enforces fixed-window rate limits with standard headers and 429 Retry-After", async () => {
    resetRateLimitStores();

    const limitedApp = express();
    limitedApp.use(
      "/limited",
      createRateLimiter({
        name: "test-bucket",
        windowMs: 60_000,
        max: 2,
      }),
      (_req, res) => {
        res.status(200).json({ ok: true });
      }
    );

    const res1 = await request(limitedApp)
      .get("/limited")
      .set("x-test-enforce-ratelimit", "true")
      .set("x-demo-role", "editor");
    expect(res1.status).toBe(200);
    expect(res1.headers["x-ratelimit-limit"]).toBe("2");
    expect(res1.headers["x-ratelimit-remaining"]).toBe("1");
    expect(Number(res1.headers["x-ratelimit-reset"])).toBeGreaterThan(0);

    const res2 = await request(limitedApp)
      .get("/limited")
      .set("x-test-enforce-ratelimit", "true")
      .set("x-demo-role", "editor");
    expect(res2.status).toBe(200);
    expect(res2.headers["x-ratelimit-limit"]).toBe("2");
    expect(res2.headers["x-ratelimit-remaining"]).toBe("0");
    expect(Number(res2.headers["x-ratelimit-reset"])).toBeGreaterThan(0);

    const res3 = await request(limitedApp)
      .get("/limited")
      .set("x-test-enforce-ratelimit", "true")
      .set("x-demo-role", "editor");
    expect(res3.status).toBe(429);
    expect(res3.headers["x-ratelimit-limit"]).toBe("2");
    expect(res3.headers["x-ratelimit-remaining"]).toBe("0");
    expect(Number(res3.headers["retry-after"])).toBeGreaterThanOrEqual(1);
    expect(res3.body.code).toBe("RATE_LIMITED");
  });

  it("discovers SQL migrations dynamically from infra/postgres", async () => {
    const expected = [
      "001_init.sql",
      "002_seed.sql",
      "003_procedural_source.sql",
      "004_langgraph_n8n_hitl.sql",
      "005_langgraph_checkpoints.sql",
      "006_item_calibration_history.sql",
    ];
    expect(listMigrationFiles()).toEqual(expected);

    const db = getDb();
    const res = await db.query<{ filename: string }>(
      "SELECT filename FROM schema_migrations ORDER BY filename"
    );
    expect(res.rows.map((r) => r.filename)).toEqual(expected);
  });
});
