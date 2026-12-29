import type {
  AnalogyBridgePair,
  CognitiveCategory,
  FunctionMachineSpec,
  LocalizedText,
  OrderingConstraint,
  OrderingSlotsSpec,
  ProceduralPuzzleOutput,
} from "@zekalab/shared";
import { solveOrderingConstraints } from "../ai/puzzleGraph.js";
import { generateProceduralRavenPuzzle, type RavenRule } from "./ravenGenerator.js";

/** Deterministic Mulberry32 PRNG */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithRng<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/* -------------------------------------------------------------------------- */
/* 1. LOGIC — Formal 4! = 24 Uniqueness-Verified Constraint Ordering Generator */
/* -------------------------------------------------------------------------- */

const TOKEN_SETS: string[][] = [
  ["A", "B", "C", "D"],
  ["K", "L", "M", "N"],
  ["P", "R", "S", "T"],
  ["W", "X", "Y", "Z"],
];

const CONTEXT_THEMES: Array<{ tr: string; en: string }> = [
  { tr: "Dört otonom ajan", en: "Four autonomous agents" },
  { tr: "Dört finalist", en: "Four finalists" },
  { tr: "Dört veri paketi", en: "Four data packets" },
  { tr: "Dört uydu modülü", en: "Four satellite modules" },
];

function buildLogicPuzzle(targetElo: number, seed: number): ProceduralPuzzleOutput {
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const tokens = TOKEN_SETS[Math.floor(rng() * TOKEN_SETS.length)];
  const theme = CONTEXT_THEMES[Math.floor(rng() * CONTEXT_THEMES.length)];

  // Choose ground-truth unique permutation sol[0..3]
  const sol = shuffleWithRng(tokens, rng);
  let initialOrder = shuffleWithRng(tokens, rng);
  if (initialOrder.join("") === sol.join("")) {
    initialOrder = [sol[3], sol[1], sol[0], sol[2]];
  }

  // Construct minimal, human-friendly constraints verified by solveOrderingConstraints === 1
  const constraints: OrderingConstraint[] = [
    {
      kind: "fixed",
      token: sol[0],
      position: 1,
      labelTr: `${sol[0]} 1. sırada`,
      labelEn: `${sol[0]} is 1st`,
    },
    {
      kind: "immediately_after",
      token: sol[1],
      target: sol[0],
      labelTr: `${sol[1]}, ${sol[0]}'den hemen sonra`,
      labelEn: `${sol[1]} right after ${sol[0]}`,
    },
    {
      kind: "immediately_after",
      token: sol[3],
      target: sol[2],
      labelTr: `${sol[3]}, ${sol[2]}'den hemen sonra`,
      labelEn: `${sol[3]} right after ${sol[2]}`,
    },
    {
      kind: "not_at",
      token: sol[2],
      position: 4,
      labelTr: `${sol[2]} 4. sırada değil`,
      labelEn: `${sol[2]} is not 4th`,
    },
  ];

  // For higher Elo, swap the direct "fixed 1st" clue with an equivalent relational chain that still guarantees 1/24
  if (targetElo >= 1450) {
    const hardConstraints: OrderingConstraint[] = [
      {
        kind: "immediately_after",
        token: sol[1],
        target: sol[0],
        labelTr: `${sol[1]}, ${sol[0]}'den hemen sonra`,
        labelEn: `${sol[1]} right after ${sol[0]}`,
      },
      {
        kind: "immediately_after",
        token: sol[2],
        target: sol[1],
        labelTr: `${sol[2]}, ${sol[1]}'den hemen sonra`,
        labelEn: `${sol[2]} right after ${sol[1]}`,
      },
      {
        kind: "before",
        token: sol[0],
        target: sol[3],
        labelTr: `${sol[0]}, ${sol[3]}'den önce`,
        labelEn: `${sol[0]} before ${sol[3]}`,
      },
    ];
    const hardSpec: OrderingSlotsSpec = {
      type: "ordering_slots",
      tokens,
      initialOrder,
      constraints: hardConstraints,
    };
    const hardSolutions = solveOrderingConstraints(hardSpec);
    if (hardSolutions.length === 1 && hardSolutions[0].join("") === sol.join("")) {
      constraints.splice(0, constraints.length, ...hardConstraints);
    }
  }

  const spec: OrderingSlotsSpec = {
    type: "ordering_slots",
    tokens,
    initialOrder,
    constraints,
  };

  // Formal proof check (guaranteed 1/24 unique solution)
  const verified = solveOrderingConstraints(spec);
  if (verified.length !== 1 || verified[0].join("") !== sol.join("")) {
    throw new Error(`Procedural logic uniqueness check failed (solutions=${verified.length}, seed=${seed})`);
  }

  const targetSlot = 2 + Math.floor(rng() * 3); // ask 2nd, 3rd, or 4th
  const answerToken = sol[targetSlot - 1];
  const optionTokens = shuffleWithRng(tokens, rng);
  const correctOptionIndex = optionTokens.indexOf(answerToken);

  const clueStrTr = constraints.map((c) => c.labelTr).join(". ");
  const clueStrEn = constraints.map((c) => c.labelEn).join(". ");
  const orderSummary = sol.map((t, idx) => `${t}(${idx + 1})`).join(", ");

  return {
    category: "logic",
    difficultyRating: Math.max(1150, Math.min(1650, Math.round(targetElo / 25) * 25)),
    prompt: {
      tr: `${theme.tr} (${tokens.join(", ")}) 1'den 4'e sıralanmıştır. ${clueStrTr}. ${targetSlot}. sırada hangisi yer alır?`,
      en: `${theme.en} (${tokens.join(", ")}) are ordered from 1st to 4th. ${clueStrEn}. Which one is in position ${targetSlot}?`,
    },
    options: [
      { tr: optionTokens[0], en: optionTokens[0] },
      { tr: optionTokens[1], en: optionTokens[1] },
      { tr: optionTokens[2], en: optionTokens[2] },
      { tr: optionTokens[3], en: optionTokens[3] },
    ],
    correctOptionIndex,
    explanation: {
      tr: `Tüm 24 permütasyon tarandığında tekil çözüm ${orderSummary} olur; ${targetSlot}. sırada ${answerToken} vardır.`,
      en: `Checking all 24 permutations proves the unique order is ${orderSummary}; position ${targetSlot} is ${answerToken}.`,
    },
    cognitiveTags: ["ordering", "constraints", "procedural"],
    visualSpec: spec as unknown as Record<string, unknown>,
  };
}

/* -------------------------------------------------------------------------- */
/* 2. NUMERIC — Parametric Function Machine Generator                          */
/* -------------------------------------------------------------------------- */

function buildNumericPuzzle(targetElo: number, seed: number): ProceduralPuzzleOutput {
  const rng = mulberry32(seed ^ 0x517cc1b7);
  const seedInputs = [1, 2, 3, 4, 5];
  const targetInput = 6;

  let ruleKind: FunctionMachineSpec["ruleKind"];
  let params: { a?: number; b?: number; c?: number };
  let evalFn: (n: number) => number;
  let formulaStr: string;
  let labelTr: string;
  let labelEn: string;
  let falseHypotheses: Array<{ formula: string; labelTr: string; labelEn: string }>;

  if (targetElo < 1250) {
    ruleKind = "affine";
    const a = 3 + Math.floor(rng() * 5); // 3..7
    const b = Math.floor(rng() * 11) - 2; // -2..8
    params = { a, b };
    evalFn = (n) => a * n + b;
    formulaStr = b === 0 ? `${a}n` : b > 0 ? `${a}n + ${b}` : `${a}n - ${Math.abs(b)}`;
    labelTr = "Sabit doğrusal artış";
    labelEn = "Constant linear growth";
    falseHypotheses = [
      { formula: `${a + 1}n + ${b + 1}`, labelTr: "Daha dik doğrusal artış", labelEn: "Steeper linear rule" },
      { formula: `n² + ${Math.max(1, a)}`, labelTr: "Karesel büyüme", labelEn: "Quadratic growth" },
    ];
  } else if (targetElo <= 1450) {
    ruleKind = "quadratic_inc";
    const a = 1 + Math.floor(rng() * 2); // 1..2
    const b = 1 + Math.floor(rng() * 4); // 1..4
    const c = Math.floor(rng() * 6); // 0..5
    params = { a, b, c };
    evalFn = (n) => a * n * n + b * n + c;
    const aPart = a === 1 ? "n²" : `${a}n²`;
    const bPart = b === 1 ? "n" : `${b}n`;
    formulaStr = c === 0 ? `${aPart} + ${bPart}` : `${aPart} + ${bPart} + ${c}`;
    labelTr = "Karesel artan fark";
    labelEn = "Quadratic increasing diff";
    falseHypotheses = [
      { formula: `${a + 2}n + ${c + 2}`, labelTr: "Doğrusal artış", labelEn: "Linear growth" },
      { formula: `2^n + ${c + 1}`, labelTr: "Üstel artış", labelEn: "Exponential growth" },
    ];
  } else {
    ruleKind = "pow2_minus_1";
    const a = 1 + Math.floor(rng() * 3); // 1..3
    const b = Math.floor(rng() * 9) - 2; // -2..6
    params = { a, b };
    evalFn = (n) => a * Math.pow(2, n) + b;
    const aPart = a === 1 ? "2^n" : `${a}·2^n`;
    formulaStr = b === 0 ? aPart : b > 0 ? `${aPart} + ${b}` : `${aPart} - ${Math.abs(b)}`;
    labelTr = "Üstel ikiye katlanan fark";
    labelEn = "Exponential doubling diff";
    falseHypotheses = [
      { formula: `${a + 2}n + ${Math.abs(b) + 1}`, labelTr: "Doğrusal artış", labelEn: "Linear growth" },
      { formula: `n² + ${a * 2}`, labelTr: "Karesel büyüme", labelEn: "Quadratic growth" },
    ];
  }

  const seqValues = seedInputs.map((n) => evalFn(n));
  const answerVal = evalFn(targetInput);
  const lastDiff = seqValues[4] - seqValues[3];

  // Generate 3 distinct plausible distractors
  const distractorSet = new Set<number>();
  const candidateOffsets = [
    -Math.max(2, Math.round(lastDiff * 0.5)),
    Math.max(2, Math.round(lastDiff * 0.4)),
    Math.max(1, Math.round(lastDiff * 0.25)),
    -2,
    2,
    4,
    -4,
    6,
  ];
  for (const delta of candidateOffsets) {
    const candidate = answerVal + delta;
    if (candidate > 0 && candidate !== answerVal) {
      distractorSet.add(candidate);
    }
    if (distractorSet.size === 3) break;
  }
  let bump = 1;
  while (distractorSet.size < 3) {
    if (answerVal + bump !== answerVal) distractorSet.add(answerVal + bump);
    bump++;
  }

  const rawOptions = shuffleWithRng([answerVal, ...Array.from(distractorSet)], rng);
  const correctOptionIndex = rawOptions.indexOf(answerVal);

  const hypotheses = shuffleWithRng(
    [
      { id: "h_true", formula: formulaStr, labelTr, labelEn, isCorrect: true },
      {
        id: "h_f1",
        formula: falseHypotheses[0].formula,
        labelTr: falseHypotheses[0].labelTr,
        labelEn: falseHypotheses[0].labelEn,
        isCorrect: false,
      },
      {
        id: "h_f2",
        formula: falseHypotheses[1].formula,
        labelTr: falseHypotheses[1].labelTr,
        labelEn: falseHypotheses[1].labelEn,
        isCorrect: false,
      },
    ],
    rng
  );

  const visualSpec: FunctionMachineSpec = {
    type: "function_machine",
    ruleKind,
    params,
    seedInputs,
    targetInput,
    hypotheses,
  };

  return {
    category: "numeric",
    difficultyRating: Math.max(1120, Math.min(1680, Math.round(targetElo / 25) * 25)),
    prompt: {
      tr: `Fonksiyon makinesi f(n) aşağıdaki diziyi üretiyor. 6. terim (?) kaçtır?  ${seqValues.join(", ")}, ?`,
      en: `Function machine f(n) generates this sequence. What is the 6th term (?)?  ${seqValues.join(", ")}, ?`,
    },
    options: [
      { tr: String(rawOptions[0]), en: String(rawOptions[0]) },
      { tr: String(rawOptions[1]), en: String(rawOptions[1]) },
      { tr: String(rawOptions[2]), en: String(rawOptions[2]) },
      { tr: String(rawOptions[3]), en: String(rawOptions[3]) },
    ],
    correctOptionIndex,
    explanation: {
      tr: `Kural f(n) = ${formulaStr} şeklindedir. n = 6 için f(6) = ${answerVal} bulunur.`,
      en: `The rule is f(n) = ${formulaStr}. Evaluating at n = 6 gives f(6) = ${answerVal}.`,
    },
    cognitiveTags: ["sequence", "function-machine", "procedural"],
    visualSpec: visualSpec as unknown as Record<string, unknown>,
  };
}

/* -------------------------------------------------------------------------- */
/* 3. VERBAL — Parametric Semantic Ontology Analogy Bridge Generator           */
/* -------------------------------------------------------------------------- */

interface RelationFamily {
  id: string;
  relationTr: string;
  relationEn: string;
  pairs: AnalogyBridgePair[];
}

const RELATION_FAMILIES: RelationFamily[] = [
  {
    id: "instrument",
    relationTr: "Ölçüm Aracı → Fiziksel Büyüklük",
    relationEn: "Instrument → Measured Quantity",
    pairs: [
      { id: "i1", leftTr: "Pusula", leftEn: "Compass", rightTr: "Yön", rightEn: "Direction" },
      { id: "i2", leftTr: "Termometre", leftEn: "Thermometer", rightTr: "Sıcaklık", rightEn: "Temperature" },
      { id: "i3", leftTr: "Kronometre", leftEn: "Stopwatch", rightTr: "Süre", rightEn: "Duration" },
      { id: "i4", leftTr: "Barometre", leftEn: "Barometer", rightTr: "Basınç", rightEn: "Pressure" },
      { id: "i5", leftTr: "Terazi", leftEn: "Scale", rightTr: "Kütle", rightEn: "Mass" },
    ],
  },
  {
    id: "creator",
    relationTr: "Yaratıcı → Tasarım Planı",
    relationEn: "Creator → Blueprint",
    pairs: [
      { id: "c1", leftTr: "Mimar", leftEn: "Architect", rightTr: "Proje", rightEn: "Blueprint" },
      { id: "c2", leftTr: "Besteci", leftEn: "Composer", rightTr: "Partisyon", rightEn: "Score" },
      { id: "c3", leftTr: "Senarist", leftEn: "Screenwriter", rightTr: "Senaryo", rightEn: "Script" },
      { id: "c4", leftTr: "Koreograf", leftEn: "Choreographer", rightTr: "Koreografi", rightEn: "Routine" },
      { id: "c5", leftTr: "Haritacı", leftEn: "Cartographer", rightTr: "Atlas", rightEn: "Map" },
    ],
  },
  {
    id: "organ",
    relationTr: "Organ → Temel İşlev",
    relationEn: "Organ → Primary Function",
    pairs: [
      { id: "o1", leftTr: "Akciğer", leftEn: "Lung", rightTr: "Solunum", rightEn: "Breathing" },
      { id: "o2", leftTr: "Kalp", leftEn: "Heart", rightTr: "Dolaşım", rightEn: "Circulation" },
      { id: "o3", leftTr: "Göz", leftEn: "Eye", rightTr: "Görme", rightEn: "Vision" },
      { id: "o4", leftTr: "Böbrek", leftEn: "Kidney", rightTr: "Süzme", rightEn: "Filtration" },
      { id: "o5", leftTr: "Kulak", leftEn: "Ear", rightTr: "İşitme", rightEn: "Hearing" },
    ],
  },
  {
    id: "part_whole",
    relationTr: "Parça → Bütün",
    relationEn: "Part → Whole",
    pairs: [
      { id: "pw1", leftTr: "Yaprak", leftEn: "Page", rightTr: "Kitap", rightEn: "Book" },
      { id: "pw2", leftTr: "Tuş", leftEn: "Key", rightTr: "Klavye", rightEn: "Keyboard" },
      { id: "pw3", leftTr: "Hücre", leftEn: "Cell", rightTr: "Doku", rightEn: "Tissue" },
      { id: "pw4", leftTr: "Nota", leftEn: "Note", rightTr: "Melodi", rightEn: "Melody" },
      { id: "pw5", leftTr: "Tuğla", leftEn: "Brick", rightTr: "Duvar", rightEn: "Wall" },
    ],
  },
  {
    id: "science",
    relationTr: "Bilim Dalı → İnceleme Alanı",
    relationEn: "Discipline → Field of Study",
    pairs: [
      { id: "s1", leftTr: "Astronomi", leftEn: "Astronomy", rightTr: "Yıldızlar", rightEn: "Stars" },
      { id: "s2", leftTr: "Jeoloji", leftEn: "Geology", rightTr: "Kayaçlar", rightEn: "Rocks" },
      { id: "s3", leftTr: "Botanik", leftEn: "Botany", rightTr: "Bitkiler", rightEn: "Plants" },
      { id: "s4", leftTr: "Meteoroloji", leftEn: "Meteorology", rightTr: "İklim", rightEn: "Weather" },
      { id: "s5", leftTr: "Arkeoloji", leftEn: "Archaeology", rightTr: "Kalıntılar", rightEn: "Artifacts" },
    ],
  },
  {
    id: "tool_craft",
    relationTr: "Uzman → Temel Araç",
    relationEn: "Specialist → Primary Tool",
    pairs: [
      { id: "t1", leftTr: "Cerrah", leftEn: "Surgeon", rightTr: "Neşter", rightEn: "Scalpel" },
      { id: "t2", leftTr: "Ressam", leftEn: "Painter", rightTr: "Fırça", rightEn: "Brush" },
      { id: "t3", leftTr: "Marangoz", leftEn: "Carpenter", rightTr: "Testere", rightEn: "Saw" },
      { id: "t4", leftTr: "Heykeltıraş", leftEn: "Sculptor", rightTr: "Keski", rightEn: "Chisel" },
      { id: "t5", leftTr: "Biyolog", leftEn: "Biologist", rightTr: "Mikroskop", rightEn: "Microscope" },
    ],
  },
];

function buildVerbalPuzzle(targetElo: number, seed: number): ProceduralPuzzleOutput {
  const rng = mulberry32(seed ^ 0x85ebca6b);
  const famIdx = Math.floor(rng() * RELATION_FAMILIES.length);
  const family = RELATION_FAMILIES[famIdx];
  const shuffledPairs = shuffleWithRng(family.pairs, rng);

  const stemPair = shuffledPairs[0];
  const correctPair = shuffledPairs[1];
  const bridgePairs = shuffledPairs.slice(0, 4);

  const otherFamilies = shuffleWithRng(
    RELATION_FAMILIES.filter((f) => f.id !== family.id),
    rng
  );
  const distractors = otherFamilies.slice(0, 3).map((f) => {
    const p = f.pairs[Math.floor(rng() * f.pairs.length)];
    return {
      tr: `${p.leftTr.toLocaleUpperCase("tr-TR")} : ${p.rightTr.toLocaleUpperCase("tr-TR")}`,
      en: `${p.leftEn.toLocaleUpperCase("en-US")} : ${p.rightEn.toLocaleUpperCase("en-US")}`,
    };
  });

  const correctOpt: LocalizedText = {
    tr: `${correctPair.leftTr.toLocaleUpperCase("tr-TR")} : ${correctPair.rightTr.toLocaleUpperCase("tr-TR")}`,
    en: `${correctPair.leftEn.toLocaleUpperCase("en-US")} : ${correctPair.rightEn.toLocaleUpperCase("en-US")}`,
  };

  const options = shuffleWithRng([correctOpt, ...distractors], rng);
  const correctOptionIndex = options.indexOf(correctOpt);

  return {
    category: "verbal",
    difficultyRating: Math.max(1120, Math.min(1620, Math.round(targetElo / 25) * 25)),
    prompt: {
      tr: `${stemPair.leftTr.toLocaleUpperCase("tr-TR")} : ${stemPair.rightTr.toLocaleUpperCase("tr-TR")} ilişkisine en yakın analoji hangisidir?`,
      en: `Which pair best mirrors the relationship ${stemPair.leftEn.toLocaleUpperCase("en-US")} : ${stemPair.rightEn.toLocaleUpperCase("en-US")}?`,
    },
    options: [options[0], options[1], options[2], options[3]],
    correctOptionIndex,
    explanation: {
      tr: `İki çift de "${family.relationTr}" bağıntısını taşır: ${stemPair.leftTr} → ${stemPair.rightTr} ve ${correctPair.leftTr} → ${correctPair.rightTr}.`,
      en: `Both pairs follow the "${family.relationEn}" relation: ${stemPair.leftEn} → ${stemPair.rightEn} and ${correctPair.leftEn} → ${correctPair.rightEn}.`,
    },
    cognitiveTags: ["analogy", "semantics", "procedural"],
    visualSpec: {
      type: "analogy_bridge",
      relationTr: family.relationTr,
      relationEn: family.relationEn,
      pairs: bridgePairs,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 4. SPATIAL — 3x3 Raven Matrix Router                                        */
/* -------------------------------------------------------------------------- */

function buildSpatialPuzzle(targetElo: number, seed: number): ProceduralPuzzleOutput {
  const rule: RavenRule =
    targetElo >= 1450
      ? "rotate_90_ccw_and_dec_dots"
      : seed % 2 === 0
        ? "rotate_90_cw_and_inc_dots"
        : "distribution_of_3";
  const raven = generateProceduralRavenPuzzle(rule, seed);
  return {
    category: "spatial",
    difficultyRating: raven.difficultyRating,
    prompt: raven.prompt,
    options: [raven.options[0], raven.options[1], raven.options[2], raven.options[3]],
    correctOptionIndex: raven.correctOptionIndex,
    explanation: raven.explanation,
    cognitiveTags: ["raven-matrix", rule, "procedural"],
    visualSpec: raven.visualSpec as unknown as Record<string, unknown>,
  };
}

/* -------------------------------------------------------------------------- */
/* Public Unified Entry Point                                                  */
/* -------------------------------------------------------------------------- */

export function generateProceduralPuzzle(
  category: CognitiveCategory,
  targetElo = 1320,
  seed = Date.now()
): ProceduralPuzzleOutput {
  const safeSeed = Math.abs(Math.floor(seed)) || 1;
  switch (category) {
    case "logic":
      return buildLogicPuzzle(targetElo, safeSeed);
    case "numeric":
      return buildNumericPuzzle(targetElo, safeSeed);
    case "verbal":
      return buildVerbalPuzzle(targetElo, safeSeed);
    case "spatial":
      return buildSpatialPuzzle(targetElo, safeSeed);
  }
}
