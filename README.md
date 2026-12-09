# Discord Checkpoint — Local Recap Analyzer

An interactive, client-side **Discord Checkpoint** experience that turns your Discord Data Package into a personal year-in-review — **100% locally in your browser with zero uploads**.

## Features

- **100% Local Processing**: All decompression and NDJSON analysis happens inside a dedicated browser Web Worker. Your messages, friends, and activity logs never leave your device.
- **Multi-GB Streaming Engine**: Streams multi-gigabyte `Activity/` telemetry logs chunk-by-chunk with constant memory overhead (~14s for an 813 MB `.zip` / 7.5+ GB uncompressed).
- **Universal Archive Support**:
  - `.zip` / ZIP64 (streaming random-access via `@zip.js/zip.js` + native `DecompressionStream`)
  - `.tar.gz`, `.tgz`, `.tar` (native streaming `DecompressionStream('gzip')` + streaming USTAR/PAX/GNU TAR parser)
  - `.7z`, `.rar`, `.tar.xz`, `.tar.bz2`, `.tar.zst` (lazy-loaded `libarchive.js` WebAssembly engine)
  - Extracted Discord Data Package **folders** (drag-and-drop or folder picker)
  - Saved **`checkpoint.json`** exports for instant reload
- **Full Recap Slides**: Messages Sent (3D wireframe sculpture), Voice Minutes, Days in Top Server, Favorite Servers, Top Group DM, Emoji Used (interactive draggable 3D cube), Games Played (3D wireframe game cases), Sidekick, Squad, and exportable Summary Card.
- **Timeframe Toggle**: Switch between **Last 365 Days** (auto-detected from your package's latest date) and **All Time**.

## Development

```bash
bun install
bun run dev
```

Build for production:

```bash
bun run build
```

## Deploying to Vercel

This repository is pre-configured with [`vercel.json`](./vercel.json) for static frontend hosting on Vercel (`bun install` + `bun run build` -> `dist/`). No server functions, environment variables, or databases are required.
