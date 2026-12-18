import type { CutAlignment } from './cut-alignment';

export async function runTransferWorker(worker: Worker, payload: object, buffers: Transferable[], signal: AbortSignal) {
  let abort: (() => void) | undefined;
  try {
    signal.throwIfAborted();
    return await new Promise<CutAlignment>((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      worker.onmessage = ({ data }: MessageEvent<CutAlignment | { error: string }>) => {
        if ('error' in data) reject(new Error(data.error));
        else resolve(data);
      };
      worker.onerror = () => reject(new Error('The matching worker could not load.'));
      worker.postMessage(payload, buffers);
    });
  } finally {
    if (abort) signal.removeEventListener('abort', abort);
    worker.terminate();
  }
}
