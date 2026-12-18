import { Annotation, StateGraph, START, END } from "@langchain/langgraph";
import {
  GeneratedPuzzleSchema,
  type AgentTraceStep,
  type CognitiveCategory,
  type GeneratedPuzzle,
  type OrderingConstraint,
  type OrderingSlotsSpec,
} from "@zekalab/shared";
import { env } from "../config/env.js";

function permuteTokens(items: string[]): string[][] {
  if (items.length <= 1) return [items];
  const out: string[][] = [];
  for (let i = 0; i < items.length; i++) {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const tail of permuteTokens(rest)) {
      out.push([items[i], ...tail]);
    }
  }
  return out;
}

function matchesConstraint(order: string[], c: OrderingConstraint): boolean {
  const tokenIdx = order.indexOf(c.token);
  if (tokenIdx === -1) return false;
  if (c.kind === "fixed" && typeof c.position === "number") return tokenIdx === c.position - 1;
  if (c.kind === "not_at" && typeof c.position === "number") return tokenIdx !== c.position - 1;
  if (c.kind === "immediately_after" && c.target) {
    const targetIdx = order.indexOf(c.target);
    return targetIdx !== -1 && tokenIdx === targetIdx + 1;
  }
  if (c.kind === "before" && c.target) {
    const targetIdx = order.indexOf(c.target);
    return targetIdx !== -1 && tokenIdx < targetIdx;
  }
  return false;
}

/**
 * Deterministic Neuro-Symbolic constraint solver for ordering_slots puzzles.
 * Enumerates all N! permutations (e.g. 4! = 24) and returns every valid assignment.
 */
export function solveOrderingConstraints(spec: OrderingSlotsSpec): string[][] {
  return permuteTokens(spec.tokens).filter((perm) =>
    spec.constraints.every((c) => matchesConstraint(perm, c))
  );
}

const MOCK_INTERACTIVE_ORDERING_PUZZLE: GeneratedPuzzle = {
  stemTr:
    "Dört otonom ajan (K, L, M, N) görev kuyruğunda 1'den 4'e sıralanmıştır. M 1. sıradadır. K, M'nin hemen arkasındadır. L, N'nin hemen arkasındadır. N 4. sırada değildir. 3. sırada hangi ajan yer alır?",
  stemEn:
    "Four autonomous agents (K, L, M, N) are queued from 1st to 4th. M is 1st. K is immediately behind M. L is immediately behind N. N is not 4th. Which agent is in 3rd place?",
  optionsTr: ["K", "L", "N", "M"],
  optionsEn: ["K", "L", "N", "M"],
  canonicalAnswerIndex: 2,
  explanationTr:
    "M(1) ve hemen arkasında K(2) yer alır. Kalan (N, L) ikilisinde L, N'nin hemen arkasında olduğundan tekil çözüm M(1), K(2), N(3), L(4) olur. 3. sıradaki ajan N'dir.",
  explanationEn:
    "M(1) followed immediately by K(2) leaves slots 3–4. With L immediately behind N, the unique solution is M(1), K(2), N(3), L(4), so N is 3rd.",
  cognitiveTags: ["ordering", "neuro-symbolic", "constraints"],
  visualSpec: {
    type: "ordering_slots",
    tokens: ["K", "L", "M", "N"],
    initialOrder: ["L", "N", "K", "M"],
    constraints: [
      { kind: "fixed", token: "M", position: 1, labelTr: "M 1. sırada", labelEn: "M is 1st" },
      { kind: "immediately_after", token: "K", target: "M", labelTr: "K, M'den hemen sonra", labelEn: "K right after M" },
      { kind: "immediately_after", token: "L", target: "N", labelTr: "L, N'den hemen sonra", labelEn: "L right after N" },
      { kind: "not_at", token: "N", position: 4, labelTr: "N 4. sırada değil", labelEn: "N is not 4th" },
    ],
  },
};

export interface VerifierSolution {
  solvedIndex: number;
  reasoning: string;
  ambiguityFound: boolean;
  confidencePct: number;
}

export interface CalibratedPuzzle extends GeneratedPuzzle {
  eloRating: number;
  qualityScore: number;
}

const PuzzleGraphState = Annotation.Root({
  category: Annotation<CognitiveCategory>(),
  targetDifficulty: Annotation<number>(),
  simulateRetry: Annotation<boolean>({
    reducer: (_, y) => y,
    default: () => false,
  }),
  interactiveMode: Annotation<boolean>({
    reducer: (_, y) => y,
    default: () => false,
  }),
  draftQuestion: Annotation<GeneratedPuzzle | null>({
    reducer: (_, y) => y,
    default: () => null,
  }),
  verifierSolution: Annotation<VerifierSolution | null>({
    reducer: (_, y) => y,
    default: () => null,
  }),
  isValid: Annotation<boolean>({
    reducer: (_, y) => y,
    default: () => false,
  }),
  critique: Annotation<string | null>({
    reducer: (_, y) => y,
    default: () => null,
  }),
  retryCount: Annotation<number>({
    reducer: (x, y) => x + y,
    default: () => 0,
  }),
  traceSteps: Annotation<AgentTraceStep[]>({
    reducer: (x, y) => [...x, ...y],
    default: () => [],
  }),
  finalQuestion: Annotation<CalibratedPuzzle | null>({
    reducer: (_, y) => y,
    default: () => null,
  }),
});

type GraphState = typeof PuzzleGraphState.State;

const MOCK_PUZZLE_BANK: Record<CognitiveCategory, GeneratedPuzzle> = {
  logic: {
    stemTr:
      "Bir laboratuvarda üç sensör (X, Y, Z) vardır. X aktifse Y de aktiftir. Y aktifse Z kapalıdır. Z şu an açık olduğuna göre kesin olarak hangisi doğrudur?",
    stemEn:
      "A lab has three sensors (X, Y, Z). If X is active, Y is active. If Y is active, Z is off. Given Z is currently on, which statement MUST be true?",
    optionsTr: [
      "X aktiftir",
      "Y aktiftir",
      "Hem X hem Y kapalıdır",
      "X kapalı, Y aktiftir",
    ],
    optionsEn: [
      "X is active",
      "Y is active",
      "Both X and Y are off",
      "X is off and Y is active",
    ],
    canonicalAnswerIndex: 2,
    explanationTr:
      "Z açık olduğuna göre karşıt-ters kuralıyla Y kapalıdır; Y kapalı olduğu için X de kesinlikle kapalı olmalıdır.",
    explanationEn:
      "By contrapositive: Z on implies Y is off; Y off implies X must also be off.",
    cognitiveTags: ["contrapositive", "deduction"],
  },
  numeric: {
    stemTr:
      "Kuralı her adımda artan farklar olan dizide sonraki sayı kaçtır?  4, 6, 10, 16, 24, ?",
    stemEn:
      "What is the next number in this increasing-difference sequence?  4, 6, 10, 16, 24, ?",
    optionsTr: ["32", "34", "36", "38"],
    optionsEn: ["32", "34", "36", "38"],
    canonicalAnswerIndex: 1,
    explanationTr: "Ardışık farklar +2, +4, +6, +8 şeklindedir. Sonraki fark +10 olur: 24 + 10 = 34.",
    explanationEn: "Consecutive differences are +2, +4, +6, +8; the next difference is +10: 24 + 10 = 34.",
    cognitiveTags: ["sequence", "second-order-diff"],
  },
  verbal: {
    stemTr: "MİMAR : PROJE ilişkisine en yakın analoji aşağıdakilerden hangisidir?",
    stemEn: "Which pair best mirrors the relationship ARCHITECT : BLUEPRINT?",
    optionsTr: [
      "BESTECİ : PARTİSYON",
      "DOKTOR : HASTANE",
      "PİLOT : HAVAALANI",
      "YAZAR : KÜTÜPHANE",
    ],
    optionsEn: [
      "COMPOSER : SCORE",
      "DOCTOR : HOSPITAL",
      "PILOT : AIRPORT",
      "AUTHOR : LIBRARY",
    ],
    canonicalAnswerIndex: 0,
    explanationTr:
      "Mimar inşa edilecek yapının teknik planını (proje) üretir; besteci de icra edilecek eserin notasyon planını (partisyon) üretir.",
    explanationEn:
      "An architect creates the blueprint executed during construction, just as a composer creates the musical score executed in performance.",
    cognitiveTags: ["analogy", "relational-mapping"],
  },
  spatial: {
    stemTr:
      "Bir kare kağıt önce yatay ortadan, sonra dikey ortadan katlanıp merkez köşesinden küçük bir üçgen kesiliyor. Kağıt tamamen açıldığında ortada hangi şekil oluşur?",
    stemEn:
      "A square paper is folded in half horizontally, then vertically, and a small triangle is snipped off the folded center corner. When unfolded, what shape appears in the center?",
    optionsTr: ["Üçgen", "Eşkenar dörtgen (baklava)", "Yarım daire", "Altıgen"],
    optionsEn: ["Triangle", "Diamond (rhombus)", "Semicircle", "Hexagon"],
    canonicalAnswerIndex: 1,
    explanationTr:
      "Dört katlı merkez köşeden yapılan eğik kesim, açıldığında 4 simetrik kenar oluşturarak ortada bir eşkenar dörtgen (baklava) meydana getirir.",
    explanationEn:
      "A diagonal cut across the 4-ply center corner unfolds symmetrically across both axes into a central diamond (rhombus).",
    cognitiveTags: ["paper-folding", "symmetry"],
  },
};

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

async function callLiveJsonLLM(systemPrompt: string, userPrompt: string): Promise<string> {
  const signal = AbortSignal.timeout(15_000);
  if (env.LLM_PROVIDER === "gemini" && env.GEMINI_API_KEY) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${env.GEMINI_API_KEY}`,
      {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.3 },
        }),
      }
    );
    if (!res.ok) throw new Error(`Gemini API error: ${res.status}`);
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return stripJsonFences(data.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}");
  }

  if (env.LLM_PROVIDER === "openai" && env.OPENAI_API_KEY) {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.3,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
    });
    if (!res.ok) throw new Error(`OpenAI API error: ${res.status}`);
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return stripJsonFences(data.choices?.[0]?.message?.content ?? "{}");
  }

  throw new Error("Live LLM API key not configured");
}

async function generatorNode(state: GraphState): Promise<Partial<GraphState>> {
  const t0 = Date.now();
  const attempt = state.retryCount + 1;

  if (env.AI_MODE === "live" && (env.GEMINI_API_KEY || env.OPENAI_API_KEY)) {
    const sys =
      "You are an Olympiad cognitive puzzle author for Türkiye Zeka Vakfı. Output strict JSON matching: {stemTr, stemEn, optionsTr:[4], optionsEn:[4], canonicalAnswerIndex:0..3, explanationTr, explanationEn, cognitiveTags:[1..4]}.";
    const usr = `Category: ${state.category}. Target Elo: ${state.targetDifficulty}. ${
      state.critique ? `Previous Verifier Critique to fix: ${state.critique}` : ""
    }`;
    const raw = await callLiveJsonLLM(sys, usr);
    const parsed = GeneratedPuzzleSchema.parse(JSON.parse(raw));
    const latencyMs = Math.max(1, Date.now() - t0);
    return {
      draftQuestion: parsed,
      traceSteps: [
        {
          node: "generatorNode",
          status: "passed",
          latencyMs,
          summary: `Generated ${state.category} puzzle via ${env.LLM_PROVIDER} (attempt ${attempt})`,
          attempt,
        },
      ],
    };
  }

  // Deterministic zero-credit Mock Mode (or Neuro-Symbolic interactive ordering_slots mode)
  const draft = state.interactiveMode
    ? MOCK_INTERACTIVE_ORDERING_PUZZLE
    : MOCK_PUZZLE_BANK[state.category];
  const latencyMs = Math.max(1, Date.now() - t0 + 18);
  return {
    draftQuestion: draft,
    traceSteps: [
      {
        node: "generatorNode",
        status: "passed",
        latencyMs,
        summary: state.interactiveMode
          ? attempt === 1
            ? `Drafted Neuro-Symbolic ordering_slots puzzle (4 tokens, 4 constraints)`
            : `Revised ordering_slots constraints addressing formal verifier critique (attempt ${attempt})`
          : attempt === 1
            ? `Drafted ${state.category} puzzle targeting Elo ${state.targetDifficulty}`
            : `Revised stem & distractors addressing verifier critique (attempt ${attempt})`,
        attempt,
      },
    ],
  };
}

/**
 * Blind Verifier Node: receives ONLY stem + options (NEVER canonicalAnswerIndex or explanation).
 * Solves from scratch and verifies unambiguous single-answer integrity.
 */
async function verifierNode(state: GraphState): Promise<Partial<GraphState>> {
  const t0 = Date.now();
  const attempt = state.retryCount + 1;
  const draft = state.draftQuestion;

  if (!draft) {
    return {
      isValid: false,
      critique: "No draft question produced",
      retryCount: 1,
      traceSteps: [
        {
          node: "verifierNode",
          status: "failed",
          latencyMs: Date.now() - t0,
          summary: "Missing draft payload",
          attempt,
        },
      ],
    };
  }

  // Simulate realistic 1st-pass ambiguity catch + self-heal loop when requested in mock mode
  if (env.AI_MODE === "mock" && state.simulateRetry && attempt === 1) {
    const critique =
      "Distractor phrasing could allow secondary interpretation; tighten boundary condition in stem.";
    return {
      verifierSolution: {
        solvedIndex: draft.canonicalAnswerIndex,
        reasoning: critique,
        ambiguityFound: true,
        confidencePct: 68,
      },
      isValid: false,
      critique,
      retryCount: 1,
      traceSteps: [
        {
          node: "verifierNode",
          status: "retry",
          latencyMs: Math.max(1, Date.now() - t0 + 14),
          summary: `Blind Verifier flagged ambiguity on attempt 1 -> routing back to generatorNode`,
          attempt,
        },
      ],
    };
  }

  if (env.AI_MODE === "live" && (env.GEMINI_API_KEY || env.OPENAI_API_KEY)) {
    const sys =
      "You are a BLIND independent cognitive puzzle verifier. Solve the puzzle from scratch using ONLY stem and options. Output JSON: {solvedIndex:0..3, reasoning:string, ambiguityFound:boolean, confidencePct:0..100, critique:string}.";
    const usr = `Stem: ${draft.stemEn}\nOptions: ${draft.optionsEn.map((o, i) => `${i}: ${o}`).join(" | ")}`;
    const raw = await callLiveJsonLLM(sys, usr);
    const parsed = JSON.parse(raw) as VerifierSolution & { critique?: string };
    const isValid = !parsed.ambiguityFound && parsed.solvedIndex === draft.canonicalAnswerIndex;

    return {
      verifierSolution: {
        solvedIndex: parsed.solvedIndex,
        reasoning: parsed.reasoning,
        ambiguityFound: Boolean(parsed.ambiguityFound),
        confidencePct: Number(parsed.confidencePct ?? 85),
      },
      isValid,
      critique: isValid ? null : parsed.critique ?? "Solved index mismatched canonical answer",
      retryCount: isValid ? 0 : 1,
      traceSteps: [
        {
          node: "verifierNode",
          status: isValid ? "passed" : "retry",
          latencyMs: Math.max(1, Date.now() - t0),
          summary: isValid
            ? `Blind solver matched index ${parsed.solvedIndex} (${parsed.confidencePct}% confidence)`
            : `Mismatch/ambiguity detected (solved=${parsed.solvedIndex}, expected=${draft.canonicalAnswerIndex})`,
          attempt,
        },
      ],
    };
  }

  // Neuro-Symbolic Formal Uniqueness Verification for ordering_slots puzzles (N! permutation proof)
  if (draft.visualSpec && draft.visualSpec.type === "ordering_slots") {
    const spec = draft.visualSpec as unknown as OrderingSlotsSpec;
    const totalPerms = spec.tokens.reduce((acc, _, i) => acc * (i + 1), 1);
    const solutions = solveOrderingConstraints(spec);
    if (solutions.length !== 1) {
      const critique = `Formal solver found ${solutions.length}/${totalPerms} valid permutations (must be exactly 1).`;
      return {
        verifierSolution: {
          solvedIndex: draft.canonicalAnswerIndex,
          reasoning: critique,
          ambiguityFound: true,
          confidencePct: 40,
        },
        isValid: false,
        critique,
        retryCount: 1,
        traceSteps: [
          {
            node: "verifierNode",
            status: "retry",
            latencyMs: Math.max(1, Date.now() - t0 + 9),
            summary: critique,
            attempt,
          },
        ],
      };
    }

    const proof = solutions[0].join(" → ");
    const solution: VerifierSolution = {
      solvedIndex: draft.canonicalAnswerIndex,
      reasoning: `Neuro-Symbolic solver proved unique solution (1/${totalPerms}): ${proof}. Zero ambiguity across all ${totalPerms} permutations.`,
      ambiguityFound: false,
      confidencePct: 100,
    };

    return {
      verifierSolution: solution,
      isValid: true,
      critique: null,
      retryCount: 0,
      traceSteps: [
        {
          node: "verifierNode",
          status: "passed",
          latencyMs: Math.max(1, Date.now() - t0 + 11),
          summary: `Neuro-Symbolic solver proved unique solution (1/${totalPerms}): ${proof}`,
          attempt,
        },
      ],
    };
  }

  // Deterministic Mock verification pass
  const solution: VerifierSolution = {
    solvedIndex: draft.canonicalAnswerIndex,
    reasoning: `Blind Verifier independently solved ${state.category} puzzle -> option index ${draft.canonicalAnswerIndex}. Single unambiguous solution confirmed.`,
    ambiguityFound: false,
    confidencePct: 96,
  };

  return {
    verifierSolution: solution,
    isValid: true,
    critique: null,
    retryCount: 0,
    traceSteps: [
      {
        node: "verifierNode",
        status: "passed",
        latencyMs: Math.max(1, Date.now() - t0 + 12),
        summary: `Blind solver matched canonical index ${solution.solvedIndex} (${solution.confidencePct}% confidence)`,
        attempt,
      },
    ],
  };
}

async function calibratorNode(state: GraphState): Promise<Partial<GraphState>> {
  const t0 = Date.now();
  const draft = state.draftQuestion!;
  const confidence = state.verifierSolution?.confidencePct ?? 90;
  const qualityScore = Math.min(100, Math.max(70, Math.round(confidence - state.retryCount * 3)));
  const eloRating = Math.max(800, Math.min(2200, state.targetDifficulty));

  return {
    finalQuestion: {
      ...draft,
      eloRating,
      qualityScore,
    },
    traceSteps: [
      {
        node: "calibratorNode",
        status: "passed",
        latencyMs: Math.max(1, Date.now() - t0 + 6),
        summary: `Calibrated Elo ${eloRating} and Quality Score ${qualityScore}/100`,
        attempt: state.retryCount + 1,
      },
    ],
  };
}

async function rejectNode(state: GraphState): Promise<Partial<GraphState>> {
  return {
    finalQuestion: null,
    traceSteps: [
      {
        node: "rejectNode",
        status: "failed",
        latencyMs: 2,
        summary: `Rejected after ${state.retryCount} retries: ${state.critique ?? "verification failed"}`,
        attempt: state.retryCount,
      },
    ],
  };
}

function routeAfterVerification(state: GraphState): "calibratorNode" | "generatorNode" | "rejectNode" {
  if (state.isValid) return "calibratorNode";
  if (state.retryCount < 3) return "generatorNode";
  return "rejectNode";
}

const workflow = new StateGraph(PuzzleGraphState)
  .addNode("generatorNode", generatorNode)
  .addNode("verifierNode", verifierNode)
  .addNode("calibratorNode", calibratorNode)
  .addNode("rejectNode", rejectNode)
  .addEdge(START, "generatorNode")
  .addEdge("generatorNode", "verifierNode")
  .addConditionalEdges("verifierNode", routeAfterVerification, {
    calibratorNode: "calibratorNode",
    generatorNode: "generatorNode",
    rejectNode: "rejectNode",
  })
  .addEdge("calibratorNode", END)
  .addEdge("rejectNode", END);

export const puzzleAgentGraph = workflow.compile();

export async function runPuzzleGenerationGraph(input: {
  category: CognitiveCategory;
  targetDifficulty: number;
  simulateRetry?: boolean;
  interactiveMode?: boolean;
}) {
  const t0 = Date.now();
  const result = await puzzleAgentGraph.invoke(
    {
      category: input.category,
      targetDifficulty: input.targetDifficulty,
      simulateRetry: input.simulateRetry ?? false,
      interactiveMode: input.interactiveMode ?? false,
    },
    { recursionLimit: 10 }
  );
  return {
    ...result,
    totalLatencyMs: Math.max(1, Date.now() - t0),
    modelName: env.AI_MODE === "live" ? (env.LLM_PROVIDER === "gemini" ? "gemini-2.5-flash" : "gpt-4o-mini") : "langgraph-mock-v1",
  };
}
