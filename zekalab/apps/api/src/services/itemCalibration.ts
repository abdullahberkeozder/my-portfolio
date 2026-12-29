import type { CalibrationDriftStatus } from "@zekalab/shared";

export interface ItemCalibrationInput {
  currentElo: number;
  attempts: number;
  solveRatePct: number | null;
  meanSolverElo: number;
  minAttempts?: number;
  minDelta?: number;
}

export interface ItemCalibrationResult {
  recommendedElo: number;
  recommendedDelta: number;
  driftStatus: CalibrationDriftStatus;
  eligible: boolean;
}

const GUESSING_FLOOR = 0.25;
const PRIOR_STRENGTH = 12;
const MAX_STEP = 150;
const MIN_ITEM_ELO = 800;
const MAX_ITEM_ELO = 2200;

export function computeEmpiricalItemCalibration(
  input: ItemCalibrationInput
): ItemCalibrationResult {
  const minAttempts = input.minAttempts ?? 5;
  const minDelta = input.minDelta ?? 15;

  if (input.attempts < minAttempts || input.solveRatePct === null) {
    return {
      recommendedElo: input.currentElo,
      recommendedDelta: 0,
      driftStatus: "insufficient_data",
      eligible: false,
    };
  }

  const p = input.solveRatePct / 100;
  const pStar = Math.min(0.95, Math.max(0.05, (p - GUESSING_FLOOR) / (1 - GUESSING_FLOOR)));
  const empiricalElo = input.meanSolverElo + 400 * Math.log10((1 - pStar) / pStar);
  const weight = input.attempts / (input.attempts + PRIOR_STRENGTH);
  const rawDelta = Math.round(weight * (empiricalElo - input.currentElo));
  const clampedDelta = Math.max(-MAX_STEP, Math.min(MAX_STEP, rawDelta));
  const recommendedElo = Math.max(
    MIN_ITEM_ELO,
    Math.min(MAX_ITEM_ELO, input.currentElo + clampedDelta)
  );
  const effectiveDelta = recommendedElo - input.currentElo;

  const driftStatus: CalibrationDriftStatus =
    effectiveDelta <= -25
      ? "too_easy"
      : effectiveDelta >= 25
        ? "too_hard"
        : "calibrated";

  return {
    recommendedElo,
    recommendedDelta: effectiveDelta,
    driftStatus,
    eligible: Math.abs(effectiveDelta) >= minDelta,
  };
}
