import type { Cue } from './review';
import { transferMediaSections } from './media-section-transfer';

export const frameWidth = 16;
export const frameHeight = 10;
export const frameStepMs = 250;
export const coarseFrameStepMs = 1000;
const windowRadius = 3;

export function frameEvidence(rgba: Uint8ClampedArray) {
  const signature = new Int8Array(rgba.length / 4);
  const luminance = new Float32Array(signature.length);
  let sum = 0;
  let square = 0;
  for (let index = 0; index < luminance.length; index += 1) {
    const pixel = index * 4;
    const luma = 0.2126 * rgba[pixel] + 0.7152 * rgba[pixel + 1] + 0.0722 * rgba[pixel + 2];
    luminance[index] = luma;
    sum += luma;
    square += luma * luma;
  }
  const mean = sum / luminance.length;
  const deviation = Math.sqrt(Math.max(0, square / luminance.length - mean * mean));
  if (deviation < 7) return { signature: null, mean, deviation };
  for (let index = 0; index < signature.length; index += 1) {
    signature[index] = Math.max(-127, Math.min(127, Math.round((luminance[index] - mean) * 32 / deviation)));
  }
  return { signature, mean, deviation };
}

export function frameSignature(rgba: Uint8ClampedArray) {
  return frameEvidence(rgba).signature;
}

export type FrameSignature = ReturnType<typeof frameSignature>;
export type FrameEvidence = ReturnType<typeof frameEvidence>;

function distance(a: FrameSignature, b: FrameSignature) {
  if (!a || !b) return 1;
  let sum = 0;
  for (let index = 0; index < a.length; index += 1) sum += Math.abs(a[index] - b[index]);
  return sum / (a.length * 64);
}

function movement(frames: FrameSignature[], center: number) {
  let change = 0;
  for (let i = center - windowRadius + 1; i <= center + windowRadius; i += 1) {
    if (frames[i - 1] && frames[i]) change += distance(frames[i - 1], frames[i]);
  }
  return change / (2 * windowRadius);
}

interface Match {
  index: number;
  shift: number;
}

export function findVisualSections(
  source: FrameSignature[],
  destination: FrameSignature[],
  durationMs: number,
  stepMs = frameStepMs,
  destinationStepMs = stepMs,
) {
  const destinationStride = stepMs / destinationStepMs;
  const destinationRadius = windowRadius * destinationStride;
  const distances = source.map((frame) => Float32Array.from(destination, (other) => distance(frame, other)));
  const costs = new Float32Array(destination.length);
  const groups: Match[][] = [];
  // Advance by the same time on both sides, even when the target is sampled more often.
  // Require a continuous sequence so a matching title card cannot anchor a cut.
  for (let index = windowRadius; index < source.length - windowRadius; index += 1) {
    if (movement(source, index) < 0.009) continue;
    let best = -1;
    let bestCost = 0.22;
    costs.fill(Infinity);
    for (let target = destinationRadius; target < destination.length - destinationRadius; target += 1) {
      if (distances[index][target] > 0.20) continue;
      let sum = 0;
      for (let step = -windowRadius; step <= windowRadius; step += 1) {
        sum += distances[index + step][target + step * destinationStride];
      }
      const cost = sum / (2 * windowRadius + 1);
      costs[target] = cost;
      if (cost < bestCost) {
        bestCost = cost;
        best = target;
      }
    }
    if (best < 0 || costs.some((cost, target) =>
      Math.abs(target - best) > destinationStride && cost < bestCost + Math.max(0.018, bestCost * 0.24))) continue;
    const shift = best - index * destinationStride;
    const group = groups.at(-1);
    if (group && group.at(-1)?.index === index - 1 && Math.abs(group[0].shift - shift) <= destinationStride) {
      group.push({ index, shift });
    } else {
      groups.push([{ index, shift }]);
    }
  }
  const sections = groups.flatMap((group) => {
    if (group.length < 4) return [];
    const shifts = group.map(({ shift }) => shift).sort((a, b) => a - b);
    const shift = shifts[Math.floor(shifts.length / 2)];
    const offsetMs = shift * destinationStepMs;
    const startMs = Math.max(0, -offsetMs, group[0].index * stepMs);
    const endMs = Math.min(durationMs - offsetMs, group[group.length - 1].index * stepMs);
    if (endMs <= startMs) return [];
    const span = { startMs, endMs };
    return [{ source: span, offsetMs, anchors: group.length, evidence: [span] }];
  });
  const maxJoinGapMs = stepMs * 3;
  const joined: typeof sections = [];
  for (const section of sections) {
    const previous = joined.at(-1);
    if (previous?.offsetMs === section.offsetMs && section.source.startMs - previous.source.endMs <= maxJoinGapMs) {
      const left = Math.round(previous.source.endMs / stepMs);
      const right = Math.round(section.source.startMs / stepMs);
      const shift = Math.round(section.offsetMs / destinationStepMs);
      const costAt = (index: number) => distances[index]?.[index * destinationStride + shift];
      const leftCost = costAt(left);
      const rightCost = costAt(right);
      const tolerance = leftCost === undefined || rightCost === undefined
        ? -1 : Math.min(0.13, Math.max(leftCost, rightCost) + 0.025);
      let gapMatches = tolerance >= 0;
      for (let index = left + 1; gapMatches && index < right; index += 1) {
        gapMatches = costAt(index) <= tolerance;
      }
      if (tolerance >= 0 && gapMatches) {
        previous.source = { startMs: previous.source.startMs, endMs: section.source.endMs };
        previous.evidence = [previous.source];
        previous.anchors += section.anchors;
        continue;
      }
    }
    joined.push(section);
  }
  return joined;
}

export function refineVisualOffset(
  sourceWindow: FrameSignature[],
  destinationWindow: FrameSignature[],
  padFrames: number,
  coarseOffsetMs: number,
  fineStepMs = frameStepMs,
): number {
  let bestDelta = 0;
  let bestCost = 0.22;
  for (let delta = -padFrames; delta <= padFrames; delta += 1) {
    let sum = 0;
    let valid = 0;
    for (let i = 0; i < sourceWindow.length; i += 1) {
      const a = sourceWindow[i];
      const b = destinationWindow[i + padFrames + delta];
      if (!a || !b) continue;
      sum += distance(a, b);
      valid += 1;
    }
    if (valid < Math.max(4, Math.floor(sourceWindow.length / 2))) continue;
    const cost = sum / valid;
    if (cost < bestCost) {
      bestCost = cost;
      bestDelta = delta;
    }
  }
  return coarseOffsetMs + bestDelta * fineStepMs;
}

export function framesMatch(a: FrameSignature, b: FrameSignature): boolean {
  return Boolean(a && b && distance(a, b) <= 0.22);
}

export function expandVisualSectionBounds(
  beforeSource: FrameSignature[],
  beforeDestination: FrameSignature[],
  afterSource: FrameSignature[],
  afterDestination: FrameSignature[],
  startMs: number,
  endMs: number,
  fineStepMs = frameStepMs,
): { startMs: number; endMs: number } {
  let expandedStartMs = startMs;
  for (let i = beforeSource.length - 1; i >= 0; i -= 1) {
    if (!framesMatch(beforeSource[i], beforeDestination[i])) break;
    expandedStartMs -= fineStepMs;
  }
  let expandedEndMs = endMs;
  for (let i = 0; i < afterSource.length; i += 1) {
    if (!framesMatch(afterSource[i], afterDestination[i])) break;
    expandedEndMs += fineStepMs;
  }
  return { startMs: expandedStartMs, endMs: expandedEndMs };
}

export function transferByImage(
  source: FrameSignature[],
  destination: FrameSignature[],
  cues: Cue[],
  durationMs: number,
  stepMs = frameStepMs,
) {
  return transferMediaSections(findVisualSections(source, destination, durationMs, stepMs), cues);
}
