/**
 * Socratic Hint Agent with Two-Layer Answer-Leak Guardrails
 * - Level 1: Strategy nudge (cognitive pattern / invariant, never mentions options)
 * - Level 2: Guided narrowing (eliminates 1 incorrect distractor, leaves 3 options)
 * - Deterministic guardrail blocks any accidental leakage of the canonical option letter or text.
 */

export interface SocraticHintInput {
  category: "logic" | "numeric" | "verbal" | "spatial";
  hintLevel: 1 | 2;
  locale: "tr" | "en";
  options: [string, string, string, string];
  correctOptionIndex: number;
  cognitiveTags: string[];
}

export interface SocraticHintOutput {
  hintLevel: 1 | 2;
  hintText: string;
  eliminatedOptionIndex: number | null;
  guardrailTriggered: boolean;
}

const OPTION_LETTERS = ["A", "B", "C", "D"] as const;

const STRATEGY_NUDGES: Record<string, { tr: string; en: string }> = {
  logic: {
    tr: "Öncüller arasındaki koşullu ilişkileri tersten (karşıt-ters) test et ve çelişki yaratan senaryoları ele.",
    en: "Test each conditional premise via its contrapositive and rule out scenarios that create a contradiction.",
  },
  numeric: {
    tr: "Ardışık terimler arasındaki farklara veya tek/çift sıradaki alt örüntülere ayrı ayrı bak.",
    en: "Inspect the consecutive differences or check whether odd and even positions follow separate sub-patterns.",
  },
  verbal: {
    tr: "İki kavram arasındaki işlevsel veya anlamsal ilişkiyi tek bir fiil cümlesiyle tanımla ve şıklara aynı kalıbı uygula.",
    en: "Express the functional relationship between the pair as a single verb phrase and test each option against it.",
  },
  spatial: {
    tr: "Satır ve sütun boyunca şekil, açı veya renk gibi tek bir özelliği izole ederek kuralı doğrula.",
    en: "Isolate one visual attribute at a time (shape, rotation, or color) across rows and columns to verify the rule.",
  },
};

/**
 * Deterministic post-generation leak check: ensures the canonical answer text
 * and canonical option letter (e.g. "Option B" / "Cevap B") are NEVER leaked.
 */
export function enforceNoAnswerLeak(
  candidateText: string,
  correctOptionText: string,
  correctOptionIndex: number,
  fallbackText: string
): { safeText: string; guardrailTriggered: boolean } {
  const letter = OPTION_LETTERS[correctOptionIndex];
  const letterLeakRegex = new RegExp(
    `(\\b(option|choice|cevap|şık|answer)\\s*[:\\-]?\\s*${letter}\\b|\\b${letter}\\s*(şıkkı|seçeneği|'dir|'dır|'tir|'tır))`,
    "i"
  );
  const normalizedCandidate = candidateText.toLowerCase();
  const normalizedAnswer = correctOptionText.trim().toLowerCase();

  const textLeak = normalizedAnswer.length >= 4 && normalizedCandidate.includes(normalizedAnswer);
  if (letterLeakRegex.test(candidateText) || textLeak) {
    return { safeText: fallbackText, guardrailTriggered: true };
  }

  return { safeText: candidateText, guardrailTriggered: false };
}

export function generateSocraticHint(input: SocraticHintInput): SocraticHintOutput {
  const { category, hintLevel, locale, options, correctOptionIndex } = input;
  const fallback = STRATEGY_NUDGES[category][locale];

  if (hintLevel === 1) {
    const checked = enforceNoAnswerLeak(
      fallback,
      options[correctOptionIndex],
      correctOptionIndex,
      fallback
    );
    return {
      hintLevel: 1,
      hintText: checked.safeText,
      eliminatedOptionIndex: null,
      guardrailTriggered: checked.guardrailTriggered,
    };
  }

  // Level 2: pick one deterministic wrong distractor to eliminate
  const wrongIndices = [0, 1, 2, 3].filter((i) => i !== correctOptionIndex);
  const eliminatedIndex = wrongIndices[0];
  const eliminatedLetter = OPTION_LETTERS[eliminatedIndex];

  const rawLevel2 =
    locale === "tr"
      ? `${eliminatedLetter} şıkkı sorudaki temel kısıtla çeliştiği için elenebilir; kalan 3 seçenek üzerinde kuralı yeniden kontrol et.`
      : `Choice ${eliminatedLetter} violates a core constraint in the prompt and can be eliminated; re-check the remaining 3 options.`;

  const checked = enforceNoAnswerLeak(
    rawLevel2,
    options[correctOptionIndex],
    correctOptionIndex,
    fallback
  );

  return {
    hintLevel: 2,
    hintText: checked.safeText,
    eliminatedOptionIndex: checked.guardrailTriggered ? null : eliminatedIndex,
    guardrailTriggered: checked.guardrailTriggered,
  };
}
