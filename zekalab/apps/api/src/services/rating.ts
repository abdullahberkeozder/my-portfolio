/**
 * ZekaLab Psychometric Glicko-2 / Elo Rating Engine
 * Combines Glicko-2 rating deviation (RD) sensitivity with 4-option guessing adjustment (IRT 3PL c=0.25).
 */

export interface RatingInput {
  userElo: number;
  userRd: number;
  questionDifficulty: number;
  isCorrect: boolean;
  responseMs: number;
  hintsUsed: number;
}

export interface RatingOutput {
  newElo: number;
  newRd: number;
  delta: number;
  expectedProbability: number;
}

const GUESSING_FLOOR = 0.25; // 4-option multiple choice guessing baseline

export function computeGlickoEloUpdate(input: RatingInput): RatingOutput {
  const { userElo, userRd, questionDifficulty, isCorrect, responseMs, hintsUsed } = input;

  // 1. Expected score with 4-option guessing adjustment (IRT 3PL approximation)
  const logistic = 1 / (1 + Math.pow(10, (questionDifficulty - userElo) / 400));
  const expected = GUESSING_FLOOR + (1 - GUESSING_FLOOR) * logistic;

  // 2. Dynamic K-factor scaled by Glicko-2 Rating Deviation (higher RD = faster calibration)
  const rdFactor = Math.max(0.6, Math.min(2.0, userRd / 150));
  const baseK = 28 * rdFactor;

  // 3. Actual score adjusted for hints used (-25% credit per hint if correct)
  const rawScore = isCorrect ? Math.max(0.35, 1 - hintsUsed * 0.25) : 0;

  // 4. Small accuracy-aware speed bonus for fast correct answers (<15s)
  const speedBonus = isCorrect && responseMs > 400 && responseMs < 15000 ? 0.08 : 0;

  const delta = Math.round(baseK * (rawScore + speedBonus - expected));
  const newElo = Math.max(600, Math.min(2600, userElo + delta));

  // 5. Reduce Rating Deviation gradually as evidence accumulates (floor at 65)
  const newRd = Math.max(65, Number((userRd * 0.96).toFixed(2)));

  return {
    newElo,
    newRd,
    delta,
    expectedProbability: Number(expected.toFixed(3)),
  };
}

export function computeAwardedPoints(params: {
  isCorrect: boolean;
  difficultyRating: number;
  responseMs: number;
  streak: number;
  hintsUsed: number;
}): number {
  if (!params.isCorrect) return 0;

  const base = 100 + Math.max(0, Math.round((params.difficultyRating - 1000) / 10));
  const speedMultiplier = params.responseMs < 12000 ? 1.25 : params.responseMs < 25000 ? 1.1 : 1.0;
  const streakMultiplier = params.streak >= 5 ? 2.0 : params.streak >= 3 ? 1.5 : 1.0;
  const hintPenalty = Math.max(0.4, 1 - params.hintsUsed * 0.3);

  return Math.round(base * speedMultiplier * streakMultiplier * hintPenalty);
}
