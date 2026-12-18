/**
 * ZekaLab Procedural Web Audio Sound Engine
 * Zero external audio assets; synthesizes crisp tactile feedback using Web Audio API.
 * Safe in headless/SSR environments and respects user mute preference in localStorage.
 */

const SOUND_STORAGE_KEY = "zekalab_sound_enabled";

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!isSoundEnabled()) return null;
  try {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!audioCtx) {
      audioCtx = new Ctor();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

export function isSoundEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const saved = window.localStorage.getItem(SOUND_STORAGE_KEY);
    return saved === null ? true : saved === "true";
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, String(enabled));
  } catch {
    // Ignore storage restriction errors
  }
}

function playTone(params: {
  freq: number;
  endFreq?: number;
  durationSec: number;
  delaySec?: number;
  type?: OscillatorType;
  gain?: number;
}): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const scheduleTone = () => {
    try {
      const startAt = ctx.currentTime + (params.delaySec ?? 0);
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();

      osc.type = params.type ?? "sine";
      osc.frequency.setValueAtTime(params.freq, startAt);
      if (params.endFreq !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(40, params.endFreq),
          startAt + params.durationSec
        );
      }

      const peakGain = params.gain ?? 0.08;
      gainNode.gain.setValueAtTime(0.0001, startAt);
      gainNode.gain.exponentialRampToValueAtTime(peakGain, startAt + 0.01);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, startAt + params.durationSec);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + params.durationSec + 0.02);
    } catch {
      // Ignore Web Audio scheduling failures
    }
  };

  if (ctx.state === "suspended") {
    void ctx
      .resume()
      .then(() => {
        if (isSoundEnabled()) scheduleTone();
      })
      .catch(() => {});
    return;
  }

  scheduleTone();
}

export function playClick(): void {
  playTone({ freq: 520, endFreq: 420, durationSec: 0.04, type: "triangle", gain: 0.045 });
}

export function playCorrect(streak = 1): void {
  const step = Math.min(Math.max(streak - 1, 0), 5);
  const semitoneRatio = Math.pow(2, step / 12);
  const base = 523.25 * semitoneRatio; // C5 rising smoothly with combo streak
  playTone({ freq: base, durationSec: 0.11, delaySec: 0, type: "triangle", gain: 0.08 });
  playTone({ freq: base * 1.25, durationSec: 0.16, delaySec: 0.075, type: "triangle", gain: 0.09 });
}

export function playWrong(): void {
  playTone({ freq: 185, endFreq: 120, durationSec: 0.15, type: "sawtooth", gain: 0.045 });
}

export function playHint(): void {
  playTone({ freq: 880, durationSec: 0.14, delaySec: 0, type: "sine", gain: 0.06 });
  playTone({ freq: 1174.66, durationSec: 0.2, delaySec: 0.07, type: "sine", gain: 0.05 });
}

export function playCelebrate(): void {
  const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 - E5 - G5 - C6
  notes.forEach((freq, idx) => {
    playTone({
      freq,
      durationSec: idx === notes.length - 1 ? 0.34 : 0.14,
      delaySec: idx * 0.08,
      type: "triangle",
      gain: 0.085,
    });
  });
}
