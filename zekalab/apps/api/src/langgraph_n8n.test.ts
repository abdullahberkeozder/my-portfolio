import http from "node:http";
import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import type { GeneratedPuzzle } from "@zekalab/shared";
import { initDatabase } from "./db/client.js";
import { createApp } from "./app.js";
import {
  hashBlindPayload,
  runPuzzleGenerationGraph,
  toBlindPayload,
} from "./ai/puzzleGraph.js";
import {
  dispatchVerifiedDraftToN8n,
  verifyN8nSignature,
} from "./services/n8nDispatcher.js";

describe("ZekaLab Phase G — Type-Enforced Blind Solver, Self-Healing Repair Diffs & Bidirectional n8n HITL", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await initDatabase();
    app = createApp();
  });

  it("toBlindPayload() strips canonicalAnswerIndex and explanations and hashes deterministically", () => {
    const sample: GeneratedPuzzle = {
      stemTr: "Dört ajan (A, B, C, D) sıralanmıştır. B 1. sıradadır.",
      stemEn: "Four agents (A, B, C, D) are ordered. B is 1st.",
      optionsTr: ["A", "B", "C", "D"],
      optionsEn: ["A", "B", "C", "D"],
      canonicalAnswerIndex: 1,
      explanationTr: "Bu gizli çözüm açıklamasıdır ve kör çözücüye gidemez.",
      explanationEn: "This secret explanation must never reach the blind solver.",
      cognitiveTags: ["logic"],
      visualSpec: null,
    };

    const blind = toBlindPayload(sample);
    expect(blind).not.toHaveProperty("canonicalAnswerIndex");
    expect(blind).not.toHaveProperty("explanationTr");
    expect(blind).not.toHaveProperty("explanationEn");
    expect(blind.stemEn).toBe(sample.stemEn);
    expect(blind.optionsEn).toEqual(sample.optionsEn);

    const h1 = hashBlindPayload(blind);
    const h2 = hashBlindPayload(toBlindPayload(sample));
    expect(h1).toMatch(/^[0-9a-f]{16}$/);
    expect(h1).toBe(h2);
  });

  it("executes 5-node LangGraph retry loop with real Attempt 1 ambiguity and Attempt 2 repair diffs", async () => {
    const result = await runPuzzleGenerationGraph({
      category: "logic",
      targetDifficulty: 1420,
      simulateRetry: true,
      interactiveMode: true,
      seed: 4242,
    });

    expect(result.isValid).toBe(true);
    expect(result.retryCount).toBe(1);
    expect(result.draftAttempts).toHaveLength(2);
    expect(result.blindPayloadHash).toMatch(/^[0-9a-f]{16}$/);

    const attempt1 = result.draftAttempts[0];
    const attempt2 = result.draftAttempts[1];

    // Attempt 1 genuinely fails formal uniqueness (dropped constraint -> >= 2 permutations)
    expect(attempt1.verification.ambiguityFound).toBe(true);
    expect(attempt1.verification.judgeMatchedKey).toBe(false);
    expect(attempt1.verification.reasoning).toMatch(/valid permutations/i);
    expect(attempt1.verification.redactedFields).toEqual([
      "canonicalAnswerIndex",
      "explanationTr",
      "explanationEn",
    ]);
    expect(attempt1.verification.blindInput).not.toHaveProperty("canonicalAnswerIndex");

    // Attempt 2 repairs the omitted constraint and emits exact field diffs
    expect(attempt2.verification.ambiguityFound).toBe(false);
    expect(attempt2.verification.judgeMatchedKey).toBe(true);
    expect(attempt2.verification.solvedIndexTr).toBe(attempt2.verification.solvedIndexEn);
    expect(attempt2.verification.solvedIndexTr).toBe(attempt2.draft.canonicalAnswerIndex);
    expect(attempt2.repairDiffs.length).toBeGreaterThanOrEqual(2);
    expect(attempt2.repairDiffs.some((d) => d.field === "visualSpec.constraints")).toBe(true);

    // Trace includes the split blindSolverNode and judgeNode steps
    expect(result.traceSteps.some((s) => s.node === "blindSolverNode")).toBe(true);
    expect(result.traceSteps.some((s) => s.node === "judgeNode" && s.status === "retry")).toBe(true);
    expect(result.traceSteps.some((s) => s.node === "judgeNode" && s.status === "passed")).toBe(true);
  });

  it("dispatches HMAC-SHA256 signed HITL envelope to an outbound n8n webhook receiver", async () => {
    let receivedBody = "";
    let receivedSig = "";
    let receivedTimestamp = "";
    let receivedSecret = "";

    const server = http.createServer((req, res) => {
      receivedSig = String(req.headers["x-zekalab-signature"] ?? "");
      receivedTimestamp = String(req.headers["x-zekalab-timestamp"] ?? "");
      receivedSecret = String(req.headers["x-n8n-secret"] ?? "");
      const chunks: Buffer[] = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        receivedBody = Buffer.concat(chunks).toString("utf8");
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            executionId: "n8n-exec-9981",
            resumeUrl: "http://127.0.0.1:5678/webhook-waiting/9981",
          })
        );
      });
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;

    try {
      const dispatch = await dispatchVerifiedDraftToN8n({
        questionId: "11111111-1111-4111-8111-111111111111",
        workflowRunId: "run-abcd1234",
        category: "numeric",
        eloRating: 1350,
        qualityScore: 94,
        retryCount: 1,
        blindPayloadHash: "0123456789abcdef",
        stemTr: "Test soru metni",
        stemEn: "Test question stem",
        verifierReasoning: "Unique numeric answer confirmed.",
        callbackUrl: "http://localhost:4000/api/agent/questions/11111111-1111-4111-8111-111111111111/n8n-decision",
        webhookUrlOverride: `http://127.0.0.1:${port}/webhook/zekalab-hitl-route`,
      });

      expect(dispatch.n8nStatus).toBe("delivered");
      expect(dispatch.n8nExecutionId).toBe("n8n-exec-9981");
      expect(dispatch.n8nResumeUrl).toContain("/webhook-waiting/9981");
      expect(receivedTimestamp).toMatch(/^\d+$/);
      expect(verifyN8nSignature(receivedBody, receivedSig, { timestampHeader: receivedTimestamp })).toBe(true);
      expect(receivedSecret).toBe("zekalab-dev-webhook-secret");

      const parsed = JSON.parse(receivedBody) as {
        interruptEnvelope: { allowAccept: boolean; allowEdit: boolean; allowReject: boolean; holds: string[] };
      };
      expect(parsed.interruptEnvelope.allowAccept).toBe(true);
      expect(parsed.interruptEnvelope.allowEdit).toBe(true);
      expect(parsed.interruptEnvelope.allowReject).toBe(true);
      expect(parsed.interruptEnvelope.holds.length).toBeGreaterThanOrEqual(2);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("enforces idempotency and 409 Conflict split-brain guard on n8n-decision vs Studio UI", async () => {
    const genRes = await request(app)
      .post("/api/agent/generate-question")
      .set("X-Demo-Role", "editor")
      .send({ category: "numeric", targetDifficulty: 1375, simulateRetry: true });

    expect(genRes.status).toBe(201);
    expect(genRes.body.blindPayloadHash).toMatch(/^[0-9a-f]{16}$/);
    expect(genRes.body.draftAttempts).toHaveLength(2);
    expect(genRes.body.n8nRouting.status).toBe("local_only");
    expect(genRes.body.traceSteps.some((s: { node: string }) => s.node === "n8nRouterNode")).toBe(true);

    const questionId = genRes.body.questionId as string;

    // 1. Approve via n8n callback
    const approveRes = await request(app)
      .post(`/api/agent/questions/${questionId}/n8n-decision`)
      .set("X-N8N-Secret", "zekalab-dev-webhook-secret")
      .send({ decision: "approve", n8nExecutionId: "n8n-cb-77" });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.status).toBe("published");
    expect(approveRes.body.n8nStatus).toBe("approved_n8n");
    expect(approveRes.body.idempotent).toBe(false);

    // 2. Duplicate approve returns 200 idempotent: true
    const dupRes = await request(app)
      .post(`/api/agent/questions/${questionId}/n8n-decision`)
      .set("X-N8N-Secret", "zekalab-dev-webhook-secret")
      .send({ decision: "approve" });
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.idempotent).toBe(true);

    // 3. Opposing late reject from Studio UI is blocked with 409 Conflict
    const conflictRes = await request(app)
      .post(`/api/agent/questions/${questionId}/reject`)
      .set("X-Demo-Role", "editor");
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.decisionSource).toBe("n8n_callback");
  });
});
