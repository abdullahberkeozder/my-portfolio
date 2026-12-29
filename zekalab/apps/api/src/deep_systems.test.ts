import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type {
  AnalogyBridgeSpec,
  BlindPuzzlePayload,
  FunctionMachineSpec,
} from "@zekalab/shared";
import { createApp } from "./app.js";
import { getDb, initDatabase } from "./db/client.js";
import { runPuzzleGenerationGraph } from "./ai/puzzleGraph.js";
import {
  verifyAnalogyBridgeFormal,
  verifyFunctionMachineFormal,
} from "./services/neuroSymbolicSolvers.js";

describe("ZekaLab Deep Systems — Faz 3.3 Formal Verifiers & Faz 3.2 Durable HITL Checkpointer", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await initDatabase();
    app = createApp();
  });

  it("proves formal verification invariants across all 4 cognitive domains", async () => {
    const logic = await runPuzzleGenerationGraph({
      category: "logic",
      targetDifficulty: 1350,
      interactiveMode: true,
      simulateRetry: false,
      seed: 1001,
    });
    const logicProof = logic.draftAttempts.at(-1)?.verification.formalProof;
    expect(logic.isValid).toBe(true);
    expect(logicProof?.verified).toBe(true);
    expect(logicProof?.badgeLabel).toBe("1/24 Formal Verified");

    const numeric = await runPuzzleGenerationGraph({
      category: "numeric",
      targetDifficulty: 1350,
      simulateRetry: false,
      seed: 1002,
    });
    const numericProof = numeric.draftAttempts.at(-1)?.verification.formalProof;
    expect(numeric.isValid).toBe(true);
    expect(numericProof?.verified).toBe(true);
    expect(numericProof?.badgeLabel).toMatch(/^f\(\d+\) Formal Verified$/);

    const verbal = await runPuzzleGenerationGraph({
      category: "verbal",
      targetDifficulty: 1350,
      simulateRetry: false,
      seed: 1003,
    });
    const verbalProof = verbal.draftAttempts.at(-1)?.verification.formalProof;
    expect(verbal.isValid).toBe(true);
    expect(verbalProof?.verified).toBe(true);
    expect(verbalProof?.badgeLabel).toMatch(/^Bijective \d+\/\d+ Verified$/);

    const spatial = await runPuzzleGenerationGraph({
      category: "spatial",
      targetDifficulty: 1350,
      simulateRetry: false,
      seed: 1004,
    });
    const spatialProof = spatial.draftAttempts.at(-1)?.verification.formalProof;
    expect(spatial.isValid).toBe(true);
    expect(spatialProof?.verified).toBe(true);
    expect(spatialProof?.badgeLabel).toBe("3×3 Invariant Verified");
  });

  it("rejects ambiguous function_machine and non-bijective analogy_bridge specs", () => {
    const fmSpec: FunctionMachineSpec = {
      type: "function_machine",
      ruleKind: "affine",
      params: { a: 2, b: 3 },
      seedInputs: [1, 2, 3],
      targetInput: 5,
      hypotheses: [
        { id: "h1", formula: "2n+3", labelTr: "2n + 3", labelEn: "2n + 3", isCorrect: true },
        { id: "h2", formula: "2n+1", labelTr: "2n + 1", labelEn: "2n + 1", isCorrect: false },
        { id: "h3", formula: "3n", labelTr: "3n", labelEn: "3n", isCorrect: false },
        { id: "h4", formula: "n+8", labelTr: "n + 8", labelEn: "n + 8", isCorrect: false },
      ],
    };

    const fmBlind: BlindPuzzlePayload = {
      stemTr: "f(5) kaçtır?",
      stemEn: "What is f(5)?",
      optionsTr: ["13", "13", "15", "17"],
      optionsEn: ["13", "13", "15", "17"],
      visualSpec: fmSpec as unknown as Record<string, unknown>,
    };

    const fmResult = verifyFunctionMachineFormal(fmBlind, fmSpec);
    expect(fmResult.ambiguityFound).toBe(true);
    expect(fmResult.formalProof.verified).toBe(false);

    const analogySpec: AnalogyBridgeSpec = {
      type: "analogy_bridge",
      relationTr: "Araç → Meslek",
      relationEn: "Tool → Profession",
      pairs: [
        { id: "p1", leftTr: "Fırça", leftEn: "Brush", rightTr: "Ressam", rightEn: "Painter" },
        { id: "p2", leftTr: "Neşter", leftEn: "Scalpel", rightTr: "Cerrah", rightEn: "Surgeon" },
        { id: "p3", leftTr: "Çekiç", leftEn: "Hammer", rightTr: "Ressam", rightEn: "Painter" },
        { id: "p4", leftTr: "Teleskop", leftEn: "Telescope", rightTr: "Astronom", rightEn: "Astronomer" },
      ],
    };

    const analogyBlind: BlindPuzzlePayload = {
      stemTr: "Aşağıdaki analoji eşleşmelerinden hangisi doğrudur?",
      stemEn: "Which analogy pair matches the relation?",
      optionsTr: ["Fırça : Ressam", "Kalem : Mimar", "Kitap : Pilot", "Kürek : Şef"],
      optionsEn: ["Brush : Painter", "Pen : Architect", "Book : Pilot", "Shovel : Chef"],
      visualSpec: analogySpec as unknown as Record<string, unknown>,
    };

    const analogyResult = verifyAnalogyBridgeFormal(analogyBlind, analogySpec);
    expect(analogyResult.ambiguityFound).toBe(true);
    expect(analogyResult.formalProof.verified).toBe(false);
  });

  it("persists interrupt checkpoint to SQL, inspects live state, and completes via Command resume", async () => {
    const genRes = await request(app)
      .post("/api/agent/generate-question")
      .set("X-Demo-Role", "editor")
      .send({ category: "numeric", targetDifficulty: 1350, simulateRetry: false });

    expect(genRes.status).toBe(201);
    expect(genRes.body.checkpoint.status).toBe("interrupted");
    expect(genRes.body.checkpoint.threadId).toBe(genRes.body.workflowRunId);

    const threadId = genRes.body.checkpoint.threadId as string;
    const questionId = genRes.body.questionId as string;

    const db = getDb();
    const cpRows = await db.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM langgraph_checkpoints WHERE thread_id = $1",
      [threadId]
    );
    const writeRows = await db.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM langgraph_checkpoint_writes WHERE thread_id = $1",
      [threadId]
    );
    expect(Number(cpRows.rows[0]?.count ?? 0)).toBeGreaterThan(0);
    expect(Number(writeRows.rows[0]?.count ?? 0)).toBeGreaterThan(0);

    const inspectPaused = await request(app)
      .get(`/api/agent/threads/${threadId}`)
      .set("X-Demo-Role", "editor");
    expect(inspectPaused.status).toBe(200);
    expect(inspectPaused.body.status).toBe("interrupted");
    expect(inspectPaused.body.next).toContain("humanApprovalGateNode");
    expect(inspectPaused.body.interrupts).toHaveLength(1);

    const decisionRes = await request(app)
      .post(`/api/agent/questions/${questionId}/n8n-decision`)
      .set("X-N8N-Secret", "zekalab-dev-webhook-secret")
      .send({ decision: "approve" });
    expect(decisionRes.status).toBe(200);

    const inspectDone = await request(app)
      .get(`/api/agent/threads/${threadId}`)
      .set("X-Demo-Role", "editor");
    expect(inspectDone.status).toBe(200);
    expect(inspectDone.body.status).toBe("completed");
    expect(inspectDone.body.next).toEqual([]);
    expect(inspectDone.body.values.decision).toBe("approve");
    expect(inspectDone.body.checkpointCount).toBeGreaterThanOrEqual(3);

    const notFoundRes = await request(app)
      .get("/api/agent/threads/nonexistent-thread")
      .set("X-Demo-Role", "editor");
    expect(notFoundRes.status).toBe(404);

    const forbiddenRes = await request(app)
      .get(`/api/agent/threads/${threadId}`)
      .set("X-Demo-Role", "player");
    expect(forbiddenRes.status).toBe(403);
  });
});
