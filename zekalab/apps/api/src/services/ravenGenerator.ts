/**
 * Procedural Raven's Progressive Matrices Generator (TypeScript + SVG spec)
 * Inspired by cmekik/pyRavenMatrices transformation rules:
 *  - Rule A: Progression (90° CW rotation + dot count increment)
 *  - Rule B: Distribution-of-3 (each row contains 3 shapes & 3 colors exactly once)
 *  - Rule C: Reverse Progression (90° CCW rotation + dot count decrement, high Elo)
 */

export type RavenRule =
  | "rotate_90_cw_and_inc_dots"
  | "distribution_of_3"
  | "rotate_90_ccw_and_dec_dots";

export interface RavenCell {
  shape: "arrow" | "circle" | "square" | "triangle";
  rot?: number;
  dots?: number;
  color?: string;
}

export interface ProceduralRavenPuzzle {
  rule: RavenRule;
  difficultyRating: number;
  prompt: { tr: string; en: string };
  options: Array<{ tr: string; en: string }>;
  correctOptionIndex: number;
  explanation: { tr: string; en: string };
  visualSpec: {
    type: "raven_3x3";
    rule: string;
    rows: Array<[RavenCell, RavenCell, RavenCell | null]>;
  };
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

const COLOR_PALETTE = [
  { hex: "#2563EB", tr: "Mavi", en: "Blue" },
  { hex: "#0D9488", tr: "Yeşil", en: "Green" },
  { hex: "#D97706", tr: "Turuncu", en: "Orange" },
];

function deterministicShuffle<T>(items: T[], seed: number): { shuffled: T[]; mapIndex: (origIdx: number) => number } {
  const indexed = items.map((val, idx) => ({ val, idx }));
  let state = (Math.abs(Math.floor(seed)) + 1) * 2654435761;
  for (let i = indexed.length - 1; i > 0; i--) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const j = state % (i + 1);
    const tmp = indexed[i];
    indexed[i] = indexed[j];
    indexed[j] = tmp;
  }
  return {
    shuffled: indexed.map((entry) => entry.val),
    mapIndex: (origIdx: number) => indexed.findIndex((entry) => entry.idx === origIdx),
  };
}

export function generateProceduralRavenPuzzle(
  rule: RavenRule = "rotate_90_cw_and_inc_dots",
  seed = 0
): ProceduralRavenPuzzle {
  const offset = Math.abs(Math.floor(seed));

  if (rule === "rotate_90_cw_and_inc_dots") {
    const baseRot = (offset % 4) * 90;
    const rowStep = ((Math.floor(offset / 4) % 2) + 1) * 90; // 90 or 180
    const startAngles = [
      baseRot % 360,
      (baseRot + rowStep) % 360,
      (baseRot + rowStep * 2) % 360,
    ];
    const rows: Array<[RavenCell, RavenCell, RavenCell | null]> = startAngles.map((start, rIdx) => {
      const c0: RavenCell = { shape: "arrow", rot: start % 360, dots: 1 };
      const c1: RavenCell = { shape: "arrow", rot: (start + 90) % 360, dots: 2 };
      const c2: RavenCell | null =
        rIdx === 2 ? null : { shape: "arrow", rot: (start + 180) % 360, dots: 3 };
      return [c0, c1, c2];
    });

    const row3A = startAngles[2] % 360;
    const row3B = (startAngles[2] + 90) % 360;
    const answerRot = (startAngles[2] + 180) % 360;
    const answerDots = 3;

    const rawOptions = [
      { tr: `${DIR_LABELS[(answerRot + 90) % 360].tr} + 3 nokta`, en: `${DIR_LABELS[(answerRot + 90) % 360].en} + 3 dots` },
      { tr: `${DIR_LABELS[answerRot].tr} + ${answerDots} nokta`, en: `${DIR_LABELS[answerRot].en} + ${answerDots} dots` },
      { tr: `${DIR_LABELS[(answerRot + 180) % 360].tr} + 3 nokta`, en: `${DIR_LABELS[(answerRot + 180) % 360].en} + 3 dots` },
      { tr: `${DIR_LABELS[answerRot].tr} + 2 nokta`, en: `${DIR_LABELS[answerRot].en} + 2 dots` },
    ];
    const { shuffled, mapIndex } = deterministicShuffle(rawOptions, offset + 11);

    return {
      rule,
      difficultyRating: 1260 + (offset % 5) * 20,
      prompt: {
        tr: "3×3 Raven Matrisi: Her satırda ok saat yönünde 90° döner ve nokta sayısı 1 artar. Sağ alt kareyi hangisi tamamlar?",
        en: "3×3 Raven Matrix: In each row, the arrow rotates 90° clockwise and dot count increases by +1. Which option completes the bottom-right cell?",
      },
      options: shuffled,
      correctOptionIndex: mapIndex(1),
      explanation: {
        tr: `3. satır ${DIR_LABELS[row3A].tr} (${row3A}°) → ${DIR_LABELS[row3B].tr} (${row3B}°) → ${DIR_LABELS[answerRot].tr} (${answerRot}°) şeklinde saat yönünde 90° döner ve 3. sütunda ${answerDots} nokta bulunur.`,
        en: `Row 3 rotates 90° clockwise: ${DIR_LABELS[row3A].en} (${row3A}°) → ${DIR_LABELS[row3B].en} (${row3B}°) → ${DIR_LABELS[answerRot].en} (${answerRot}°) with ${answerDots} dots in column 3.`,
      },
      visualSpec: { type: "raven_3x3", rule, rows },
    };
  }

  if (rule === "rotate_90_ccw_and_dec_dots") {
    const baseRot = (offset % 4) * 90;
    const startAngles = [baseRot % 360, (baseRot + 270) % 360, (baseRot + 180) % 360];
    const rows: Array<[RavenCell, RavenCell, RavenCell | null]> = startAngles.map((start, rIdx) => {
      const c0: RavenCell = { shape: "arrow", rot: start % 360, dots: 3, color: "#5E6AD2" };
      const c1: RavenCell = { shape: "arrow", rot: (start + 270) % 360, dots: 2, color: "#5E6AD2" };
      const c2: RavenCell | null =
        rIdx === 2 ? null : { shape: "arrow", rot: (start + 180) % 360, dots: 1, color: "#5E6AD2" };
      return [c0, c1, c2];
    });

    const row3A = startAngles[2] % 360;
    const row3B = (startAngles[2] + 270) % 360;
    const answerRot = (startAngles[2] + 180) % 360;
    const answerDots = 1;

    const rawOptions = [
      { tr: `${DIR_LABELS[answerRot].tr} + ${answerDots} nokta`, en: `${DIR_LABELS[answerRot].en} + ${answerDots} dot` },
      { tr: `${DIR_LABELS[(answerRot + 90) % 360].tr} + 1 nokta`, en: `${DIR_LABELS[(answerRot + 90) % 360].en} + 1 dot` },
      { tr: `${DIR_LABELS[answerRot].tr} + 2 nokta`, en: `${DIR_LABELS[answerRot].en} + 2 dots` },
      { tr: `${DIR_LABELS[(answerRot + 180) % 360].tr} + 1 nokta`, en: `${DIR_LABELS[(answerRot + 180) % 360].en} + 1 dot` },
    ];
    const { shuffled, mapIndex } = deterministicShuffle(rawOptions, offset + 29);

    return {
      rule,
      difficultyRating: 1460 + (offset % 5) * 20,
      prompt: {
        tr: "3×3 Raven Matrisi: Her satırda ok saat yönünün TERSİNE 90° döner ve nokta sayısı 1 azalır (3 → 2 → 1). Eksik hücre hangisidir?",
        en: "3×3 Raven Matrix: In each row, the arrow rotates 90° COUNTER-CLOCKWISE and dot count decreases by 1 (3 → 2 → 1). Which option completes the matrix?",
      },
      options: shuffled,
      correctOptionIndex: mapIndex(0),
      explanation: {
        tr: `3. satır saat yönünün tersine ${DIR_LABELS[row3A].tr} (${row3A}°) → ${DIR_LABELS[row3B].tr} (${row3B}°) → ${DIR_LABELS[answerRot].tr} (${answerRot}°) ilerler ve son karede ${answerDots} nokta kalır.`,
        en: `Row 3 rotates 90° counter-clockwise: ${DIR_LABELS[row3A].en} (${row3A}°) → ${DIR_LABELS[row3B].en} (${row3B}°) → ${DIR_LABELS[answerRot].en} (${answerRot}°) with ${answerDots} dot remaining.`,
      },
      visualSpec: { type: "raven_3x3", rule, rows },
    };
  }

  // Distribution-of-3 rule (seed-rotated shapes & colors)
  const baseShapes: Array<"circle" | "square" | "triangle"> = ["circle", "square", "triangle"];
  const sShift = offset % 3;
  const shapes: Array<"circle" | "square" | "triangle"> = [
    baseShapes[sShift],
    baseShapes[(sShift + 1) % 3],
    baseShapes[(sShift + 2) % 3],
  ];
  const cShift = Math.floor(offset / 3) % 3;
  const colors = [
    COLOR_PALETTE[cShift],
    COLOR_PALETTE[(cShift + 1) % 3],
    COLOR_PALETTE[(cShift + 2) % 3],
  ];

  const rows: Array<[RavenCell, RavenCell, RavenCell | null]> = [
    [
      { shape: shapes[0], color: colors[0].hex },
      { shape: shapes[1], color: colors[1].hex },
      { shape: shapes[2], color: colors[2].hex },
    ],
    [
      { shape: shapes[1], color: colors[0].hex },
      { shape: shapes[2], color: colors[1].hex },
      { shape: shapes[0], color: colors[2].hex },
    ],
    [
      { shape: shapes[2], color: colors[0].hex },
      { shape: shapes[0], color: colors[1].hex },
      null,
    ],
  ];

  const answerShape = shapes[1];
  const answerColor = colors[2];

  const rawOptions = [
    { tr: `${answerColor.tr} ${SHAPE_LABELS[answerShape].tr}`, en: `${answerColor.en} ${SHAPE_LABELS[answerShape].en}` },
    { tr: `${colors[1].tr} ${SHAPE_LABELS[answerShape].tr}`, en: `${colors[1].en} ${SHAPE_LABELS[answerShape].en}` },
    { tr: `${answerColor.tr} ${SHAPE_LABELS[shapes[0]].tr}`, en: `${answerColor.en} ${SHAPE_LABELS[shapes[0]].en}` },
    { tr: `${colors[0].tr} ${SHAPE_LABELS[shapes[2]].tr}`, en: `${colors[0].en} ${SHAPE_LABELS[shapes[2]].en}` },
  ];
  const { shuffled, mapIndex } = deterministicShuffle(rawOptions, offset + 17);

  return {
    rule,
    difficultyRating: 1350 + (offset % 5) * 20,
    prompt: {
      tr: `3×3 Raven Matrisi: Her satırda Daire, Kare ve Üçgen tam bir kez yer alır; sütunlar ${colors[0].tr} → ${colors[1].tr} → ${colors[2].tr} ilerler. Eksik hücre nedir?`,
      en: `3×3 Raven Matrix: Each row contains Circle, Square, and Triangle exactly once, while columns progress ${colors[0].en} → ${colors[1].en} → ${colors[2].en}. What is the missing cell?`,
    },
    options: shuffled,
    correctOptionIndex: mapIndex(0),
    explanation: {
      tr: `3. satırda ${SHAPE_LABELS[shapes[2]].tr} (${colors[0].tr}) ve ${SHAPE_LABELS[shapes[0]].tr} (${colors[1].tr}) bulunduğundan eksik şekil ${SHAPE_LABELS[answerShape].tr}, 3. sütun rengi ise ${answerColor.tr} olmalıdır.`,
      en: `Row 3 already contains ${colors[0].en} ${SHAPE_LABELS[shapes[2]].en} and ${colors[1].en} ${SHAPE_LABELS[shapes[0]].en}, so the missing cell must be ${answerColor.en} ${SHAPE_LABELS[answerShape].en}.`,
    },
    visualSpec: { type: "raven_3x3", rule, rows },
  };
}
