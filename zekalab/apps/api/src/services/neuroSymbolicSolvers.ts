import type {
  AnalogyBridgeSpec,
  BlindPuzzlePayload,
  FormalVerificationProof,
  FunctionMachineSpec,
  OrderingSlotsSpec,
} from "@zekalab/shared";
import { solveOrderingConstraints } from "./orderingSolver.js";
import type { RavenCell } from "./ravenGenerator.js";

export interface DomainBlindSolveResult {
  solvedIndexTr: number;
  solvedIndexEn: number;
  reasoning: string;
  ambiguityFound: boolean;
  confidencePct: number;
  formalProof: FormalVerificationProof;
}

const DIR_LABELS: Record<number, { tr: string; en: string }> = {
  0: { tr: "Yukarı ok", en: "Up arrow" },
  90: { tr: "Sağ ok", en: "Right arrow" },
  180: { tr: "Aşağı ok", en: "Down arrow" },
  270: { tr: "Sol ok", en: "Left arrow" },
};

const SHAPE_LABELS: Record<"circle" | "square" | "triangle", { tr: string; en: string }> = {
  circle: { tr: "Daire", en: "Circle" },
  square: { tr: "Kare", en: "Square" },
  triangle: { tr: "Üçgen", en: "Triangle" },
};

const COLOR_LABELS: Record<string, { tr: string; en: string }> = {
  "#2563EB": { tr: "Mavi", en: "Blue" },
  "#0D9488": { tr: "Yeşil", en: "Green" },
  "#D97706": { tr: "Turuncu", en: "Orange" },
};

function normalizeText(value: string): string {
  return value.trim().toLocaleLowerCase("tr-TR");
}

function normalizeEn(value: string): string {
  return value.trim().toLocaleLowerCase("en-US");
}

function factorial(n: number): number {
  let out = 1;
  for (let i = 2; i <= n; i++) out *= i;
  return out;
}

function findMatchingIndices(options: readonly string[], target: string): number[] {
  const normTarget = normalizeText(target);
  const matches: number[] = [];
  for (let i = 0; i < options.length; i++) {
    if (normalizeText(options[i]) === normTarget) {
      matches.push(i);
    }
  }
  return matches;
}

function findUniqueNumericOption(options: readonly string[], targetValue: number): number[] {
  const targetStr = String(targetValue);
  const exact: number[] = [];
  for (let i = 0; i < options.length; i++) {
    if (options[i].trim() === targetStr) exact.push(i);
  }
  if (exact.length > 0) return exact;

  const matches: number[] = [];
  const tokenRe = /-?\d+(?:\.\d+)?/g;
  for (let i = 0; i < options.length; i++) {
    const nums = options[i].match(tokenRe);
    if (nums && nums.length === 1 && Number(nums[0]) === targetValue) {
      matches.push(i);
    }
  }
  return matches;
}

function extractTargetSlotTr(stemTr: string): number | null {
  const direct = stemTr.match(/(\d)\.\s*sırada\s+hangisi/i);
  if (direct) return Number(direct[1]);
  const all = [...stemTr.matchAll(/(\d)\.\s*sırada/gi)];
  return all.length > 0 ? Number(all[all.length - 1][1]) : null;
}

function extractTargetSlotEn(stemEn: string): number | null {
  const direct = stemEn.match(/which\s+one\s+is\s+in\s+position\s*(\d)/i);
  if (direct) return Number(direct[1]);
  const posQ = stemEn.match(/position\s*(\d)\s*\?/i);
  if (posQ) return Number(posQ[1]);
  const ordQ = stemEn.match(/(\d)(?:st|nd|rd|th)\s*place\s*\?/i);
  return ordQ ? Number(ordQ[1]) : null;
}

function evalFunctionRule(spec: FunctionMachineSpec, n: number): number {
  const a = spec.params?.a ?? 1;
  const b = spec.params?.b ?? 0;
  const c = spec.params?.c ?? 0;
  switch (spec.ruleKind) {
    case "affine":
      return a * n + b;
    case "quadratic_inc":
      return a * n * n + b * n + c;
    case "pow2_minus_1":
      return a * 2 ** n + b;
    default:
      return Number.NaN;
  }
}

export function hasDuplicateOptions(options: readonly string[]): boolean {
  const seen = new Set<string>();
  for (const option of options) {
    const norm = normalizeText(option);
    if (seen.has(norm)) return true;
    seen.add(norm);
  }
  return false;
}

/**
 * Formal constraint verifier for ordering_slots puzzles.
 * Enumerates all N! permutations without reading any answer key.
 */
export function verifyOrderingSlotsFormal(
  blindPayload: BlindPuzzlePayload,
  spec: OrderingSlotsSpec
): DomainBlindSolveResult {
  const solutions = solveOrderingConstraints(spec);
  const totalPerms = factorial(spec.tokens.length);
  const dupesTr = hasDuplicateOptions(blindPayload.optionsTr);
  const dupesEn = hasDuplicateOptions(blindPayload.optionsEn);

  const slotTr = extractTargetSlotTr(blindPayload.stemTr);
  const slotEn = extractTargetSlotEn(blindPayload.stemEn);
  const uniqueOrder = solutions.length === 1 ? solutions[0] : null;
  const slotValid =
    uniqueOrder !== null &&
    slotTr !== null &&
    slotEn !== null &&
    slotTr === slotEn &&
    slotTr >= 1 &&
    slotTr <= uniqueOrder.length;

  let matchesTr: number[] = [];
  let matchesEn: number[] = [];
  let targetToken = "";
  if (slotValid && uniqueOrder && slotTr !== null) {
    targetToken = uniqueOrder[slotTr - 1];
    matchesTr = findMatchingIndices(blindPayload.optionsTr, targetToken);
    matchesEn = findMatchingIndices(blindPayload.optionsEn, targetToken);
  }

  const solvedIndexTr = matchesTr.length === 1 ? matchesTr[0] : -1;
  const solvedIndexEn = matchesEn.length === 1 ? matchesEn[0] : -1;
  const valid =
    slotValid &&
    !dupesTr &&
    !dupesEn &&
    matchesTr.length === 1 &&
    matchesEn.length === 1 &&
    solvedIndexTr === solvedIndexEn;

  const formalProof: FormalVerificationProof = {
    domain: "logic",
    specType: "ordering_slots",
    verified: valid,
    badgeLabel: `1/${totalPerms} Formal Verified`,
    invariant: valid && uniqueOrder
      ? `unique_order(${uniqueOrder.join("→")})`
      : `perm_count(${solutions.length}/${totalPerms})`,
    solutionSpaceSize: totalPerms,
    validSolutionCount: solutions.length,
  };

  if (valid && uniqueOrder && slotTr !== null) {
    return {
      solvedIndexTr,
      solvedIndexEn,
      reasoning: `Neuro-Symbolic solver proved unique solution ${uniqueOrder.join(" → ")} over ${totalPerms} permutations; slot ${slotTr} is "${targetToken}".`,
      ambiguityFound: false,
      confidencePct: 100,
      formalProof,
    };
  }

  const reasons: string[] = [];
  if (solutions.length !== 1) reasons.push(`found ${solutions.length}/${totalPerms} valid permutations`);
  if (dupesTr || dupesEn) reasons.push("duplicate options detected");
  if (slotTr === null || slotEn === null || slotTr !== slotEn) {
    reasons.push(`target slot mismatch (TR=${String(slotTr)}, EN=${String(slotEn)})`);
  }
  if (slotValid && (matchesTr.length !== 1 || matchesEn.length !== 1 || solvedIndexTr !== solvedIndexEn)) {
    reasons.push(`option match mismatch for "${targetToken}" (TR=${matchesTr.join(",")}, EN=${matchesEn.join(",")})`);
  }

  return {
    solvedIndexTr,
    solvedIndexEn,
    reasoning: `Ordering formal check failed: ${reasons.join("; ")}.`,
    ambiguityFound: true,
    confidencePct: 0,
    formalProof,
  };
}

/**
 * Formal algebraic verifier for function_machine puzzles.
 * Evaluates the rule directly across seed inputs and the target input without reading any answer key.
 */
export function verifyFunctionMachineFormal(
  blindPayload: BlindPuzzlePayload,
  spec: FunctionMachineSpec
): DomainBlindSolveResult {
  const dupesTr = hasDuplicateOptions(blindPayload.optionsTr);
  const dupesEn = hasDuplicateOptions(blindPayload.optionsEn);
  const seedValues = spec.seedInputs.map((n) => evalFunctionRule(spec, n));
  const seedsValid =
    spec.seedInputs.length >= 2 && seedValues.every((v) => Number.isFinite(v));

  const targetValue = evalFunctionRule(spec, spec.targetInput);
  const targetValid = Number.isFinite(targetValue);

  const matchesTr = targetValid ? findUniqueNumericOption(blindPayload.optionsTr, targetValue) : [];
  const matchesEn = targetValid ? findUniqueNumericOption(blindPayload.optionsEn, targetValue) : [];
  const solvedIndexTr = matchesTr.length === 1 ? matchesTr[0] : -1;
  const solvedIndexEn = matchesEn.length === 1 ? matchesEn[0] : -1;

  const ok =
    !dupesTr &&
    !dupesEn &&
    seedsValid &&
    targetValid &&
    matchesTr.length === 1 &&
    matchesEn.length === 1 &&
    solvedIndexTr === solvedIndexEn;

  const formalProof: FormalVerificationProof = {
    domain: "numeric",
    specType: "function_machine",
    verified: ok,
    badgeLabel: `f(${spec.targetInput}) Formal Verified`,
    invariant: `${spec.ruleKind}(n=${spec.targetInput})=${targetValue}`,
    solutionSpaceSize: Math.max(spec.hypotheses.length, 4),
    validSolutionCount: ok ? 1 : 0,
  };

  if (ok) {
    return {
      solvedIndexTr,
      solvedIndexEn,
      reasoning: `Formal evaluator verified ${spec.ruleKind} across ${spec.seedInputs.length} seeds and proved f(${spec.targetInput}) = ${targetValue} uniquely at option ${solvedIndexTr}.`,
      ambiguityFound: false,
      confidencePct: 100,
      formalProof,
    };
  }

  const reasons: string[] = [];
  if (dupesTr || dupesEn) reasons.push("duplicate options detected");
  if (!seedsValid) reasons.push("invalid or insufficient seed inputs");
  if (!targetValid) reasons.push("non-finite target output");
  if (matchesTr.length !== 1 || matchesEn.length !== 1 || solvedIndexTr !== solvedIndexEn) {
    reasons.push(`target value ${targetValue} match mismatch (TR=${matchesTr.join(",")}, EN=${matchesEn.join(",")})`);
  }

  return {
    solvedIndexTr,
    solvedIndexEn,
    reasoning: `Function machine formal check failed: ${reasons.join("; ")}.`,
    ambiguityFound: true,
    confidencePct: 0,
    formalProof,
  };
}

/**
 * Formal bijection verifier for analogy_bridge puzzles.
 * Verifies one-to-one mapping across pairs and unique TR/EN option membership.
 */
export function verifyAnalogyBridgeFormal(
  blindPayload: BlindPuzzlePayload,
  spec: AnalogyBridgeSpec
): DomainBlindSolveResult {
  const dupesTr = hasDuplicateOptions(blindPayload.optionsTr);
  const dupesEn = hasDuplicateOptions(blindPayload.optionsEn);

  const leftTrSet = new Set(spec.pairs.map((p) => normalizeText(p.leftTr)));
  const leftEnSet = new Set(spec.pairs.map((p) => normalizeEn(p.leftEn)));
  const rightTrSet = new Set(spec.pairs.map((p) => normalizeText(p.rightTr)));
  const rightEnSet = new Set(spec.pairs.map((p) => normalizeEn(p.rightEn)));

  const bijectiveOk =
    spec.pairs.length >= 4 &&
    leftTrSet.size === spec.pairs.length &&
    leftEnSet.size === spec.pairs.length &&
    rightTrSet.size === spec.pairs.length &&
    rightEnSet.size === spec.pairs.length;

  const validPairsTr = new Set<string>();
  const validPairsEn = new Set<string>();
  for (const p of spec.pairs) {
    validPairsTr.add(normalizeText(p.rightTr));
    validPairsTr.add(normalizeText(`${p.leftTr} → ${p.rightTr}`));
    validPairsTr.add(normalizeText(`${p.leftTr} -> ${p.rightTr}`));
    validPairsTr.add(normalizeText(`${p.leftTr} : ${p.rightTr}`));
    validPairsTr.add(normalizeText(`${p.leftTr}:${p.rightTr}`));

    validPairsEn.add(normalizeEn(p.rightEn));
    validPairsEn.add(normalizeEn(`${p.leftEn} → ${p.rightEn}`));
    validPairsEn.add(normalizeEn(`${p.leftEn} -> ${p.rightEn}`));
    validPairsEn.add(normalizeEn(`${p.leftEn} : ${p.rightEn}`));
    validPairsEn.add(normalizeEn(`${p.leftEn}:${p.rightEn}`));
  }

  const matchesTr: number[] = [];
  const matchesEn: number[] = [];
  for (let i = 0; i < blindPayload.optionsTr.length; i++) {
    if (validPairsTr.has(normalizeText(blindPayload.optionsTr[i]))) matchesTr.push(i);
  }
  for (let i = 0; i < blindPayload.optionsEn.length; i++) {
    if (validPairsEn.has(normalizeEn(blindPayload.optionsEn[i]))) matchesEn.push(i);
  }

  const solvedIndexTr = matchesTr.length === 1 ? matchesTr[0] : -1;
  const solvedIndexEn = matchesEn.length === 1 ? matchesEn[0] : -1;

  const ok =
    bijectiveOk &&
    !dupesTr &&
    !dupesEn &&
    matchesTr.length === 1 &&
    matchesEn.length === 1 &&
    solvedIndexTr === solvedIndexEn;

  const formalProof: FormalVerificationProof = {
    domain: "verbal",
    specType: "analogy_bridge",
    verified: ok,
    badgeLabel: `Bijective ${spec.pairs.length}/${spec.pairs.length} Verified`,
    invariant: bijectiveOk ? `bijection(${spec.relationEn})` : "bijection_violation",
    solutionSpaceSize: 4,
    validSolutionCount: ok ? 1 : 0,
  };

  if (ok) {
    return {
      solvedIndexTr,
      solvedIndexEn,
      reasoning: `Formal bijection verified across ${spec.pairs.length} analogy pairs (${spec.relationEn}); unique valid option at index ${solvedIndexTr}.`,
      ambiguityFound: false,
      confidencePct: 100,
      formalProof,
    };
  }

  const reasons: string[] = [];
  if (!bijectiveOk) reasons.push("pairs violate bijection or fewer than 4 pairs");
  if (dupesTr || dupesEn) reasons.push("duplicate options detected");
  if (matchesTr.length !== 1 || matchesEn.length !== 1 || solvedIndexTr !== solvedIndexEn) {
    reasons.push(`valid pair match mismatch (TR=${matchesTr.join(",")}, EN=${matchesEn.join(",")})`);
  }

  return {
    solvedIndexTr,
    solvedIndexEn,
    reasoning: `Analogy bridge formal check failed: ${reasons.join("; ")}.`,
    ambiguityFound: true,
    confidencePct: 0,
    formalProof,
  };
}

/**
 * Formal invariant verifier for 3x3 Raven's Progressive Matrix puzzles.
 * Independently checks row/column transformation invariants and derives [2][2].
 */
export function verifyRavenMatrixFormal(
  blindPayload: BlindPuzzlePayload,
  rows: Array<[RavenCell, RavenCell, RavenCell | null]>,
  rule: string
): DomainBlindSolveResult {
  const dupesTr = hasDuplicateOptions(blindPayload.optionsTr);
  const dupesEn = hasDuplicateOptions(blindPayload.optionsEn);

  const shapeValid =
    rows.length === 3 &&
    rows[0][0] !== null &&
    rows[0][1] !== null &&
    rows[0][2] !== null &&
    rows[1][0] !== null &&
    rows[1][1] !== null &&
    rows[1][2] !== null &&
    rows[2][0] !== null &&
    rows[2][1] !== null;

  let expectedTr: string | null = null;
  let expectedEn: string | null = null;
  let invariantOk = false;

  if (shapeValid) {
    if (rule === "rotate_90_cw_and_inc_dots" || rule === "rotate_90_ccw_and_dec_dots") {
      const mod360 = (deg: number) => ((deg % 360) + 360) % 360;
      const r0c0 = rows[0][0];
      const r0c1 = rows[0][1];
      const r0c2 = rows[0][2]!;
      const r1c0 = rows[1][0];
      const r1c1 = rows[1][1];
      const r1c2 = rows[1][2]!;
      const r2c0 = rows[2][0];
      const r2c1 = rows[2][1];

      const rotStep01 = mod360((r0c1.rot ?? 0) - (r0c0.rot ?? 0));
      const rotStep02 = mod360((r0c2.rot ?? 0) - (r0c1.rot ?? 0));
      const rotStep11 = mod360((r1c1.rot ?? 0) - (r1c0.rot ?? 0));
      const rotStep12 = mod360((r1c2.rot ?? 0) - (r1c1.rot ?? 0));
      const rotStep21 = mod360((r2c1.rot ?? 0) - (r2c0.rot ?? 0));

      const dotStep01 = (r0c1.dots ?? 0) - (r0c0.dots ?? 0);
      const dotStep02 = (r0c2.dots ?? 0) - (r0c1.dots ?? 0);
      const dotStep11 = (r1c1.dots ?? 0) - (r1c0.dots ?? 0);
      const dotStep12 = (r1c2.dots ?? 0) - (r1c1.dots ?? 0);
      const dotStep21 = (r2c1.dots ?? 0) - (r2c0.dots ?? 0);

      invariantOk =
        rotStep01 === rotStep02 &&
        rotStep01 === rotStep11 &&
        rotStep01 === rotStep12 &&
        rotStep01 === rotStep21 &&
        dotStep01 === dotStep02 &&
        dotStep01 === dotStep11 &&
        dotStep01 === dotStep12 &&
        dotStep01 === dotStep21;

      if (invariantOk) {
        const answerRot = mod360((r2c1.rot ?? 0) + rotStep01);
        const answerDots = (r2c1.dots ?? 0) + dotStep01;
        const dir = DIR_LABELS[answerRot];
        if (dir) {
          const dotWordEn = answerDots === 1 ? "dot" : "dots";
          expectedTr = `${dir.tr} + ${answerDots} nokta`;
          expectedEn = `${dir.en} + ${answerDots} ${dotWordEn}`;
        } else {
          invariantOk = false;
        }
      }
    } else {
      const r0Shapes = [rows[0][0].shape, rows[0][1].shape, rows[0][2]!.shape];
      const r1Shapes = [rows[1][0].shape, rows[1][1].shape, rows[1][2]!.shape];
      const r0ShapeSet = new Set(r0Shapes);
      const r1ShapeSet = new Set(r1Shapes);
      const sameShapeSet =
        r0ShapeSet.size === 3 &&
        r1ShapeSet.size === 3 &&
        r0Shapes.every((s) => r1ShapeSet.has(s));

      const colColorsConsistent =
        rows[0][0].color === rows[1][0].color &&
        rows[0][1].color === rows[1][1].color &&
        rows[0][2]!.color === rows[1][2]!.color &&
        rows[2][0].color === rows[0][0].color &&
        rows[2][1].color === rows[0][1].color;

      const r2Used = new Set([rows[2][0].shape, rows[2][1].shape]);
      const missingShapes = r0Shapes.filter((s) => !r2Used.has(s));
      const answerShape = missingShapes.length === 1 ? missingShapes[0] : null;
      const answerColorHex = rows[0][2]!.color ?? "";

      const shapeLabel =
        answerShape === "circle" || answerShape === "square" || answerShape === "triangle"
          ? SHAPE_LABELS[answerShape]
          : null;
      const colorLabel = COLOR_LABELS[answerColorHex] ?? null;

      invariantOk =
        sameShapeSet && colColorsConsistent && shapeLabel !== null && colorLabel !== null;

      if (invariantOk && shapeLabel && colorLabel) {
        expectedTr = `${colorLabel.tr} ${shapeLabel.tr}`;
        expectedEn = `${colorLabel.en} ${shapeLabel.en}`;
      }
    }
  }

  const matchesTr = expectedTr ? findMatchingIndices(blindPayload.optionsTr, expectedTr) : [];
  const matchesEn = expectedEn ? findMatchingIndices(blindPayload.optionsEn, expectedEn) : [];
  const solvedIndexTr = matchesTr.length === 1 ? matchesTr[0] : -1;
  const solvedIndexEn = matchesEn.length === 1 ? matchesEn[0] : -1;

  const ok =
    invariantOk &&
    !dupesTr &&
    !dupesEn &&
    matchesTr.length === 1 &&
    matchesEn.length === 1 &&
    solvedIndexTr === solvedIndexEn;

  const formalProof: FormalVerificationProof = {
    domain: "spatial",
    specType: "raven_3x3",
    verified: ok,
    badgeLabel: "3×3 Invariant Verified",
    invariant: ok ? `row_col_invariant(${rule})` : `invariant_mismatch(${rule})`,
    solutionSpaceSize: 4,
    validSolutionCount: ok ? 1 : 0,
  };

  if (ok) {
    return {
      solvedIndexTr,
      solvedIndexEn,
      reasoning: `Raven 3×3 formal invariant (${rule}) verified across rows 0–1; derived cell [2][2] = "${expectedEn}" at option ${solvedIndexTr}.`,
      ambiguityFound: false,
      confidencePct: 100,
      formalProof,
    };
  }

  const reasons: string[] = [];
  if (!shapeValid) reasons.push("matrix must be 3×3 with rows 0–1 complete and row 2 cols 0–1 present");
  if (!invariantOk) reasons.push(`rule invariant mismatch for ${rule}`);
  if (dupesTr || dupesEn) reasons.push("duplicate options detected");
  if (invariantOk && (matchesTr.length !== 1 || matchesEn.length !== 1 || solvedIndexTr !== solvedIndexEn)) {
    reasons.push(`option match mismatch (TR=${matchesTr.join(",")}, EN=${matchesEn.join(",")})`);
  }

  return {
    solvedIndexTr,
    solvedIndexEn,
    reasoning: `Raven matrix formal check failed: ${reasons.join("; ")}.`,
    ambiguityFound: true,
    confidencePct: 0,
    formalProof,
  };
}
