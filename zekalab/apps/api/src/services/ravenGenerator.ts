/**
 * Procedural Raven's Progressive Matrices Generator (TypeScript + SVG spec)
 * Inspired by cmekik/pyRavenMatrices transformation rules:
 *  - Rule A: Progression (90° CW rotation + dot count increment)
 *  - Rule B: Distribution-of-3 (each row contains 3 shapes & 3 colors exactly once)
 */

export interface RavenCell {
  shape: "arrow" | "circle" | "square" | "triangle";
  rot?: number;
  dots?: number;
  color?: string;
}

export interface ProceduralRavenPuzzle {
  rule: "rotate_90_cw_and_inc_dots" | "distribution_of_3";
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

export function generateProceduralRavenPuzzle(
  rule: "rotate_90_cw_and_inc_dots" | "distribution_of_3" = "rotate_90_cw_and_inc_dots",
  seed = 0
): ProceduralRavenPuzzle {
  const offset = Math.abs(Math.floor(seed));
  if (rule === "rotate_90_cw_and_inc_dots") {
    const baseRot = (offset % 4) * 90;
    const startAngles = [baseRot % 360, (baseRot + 90) % 360, (baseRot + 180) % 360];
    const rows: Array<[RavenCell, RavenCell, RavenCell | null]> = startAngles.map((start, rIdx) => {
      const c0: RavenCell = { shape: "arrow", rot: start % 360, dots: 1 };
      const c1: RavenCell = { shape: "arrow", rot: (start + 90) % 360, dots: 2 };
      const c2: RavenCell | null =
        rIdx === 2 ? null : { shape: "arrow", rot: (start + 180) % 360, dots: 3 };
      return [c0, c1, c2];
    });

    const answerRot = (startAngles[2] + 180) % 360; // 0 (Up arrow)
    const answerDots = 3;

    const options = [
      { tr: `${DIR_LABELS[(answerRot + 90) % 360].tr} + 3 nokta`, en: `${DIR_LABELS[(answerRot + 90) % 360].en} + 3 dots` },
      { tr: `${DIR_LABELS[answerRot].tr} + ${answerDots} nokta`, en: `${DIR_LABELS[answerRot].en} + ${answerDots} dots` },
      { tr: `${DIR_LABELS[(answerRot + 180) % 360].tr} + 3 nokta`, en: `${DIR_LABELS[(answerRot + 180) % 360].en} + 3 dots` },
      { tr: `${DIR_LABELS[answerRot].tr} + 2 nokta`, en: `${DIR_LABELS[answerRot].en} + 2 dots` },
    ];

    return {
      rule,
      difficultyRating: 1260,
      prompt: {
        tr: "3×3 Raven Matrisi: Her satırda ok saat yönünde 90° döner ve nokta sayısı 1 artar. Sağ alt kareyi hangisi tamamlar?",
        en: "3×3 Raven Matrix: In each row, the arrow rotates 90° clockwise and dot count increases by +1. Which option completes the bottom-right cell?",
      },
      options,
      correctOptionIndex: 1,
      explanation: {
        tr: "3. satır Aşağı (180°) → Sol (270°) → Yukarı (0°) şeklinde saat yönünde 90° döner ve 3. sütunda 3 nokta bulunur.",
        en: "Row 3 rotates 90° clockwise from Down (180°) → Left (270°) → Up (0°) with 3 dots in column 3.",
      },
      visualSpec: { type: "raven_3x3", rule, rows },
    };
  }

  // Distribution-of-3 rule
  const shapes: Array<"circle" | "square" | "triangle"> = ["circle", "square", "triangle"];
  const rows: Array<[RavenCell, RavenCell, RavenCell | null]> = [
    [
      { shape: shapes[0], color: COLOR_PALETTE[0].hex },
      { shape: shapes[1], color: COLOR_PALETTE[1].hex },
      { shape: shapes[2], color: COLOR_PALETTE[2].hex },
    ],
    [
      { shape: shapes[1], color: COLOR_PALETTE[0].hex },
      { shape: shapes[2], color: COLOR_PALETTE[1].hex },
      { shape: shapes[0], color: COLOR_PALETTE[2].hex },
    ],
    [
      { shape: shapes[2], color: COLOR_PALETTE[0].hex },
      { shape: shapes[0], color: COLOR_PALETTE[1].hex },
      null,
    ],
  ];

  // Missing in row 3: shapes[1] (square) + COLOR_PALETTE[2] (Orange)
  return {
    rule,
    difficultyRating: 1350,
    prompt: {
      tr: "3×3 Raven Matrisi: Her satırda Daire, Kare ve Üçgen tam bir kez yer alır; sütunlar Mavi → Yeşil → Turuncu ilerler. Eksik hücre nedir?",
      en: "3×3 Raven Matrix: Each row contains Circle, Square, and Triangle exactly once, while columns progress Blue → Green → Orange. What is the missing cell?",
    },
    options: [
      { tr: `${COLOR_PALETTE[2].tr} ${SHAPE_LABELS.square.tr}`, en: `${COLOR_PALETTE[2].en} ${SHAPE_LABELS.square.en}` },
      { tr: `${COLOR_PALETTE[1].tr} ${SHAPE_LABELS.square.tr}`, en: `${COLOR_PALETTE[1].en} ${SHAPE_LABELS.square.en}` },
      { tr: `${COLOR_PALETTE[2].tr} ${SHAPE_LABELS.circle.tr}`, en: `${COLOR_PALETTE[2].en} ${SHAPE_LABELS.circle.en}` },
      { tr: `${COLOR_PALETTE[0].tr} ${SHAPE_LABELS.triangle.tr}`, en: `${COLOR_PALETTE[0].en} ${SHAPE_LABELS.triangle.en}` },
    ],
    correctOptionIndex: 0,
    explanation: {
      tr: "3. satırda Üçgen (Mavi) ve Daire (Yeşil) bulunduğu için eksik şekil Kare, 3. sütun rengi ise Turuncu olmalıdır.",
      en: "Row 3 already contains Blue Triangle and Green Circle, so the missing cell must be Orange Square.",
    },
    visualSpec: { type: "raven_3x3", rule, rows },
  };
}
