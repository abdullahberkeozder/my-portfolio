import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

const chunkBytes = 2 * 1024 * 1024;
export const FULL_HASH_MAX_BYTES = 32 * 1024 * 1024;

export async function fingerprintMedia(file: Blob, signal?: AbortSignal): Promise<string> {
  const digest = sha256.create();
  if (file.size <= FULL_HASH_MAX_BYTES) {
    for (let offset = 0; offset < file.size; offset += chunkBytes) {
      signal?.throwIfAborted();
      const chunk = await file.slice(offset, offset + chunkBytes).arrayBuffer();
      digest.update(new Uint8Array(chunk));
    }
  } else {
    // Fast 5-point sampled fingerprint for multi-GB masters (head, 25%, 50%, 75%, tail + size).
    const header = new TextEncoder().encode(`sampled-v1:${file.size}:`);
    digest.update(header);
    const tail = Math.max(0, file.size - chunkBytes);
    const offsets = [
      0,
      Math.floor(file.size * 0.25),
      Math.floor(file.size * 0.5),
      Math.floor(file.size * 0.75),
      tail,
    ];
    for (const offset of offsets) {
      signal?.throwIfAborted();
      const chunk = await file.slice(offset, Math.min(file.size, offset + chunkBytes)).arrayBuffer();
      digest.update(new Uint8Array(chunk));
    }
  }
  signal?.throwIfAborted();
  return bytesToHex(digest.digest());
}
