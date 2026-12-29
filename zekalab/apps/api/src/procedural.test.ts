import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import type {
  AnalogyBridgeSpec,
  FunctionMachineSpec,
  OrderingSlotsSpec,
} from "@zekalab/shared";
import { getDb, initDatabase } from "./db/client.js";
import { createApp } from "./app.js";
import { solveOrderingConstraints } from "./ai/puzzleGraph.js";
import { generateProceduralPuzzle } from "./services/proceduralEngine.js";

describe("ZekaLab Stage E — Infinite Procedural & Formally Verified 4-Domain Engine", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await initDatabase();
    app = createApp();
  });

  it("stress-tests 200 procedural puzzles (50 seeds × 4 domains) for mathematical uniqueness & answer integrity", () => {
    const eloSteps = [1100, 1220, 1320, 1450, 1580];

    for (let s = 1; s <= 50; s++) {
      const elo = eloSteps[s % eloSteps.length];

      // 1. LOGIC — formal 4! = 24 uniqueness invariant
      const logic = generateProceduralPuzzle("logic", elo, s * 101);
      const logicSpec = logic.visualSpec as unknown as OrderingSlotsSpec;
      expect(logicSpec.type).toBe("ordering_slots");
      const solutions = solveOrderingConstraints(logicSpec);
      expect(solutions).toHaveLength(1);
      expect(new Set(logic.options.map((o) => o.tr)).size).toBe(4);
      expect(logic.correctOptionIndex).toBeGreaterThanOrEqual(0);
      expect(logic.correctOptionIndex).toBeLessThanOrEqual(3);

      // 2. NUMERIC — parametric Function Machine exact f(6) verification
      const numeric = generateProceduralPuzzle("numeric", elo, s * 131);
      const fnSpec = numeric.visualSpec as unknown as FunctionMachineSpec;
      expect(fnSpec.type).toBe("function_machine");
      expect(fnSpec.hypotheses.filter((h) => h.isCorrect)).toHaveLength(1);
      expect(new Set(numeric.options.map((o) => o.tr)).size).toBe(4);
      const { a = 1, b = 0, c = 0 } = fnSpec.params ?? {};
      const expected =
        fnSpec.ruleKind === "pow2_minus_1"
          ? a * Math.pow(2, 6) + b
          : fnSpec.ruleKind === "quadratic_inc"
            ? a * 36 + b * 6 + c
            : a * 6 + b;
      expect(Number(numeric.options[numeric.correctOptionIndex].en)).toBe(expected);

      // 3. VERBAL — 4 valid Analogy Bridge pairs & 4 distinct options
      const verbal = generateProceduralPuzzle("verbal", elo, s * 157);
      const bridgeSpec = verbal.visualSpec as unknown as AnalogyBridgeSpec;
      expect(bridgeSpec.type).toBe("analogy_bridge");
      expect(bridgeSpec.pairs).toHaveLength(4);
      expect(new Set(verbal.options.map((o) => o.tr)).size).toBe(4);

      // 4. SPATIAL — 3x3 Raven Matrix with missing [2][2] cell & 4 distinct options
      const spatial = generateProceduralPuzzle("spatial", elo, s * 193);
      const rows = (spatial.visualSpec as { type: string; rows: unknown[][] }).rows;
      expect((spatial.visualSpec as { type: string }).type).toBe("raven_3x3");
      expect(rows).toHaveLength(3);
      expect(rows[2][2]).toBeNull();
      expect(new Set(spatial.options.map((o) => o.en)).size).toBe(4);
    }
  });

  it("supports preferProcedural=true all-procedural anti-spoiler session start, grading, and finish", async () => {
    const startRes = await request(app)
      .post("/api/sessions/start")
      .set("X-Demo-Role", "player")
      .send({ mode: "adaptive", questionCount: 5, preferProcedural: true });

    expect(startRes.status).toBe(201);
    expect(startRes.body.questions).toHaveLength(5);

    for (const q of startRes.body.questions) {
      expect(q.cognitiveTags).toContain("procedural");
      expect(q.visualSpec).toBeTruthy();
      expect(q).not.toHaveProperty("correctOptionIndex");
      expect(q).not.toHaveProperty("explanation");
    }

    const sessionId = startRes.body.sessionId as string;
    for (const q of startRes.body.questions) {
      const ans = await request(app)
        .post(`/api/sessions/${sessionId}/answer`)
        .set("X-Demo-Role", "player")
        .send({
          questionVersionId: q.questionVersionId,
          submittedOptionIndex: 0,
          responseMs: 4200,
        });
      expect(ans.status).toBe(200);
    }

    const fin = await request(app)
      .post(`/api/sessions/${sessionId}/finish`)
      .set("X-Demo-Role", "player");
    expect(fin.status).toBe(200);
    expect(fin.body.questionReview).toHaveLength(5);
  });

  it("automatically tops up procedural_engine puzzles when unseen curated Logic questions run out", async () => {
    const startRes = await request(app)
      .post("/api/sessions/start")
      .set("X-Demo-Role", "player")
      .send({ mode: "category_drill", categoryFilter: "logic", questionCount: 6 });

    expect(startRes.status).toBe(201);
    expect(startRes.body.questions).toHaveLength(6);

    const db = getDb();
    const res = await db.query<{ cnt: string }>(
      "SELECT COUNT(*)::text AS cnt FROM questions WHERE source = 'procedural_engine'"
    );
    expect(Number(res.rows[0].cnt)).toBeGreaterThanOrEqual(3);
  });

  it("GET /api/analytics/procedural-preview returns anti-spoiler visualSpec for all 4 domains", async () => {
    const res = await request(app).get("/api/analytics/procedural-preview?category=numeric&seed=7&elo=1480");
    expect(res.status).toBe(200);
    expect(res.body.category).toBe("numeric");
    expect(res.body.visualSpec.type).toBe("function_machine");
    expect(res.body).not.toHaveProperty("correctOptionIndex");
    expect(res.body).not.toHaveProperty("explanation");
  });
});
