/// <reference lib="webworker" />
import {
  BlobReader,
  TextWriter,
  Uint8ArrayWriter,
  ZipReader,
  configure,
  type Entry,
  type FileEntry,
} from '@zip.js/zip.js';
import { classifyPackageEntry, type ClassifiedEntry } from './formatDetect';
import { readTarStream } from './tarStream';
import {
  DiscordAnalyzer,
  type AnalysisResult,
  type LiveProgress,
  type TimeframeMode,
} from './discordAnalyzer';

// We are ALREADY running inside a dedicated Web Worker — avoid spawning nested workers
// (keeps Safari happy and uses native C++ DecompressionStream directly).
configure({
  useWebWorkers: false,
  useCompressionStream: true,
});

export type WorkerRequest =
  | {
      type: 'analyze-archive';
      file: File;
      format: 'zip' | 'tar-gz' | 'tar';
      timeframe: TimeframeMode;
    }
  | {
      type: 'analyze-folder';
      files: { file: File; path: string }[];
      timeframe: TimeframeMode;
    }
  | {
      type: 'stream-start';
      timeframe: TimeframeMode;
      formatLabel: string;
      totalBytes: number;
      activityFilesTotal: number;
    }
  | {
      type: 'stream-entry';
      seq: number;
      path: string;
      file: File;
      mtimeMs?: number;
      phaseHint?: LiveProgress['phase'];
      bytesSoFar?: number;
    }
  | {
      type: 'stream-lock-window';
      endDayHint?: string | null;
    }
  | {
      type: 'stream-finish';
    }
  | {
      type: 'cancel';
    };

export type WorkerResponse =
  | { type: 'progress'; progress: LiveProgress }
  | { type: 'stream-ack'; seq: number }
  | { type: 'complete'; result: AnalysisResult }
  | { type: 'error'; message: string };

const ctx: DedicatedWorkerGlobalScope = self as unknown as DedicatedWorkerGlobalScope;

let currentAbort: AbortController | null = null;
let streamAnalyzer: DiscordAnalyzer | null = null;
let streamStartTime = 0;
let streamFormatLabel = 'archive';
let streamTotalBytes = 0;
let streamActivityDone = 0;
let streamActivityTotal = 0;

function postProgress(progress: LiveProgress): void {
  ctx.postMessage({ type: 'progress', progress } satisfies WorkerResponse);
}

function postComplete(result: AnalysisResult): void {
  const transferables: Transferable[] = [];
  if (result.embeddedBlobs.userAvatar) {
    transferables.push(result.embeddedBlobs.userAvatar.bytes.buffer);
  }
  for (const icon of Object.values(result.embeddedBlobs.guildIcons)) {
    transferables.push(icon.bytes.buffer);
  }
  ctx.postMessage({ type: 'complete', result } satisfies WorkerResponse, transferables);
}

function activityPriority(bucket: string | undefined): number {
  switch (bucket) {
    case 'tns':
      return 0;
    case 'analytics':
      return 1;
    case 'reporting':
      return 2;
    default:
      return 3;
  }
}

function isFileEntry(entry: Entry): entry is FileEntry {
  return !entry.directory && typeof (entry as FileEntry).getData === 'function';
}

function formatDayFromMs(ms: number | undefined): string | null {
  if (!ms || !Number.isFinite(ms) || ms < 1420070400000) return null; // >= 2015-01-01
  return new Date(ms).toISOString().slice(0, 10);
}

async function ingestSmallEntryText(
  analyzer: DiscordAnalyzer,
  cls: ClassifiedEntry,
  text: string,
): Promise<void> {
  switch (cls.kind) {
    case 'user-json':
      analyzer.processUserJson(text);
      break;
    case 'servers-index':
      analyzer.processServersIndex(text);
      break;
    case 'guild-json':
      analyzer.processGuildJson(cls.id || '', text);
      break;
    case 'channel-json':
      analyzer.processChannelJson(cls.id || '', text);
      break;
    case 'messages-json':
      analyzer.processMessagesJson(cls.id || '', text);
      break;
    case 'messages-csv':
      analyzer.processMessagesCsv(cls.id || '', text);
      break;
    default:
      break;
  }
}

async function analyzeZip(file: File, timeframe: TimeframeMode, signal: AbortSignal): Promise<void> {
  const t0 = performance.now();
  const analyzer = new DiscordAnalyzer(timeframe);

  postProgress({
    phase: 'reading-index',
    detail: `Reading ZIP central directory (${(file.size / 1e6).toFixed(1)} MB)…`,
    percent: 2,
    bytesProcessed: 0,
    totalBytes: file.size,
    messagesFound: 0,
    emojisFound: 0,
    voiceMinutesFound: 0,
    activityEventsMatched: 0,
    activityFilesDone: 0,
    activityFilesTotal: 0,
  });

  const reader = new ZipReader(new BlobReader(file));
  try {
    const entries = await reader.getEntries();
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');

    const accountEntries: { entry: FileEntry; cls: ClassifiedEntry }[] = [];
    const channelEntries: { entry: FileEntry; cls: ClassifiedEntry }[] = [];
    const messageEntries: { entry: FileEntry; cls: ClassifiedEntry }[] = [];
    const activityEntries: { entry: FileEntry; cls: ClassifiedEntry }[] = [];

    let latestModMs = 0;

    for (const entry of entries) {
      if (!isFileEntry(entry)) continue;
      const cls = classifyPackageEntry(entry.filename);
      if (cls.kind === 'ignore') continue;

      if (entry.lastModDate) {
        const ms = entry.lastModDate.getTime();
        if (ms > latestModMs) latestModMs = ms;
      }

      if (
        cls.kind === 'user-json' ||
        cls.kind === 'user-avatar' ||
        cls.kind === 'servers-index' ||
        cls.kind === 'guild-json' ||
        cls.kind === 'guild-icon'
      ) {
        accountEntries.push({ entry, cls });
      } else if (cls.kind === 'channel-json') {
        channelEntries.push({ entry, cls });
      } else if (cls.kind === 'messages-json' || cls.kind === 'messages-csv') {
        messageEntries.push({ entry, cls });
      } else if (cls.kind === 'activity-ndjson') {
        activityEntries.push({ entry, cls });
      }
    }

    if (accountEntries.length === 0 && messageEntries.length === 0 && activityEntries.length === 0) {
      throw new Error(
        'No Discord Data Package files found in this archive. Make sure it contains Account/, Messages/, Servers/, or Activity/.',
      );
    }

    // Sort activity files so tns runs first (real participant_ids win dedup)
    activityEntries.sort((a, b) => activityPriority(a.cls.id) - activityPriority(b.cls.id));

    const totalWorkBytes =
      accountEntries.reduce((s, e) => s + e.entry.uncompressedSize, 0) +
      channelEntries.reduce((s, e) => s + e.entry.uncompressedSize, 0) +
      messageEntries.reduce((s, e) => s + e.entry.uncompressedSize, 0) +
      activityEntries.reduce((s, e) => s + e.entry.uncompressedSize, 0);

    let processedBytes = 0;
    let lastEmit = 0;
    let activityDone = 0;

    const emit = (phase: LiveProgress['phase'], detail: string, force = false) => {
      const now = performance.now();
      if (!force && now - lastEmit < 140) return;
      lastEmit = now;
      const counts = analyzer.getLiveCounts();
      const pct = totalWorkBytes > 0 ? Math.min(99, Math.round((processedBytes / totalWorkBytes) * 96) + 3) : 50;
      postProgress({
        phase,
        detail,
        percent: pct,
        bytesProcessed: processedBytes,
        totalBytes: totalWorkBytes || file.size,
        ...counts,
        activityFilesDone: activityDone,
        activityFilesTotal: activityEntries.length,
      });
    };

    // Phase 1: Account & Servers
    emit('account', 'Reading profile, friends, and servers…', true);
    for (const { entry, cls } of accountEntries) {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      if (cls.kind === 'user-avatar') {
        const bytes = await entry.getData(new Uint8ArrayWriter(), { signal });
        analyzer.processUserAvatar(bytes, cls.ext || 'png');
      } else if (cls.kind === 'guild-icon') {
        const bytes = await entry.getData(new Uint8ArrayWriter(), { signal });
        analyzer.processGuildIcon(cls.id || '', bytes, cls.ext || 'png');
      } else {
        const text = await entry.getData(new TextWriter(), { signal });
        await ingestSmallEntryText(analyzer, cls, text);
      }
      processedBytes += entry.uncompressedSize;
    }

    // Phase 2: Channels
    emit('messages', `Indexing ${channelEntries.length} channels…`, true);
    for (const { entry, cls } of channelEntries) {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      const text = await entry.getData(new TextWriter(), { signal });
      analyzer.processChannelJson(cls.id || '', text);
      processedBytes += entry.uncompressedSize;
    }

    // Phase 3: Messages
    emit('messages', `Scanning ${messageEntries.length} message channels…`, true);
    for (let i = 0; i < messageEntries.length; i++) {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      const { entry, cls } = messageEntries[i];
      const text = await entry.getData(new TextWriter(), { signal });
      await ingestSmallEntryText(analyzer, cls, text);
      processedBytes += entry.uncompressedSize;
      if ((i & 15) === 0) {
        emit('messages', `Scanning messages (${i + 1} / ${messageEntries.length} channels)…`);
      }
    }

    // Lock the exact 365-day window before streaming huge Activity logs
    analyzer.lockWindow(formatDayFromMs(latestModMs));

    // Phase 4: Stream Activity NDJSON files chunk-by-chunk (ZERO OOM!)
    for (let i = 0; i < activityEntries.length; i++) {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      const { entry, cls } = activityEntries[i];
      const bucketName = cls.id || 'activity';
      const entryGb = (entry.uncompressedSize / 1e9).toFixed(2);
      const baseBytes = processedBytes;
      let entryBytes = 0;

      emit('activity', `Streaming Activity/${bucketName} (${entryGb} GB)…`, true);
      analyzer.startActivityFile();

      const writable = new WritableStream<Uint8Array>({
        write(chunk) {
          if (signal.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }
          analyzer.feedActivityChunk(chunk);
          entryBytes += chunk.byteLength;
          processedBytes = baseBytes + entryBytes;
          emit(
            'activity',
            `Streaming Activity/${bucketName} (${(entryBytes / 1e9).toFixed(2)} / ${entryGb} GB)…`,
          );
        },
      });

      await entry.getData(writable, { signal });
      analyzer.endActivityFile();
      processedBytes = baseBytes + entry.uncompressedSize;
      activityDone++;
      emit('activity', `Finished Activity/${bucketName}`, true);
    }

    emit('finalizing', 'Computing Checkpoint rankings & percentiles…', true);
    const result = analyzer.finalize('ZIP', t0);
    postComplete(result);
  } finally {
    await reader.close();
  }
}

async function analyzeTarOrTarGz(
  file: File,
  isGzip: boolean,
  timeframe: TimeframeMode,
  signal: AbortSignal,
): Promise<void> {
  const t0 = performance.now();
  const analyzer = new DiscordAnalyzer(timeframe);

  postProgress({
    phase: 'reading-index',
    detail: `Streaming ${isGzip ? 'GZIP + TAR' : 'TAR'} archive (${(file.size / 1e6).toFixed(1)} MB)…`,
    percent: 2,
    bytesProcessed: 0,
    totalBytes: file.size,
    messagesFound: 0,
    emojisFound: 0,
    voiceMinutesFound: 0,
    activityEventsMatched: 0,
    activityFilesDone: 0,
    activityFilesTotal: 0,
  });

  // Track compressed bytes read from source file for accurate progress bar
  let compressedRead = 0;
  let lastEmit = 0;
  let currentPhase: LiveProgress['phase'] = 'account';
  let currentDetail = 'Streaming archive…';
  let activityDone = 0;
  let foundAnyRelevant = false;

  const emit = (force = false) => {
    const now = performance.now();
    if (!force && now - lastEmit < 140) return;
    lastEmit = now;
    const counts = analyzer.getLiveCounts();
    const pct = file.size > 0 ? Math.min(98, Math.round((compressedRead / file.size) * 95) + 2) : 50;
    postProgress({
      phase: currentPhase,
      detail: currentDetail,
      percent: pct,
      bytesProcessed: compressedRead,
      totalBytes: file.size,
      ...counts,
      activityFilesDone: activityDone,
      activityFilesTotal: activityDone + (currentPhase === 'activity' ? 1 : 0),
    });
  };

  const progressCounter = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      if (signal.aborted) {
        controller.error(new DOMException('Aborted', 'AbortError'));
        return;
      }
      compressedRead += chunk.byteLength;
      controller.enqueue(chunk);
    },
  });

  let stream: ReadableStream<Uint8Array> = file.stream().pipeThrough(progressCounter);
  if (isGzip) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('This browser does not support streaming DecompressionStream for .tar.gz archives.');
    }
    const gunzip = new DecompressionStream('gzip') as unknown as ReadableWritablePair<
      Uint8Array,
      Uint8Array
    >;
    stream = stream.pipeThrough(gunzip);
  }

  // Per-entry scratch buffers for small JSON / image files
  let smallChunks: Uint8Array[] = [];
  let smallTotalLen = 0;
  let activeCls: ClassifiedEntry | null = null;
  const decoder = new TextDecoder('utf-8');

  await readTarStream(stream, {
    signal,
    onFileStart(meta) {
      const cls = classifyPackageEntry(meta.name);
      if (cls.kind === 'ignore') return null;
      foundAnyRelevant = true;
      activeCls = cls;

      if (cls.kind === 'activity-ndjson') {
        // Lock window using TAR mtime hint if Messages/ hasn't already provided maxMsgDay
        analyzer.lockWindow(formatDayFromMs(meta.mtimeMs));
        currentPhase = 'activity';
        const gb = (meta.size / 1e9).toFixed(2);
        currentDetail = `Streaming Activity/${cls.id || 'events'} (${gb} GB)…`;
        emit(true);
        analyzer.startActivityFile();
        let entryBytes = 0;
        return (chunk) => {
          analyzer.feedActivityChunk(chunk);
          entryBytes += chunk.byteLength;
          currentDetail = `Streaming Activity/${cls.id || 'events'} (${(entryBytes / 1e9).toFixed(2)} / ${gb} GB)…`;
          emit(false);
        };
      }

      if (cls.kind === 'messages-json' || cls.kind === 'messages-csv' || cls.kind === 'channel-json') {
        currentPhase = 'messages';
        currentDetail = `Scanning ${cls.normPath}…`;
      } else {
        currentPhase = 'account';
        currentDetail = `Reading ${cls.normPath}…`;
      }
      smallChunks = [];
      smallTotalLen = 0;
      emit(false);

      return (chunk) => {
        const copy = new Uint8Array(chunk.byteLength);
        copy.set(chunk);
        smallChunks.push(copy);
        smallTotalLen += chunk.byteLength;
      };
    },
    onFileEnd() {
      if (!activeCls) return;
      const cls = activeCls;
      activeCls = null;

      if (cls.kind === 'activity-ndjson') {
        analyzer.endActivityFile();
        activityDone++;
        emit(true);
        return;
      }

      const merged = new Uint8Array(smallTotalLen);
      let off = 0;
      for (const c of smallChunks) {
        merged.set(c, off);
        off += c.byteLength;
      }
      smallChunks = [];
      smallTotalLen = 0;

      if (cls.kind === 'user-avatar') {
        analyzer.processUserAvatar(merged, cls.ext || 'png');
      } else if (cls.kind === 'guild-icon') {
        analyzer.processGuildIcon(cls.id || '', merged, cls.ext || 'png');
      } else {
        const text = decoder.decode(merged);
        void ingestSmallEntryText(analyzer, cls, text);
      }
      emit(false);
    },
  });

  if (!foundAnyRelevant) {
    throw new Error(
      'No Discord Data Package files found in this archive. Make sure it contains Account/, Messages/, Servers/, or Activity/.',
    );
  }

  currentPhase = 'finalizing';
  currentDetail = 'Computing Checkpoint rankings & percentiles…';
  emit(true);
  const result = analyzer.finalize(isGzip ? 'TAR.GZ' : 'TAR', t0);
  postComplete(result);
}

async function analyzeFolder(
  files: { file: File; path: string }[],
  timeframe: TimeframeMode,
  signal: AbortSignal,
): Promise<void> {
  const t0 = performance.now();
  const analyzer = new DiscordAnalyzer(timeframe);

  const accountFiles: { file: File; cls: ClassifiedEntry }[] = [];
  const channelFiles: { file: File; cls: ClassifiedEntry }[] = [];
  const messageFiles: { file: File; cls: ClassifiedEntry }[] = [];
  const activityFiles: { file: File; cls: ClassifiedEntry }[] = [];

  let latestModMs = 0;
  for (const item of files) {
    const cls = classifyPackageEntry(item.path);
    if (cls.kind === 'ignore') continue;
    if (item.file.lastModified > latestModMs) latestModMs = item.file.lastModified;

    if (
      cls.kind === 'user-json' ||
      cls.kind === 'user-avatar' ||
      cls.kind === 'servers-index' ||
      cls.kind === 'guild-json' ||
      cls.kind === 'guild-icon'
    ) {
      accountFiles.push({ file: item.file, cls });
    } else if (cls.kind === 'channel-json') {
      channelFiles.push({ file: item.file, cls });
    } else if (cls.kind === 'messages-json' || cls.kind === 'messages-csv') {
      messageFiles.push({ file: item.file, cls });
    } else if (cls.kind === 'activity-ndjson') {
      activityFiles.push({ file: item.file, cls });
    }
  }

  if (accountFiles.length === 0 && messageFiles.length === 0 && activityFiles.length === 0) {
    throw new Error(
      'No Discord Data Package files found in that folder. Select the folder containing Account/, Messages/, Servers/, and Activity/.',
    );
  }

  activityFiles.sort((a, b) => activityPriority(a.cls.id) - activityPriority(b.cls.id));

  const totalBytes =
    accountFiles.reduce((s, x) => s + x.file.size, 0) +
    channelFiles.reduce((s, x) => s + x.file.size, 0) +
    messageFiles.reduce((s, x) => s + x.file.size, 0) +
    activityFiles.reduce((s, x) => s + x.file.size, 0);

  let processedBytes = 0;
  let lastEmit = 0;
  let activityDone = 0;

  const emit = (phase: LiveProgress['phase'], detail: string, force = false) => {
    const now = performance.now();
    if (!force && now - lastEmit < 140) return;
    lastEmit = now;
    const counts = analyzer.getLiveCounts();
    const pct = totalBytes > 0 ? Math.min(99, Math.round((processedBytes / totalBytes) * 96) + 3) : 50;
    postProgress({
      phase,
      detail,
      percent: pct,
      bytesProcessed: processedBytes,
      totalBytes,
      ...counts,
      activityFilesDone: activityDone,
      activityFilesTotal: activityFiles.length,
    });
  };

  emit('account', 'Reading profile, friends, and servers…', true);
  for (const { file, cls } of accountFiles) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    if (cls.kind === 'user-avatar') {
      analyzer.processUserAvatar(new Uint8Array(await file.arrayBuffer()), cls.ext || 'png');
    } else if (cls.kind === 'guild-icon') {
      analyzer.processGuildIcon(cls.id || '', new Uint8Array(await file.arrayBuffer()), cls.ext || 'png');
    } else {
      await ingestSmallEntryText(analyzer, cls, await file.text());
    }
    processedBytes += file.size;
  }

  emit('messages', `Indexing ${channelFiles.length} channels…`, true);
  for (const { file, cls } of channelFiles) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    analyzer.processChannelJson(cls.id || '', await file.text());
    processedBytes += file.size;
  }

  emit('messages', `Scanning ${messageFiles.length} message channels…`, true);
  for (let i = 0; i < messageFiles.length; i++) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const { file, cls } = messageFiles[i];
    await ingestSmallEntryText(analyzer, cls, await file.text());
    processedBytes += file.size;
    if ((i & 15) === 0) {
      emit('messages', `Scanning messages (${i + 1} / ${messageFiles.length} channels)…`);
    }
  }

  analyzer.lockWindow(formatDayFromMs(latestModMs));

  for (const { file, cls } of activityFiles) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const bucket = cls.id || 'activity';
    const gb = (file.size / 1e9).toFixed(2);
    const baseBytes = processedBytes;
    let entryBytes = 0;

    emit('activity', `Streaming Activity/${bucket} (${gb} GB)…`, true);
    analyzer.startActivityFile();

    const reader = file.stream().getReader();
    try {
      while (true) {
        if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          analyzer.feedActivityChunk(value);
          entryBytes += value.byteLength;
          processedBytes = baseBytes + entryBytes;
          emit(
            'activity',
            `Streaming Activity/${bucket} (${(entryBytes / 1e9).toFixed(2)} / ${gb} GB)…`,
          );
        }
      }
    } finally {
      reader.releaseLock();
    }
    analyzer.endActivityFile();
    processedBytes = baseBytes + file.size;
    activityDone++;
    emit('activity', `Finished Activity/${bucket}`, true);
  }

  emit('finalizing', 'Computing Checkpoint rankings & percentiles…', true);
  const result = analyzer.finalize('Folder', t0);
  postComplete(result);
}

ctx.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  if (msg.type === 'cancel') {
    currentAbort?.abort();
    currentAbort = null;
    streamAnalyzer = null;
    return;
  }

  try {
    if (msg.type === 'analyze-archive') {
      currentAbort?.abort();
      currentAbort = new AbortController();
      if (msg.format === 'zip') {
        await analyzeZip(msg.file, msg.timeframe, currentAbort.signal);
      } else {
        await analyzeTarOrTarGz(msg.file, msg.format === 'tar-gz', msg.timeframe, currentAbort.signal);
      }
      return;
    }

    if (msg.type === 'analyze-folder') {
      currentAbort?.abort();
      currentAbort = new AbortController();
      await analyzeFolder(msg.files, msg.timeframe, currentAbort.signal);
      return;
    }

    if (msg.type === 'stream-start') {
      currentAbort?.abort();
      currentAbort = new AbortController();
      streamAnalyzer = new DiscordAnalyzer(msg.timeframe);
      streamStartTime = performance.now();
      streamFormatLabel = msg.formatLabel;
      streamTotalBytes = msg.totalBytes;
      streamActivityDone = 0;
      streamActivityTotal = msg.activityFilesTotal;
      return;
    }

    if (msg.type === 'stream-lock-window') {
      streamAnalyzer?.lockWindow(msg.endDayHint);
      return;
    }

    if (msg.type === 'stream-entry') {
      if (!streamAnalyzer || currentAbort?.signal.aborted) {
        ctx.postMessage({ type: 'stream-ack', seq: msg.seq } satisfies WorkerResponse);
        return;
      }
      const cls = classifyPackageEntry(msg.path);
      if (cls.kind === 'user-avatar') {
        streamAnalyzer.processUserAvatar(new Uint8Array(await msg.file.arrayBuffer()), cls.ext || 'png');
      } else if (cls.kind === 'guild-icon') {
        streamAnalyzer.processGuildIcon(
          cls.id || '',
          new Uint8Array(await msg.file.arrayBuffer()),
          cls.ext || 'png',
        );
      } else if (cls.kind === 'activity-ndjson') {
        streamAnalyzer.startActivityFile();
        const reader = msg.file.stream().getReader();
        try {
          while (true) {
            if (currentAbort?.signal.aborted) throw new DOMException('Aborted', 'AbortError');
            const { done, value } = await reader.read();
            if (done) break;
            if (value) streamAnalyzer.feedActivityChunk(value);
          }
        } finally {
          reader.releaseLock();
        }
        streamAnalyzer.endActivityFile();
        streamActivityDone++;
      } else if (cls.kind !== 'ignore') {
        await ingestSmallEntryText(streamAnalyzer, cls, await msg.file.text());
      }

      const counts = streamAnalyzer.getLiveCounts();
      const bytesSoFar = msg.bytesSoFar || 0;
      postProgress({
        phase: msg.phaseHint || 'messages',
        detail: `Processed ${cls.normPath}`,
        percent:
          streamTotalBytes > 0
            ? Math.min(97, Math.round((bytesSoFar / streamTotalBytes) * 94) + 3)
            : 50,
        bytesProcessed: bytesSoFar,
        totalBytes: streamTotalBytes,
        ...counts,
        activityFilesDone: streamActivityDone,
        activityFilesTotal: streamActivityTotal,
      });

      ctx.postMessage({ type: 'stream-ack', seq: msg.seq } satisfies WorkerResponse);
      return;
    }

    if (msg.type === 'stream-finish') {
      if (!streamAnalyzer) return;
      const result = streamAnalyzer.finalize(streamFormatLabel, streamStartTime);
      streamAnalyzer = null;
      postComplete(result);
      return;
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return;
    }
    const message = err instanceof Error ? err.message : String(err);
    ctx.postMessage({ type: 'error', message } satisfies WorkerResponse);
  }
};
