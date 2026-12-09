export type ArchiveKind = 'zip' | 'tar-gz' | 'tar' | 'libarchive' | 'checkpoint-json' | 'unknown';

/**
 * Inspects the first 512 bytes (magic bytes) + filename extension to identify
 * any compressed archive format reliably, even if the user renamed the file.
 */
export async function detectArchiveFormat(file: File): Promise<ArchiveKind> {
  const name = file.name.toLowerCase();
  const headerSlice = file.slice(0, Math.min(file.size, 512));
  const buf = new Uint8Array(await headerSlice.arrayBuffer());

  // 1. ZIP / ZIP64: PK\x03\x04, PK\x05\x06 (empty zip), PK\x07\x08 (spanned)
  if (
    buf.length >= 4 &&
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    ((buf[2] === 0x03 && buf[3] === 0x04) ||
      (buf[2] === 0x05 && buf[3] === 0x06) ||
      (buf[2] === 0x07 && buf[3] === 0x08))
  ) {
    return 'zip';
  }

  // 2. GZIP (\x1f\x8b) -> .tar.gz / .tgz
  if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
    return 'tar-gz';
  }

  // 3. 7-Zip: 7z\xbc\xaf\x27\x1c
  if (
    buf.length >= 6 &&
    buf[0] === 0x37 &&
    buf[1] === 0x7a &&
    buf[2] === 0xbc &&
    buf[3] === 0xaf &&
    buf[4] === 0x27 &&
    buf[5] === 0x1c
  ) {
    return 'libarchive';
  }

  // 4. RAR4 / RAR5: Rar!\x1a\x07
  if (
    buf.length >= 6 &&
    buf[0] === 0x52 &&
    buf[1] === 0x61 &&
    buf[2] === 0x72 &&
    buf[3] === 0x21 &&
    buf[4] === 0x1a &&
    buf[5] === 0x07
  ) {
    return 'libarchive';
  }

  // 5. XZ: \xfd7zXZ\x00
  if (
    buf.length >= 6 &&
    buf[0] === 0xfd &&
    buf[1] === 0x37 &&
    buf[2] === 0x7a &&
    buf[3] === 0x58 &&
    buf[4] === 0x5a &&
    buf[5] === 0x00
  ) {
    return 'libarchive';
  }

  // 6. BZIP2: BZh
  if (buf.length >= 3 && buf[0] === 0x42 && buf[1] === 0x5a && buf[2] === 0x68) {
    return 'libarchive';
  }

  // 7. ZSTD: \x28\xb5\x2f\xfd
  if (
    buf.length >= 4 &&
    buf[0] === 0x28 &&
    buf[1] === 0xb5 &&
    buf[2] === 0x2f &&
    buf[3] === 0xfd
  ) {
    return 'libarchive';
  }

  // 8. Raw TAR: "ustar" at offset 257
  if (
    buf.length >= 262 &&
    buf[257] === 0x75 &&
    buf[258] === 0x73 &&
    buf[259] === 0x74 &&
    buf[260] === 0x61 &&
    buf[261] === 0x72
  ) {
    return 'tar';
  }

  // 9. Exported Checkpoint JSON
  if (name.endsWith('.json') || (buf.length > 0 && (buf[0] === 0x7b || buf[0] === 0x20 || buf[0] === 0x0a))) {
    if (name.endsWith('.json')) {
      return 'checkpoint-json';
    }
  }

  // 10. Extension fallbacks
  if (name.endsWith('.zip')) return 'zip';
  if (name.endsWith('.tar.gz') || name.endsWith('.tgz') || name.endsWith('.gz')) return 'tar-gz';
  if (name.endsWith('.tar')) return 'tar';
  if (
    name.endsWith('.7z') ||
    name.endsWith('.rar') ||
    name.endsWith('.tar.xz') ||
    name.endsWith('.txz') ||
    name.endsWith('.tar.bz2') ||
    name.endsWith('.tbz2') ||
    name.endsWith('.tar.zst') ||
    name.endsWith('.tzst') ||
    name.endsWith('.xz') ||
    name.endsWith('.bz2') ||
    name.endsWith('.zst') ||
    name.endsWith('.cab') ||
    name.endsWith('.cpio') ||
    name.endsWith('.iso')
  ) {
    return 'libarchive';
  }

  return 'unknown';
}

/**
 * Strips leading ./, backslashes, and any single wrapper directory
 * so paths like "discord-package/Account/user.json" normalize to "Account/user.json".
 */
export function normalizePackagePath(rawPath: string): string {
  const cleaned = rawPath.replace(/\\/g, '/').replace(/^\/+/, '').replace(/^\.\/+/, '');
  const roots = ['account/', 'messages/', 'servers/', 'activity/'];
  const lower = cleaned.toLowerCase();
  for (const r of roots) {
    if (lower.startsWith(r)) return cleaned;
    const idx = lower.indexOf('/' + r);
    if (idx !== -1) {
      return cleaned.slice(idx + 1);
    }
  }
  return cleaned;
}

export type RelevantEntryKind =
  | 'user-json'
  | 'user-avatar'
  | 'servers-index'
  | 'guild-json'
  | 'guild-icon'
  | 'channel-json'
  | 'messages-json'
  | 'messages-csv'
  | 'activity-ndjson'
  | 'ignore';

export interface ClassifiedEntry {
  kind: RelevantEntryKind;
  normPath: string;
  /** Guild ID, channel ID, or activity bucket ('tns' | 'analytics' | 'reporting' | other) */
  id?: string;
  /** File extension for image blobs */
  ext?: string;
}

/**
 * Classifies a Discord Data Package entry path so irrelevant folders
 * (Ads/, Support_Tickets/, Activities/, etc.) are skipped immediately with 0 decompression.
 */
export function classifyPackageEntry(rawPath: string): ClassifiedEntry {
  const norm = normalizePackagePath(rawPath);
  const lower = norm.toLowerCase();

  if (lower === 'account/user.json') {
    return { kind: 'user-json', normPath: norm };
  }

  const avatarMatch = /^account\/avatar\.(jpeg|jpg|png|webp|gif)$/i.exec(norm);
  if (avatarMatch) {
    return { kind: 'user-avatar', normPath: norm, ext: avatarMatch[1].toLowerCase() };
  }

  if (lower === 'servers/index.json') {
    return { kind: 'servers-index', normPath: norm };
  }

  const guildMatch = /^servers\/([^/]+)\/guild\.json$/i.exec(norm);
  if (guildMatch) {
    return { kind: 'guild-json', normPath: norm, id: guildMatch[1] };
  }

  const guildIconMatch = /^servers\/([^/]+)\/icon\.(jpeg|jpg|png|webp|gif)$/i.exec(norm);
  if (guildIconMatch) {
    return {
      kind: 'guild-icon',
      normPath: norm,
      id: guildIconMatch[1],
      ext: guildIconMatch[2].toLowerCase(),
    };
  }

  const chMatch = /^messages\/c?(\d+)\/channel\.json$/i.exec(norm);
  if (chMatch) {
    return { kind: 'channel-json', normPath: norm, id: chMatch[1] };
  }

  const msgJsonMatch = /^messages\/c?(\d+)\/messages\.json$/i.exec(norm);
  if (msgJsonMatch) {
    return { kind: 'messages-json', normPath: norm, id: msgJsonMatch[1] };
  }

  const msgCsvMatch = /^messages\/c?(\d+)\/messages\.csv$/i.exec(norm);
  if (msgCsvMatch) {
    return { kind: 'messages-csv', normPath: norm, id: msgCsvMatch[1] };
  }

  const actMatch = /^activity\/([^/]+)\/[^/]+\.json$/i.exec(norm);
  if (actMatch) {
    return { kind: 'activity-ndjson', normPath: norm, id: actMatch[1].toLowerCase() };
  }

  return { kind: 'ignore', normPath: norm };
}
