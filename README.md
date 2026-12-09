# Discord Checkpoint

Turned off **"Use data to personalise my Discord experience"** and got locked out of Discord Checkpoint?

**Discord still collects all of it anyway.** Every message, voice minute, server visit, game session, and emoji you used is already sitting inside your Discord Data Package.

Drop your data package here to build your own Checkpoint — **100% locally in your browser**. Nothing is uploaded anywhere.

## What's supported

- `.zip`, `.tar.gz`, `.tgz`, `.tar`, `.7z`, `.rar`, `.tar.xz`, `.tar.bz2`, `.tar.zst`, extracted folders, or exported `checkpoint.json`
- Multi-GB streaming Web Worker (handles huge `Activity/` logs without blowing up memory)
- **Last 365 Days** and **All Time** timeframes

## Run locally

```bash
bun install
bun run dev
```

Build static bundle (`dist/`):

```bash
bun run build
```

## License

[MIT](./LICENSE)
