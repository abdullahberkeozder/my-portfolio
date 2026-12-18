import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { initDatabase } from "./db/client.js";
import { createApp } from "./app.js";

describe("ZekaLab Phase 2 — Game Engine, Anti-Cheat, Glicko-2 & SQL Analytics", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await initDatabase();
    app = createApp();
  });

  it("enforces anti-spoiler on /api/sessions/start, grades answers, rejects replay, and updates Glicko-2 Elo on /finish", async () => {
    // 1. Start an adaptive 4-question session
    const startRes = await request(app)
      .post("/api/sessions/start")
      .set("X-Demo-Role", "player")
      .send({ mode: "adaptive", questionCount: 4 });

    expect(startRes.status).toBe(201);
    expect(startRes.body.questions).toHaveLength(4);

    // Anti-spoiler check: answer keys & explanations must NOT leak in initial payload
    for (const q of startRes.body.questions) {
      expect(q).not.toHaveProperty("correctOptionIndex");
      expect(q).not.toHaveProperty("correct_option_index");
      expect(q).not.toHaveProperty("explanation");
    }

    const sessionId = startRes.body.sessionId as string;
    const firstQ = startRes.body.questions[0];

    // 2. Submit answer with sub-human speed (<400ms) -> should flag anomaly
    const ans1 = await request(app)
      .post(`/api/sessions/${sessionId}/answer`)
      .set("X-Demo-Role", "player")
      .send({
        questionVersionId: firstQ.questionVersionId,
        submittedOptionIndex: 0,
        responseMs: 150,
      });

    expect(ans1.status).toBe(200);
    expect(ans1.body.flaggedAnomaly).toBe(true);
    expect(ans1.body.explanation.tr).toBeTruthy();

    // 3. Replay attack on same question -> 409 Conflict
    const replay = await request(app)
      .post(`/api/sessions/${sessionId}/answer`)
      .set("X-Demo-Role", "player")
      .send({
        questionVersionId: firstQ.questionVersionId,
        submittedOptionIndex: 1,
        responseMs: 5000,
      });
    expect(replay.status).toBe(409);

    // 4. Answer remaining 3 questions normally
    for (let i = 1; i < startRes.body.questions.length; i++) {
      const q = startRes.body.questions[i];
      const r = await request(app)
        .post(`/api/sessions/${sessionId}/answer`)
        .set("X-Demo-Role", "player")
        .send({
          questionVersionId: q.questionVersionId,
          submittedOptionIndex: 1,
          responseMs: 6500,
        });
      expect(r.status).toBe(200);
    }

    // 5. Finish session -> atomic PostgreSQL TX + Elo update + Firestore projection
    const finishRes = await request(app)
      .post(`/api/sessions/${sessionId}/finish`)
      .set("X-Demo-Role", "player");

    expect(finishRes.status).toBe(200);
    expect(finishRes.body.totalAnswered).toBe(4);
    expect(typeof finishRes.body.eloAfter).toBe("number");
    expect(finishRes.body.categoryBreakdown.length).toBeGreaterThanOrEqual(1);
    expect(finishRes.body.questionReview).toHaveLength(4);
    expect(finishRes.body.questionReview[0].index).toBe(1);
    expect(typeof finishRes.body.questionReview[0].runningEloEstimate).toBe("number");
    expect(typeof finishRes.body.questionReview[0].difficultyRating).toBe("number");

    // Finishing twice -> 409 Conflict
    const doubleFinish = await request(app)
      .post(`/api/sessions/${sessionId}/finish`)
      .set("X-Demo-Role", "player");
    expect(doubleFinish.status).toBe(409);
  });

  it("GET /api/analytics/me computes PostgreSQL PERCENT_RANK and DENSE_RANK across all 4 categories", async () => {
    const res = await request(app).get("/api/analytics/me").set("X-Demo-Role", "player");
    expect(res.status).toBe(200);
    expect(res.body.categories).toHaveLength(4);
    expect(res.body.activityHeatmap).toHaveLength(28);
    expect(res.body.activeStreakDays).toBeGreaterThanOrEqual(5);
    expect(res.body.dailyQuests).toHaveLength(3);
    for (const cat of res.body.categories) {
      expect(cat.categoryRank).toBeGreaterThanOrEqual(1);
      expect(cat.percentile).toBeGreaterThanOrEqual(0);
      expect(cat.percentile).toBeLessThanOrEqual(100);
    }
  });

  it("GET /api/analytics/calibration returns empirical calibration metrics for editors and blocks players", async () => {
    const denied = await request(app).get("/api/analytics/calibration").set("X-Demo-Role", "player");
    expect(denied.status).toBe(403);

    const allowed = await request(app).get("/api/analytics/calibration").set("X-Demo-Role", "editor");
    expect(allowed.status).toBe(200);
    expect(allowed.body.items.length).toBeGreaterThanOrEqual(12);
  });

  it("GET /api/analytics/raven-preview generates valid 3x3 Raven Matrix visual specs", async () => {
    const res = await request(app).get("/api/analytics/raven-preview?rule=distribution_of_3&seed=2");
    expect(res.status).toBe(200);
    expect(res.body.visualSpec.type).toBe("raven_3x3");
    expect(res.body.visualSpec.rows).toHaveLength(3);
    expect(res.body.visualSpec.rows[2][2]).toBeNull();
  });

  it("supports mid-quiz session recovery (GET /api/sessions/:id) and rejects invalid UUID with 400", async () => {
    const bad = await request(app).get("/api/sessions/not-a-uuid").set("X-Demo-Role", "player");
    expect(bad.status).toBe(400);

    const started = await request(app)
      .post("/api/sessions/start")
      .set("X-Demo-Role", "player")
      .send({ mode: "adaptive", questionCount: 3 });
    expect(started.status).toBe(201);

    const recovered = await request(app)
      .get(`/api/sessions/${started.body.sessionId}`)
      .set("X-Demo-Role", "player");
    expect(recovered.status).toBe(200);
    expect(recovered.body.remainingMs).toBeGreaterThan(0);
    expect(recovered.body.questions).toHaveLength(3);
    expect(recovered.body.questions[0]).not.toHaveProperty("correctOptionIndex");
  });
});
