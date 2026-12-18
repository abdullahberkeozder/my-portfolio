import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { initDatabase } from "./db/client.js";
import { createApp } from "./app.js";
import { enforceNoAnswerLeak } from "./ai/socraticHint.js";
import { solveOrderingConstraints } from "./ai/puzzleGraph.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const N8N_DIR = path.resolve(__dirname, "../../../n8n-workflows");

describe("ZekaLab Phase 3 — LangGraph Blind Verifier, Socratic Hint & n8n Workflows", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await initDatabase();
    app = createApp();
  });

  it("runs LangGraph Generator -> Blind Verifier -> Retry -> Calibrator and publishes via HITL / n8n webhook", async () => {
    // 1. Trigger LangGraph via n8n webhook secret with simulated 1st-pass retry
    const genRes = await request(app)
      .post("/api/agent/generate-question")
      .set("X-N8N-Secret", "zekalab-dev-webhook-secret")
      .send({ category: "logic", targetDifficulty: 1400, simulateRetry: true });

    expect(genRes.status).toBe(201);
    expect(genRes.body.isValid).toBe(true);
    expect(genRes.body.retryCount).toBe(1);
    expect(genRes.body.status).toBe("pending_review");
    expect(genRes.body.traceSteps.length).toBeGreaterThanOrEqual(5);
    expect(genRes.body.traceSteps.some((s: { status: string }) => s.status === "retry")).toBe(true);

    const questionId = genRes.body.questionId as string;

    // 2. Editor sees the puzzle in HITL review queue
    const queueRes = await request(app).get("/api/agent/review-queue").set("X-Demo-Role", "editor");
    expect(queueRes.status).toBe(200);
    expect(queueRes.body.items.some((i: { question_id: string }) => i.question_id === questionId)).toBe(true);

    // 3. Publish via n8n resume webhook
    const pubRes = await request(app)
      .post(`/api/agent/questions/${questionId}/publish`)
      .set("X-N8N-Secret", "zekalab-dev-webhook-secret");
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.status).toBe("published");

    // 4. Agent runs telemetry reflects self-healed run
    const runsRes = await request(app).get("/api/agent/runs").set("X-Demo-Role", "admin");
    expect(runsRes.status).toBe(200);
    expect(runsRes.body.summary.selfHealedCount).toBeGreaterThanOrEqual(1);
  });

  it("allows editors to edit pending_review drafts via PATCH /api/agent/questions/:id and rejects unauthorized/published edits", async () => {
    const genRes = await request(app)
      .post("/api/agent/generate-question")
      .set("X-Demo-Role", "editor")
      .send({ category: "numeric", targetDifficulty: 1350, simulateRetry: false });
    expect(genRes.status).toBe(201);
    const questionId = genRes.body.questionId as string;

    const validUpdate = {
      difficultyRating: 1520,
      promptTr: "Düzenlenmiş sayısal dizi: 5, 10, 20, 40, ?",
      promptEn: "Edited numeric sequence: 5, 10, 20, 40, ?",
      optionsTr: ["60", "80", "100", "120"],
      optionsEn: ["60", "80", "100", "120"],
      correctOptionIndex: 1,
      explanationTr: "Her terim bir öncekinin 2 katıdır: 40 × 2 = 80.",
      explanationEn: "Each term doubles the previous one: 40 × 2 = 80.",
    };

    const playerDenied = await request(app)
      .patch(`/api/agent/questions/${questionId}`)
      .set("X-Demo-Role", "player")
      .send(validUpdate);
    expect(playerDenied.status).toBe(403);

    const badUuid = await request(app)
      .patch("/api/agent/questions/not-a-uuid")
      .set("X-Demo-Role", "editor")
      .send(validUpdate);
    expect(badUuid.status).toBe(400);

    const patchRes = await request(app)
      .patch(`/api/agent/questions/${questionId}`)
      .set("X-Demo-Role", "editor")
      .send(validUpdate);
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.difficultyRating).toBe(1520);

    const queueRes = await request(app).get("/api/agent/review-queue").set("X-Demo-Role", "editor");
    const edited = queueRes.body.items.find((i: { question_id: string }) => i.question_id === questionId);
    expect(edited).toBeTruthy();
    expect(edited.difficulty_rating).toBe(1520);
    expect(edited.prompt_en).toBe(validUpdate.promptEn);
    expect(edited.correct_option_index).toBe(1);

    const pubRes = await request(app)
      .post(`/api/agent/questions/${questionId}/publish`)
      .set("X-Demo-Role", "editor");
    expect(pubRes.status).toBe(200);

    const conflictAfterPublish = await request(app)
      .patch(`/api/agent/questions/${questionId}`)
      .set("X-Demo-Role", "editor")
      .send(validUpdate);
    expect(conflictAfterPublish.status).toBe(409);
  });

  it("delivers progressive Level 1 & Level 2 Socratic hints and blocks Level 3 with 409", async () => {
    const startRes = await request(app)
      .post("/api/sessions/start")
      .set("X-Demo-Role", "player")
      .send({ mode: "adaptive", questionCount: 3 });

    const sessionId = startRes.body.sessionId as string;
    const qvId = startRes.body.questions[0].questionVersionId as string;

    const h1 = await request(app)
      .post(`/api/agent/sessions/${sessionId}/hint`)
      .set("X-Demo-Role", "player")
      .send({ questionVersionId: qvId, locale: "tr" });
    expect(h1.status).toBe(200);
    expect(h1.body.hintLevel).toBe(1);
    expect(h1.body.eliminatedOptionIndex).toBeNull();

    const h2 = await request(app)
      .post(`/api/agent/sessions/${sessionId}/hint`)
      .set("X-Demo-Role", "player")
      .send({ questionVersionId: qvId, locale: "tr" });
    expect(h2.status).toBe(200);
    expect(h2.body.hintLevel).toBe(2);
    expect(typeof h2.body.eliminatedOptionIndex).toBe("number");

    const h3 = await request(app)
      .post(`/api/agent/sessions/${sessionId}/hint`)
      .set("X-Demo-Role", "player")
      .send({ questionVersionId: qvId, locale: "tr" });
    expect(h3.status).toBe(409);
  });

  it("Socratic hint guardrail strips accidental canonical answer leaks (EN & TR)", () => {
    const resEn = enforceNoAnswerLeak(
      "The correct answer is Option B: Thermometer.",
      "Thermometer",
      1,
      "Safe strategy hint."
    );
    expect(resEn.guardrailTriggered).toBe(true);
    expect(resEn.safeText).toBe("Safe strategy hint.");

    const resTr = enforceNoAnswerLeak(
      "Doğru yaklaşım B şıkkı üzerinden gider.",
      "Kutu B",
      1,
      "Güvenli strateji ipucu."
    );
    expect(resTr.guardrailTriggered).toBe(true);
    expect(resTr.safeText).toBe("Güvenli strateji ipucu.");
  });

  it("exports two valid n8n workflow JSON files with nodes and connections", () => {
    for (const file of ["hitl-question-publishing.json", "weekly-cognitive-digest.json"]) {
      const raw = fs.readFileSync(path.join(N8N_DIR, file), "utf8");
      const parsed = JSON.parse(raw) as { name: string; nodes: unknown[]; connections: Record<string, unknown> };
      expect(parsed.name).toBeTruthy();
      expect(parsed.nodes.length).toBeGreaterThanOrEqual(4);
      expect(Object.keys(parsed.connections).length).toBeGreaterThanOrEqual(3);
    }
  });

  it("proves unique ordering_slots solutions via Neuro-Symbolic solver and persists visual_spec in HITL queue", async () => {
    const unique = solveOrderingConstraints({
      type: "ordering_slots",
      tokens: ["K", "L", "M", "N"],
      initialOrder: ["L", "N", "K", "M"],
      constraints: [
        { kind: "fixed", token: "M", position: 1, labelTr: "M 1", labelEn: "M 1" },
        { kind: "immediately_after", token: "K", target: "M", labelTr: "K>M", labelEn: "K>M" },
        { kind: "immediately_after", token: "L", target: "N", labelTr: "L>N", labelEn: "L>N" },
        { kind: "not_at", token: "N", position: 4, labelTr: "N!=4", labelEn: "N!=4" },
      ],
    });
    expect(unique).toHaveLength(1);
    expect(unique[0]).toEqual(["M", "K", "N", "L"]);

    const ambiguous = solveOrderingConstraints({
      type: "ordering_slots",
      tokens: ["K", "L", "M", "N"],
      initialOrder: ["L", "N", "K", "M"],
      constraints: [{ kind: "fixed", token: "M", position: 1, labelTr: "M 1", labelEn: "M 1" }],
    });
    expect(ambiguous.length).toBeGreaterThan(1);

    const genRes = await request(app)
      .post("/api/agent/generate-question")
      .set("X-Demo-Role", "editor")
      .send({
        category: "logic",
        targetDifficulty: 1450,
        simulateRetry: false,
        interactiveMode: true,
      });

    expect(genRes.status).toBe(201);
    expect(genRes.body.isValid).toBe(true);
    expect(
      genRes.body.traceSteps.some((s: { summary: string }) =>
        s.summary.includes("Neuro-Symbolic solver proved unique solution")
      )
    ).toBe(true);

    const queueRes = await request(app).get("/api/agent/review-queue").set("X-Demo-Role", "editor");
    const created = queueRes.body.items.find(
      (i: { question_id: string }) => i.question_id === genRes.body.questionId
    );
    expect(created).toBeTruthy();
    expect(created.visual_spec?.type).toBe("ordering_slots");
  });
});
