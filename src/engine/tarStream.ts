/**
 * Zero-OOM streaming TAR (USTAR + PAX + GNU LongName) parser.
 * Consumes a ReadableStream<Uint8Array> (raw .tar or gunzipped .tar.gz/.tgz)
 * and invokes callbacks entry-by-entry without buffering multi-GB files in RAM.
 */

const BLOCK_SIZE = 512;
const textDecoder = new TextDecoder('utf-8');

function decodeNullTerminated(buf: Uint8Array, start: number, len: number): string {
  let end = start + len;
  for (let i = start; i < end; i++) {
    if (buf[i] === 0) {
      end = i;
      break;
    }
  }
  return textDecoder.decode(buf.subarray(start, end));
}

function parseOctalOrBase256(buf: Uint8Array, start: number, len: number): number {
  const first = buf[start];
  // GNU base-256 encoding for sizes > 8GB (high bit set)
  if ((first & 0x80) !== 0) {
    let val = first & 0x7f;
    for (let i = start + 1; i < start + len; i++) {
      val = val * 256 + buf[i];
    }
    return val;
  }
  const str = decodeNullTerminated(buf, start, len).trim();
  if (!str) return 0;
  const parsed = parseInt(str, 8);
  return Number.isFinite(parsed) ? parsed : 0;
}

function isAllZeroBlock(block: Uint8Array): boolean {
  for (let i = 0; i < BLOCK_SIZE; i++) {
    if (block[i] !== 0) return false;
  }
  return true;
}

function parsePaxHeaders(data: Uint8Array): Record<string, string> {
  const result: Record<string, string> = {};
  const text = textDecoder.decode(data);
  let pos = 0;
  while (pos < text.length) {
    const spaceIdx = text.indexOf(' ', pos);
    if (spaceIdx === -1) break;
    const len = parseInt(text.slice(pos, spaceIdx), 10);
    if (!Number.isFinite(len) || len <= 0) break;
    const record = text.slice(spaceIdx + 1, pos + len);
    const eqIdx = record.indexOf('=');
    if (eqIdx !== -1) {
      const key = record.slice(0, eqIdx);
      const val = record.slice(eqIdx + 1).replace(/\n$/, '');
      result[key] = val;
    }
    pos += len;
  }
  return result;
}

export interface TarEntryMeta {
  name: string;
  size: number;
  mtimeMs: number;
}

export interface TarStreamHandlers {
  /**
   * Called when a regular file entry starts.
   * Return an onChunk callback to receive raw Uint8Array chunks, or null to skip the entry.
   */
  onFileStart: (meta: TarEntryMeta) => ((chunk: Uint8Array) => void) | null;
  /** Called when a regular file entry finishes (only if onFileStart returned a handler). */
  onFileEnd?: (meta: TarEntryMeta) => void;
  /** Periodic progress callback reporting total uncompressed bytes read from the TAR stream. */
  onBytesRead?: (totalBytes: number) => void;
  /** Optional AbortSignal to cancel streaming immediately. */
  signal?: AbortSignal;
}

/**
 * Streams a TAR archive from any ReadableStream<Uint8Array> with O(1) memory overhead.
 */
export async function readTarStream(
  stream: ReadableStream<Uint8Array>,
  handlers: TarStreamHandlers,
): Promise<void> {
  const reader = stream.getReader();

  type State = 'header' | 'data' | 'padding' | 'metaData';
  let state: State = 'header';

  const headerBuf = new Uint8Array(BLOCK_SIZE);
  let headerFilled = 0;
  let zeroBlocks = 0;

  let currentMeta: TarEntryMeta | null = null;
  let currentOnChunk: ((chunk: Uint8Array) => void) | null = null;
  let remainingData = 0;
  let remainingPad = 0;

  // For PAX ('x') and GNU LongName ('L') metadata entries
  let metaType = '';
  let metaBuf: Uint8Array | null = null;
  let metaFilled = 0;
  let pendingPax: Record<string, string> | null = null;
  let pendingLongName: string | null = null;

  let totalBytesRead = 0;
  let lastReported = 0;

  try {
    while (true) {
      if (handlers.signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      totalBytesRead += value.byteLength;
      if (handlers.onBytesRead && totalBytesRead - lastReported >= 4 * 1024 * 1024) {
        lastReported = totalBytesRead;
        handlers.onBytesRead(totalBytesRead);
      }

      let offset = 0;
      const len = value.byteLength;

      while (offset < len) {
        if (state === 'header') {
          const need = BLOCK_SIZE - headerFilled;
          const take = Math.min(need, len - offset);
          headerBuf.set(value.subarray(offset, offset + take), headerFilled);
          headerFilled += take;
          offset += take;

          if (headerFilled < BLOCK_SIZE) continue;
          headerFilled = 0;

          if (isAllZeroBlock(headerBuf)) {
            zeroBlocks++;
            if (zeroBlocks >= 2) {
              await reader.cancel();
              return;
            }
            continue;
          }
          zeroBlocks = 0;

          const rawName = decodeNullTerminated(headerBuf, 0, 100);
          const prefix = decodeNullTerminated(headerBuf, 345, 155);
          const typeFlag = String.fromCharCode(headerBuf[156] || 48);
          let size = parseOctalOrBase256(headerBuf, 124, 12);
          const mtimeSec = parseOctalOrBase256(headerBuf, 136, 12);

          let fullName = prefix ? `${prefix}/${rawName}` : rawName;
          if (pendingLongName) {
            fullName = pendingLongName;
            pendingLongName = null;
          }
          if (pendingPax) {
            if (pendingPax.path) fullName = pendingPax.path;
            if (pendingPax.size) {
              const paxSize = parseInt(pendingPax.size, 10);
              if (Number.isFinite(paxSize)) size = paxSize;
            }
            pendingPax = null;
          }

          const pad = (BLOCK_SIZE - (size % BLOCK_SIZE)) % BLOCK_SIZE;

          // PAX extended header ('x') or GNU LongName ('L')
          if (typeFlag === 'x' || typeFlag === 'L') {
            metaType = typeFlag;
            metaBuf = new Uint8Array(size);
            metaFilled = 0;
            remainingData = size;
            remainingPad = pad;
            state = size > 0 ? 'metaData' : pad > 0 ? 'padding' : 'header';
            continue;
          }

          // Regular file: '0' or '\0'
          const isRegularFile = typeFlag === '0' || typeFlag === '\0';
          if (isRegularFile) {
            currentMeta = {
              name: fullName.replace(/^\.\/+/, ''),
              size,
              mtimeMs: mtimeSec * 1000,
            };
            currentOnChunk = handlers.onFileStart(currentMeta);
            if (size === 0) {
              if (currentOnChunk) {
                handlers.onFileEnd?.(currentMeta);
              }
              currentMeta = null;
              currentOnChunk = null;
              state = 'header';
            } else {
              remainingData = size;
              remainingPad = pad;
              state = 'data';
            }
          } else {
            // Directory, symlink, global PAX ('g'), etc. — skip data + padding
            currentMeta = null;
            currentOnChunk = null;
            remainingData = size;
            remainingPad = pad;
            state = size > 0 ? 'data' : pad > 0 ? 'padding' : 'header';
          }
        } else if (state === 'metaData') {
          const take = Math.min(remainingData, len - offset);
          if (metaBuf) {
            metaBuf.set(value.subarray(offset, offset + take), metaFilled);
            metaFilled += take;
          }
          remainingData -= take;
          offset += take;

          if (remainingData === 0) {
            if (metaBuf) {
              if (metaType === 'x') {
                pendingPax = parsePaxHeaders(metaBuf);
              } else if (metaType === 'L') {
                pendingLongName = decodeNullTerminated(metaBuf, 0, metaBuf.length);
              }
            }
            metaBuf = null;
            state = remainingPad > 0 ? 'padding' : 'header';
          }
        } else if (state === 'data') {
          const take = Math.min(remainingData, len - offset);
          if (currentOnChunk) {
            currentOnChunk(value.subarray(offset, offset + take));
          }
          remainingData -= take;
          offset += take;

          if (remainingData === 0) {
            if (currentMeta && currentOnChunk) {
              handlers.onFileEnd?.(currentMeta);
            }
            currentMeta = null;
            currentOnChunk = null;
            state = remainingPad > 0 ? 'padding' : 'header';
          }
        } else if (state === 'padding') {
          const take = Math.min(remainingPad, len - offset);
          remainingPad -= take;
          offset += take;
          if (remainingPad === 0) {
            state = 'header';
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}
