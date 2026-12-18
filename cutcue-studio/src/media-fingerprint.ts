import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

const chunkBytes = 2 * 1024 * 1024;

export async function fingerprintMedia(file: Blob, signal?: AbortSignal): Promise<string> {
  const digest = sha256.create();
  for (let offset = 0; offset < file.size; offset += chunkBytes) {
    signal?.throwIfAborted();
    const chunk = await file.slice(offset, offset + chunkBytes).arrayBuffer();
    digest.update(new Uint8Array(chunk));
  }
  signal?.throwIfAborted();
  return bytesToHex(digest.digest());
}
