import { computeWaveformPeaks } from './waveform';

interface WorkerInput {
  samples: Float32Array;
  sampleRate: number;
  peaksPerSecond: number;
}

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerInput>) => void) | null;
  postMessage: (message: { peaks: Int8Array }, transfer?: Transferable[]) => void;
};

workerScope.onmessage = (event: MessageEvent<WorkerInput>) => {
  const { samples, sampleRate, peaksPerSecond } = event.data;
  const peaks = computeWaveformPeaks(samples, sampleRate, peaksPerSecond);
  workerScope.postMessage({ peaks }, [peaks.buffer]);
};
