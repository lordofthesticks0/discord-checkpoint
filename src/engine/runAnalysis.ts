import type { CheckpointData } from '../types';
import { classifyPackageEntry, detectArchiveFormat } from './formatDetect';
import type { AnalysisResult, LiveProgress, TimeframeMode } from './discordAnalyzer';
import type { WorkerRequest, WorkerResponse } from './analyzer.worker';

export interface HydratedCheckpoint {
  data: CheckpointData;
  meta: {
    hasActivity: boolean;
    elapsedMs: number;
    archiveFormat: string;
    sourceName: string;
    warnings: string[];
  };
  revokeUrls: () => void;
}

export interface AnalysisCallbacks {
  onProgress: (p: LiveProgress) => void;
}

export interface RunningAnalysis {
  promise: Promise<HydratedCheckpoint>;
  cancel: () => void;
}

function hydrateResult(
  result: AnalysisResult,
  sourceName: string,
  warnings: string[] = [],
): HydratedCheckpoint {
  const createdUrls: string[] = [];
  const data: CheckpointData = structuredClone(result.data);

  if (result.embeddedBlobs.userAvatar) {
    const { bytes, mime } = result.embeddedBlobs.userAvatar;
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mime });
    const url = URL.createObjectURL(blob);
    createdUrls.push(url);
    data.user.avatar_url = url;
  }

  const guildIconUrls: Record<string, string> = {};
  for (const [gid, icon] of Object.entries(result.embeddedBlobs.guildIcons)) {
    const blob = new Blob([icon.bytes.buffer as ArrayBuffer], { type: icon.mime });
    const url = URL.createObjectURL(blob);
    createdUrls.push(url);
    guildIconUrls[gid] = url;
  }

  if (data.top_server && guildIconUrls[data.top_server.id]) {
    data.top_server.icon_url = guildIconUrls[data.top_server.id];
  }
  for (const srv of data.favorite_servers) {
    if (guildIconUrls[srv.id]) {
      srv.icon_url = guildIconUrls[srv.id];
    }
  }

  return {
    data,
    meta: {
      ...result.meta,
      sourceName,
      warnings,
    },
    revokeUrls: () => {
      for (const u of createdUrls) {
        URL.revokeObjectURL(u);
      }
    },
  };
}

function createWorker(): Worker {
  return new Worker(new URL('./analyzer.worker.ts', import.meta.url), { type: 'module' });
}

function validateCheckpointJson(raw: unknown): CheckpointData {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid JSON file.');
  }
  const obj = raw as Record<string, unknown>;
  if (!obj.period || !obj.user || !obj.messages || !obj.voice || !obj.emojis || !obj.games) {
    throw new Error(
      'This JSON file is not a valid Discord Checkpoint export. Drop your Discord Data Package archive (.zip, .tar.gz, .7z, .rar) instead.',
    );
  }
  return obj as unknown as CheckpointData;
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

/**
 * Runs local analysis on a single compressed archive (.zip, .tar.gz, .tgz, .tar, .7z, .rar, .tar.xz, .tar.bz2, .tar.zst)
 * or a previously exported checkpoint.json file.
 */
export function startArchiveAnalysis(
  file: File,
  timeframe: TimeframeMode,
  callbacks: AnalysisCallbacks,
): RunningAnalysis {
  let cancelled = false;
  let worker: Worker | null = null;
  let activeLibarchiveClose: (() => Promise<void>) | null = null;

  const cancel = () => {
    cancelled = true;
    if (worker) {
      worker.postMessage({ type: 'cancel' } satisfies WorkerRequest);
      worker.terminate();
      worker = null;
    }
    if (activeLibarchiveClose) {
      void activeLibarchiveClose();
      activeLibarchiveClose = null;
    }
  };

  const promise = (async (): Promise<HydratedCheckpoint> => {
    const t0 = performance.now();
    const format = await detectArchiveFormat(file);
    if (cancelled) throw new DOMException('Aborted', 'AbortError');

    if (format === 'checkpoint-json') {
      const text = await file.text();
      const parsed = validateCheckpointJson(JSON.parse(text));
      return {
        data: parsed,
        meta: {
          hasActivity: parsed.has_activity_data ?? true,
          elapsedMs: Math.round(performance.now() - t0),
          archiveFormat: 'JSON',
          sourceName: file.name,
          warnings: [],
        },
        revokeUrls: () => {},
      };
    }

    if (format === 'unknown') {
      throw new Error(
        `Unsupported file "${file.name}". Drop a compressed archive (.zip, .tar.gz, .tgz, .tar, .7z, .rar, .tar.xz, .tar.bz2, .tar.zst), an extracted folder, or a checkpoint.json.`,
      );
    }

    // Fast native streaming paths inside our Analyzer Web Worker (.zip, .tar.gz, .tar)
    if (format === 'zip' || format === 'tar-gz' || format === 'tar') {
      return await new Promise<HydratedCheckpoint>((resolve, reject) => {
        worker = createWorker();
        worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
          const msg = ev.data;
          if (msg.type === 'progress') {
            callbacks.onProgress(msg.progress);
          } else if (msg.type === 'complete') {
            worker?.terminate();
            worker = null;
            resolve(hydrateResult(msg.result, file.name));
          } else if (msg.type === 'error') {
            worker?.terminate();
            worker = null;
            reject(new Error(msg.message));
          }
        };
        worker.onerror = (err) => {
          worker?.terminate();
          worker = null;
          reject(new Error(err.message || 'Worker failed while processing archive.'));
        };

        worker.postMessage({
          type: 'analyze-archive',
          file,
          format,
          timeframe,
        } satisfies WorkerRequest);
      });
    }

    // Universal WASM fallback via libarchive.js (.7z, .rar, .tar.xz, .tar.bz2, .tar.zst, etc.)
    callbacks.onProgress({
      phase: 'reading-index',
      detail: `Loading WebAssembly archive engine for ${file.name}…`,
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

    const { Archive } = await import('libarchive.js');
    Archive.init({ workerUrl: '/libarchive/worker-bundle.js' });

    const archive = await Archive.open(file);
    activeLibarchiveClose = () => archive.close();
    if (cancelled) {
      await archive.close();
      throw new DOMException('Aborted', 'AbortError');
    }

    const warnings: string[] = [];
    const rawList = await archive.getFilesArray();

    type LibItem = {
      path: string;
      size: number;
      lastModified: number;
      extract: () => Promise<File>;
      cls: ReturnType<typeof classifyPackageEntry>;
    };

    const accountItems: LibItem[] = [];
    const channelItems: LibItem[] = [];
    const messageItems: LibItem[] = [];
    const activityItems: LibItem[] = [];
    let latestModMs = 0;

    for (const row of rawList) {
      const fobj = row.file;
      if (!fobj || typeof fobj === 'string' || typeof fobj.extract !== 'function') continue;
      const fullPath = `${row.path}${fobj.name}`;
      const cls = classifyPackageEntry(fullPath);
      if (cls.kind === 'ignore') continue;

      const lastMod = typeof fobj.lastModified === 'number' ? fobj.lastModified : 0;
      if (lastMod > latestModMs) latestModMs = lastMod;

      const item: LibItem = {
        path: fullPath,
        size: typeof fobj.size === 'number' ? fobj.size : 0,
        lastModified: lastMod,
        extract: () => fobj.extract(),
        cls,
      };

      if (
        cls.kind === 'user-json' ||
        cls.kind === 'user-avatar' ||
        cls.kind === 'servers-index' ||
        cls.kind === 'guild-json' ||
        cls.kind === 'guild-icon'
      ) {
        accountItems.push(item);
      } else if (cls.kind === 'channel-json') {
        channelItems.push(item);
      } else if (cls.kind === 'messages-json' || cls.kind === 'messages-csv') {
        messageItems.push(item);
      } else if (cls.kind === 'activity-ndjson') {
        activityItems.push(item);
      }
    }

    if (accountItems.length === 0 && messageItems.length === 0 && activityItems.length === 0) {
      await archive.close();
      throw new Error(
        'No Discord Data Package files found in this archive. Make sure it contains Account/, Messages/, Servers/, or Activity/.',
      );
    }

    activityItems.sort((a, b) => activityPriority(a.cls.id) - activityPriority(b.cls.id));

    // WASM 32-bit heap safety guard: skip individual entries > 1.2 GB in .7z/.rar to avoid WASM OOM
    const WASM_SAFE_MAX_BYTES = 1_200_000_000;
    const safeActivityItems: LibItem[] = [];
    for (const item of activityItems) {
      if (item.size > WASM_SAFE_MAX_BYTES) {
        warnings.push(
          `Skipped ${item.cls.normPath} (${(item.size / 1e9).toFixed(2)} GB) — WebAssembly cannot buffer >1.2 GB per entry in .7z/.rar. Use .zip, .tar.gz, or an extracted folder for unlimited multi-GB streaming.`,
        );
      } else {
        safeActivityItems.push(item);
      }
    }

    const totalWorkBytes =
      accountItems.reduce((s, x) => s + x.size, 0) +
      channelItems.reduce((s, x) => s + x.size, 0) +
      messageItems.reduce((s, x) => s + x.size, 0) +
      safeActivityItems.reduce((s, x) => s + x.size, 0);

    worker = createWorker();
    let pendingAckResolve: (() => void) | null = null;
    let finishResolve!: (r: AnalysisResult) => void;
    let finishReject!: (e: Error) => void;

    const workerDone = new Promise<AnalysisResult>((res, rej) => {
      finishResolve = res;
      finishReject = rej;
    });

    worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
      const msg = ev.data;
      if (msg.type === 'progress') {
        callbacks.onProgress(msg.progress);
      } else if (msg.type === 'stream-ack') {
        pendingAckResolve?.();
        pendingAckResolve = null;
      } else if (msg.type === 'complete') {
        finishResolve(msg.result);
      } else if (msg.type === 'error') {
        finishReject(new Error(msg.message));
      }
    };
    worker.onerror = (err) => {
      finishReject(new Error(err.message || 'Worker error during archive processing.'));
    };

    const extLabel = file.name.split('.').pop()?.toUpperCase() || 'ARCHIVE';
    worker.postMessage({
      type: 'stream-start',
      timeframe,
      formatLabel: extLabel,
      totalBytes: totalWorkBytes,
      activityFilesTotal: safeActivityItems.length,
    } satisfies WorkerRequest);

    let seq = 0;
    let bytesSoFar = 0;

    const sendItem = async (item: LibItem, phaseHint: LiveProgress['phase']) => {
      if (cancelled || !worker) throw new DOMException('Aborted', 'AbortError');
      const extracted = await item.extract();
      if (cancelled || !worker) throw new DOMException('Aborted', 'AbortError');
      bytesSoFar += extracted.size || item.size;
      const mySeq = ++seq;
      const ackPromise = new Promise<void>((res) => {
        pendingAckResolve = res;
      });
      worker.postMessage({
        type: 'stream-entry',
        seq: mySeq,
        path: item.path,
        file: extracted,
        mtimeMs: item.lastModified,
        phaseHint,
        bytesSoFar,
      } satisfies WorkerRequest);
      await ackPromise;
    };

    try {
      for (const item of accountItems) await sendItem(item, 'account');
      for (const item of channelItems) await sendItem(item, 'messages');
      for (const item of messageItems) await sendItem(item, 'messages');

      const endDayHint =
        latestModMs >= 1420070400000 ? new Date(latestModMs).toISOString().slice(0, 10) : null;
      worker.postMessage({
        type: 'stream-lock-window',
        endDayHint,
      } satisfies WorkerRequest);

      for (const item of safeActivityItems) await sendItem(item, 'activity');

      worker.postMessage({ type: 'stream-finish' } satisfies WorkerRequest);
      const result = await workerDone;
      return hydrateResult(result, file.name, warnings);
    } finally {
      await archive.close();
      activeLibarchiveClose = null;
      worker?.terminate();
      worker = null;
    }
  })();

  return { promise, cancel };
}

/**
 * Runs local analysis on an already-extracted Discord Data Package folder
 * (either from <input webkitdirectory> or drag-and-drop folder traversal).
 */
export function startFolderAnalysis(
  files: { file: File; path: string }[],
  folderName: string,
  timeframe: TimeframeMode,
  callbacks: AnalysisCallbacks,
): RunningAnalysis {
  let worker: Worker | null = createWorker();

  const cancel = () => {
    if (worker) {
      worker.postMessage({ type: 'cancel' } satisfies WorkerRequest);
      worker.terminate();
      worker = null;
    }
  };

  const promise = new Promise<HydratedCheckpoint>((resolve, reject) => {
    if (!worker) {
      reject(new Error('Worker initialization failed.'));
      return;
    }
    worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
      const msg = ev.data;
      if (msg.type === 'progress') {
        callbacks.onProgress(msg.progress);
      } else if (msg.type === 'complete') {
        worker?.terminate();
        worker = null;
        resolve(hydrateResult(msg.result, folderName));
      } else if (msg.type === 'error') {
        worker?.terminate();
        worker = null;
        reject(new Error(msg.message));
      }
    };
    worker.onerror = (err) => {
      worker?.terminate();
      worker = null;
      reject(new Error(err.message || 'Worker failed while scanning folder.'));
    };

    worker.postMessage({
      type: 'analyze-folder',
      files,
      timeframe,
    } satisfies WorkerRequest);
  });

  return { promise, cancel };
}

/** Recursively collects File + relative path pairs from a dropped DataTransferItemList */
export async function extractDroppedItems(
  dataTransfer: DataTransfer,
): Promise<{ kind: 'file'; file: File } | { kind: 'folder'; files: { file: File; path: string }[]; name: string } | null> {
  const items = Array.from(dataTransfer.items || []);
  const entries: FileSystemEntry[] = [];

  for (const item of items) {
    if (item.kind !== 'file') continue;
    const entry = item.webkitGetAsEntry?.();
    if (entry) entries.push(entry);
  }

  // If a single regular file was dropped, treat it as an archive or JSON
  if (entries.length === 1 && entries[0].isFile) {
    const file = dataTransfer.files[0];
    return file ? { kind: 'file', file } : null;
  }

  // Otherwise recursively traverse directories/multiple files
  if (entries.length > 0 && entries.some((e) => e.isDirectory || entries.length > 1)) {
    const collected: { file: File; path: string }[] = [];

    const readEntry = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
      if (entry.isFile) {
        const fileEntry = entry as FileSystemFileEntry;
        const file = await new Promise<File>((res, rej) => fileEntry.file(res, rej));
        collected.push({ file, path: prefix ? `${prefix}/${entry.name}` : entry.name });
      } else if (entry.isDirectory) {
        const dirEntry = entry as FileSystemDirectoryEntry;
        const dirReader = dirEntry.createReader();
        const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
        const children: FileSystemEntry[] = [];
        // readEntries may return batches of 100 — loop until empty
        while (true) {
          const batch = await new Promise<FileSystemEntry[]>((res, rej) =>
            dirReader.readEntries(res, rej),
          );
          if (batch.length === 0) break;
          children.push(...batch);
        }
        for (const child of children) {
          await readEntry(child, nextPrefix);
        }
      }
    };

    for (const entry of entries) {
      await readEntry(entry, '');
    }

    const folderName = entries.length === 1 ? entries[0].name : 'Discord Package Folder';
    return { kind: 'folder', files: collected, name: folderName };
  }

  // Fallback for browsers without webkitGetAsEntry
  if (dataTransfer.files.length === 1) {
    return { kind: 'file', file: dataTransfer.files[0] };
  }
  if (dataTransfer.files.length > 1) {
    const files = Array.from(dataTransfer.files).map((f) => ({
      file: f,
      path: f.webkitRelativePath || f.name,
    }));
    return { kind: 'folder', files, name: 'Discord Package Folder' };
  }
  return null;
}
