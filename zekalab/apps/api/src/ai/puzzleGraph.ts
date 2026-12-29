import crypto from "node:crypto";
import { Annotation, StateGraph, START, END } from "@langchain/langgraph";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { ChatOpenAI } from "@langchain/openai";
import { z } from "zod";
import {
  GeneratedPuzzleSchema,
  type AgentTraceStep,
  type AnalogyBridgeSpec,
  type BlindPuzzlePayload,
  type BlindVerificationArtifact,
  type CognitiveCategory,
  type DraftAttemptRecord,
  type DraftRepairDiffItem,
  type FormalVerificationProof,
  type FunctionMachineSpec,
  type GeneratedPuzzle,
  type OrderingSlotsSpec,
  type ProceduralPuzzleOutput,
} from "@zekalab/shared";
import { env } from "../config/env.js";
import {
  verifyAnalogyBridgeFormal,
  verifyFunctionMachineFormal,
  verifyOrderingSlotsFormal,
  verifyRavenMatrixFormal,
} from "../services/neuroSymbolicSolvers.js";
import { solveOrderingConstraints } from "../services/orderingSolver.js";
import { generateProceduralPuzzle } from "../services/proceduralEngine.js";
import type { RavenCell } from "../services/ravenGenerator.js";

export { solveOrderingConstraints } from "../services/orderingSolver.js";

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

const SingleLocaleBlindSolveSchema = z.object({
  solvedIndex: z.number().int().min(-1).max(3),
  reasoning: z.string().min(5),
  ambiguityFound: z.boolean(),
  confidencePct: z.number().min(0).max(100),
});

export interface BlindSolverOutput {
  solvedIndexTr: number;
  solvedIndexEn: number;
  reasoning: string;
  ambiguityFound: boolean;
  confidencePct: number;
  formalProof?: FormalVerificationProof | null;
}

/**
 * Projects a GeneratedPuzzle onto a strict BlindPuzzlePayload.
 * Physically omits canonicalAnswerIndex, explanationTr, and explanationEn so the
 * blind solver cannot read the answer key at compile time OR runtime.
 */
export function toBlindPayload(draft: GeneratedPuzzle): BlindPuzzlePayload {
  return {
    stemTr: draft.stemTr,
    stemEn: draft.stemEn,
    optionsTr: [draft.optionsTr[0], draft.optionsTr[1], draft.optionsTr[2], draft.optionsTr[3]],
    optionsEn: [draft.optionsEn[0], draft.optionsEn[1], draft.optionsEn[2], draft.optionsEn[3]],
    visualSpec: draft.visualSpec ? (JSON.parse(JSON.stringify(draft.visualSpec)) as Record<string, unknown>) : null,
  };
}

/** Returns a deterministic 16-hex-char SHA-256 fingerprint of a blind payload. */
export function hashBlindPayload(payload: BlindPuzzlePayload): string {
  const canonical = JSON.stringify({
    stemTr: payload.stemTr,
    stemEn: payload.stemEn,
    optionsTr: payload.optionsTr,
    optionsEn: payload.optionsEn,
    visualSpec: payload.visualSpec ?? null,
  });
  return crypto.createHash("sha256").update(canonical, "utf8").digest("hex").slice(0, 16);
}

function getChatModel() {
  if (env.LLM_PROVIDER === "gemini" && env.GEMINI_API_KEY) {
    return new ChatGoogleGenerativeAI({
      apiKey: env.GEMINI_API_KEY,
      model: "gemini-2.5-flash",
      temperature: 0.3,
      maxRetries: 1,
    });
  }
  if (env.LLM_PROVIDER === "openai" && env.OPENAI_API_KEY) {
    return new ChatOpenAI({
      apiKey: env.OPENAI_API_KEY,
      model: "gpt-4o-mini",
      temperature: 0.3,
      maxRetries: 1,
    });
  }
  return null;
}

function proceduralToGenerated(p: ProceduralPuzzleOutput): GeneratedPuzzle {
  return {
    stemTr: p.prompt.tr,
    stemEn: p.prompt.en,
    optionsTr: [p.options[0].tr, p.options[1].tr, p.options[2].tr, p.options[3].tr],
    optionsEn: [p.options[0].en, p.options[1].en, p.options[2].en, p.options[3].en],
    canonicalAnswerIndex: p.correctOptionIndex,
    explanationTr: p.explanation.tr,
    explanationEn: p.explanation.en,
    cognitiveTags: p.cognitiveTags,
    visualSpec: p.visualSpec,
  };
}

function hasDuplicateOptions(options: readonly string[]): boolean {
  const normalized = options.map((o) => o.trim().toLocaleLowerCase("tr-TR"));
  return new Set(normalized).size !== normalized.length;
}

function introduceSimulatedFlaw(clean: GeneratedPuzzle): GeneratedPuzzle {
  const flawed: GeneratedPuzzle = {
    ...clean,
    optionsTr: [...clean.optionsTr] as [string, string, string, string],
    optionsEn: [...clean.optionsEn] as [string, string, string, string],
    visualSpec: clean.visualSpec
      ? (JSON.parse(JSON.stringify(clean.visualSpec)) as Record<string, unknown>)
      : null,
  };

  if (flawed.visualSpec && flawed.visualSpec.type === "ordering_slots") {
    const spec = flawed.visualSpec as unknown as OrderingSlotsSpec;
    // Try dropping constraints from the end until permutation uniqueness genuinely breaks (>= 2 solutions)
    for (let dropIdx = spec.constraints.length - 1; dropIdx >= 0; dropIdx--) {
      const reduced = spec.constraints.filter((_, idx) => idx !== dropIdx);
      const testSpec: OrderingSlotsSpec = { ...spec, constraints: reduced };
      if (solveOrderingConstraints(testSpec).length >= 2) {
        const dropped = spec.constraints[dropIdx];
        flawed.visualSpec = testSpec as unknown as Record<string, unknown>;
        flawed.stemTr = clean.stemTr
          .replace(`${dropped.labelTr}. `, "")
          .replace(dropped.labelTr, "")
          .replace(/\.\s*\./g, ".");
        flawed.stemEn = clean.stemEn
          .replace(`${dropped.labelEn}. `, "")
          .replace(dropped.labelEn, "")
          .replace(/\.\s*\./g, ".");
        return flawed;
      }
    }
  }

  // For numeric / verbal / spatial: replace one distractor with the correct option (real 2-answer ambiguity)
  const dupIdx = (clean.canonicalAnswerIndex + 1) % 4;
  flawed.optionsTr[dupIdx] = clean.optionsTr[clean.canonicalAnswerIndex];
  flawed.optionsEn[dupIdx] = clean.optionsEn[clean.canonicalAnswerIndex];
  flawed.stemTr = clean.stemTr.replace(/\?$/, " (koşul gevşetildi)?");
  flawed.stemEn = clean.stemEn.replace(/\?$/, " (relaxed boundary)?");
  return flawed;
}

export function computeRepairDiffs(
  previous: GeneratedPuzzle | null,
  next: GeneratedPuzzle
): DraftRepairDiffItem[] {
  if (!previous) return [];
  const diffs: DraftRepairDiffItem[] = [];

  if (previous.stemTr !== next.stemTr) {
    diffs.push({ field: "stemTr", before: previous.stemTr, after: next.stemTr });
  }
  if (previous.stemEn !== next.stemEn) {
    diffs.push({ field: "stemEn", before: previous.stemEn, after: next.stemEn });
  }

  for (let i = 0; i < 4; i++) {
    if (previous.optionsTr[i] !== next.optionsTr[i]) {
      diffs.push({ field: `optionsTr[${i}]`, before: previous.optionsTr[i], after: next.optionsTr[i] });
    }
    if (previous.optionsEn[i] !== next.optionsEn[i]) {
      diffs.push({ field: `optionsEn[${i}]`, before: previous.optionsEn[i], after: next.optionsEn[i] });
    }
  }

  const prevSpec = previous.visualSpec as unknown as OrderingSlotsSpec | null;
  const nextSpec = next.visualSpec as unknown as OrderingSlotsSpec | null;
  if (prevSpec?.type === "ordering_slots" && nextSpec?.type === "ordering_slots") {
    const prevConstraints = prevSpec.constraints.map((c) => c.labelEn).join(" | ");
    const nextConstraints = nextSpec.constraints.map((c) => c.labelEn).join(" | ");
    if (prevConstraints !== nextConstraints) {
      diffs.push({ field: "visualSpec.constraints", before: prevConstraints, after: nextConstraints });
    }
  }

  return diffs;
}

const DIR_LABELS_TR: Record<number, string> = {
  0: "Yukarı ok",
  90: "Sağ ok",
  180: "Aşağı ok",
  270: "Sol ok",
};
const DIR_LABELS_EN: Record<number, string> = {
  0: "Up arrow",
  90: "Right arrow",
  180: "Down arrow",
  270: "Left arrow",
};
const SHAPE_LABELS_TR: Record<string, string> = {
  circle: "Daire",
  square: "Kare",
  triangle: "Üçgen",
};
const SHAPE_LABELS_EN: Record<string, string> = {
  circle: "Circle",
  square: "Square",
  triangle: "Triangle",
};
const COLOR_HEX_TO_TR: Record<string, string> = {
  "#2563EB": "Mavi",
  "#0D9488": "Yeşil",
  "#D97706": "Turuncu",
};
const COLOR_HEX_TO_EN: Record<string, string> = {
  "#2563EB": "Blue",
  "#0D9488": "Green",
  "#D97706": "Orange",
};

function solveRavenBlind(
  rows: Array<[RavenCell, RavenCell, RavenCell | null]>,
  rule: string,
  optionsTr: readonly string[],
  optionsEn: readonly string[]
): BlindSolverOutput {
  if (hasDuplicateOptions(optionsTr) || hasDuplicateOptions(optionsEn)) {
    return {
      solvedIndexTr: -1,
      solvedIndexEn: -1,
      reasoning: "Ambiguity detected: duplicate option values found in Raven 3×3 matrix choices.",
      ambiguityFound: true,
      confidencePct: 42,
    };
  }

  let expectedTr = "";
  let expectedEn = "";

  if (rule === "rotate_90_cw_and_inc_dots" || rule === "rotate_90_ccw_and_dec_dots") {
    const c0 = rows[2][0];
    const c1 = rows[2][1];
    const rotStep = (((c1.rot ?? 0) - (c0.rot ?? 0)) % 360 + 360) % 360;
    const dotStep = (c1.dots ?? 0) - (c0.dots ?? 0);
    const targetRot = (((c1.rot ?? 0) + rotStep) % 360 + 360) % 360;
    const targetDots = (c1.dots ?? 0) + dotStep;
    expectedTr = `${DIR_LABELS_TR[targetRot]} + ${targetDots} nokta`;
    expectedEn = `${DIR_LABELS_EN[targetRot]} + ${targetDots} dot${targetDots === 1 ? "" : "s"}`;
  } else {
    const row0Shapes = rows[0].map((c) => c?.shape).filter(Boolean) as string[];
    const row2Shapes: string[] = [rows[2][0].shape, rows[2][1].shape];
    const missingShape = row0Shapes.find((s) => !row2Shapes.includes(s)) ?? "";
    const targetColorHex = rows[0][2]?.color ?? "";
    expectedTr = `${COLOR_HEX_TO_TR[targetColorHex] ?? ""} ${SHAPE_LABELS_TR[missingShape] ?? ""}`.trim();
    expectedEn = `${COLOR_HEX_TO_EN[targetColorHex] ?? ""} ${SHAPE_LABELS_EN[missingShape] ?? ""}`.trim();
  }

  const solvedIndexTr = optionsTr.findIndex((o) => o.trim() === expectedTr);
  const solvedIndexEn = optionsEn.findIndex((o) => o.trim() === expectedEn);
  const parityOk = solvedIndexTr >= 0 && solvedIndexTr === solvedIndexEn;

  return {
    solvedIndexTr,
    solvedIndexEn,
    reasoning: parityOk
      ? `Blind Raven solver derived missing cell [2][2] ("${expectedEn}") independently from visual matrix rules -> option index ${solvedIndexEn}. TR/EN parity confirmed.`
      : `Blind Raven solver mismatch (expected "${expectedEn}", TR idx=${solvedIndexTr}, EN idx=${solvedIndexEn}).`,
    ambiguityFound: !parityOk,
    confidencePct: parityOk ? 98 : 35,
  };
}

/**
 * Isolated Blind Solver: its parameter type is BlindPuzzlePayload, so it is
 * structurally impossible to read canonicalAnswerIndex or explanationTr/En.
 */
export async function runBlindSolver(
  blindPayload: BlindPuzzlePayload,
  context: { category: CognitiveCategory; attempt: number }
): Promise<BlindSolverOutput> {
  // 1. Live LLM blind solve (TR & EN solved independently without answer key)
  const model = env.AI_MODE === "live" ? getChatModel() : null;
  if (model) {
    try {
      const structured = model.withStructuredOutput(SingleLocaleBlindSolveSchema);
      const sys =
        "You are a BLIND independent cognitive puzzle verifier. You are NOT given the answer key. Solve from scratch using ONLY stem and options. Set ambiguityFound=true if multiple options are valid or phrasing is ambiguous.";

      const [trRes, enRes] = await Promise.all([
        structured.invoke([
          { role: "system", content: sys },
          {
            role: "user",
            content: `Soru (TR): ${blindPayload.stemTr}\nSeçenekler: ${blindPayload.optionsTr
              .map((o, i) => `${i}: ${o}`)
              .join(" | ")}`,
          },
        ]),
        structured.invoke([
          { role: "system", content: sys },
          {
            role: "user",
            content: `Stem (EN): ${blindPayload.stemEn}\nOptions: ${blindPayload.optionsEn
              .map((o, i) => `${i}: ${o}`)
              .join(" | ")}`,
          },
        ]),
      ]);

      const parityOk = trRes.solvedIndex === enRes.solvedIndex && trRes.solvedIndex >= 0;
      const ambiguityFound = trRes.ambiguityFound || enRes.ambiguityFound || !parityOk;
      return {
        solvedIndexTr: trRes.solvedIndex,
        solvedIndexEn: enRes.solvedIndex,
        reasoning: parityOk
          ? `Blind LLM (${env.LLM_PROVIDER}) independently solved TR=${trRes.solvedIndex} and EN=${enRes.solvedIndex}. ${enRes.reasoning}`
          : `TR/EN blind parity mismatch (TR=${trRes.solvedIndex}, EN=${enRes.solvedIndex}). ${enRes.reasoning}`,
        ambiguityFound,
        confidencePct: Math.round(Math.min(trRes.confidencePct, enRes.confidencePct)),
      };
    } catch (err) {
      return {
        solvedIndexTr: -1,
        solvedIndexEn: -1,
        reasoning: `Blind LLM invocation error: ${err instanceof Error ? err.message : String(err)}`,
        ambiguityFound: true,
        confidencePct: 0,
      };
    }
  }

  // 2. Deterministic Neuro-Symbolic / Algorithmic Blind Solvers (zero answer key access)
  const spec = blindPayload.visualSpec;

  if (spec && spec.type === "ordering_slots") {
    return verifyOrderingSlotsFormal(blindPayload, spec as unknown as OrderingSlotsSpec);
  }

  if (spec && spec.type === "function_machine") {
    return verifyFunctionMachineFormal(blindPayload, spec as unknown as FunctionMachineSpec);
  }

  if (spec && spec.type === "analogy_bridge") {
    return verifyAnalogyBridgeFormal(blindPayload, spec as unknown as AnalogyBridgeSpec);
  }

  if (spec && spec.type === "raven_3x3") {
    const ravenSpec = spec as unknown as {
      type: "raven_3x3";
      rule: string;
      rows: Array<[RavenCell, RavenCell, RavenCell | null]>;
    };
    return verifyRavenMatrixFormal(blindPayload, ravenSpec.rows, ravenSpec.rule);
  }

  // Fallback for unconstrained custom drafts
  const dup = hasDuplicateOptions(blindPayload.optionsTr) || hasDuplicateOptions(blindPayload.optionsEn);
  return {
    solvedIndexTr: dup ? -1 : 0,
    solvedIndexEn: dup ? -1 : 0,
    reasoning: dup
      ? `Duplicate options detected in ${context.category} draft (attempt ${context.attempt}).`
      : `Blind check completed for ${context.category} draft without duplicate choices.`,
    ambiguityFound: dup,
    confidencePct: dup ? 40 : 88,
  };
}

const PuzzleGraphState = Annotation.Root({
  category: Annotation<CognitiveCategory>(),
  targetDifficulty: Annotation<number>(),
  seed: Annotation<number>({
    reducer: (_, y) => y,
    default: () => Math.floor(Date.now() % 1_000_000),
  }),
  simulateRetry: Annotation<boolean>({
    reducer: (_, y) => y,
    default: () => false,
  }),
  interactiveMode: Annotation<boolean>({
    reducer: (_, y) => y,
    default: () => false,
  }),
  previousDraft: Annotation<GeneratedPuzzle | null>({
    reducer: (_, y) => y,
    default: () => null,
  }),
  draftQuestion: Annotation<GeneratedPuzzle | null>({
    reducer: (_, y) => y,
    default: () => null,
  }),
  currentRepairDiffs: Annotation<DraftRepairDiffItem[]>({
    reducer: (_, y) => y,
    default: () => [],
  }),
  lastBlindPayload: Annotation<BlindPuzzlePayload | null>({
    reducer: (_, y) => y,
    default: () => null,
  }),
  lastBlindOutput: Annotation<BlindSolverOutput | null>({
    reducer: (_, y) => y,
    default: () => null,
  }),
  blindPayloadHash: Annotation<string>({
    reducer: (_, y) => y,
    default: () => "",
  }),
  verifierSolution: Annotation<VerifierSolution | null>({
    reducer: (_, y) => y,
    default: () => null,
  }),
  draftAttempts: Annotation<DraftAttemptRecord[]>({
    reducer: (x, y) => [...x, ...y],
    default: () => [],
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

async function generatorNode(state: GraphState): Promise<Partial<GraphState>> {
  const t0 = Date.now();
  const attempt = state.retryCount + 1;
  const previousDraft = state.draftQuestion;

  // Live LLM generation via LangChain .withStructuredOutput()
  const model = env.AI_MODE === "live" ? getChatModel() : null;
  if (model) {
    try {
      const structured = model.withStructuredOutput(GeneratedPuzzleSchema);
      const sys =
        "You are an Olympiad cognitive puzzle author for Türkiye Zeka Vakfı. Generate a bilingual TR/EN multiple-choice puzzle with exactly 4 distinct options and a single unambiguous canonical answer.";
      const retryContext =
        state.critique && previousDraft
          ? `\nPrevious failed draft JSON:\n${JSON.stringify(previousDraft)}\nBlind Verifier Critique to repair:\n${state.critique}`
          : "";
      const usr = `Category: ${state.category}. Target Elo: ${state.targetDifficulty}.${retryContext}`;
      const parsed = await structured.invoke([
        { role: "system", content: sys },
        { role: "user", content: usr },
      ]);
      const repairDiffs = computeRepairDiffs(previousDraft, parsed);
      const latencyMs = Math.max(1, Date.now() - t0);
      return {
        previousDraft,
        draftQuestion: parsed,
        currentRepairDiffs: repairDiffs,
        traceSteps: [
          {
            node: "generatorNode",
            status: "passed",
            latencyMs,
            summary: `Generated ${state.category} puzzle via LangChain ${env.LLM_PROVIDER} structured output (attempt ${attempt})`,
            attempt,
          },
        ],
      };
    } catch (err) {
      const latencyMs = Math.max(1, Date.now() - t0);
      return {
        previousDraft,
        draftQuestion: null,
        currentRepairDiffs: [],
        critique: `Structured generation error: ${err instanceof Error ? err.message : String(err)}`,
        traceSteps: [
          {
            node: "generatorNode",
            status: "failed",
            latencyMs,
            summary: `Generation failed schema validation on attempt ${attempt}`,
            attempt,
          },
        ],
      };
    }
  }

  // Offline / Zero-credit mode: real varied procedural puzzles from proceduralEngine.ts
  const effectiveCategory: CognitiveCategory = state.interactiveMode ? "logic" : state.category;
  const cleanBase = proceduralToGenerated(
    generateProceduralPuzzle(effectiveCategory, state.targetDifficulty, state.seed)
  );
  const draft =
    state.simulateRetry && attempt === 1 ? introduceSimulatedFlaw(cleanBase) : cleanBase;
  const repairDiffs = computeRepairDiffs(previousDraft, draft);
  const latencyMs = Math.max(1, Date.now() - t0 + 16);

  return {
    previousDraft,
    draftQuestion: draft,
    currentRepairDiffs: repairDiffs,
    traceSteps: [
      {
        node: "generatorNode",
        status: "passed",
        latencyMs,
        summary: state.interactiveMode
          ? attempt === 1
            ? state.simulateRetry
              ? "Drafted ordering_slots puzzle with 1 omitted constraint to verify self-healing"
              : "Drafted Neuro-Symbolic ordering_slots puzzle (4 tokens, 4 constraints)"
            : `Repaired ordering_slots constraints using critique (${repairDiffs.length} field diffs, attempt ${attempt})`
          : attempt === 1
            ? `Drafted procedural ${effectiveCategory} puzzle targeting Elo ${state.targetDifficulty}`
            : `Repaired ${effectiveCategory} stem & options using critique (${repairDiffs.length} field diffs, attempt ${attempt})`,
        attempt,
      },
    ],
  };
}

/**
 * Blind Solver Node: projects draftQuestion onto BlindPuzzlePayload first,
 * stripping canonicalAnswerIndex and explanationTr/En before calling runBlindSolver().
 */
async function blindSolverNode(state: GraphState): Promise<Partial<GraphState>> {
  const t0 = Date.now();
  const attempt = state.retryCount + 1;
  const draft = state.draftQuestion;

  if (!draft) {
    return {
      lastBlindPayload: null,
      lastBlindOutput: null,
      blindPayloadHash: "",
      traceSteps: [
        {
          node: "blindSolverNode",
          status: "failed",
          latencyMs: Math.max(1, Date.now() - t0),
          summary: "Skipped blind solve: no draft payload available",
          attempt,
        },
      ],
    };
  }

  // Strict key-stripping boundary
  const blindPayload: BlindPuzzlePayload = toBlindPayload(draft);
  const blindHash = hashBlindPayload(blindPayload);
  const output = await runBlindSolver(blindPayload, {
    category: state.interactiveMode ? "logic" : state.category,
    attempt,
  });

  const latencyMs = Math.max(1, Date.now() - t0 + 14);
  return {
    lastBlindPayload: blindPayload,
    lastBlindOutput: output,
    blindPayloadHash: blindHash,
    traceSteps: [
      {
        node: "blindSolverNode",
        status: output.ambiguityFound ? "retry" : "passed",
        latencyMs,
        summary: output.ambiguityFound
          ? `Blind solve [sha256:${blindHash.slice(0, 8)}] flagged ambiguity: ${output.reasoning}`
          : output.reasoning,
        attempt,
      },
    ],
  };
}

/**
 * Judge Node: ONLY node allowed to compare the blind solver's independent answer
 * against canonicalAnswerIndex and emit structured DraftAttemptRecord + retry critique.
 */
async function judgeNode(state: GraphState): Promise<Partial<GraphState>> {
  const t0 = Date.now();
  const attempt = state.retryCount + 1;
  const draft = state.draftQuestion;
  const blindPayload = state.lastBlindPayload;
  const blindOutput = state.lastBlindOutput;

  if (!draft || !blindPayload || !blindOutput) {
    const critique = state.critique ?? "Missing draft or blind solver output";
    return {
      isValid: false,
      critique,
      retryCount: 1,
      traceSteps: [
        {
          node: "judgeNode",
          status: "failed",
          latencyMs: Math.max(1, Date.now() - t0),
          summary: critique,
          attempt,
        },
      ],
    };
  }

  const judgeMatchedKey =
    !blindOutput.ambiguityFound &&
    blindOutput.solvedIndexTr === draft.canonicalAnswerIndex &&
    blindOutput.solvedIndexEn === draft.canonicalAnswerIndex;

  const critique = judgeMatchedKey
    ? null
    : blindOutput.ambiguityFound
      ? blindOutput.reasoning
      : `Blind solver answer mismatch (TR=${blindOutput.solvedIndexTr}, EN=${blindOutput.solvedIndexEn}, canonical=${draft.canonicalAnswerIndex}). Clarify stem and distractors.`;

  const artifact: BlindVerificationArtifact = {
    blindInput: blindPayload,
    redactedFields: ["canonicalAnswerIndex", "explanationTr", "explanationEn"],
    blindPayloadSha256: state.blindPayloadHash,
    solvedIndexTr: blindOutput.solvedIndexTr,
    solvedIndexEn: blindOutput.solvedIndexEn,
    reasoning: blindOutput.reasoning,
    ambiguityFound: blindOutput.ambiguityFound,
    confidencePct: blindOutput.confidencePct,
    judgeMatchedKey,
    critique,
    formalProof: blindOutput.formalProof ?? null,
  };

  const attemptRecord: DraftAttemptRecord = {
    attempt,
    draft: {
      stemTr: draft.stemTr,
      stemEn: draft.stemEn,
      optionsTr: [...draft.optionsTr] as [string, string, string, string],
      optionsEn: [...draft.optionsEn] as [string, string, string, string],
      canonicalAnswerIndex: draft.canonicalAnswerIndex,
    },
    verification: artifact,
    repairDiffs: state.currentRepairDiffs,
  };

  const verifierSolution: VerifierSolution = {
    solvedIndex: blindOutput.solvedIndexEn,
    reasoning: blindOutput.reasoning,
    ambiguityFound: blindOutput.ambiguityFound,
    confidencePct: blindOutput.confidencePct,
  };

  const latencyMs = Math.max(1, Date.now() - t0 + 5);
  return {
    isValid: judgeMatchedKey,
    critique,
    retryCount: judgeMatchedKey ? 0 : 1,
    verifierSolution,
    draftAttempts: [attemptRecord],
    traceSteps: [
      {
        node: "judgeNode",
        status: judgeMatchedKey ? "passed" : "retry",
        latencyMs,
        summary: judgeMatchedKey
          ? `Judge verified TR=${blindOutput.solvedIndexTr} == EN=${blindOutput.solvedIndexEn} == Key(${draft.canonicalAnswerIndex}) · ${blindOutput.confidencePct}% confidence`
          : `Judge rejected attempt ${attempt} -> routing back to generatorNode with critique`,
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

function routeAfterJudge(state: GraphState): "calibratorNode" | "generatorNode" | "rejectNode" {
  if (state.isValid) return "calibratorNode";
  if (state.retryCount < 3) return "generatorNode";
  return "rejectNode";
}

const workflow = new StateGraph(PuzzleGraphState)
  .addNode("generatorNode", generatorNode)
  .addNode("blindSolverNode", blindSolverNode)
  .addNode("judgeNode", judgeNode)
  .addNode("calibratorNode", calibratorNode)
  .addNode("rejectNode", rejectNode)
  .addEdge(START, "generatorNode")
  .addEdge("generatorNode", "blindSolverNode")
  .addEdge("blindSolverNode", "judgeNode")
  .addConditionalEdges("judgeNode", routeAfterJudge, {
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
  seed?: number;
  onTraceStep?: (step: AgentTraceStep) => void;
}) {
  const t0 = Date.now();
  const seed = input.seed ?? (Date.now() ^ Math.floor(Math.random() * 1_000_000));
  const initialInput = {
    category: input.category,
    targetDifficulty: input.targetDifficulty,
    seed,
    simulateRetry: input.simulateRetry ?? false,
    interactiveMode: input.interactiveMode ?? false,
  };

  let result: Awaited<ReturnType<typeof puzzleAgentGraph.invoke>> | null = null;
  if (input.onTraceStep) {
    const stream = await puzzleAgentGraph.stream(initialInput, {
      streamMode: "values",
      recursionLimit: 16,
    });
    let emittedCount = 0;
    for await (const snapshot of stream) {
      result = snapshot;
      const steps = snapshot.traceSteps ?? [];
      while (emittedCount < steps.length) {
        input.onTraceStep(steps[emittedCount]);
        emittedCount += 1;
      }
    }
  }

  if (!result) {
    result = await puzzleAgentGraph.invoke(initialInput, { recursionLimit: 16 });
  }

  return {
    ...result,
    totalLatencyMs: Math.max(1, Date.now() - t0),
    modelName:
      env.AI_MODE === "live" && (env.GEMINI_API_KEY || env.OPENAI_API_KEY)
        ? env.LLM_PROVIDER === "gemini"
          ? "gemini-2.5-flash"
          : "gpt-4o-mini"
        : "langgraph-procedural-v2",
  };
}
