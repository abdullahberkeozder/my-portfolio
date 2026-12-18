import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { getDb, initDatabase } from "./db/client.js";
import { createApp } from "./app.js";

describe("ZekaLab Phase 1 — Audited Foundation Tests", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await initDatabase();
    app = createApp();
  });

  it("GET /health reports PostgreSQL schema + 12 seeded questions + X-Request-ID", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.headers["x-request-id"]).toBeTruthy();
    expect(res.body.status).toBe("ok");
    expect(res.body.publishedQuestions).toBeGreaterThanOrEqual(12);
    expect(res.body.registeredUsers).toBeGreaterThanOrEqual(6);
  });

  it("GET /api/public/leaderboard returns Elo-ranked players with real SQL aggregates", async () => {
    const res = await request(app).get("/api/public/leaderboard");
    expect(res.status).toBe(200);
    expect(res.body.entries.length).toBeGreaterThanOrEqual(6);
    expect(res.body.entries[0].elo).toBeGreaterThanOrEqual(res.body.entries[1].elo);
    expect(res.body.entries[0].sessionsCompleted).toBeGreaterThanOrEqual(1);
    expect(res.body.entries[0].accuracyPct).toBeGreaterThan(0);
  });

  it("GET /api/me resolves 1-click demo personas via X-Demo-Role", async () => {
    const res = await request(app).get("/api/me").set("X-Demo-Role", "admin");
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe("admin");
    expect(res.body.user.firebaseUid).toBe("demo-admin-uid");
  });

  it("RBAC blocks player role from /api/admin/status with 403", async () => {
    const denied = await request(app).get("/api/admin/status").set("X-Demo-Role", "player");
    expect(denied.status).toBe(403);

    const allowed = await request(app).get("/api/admin/status").set("X-Demo-Role", "editor");
    expect(allowed.status).toBe(200);
    expect(allowed.body.role).toBe("editor");
  });

  it("Unknown routes return structured JSON 404 with requestId", async () => {
    const res = await request(app).get("/api/does-not-exist");
    expect(res.status).toBe(404);
    expect(res.body.error).toContain("Route not found");
    expect(res.body.requestId).toBeTruthy();
  });

  it("withTransaction rolls back atomically on error", async () => {
    const db = getDb();
    await expect(
      db.withTransaction(async (tx) => {
        await tx.query(
          "INSERT INTO users (firebase_uid, display_name, role) VALUES ($1, $2, 'player')",
          ["tx-rollback-test", "Temp User"]
        );
        throw new Error("Simulated failure");
      })
    ).rejects.toThrow("Simulated failure");

    const check = await db.query("SELECT id FROM users WHERE firebase_uid = $1", ["tx-rollback-test"]);
    expect(check.rows.length).toBe(0);
  });
});
