> Disclosure: Every line beside this one is AI generated. Including the code. This was made to spite Discord and spread awareness that yes, they DO collect your data still.

# Discord Checkpoint

An unofficial, client-side recap generator built from your Discord Data Package.

If you turned off **"Use data to personalise my Discord experience"**, Discord does not show you an official Checkpoint, even though the underlying activity (messages, voice minutes, server visits, games played, and emoji usage) is still included in your Discord Data Package.

Drop your data package into the app to generate your own recap **100% locally in your browser** — nothing is uploaded or sent to any server.

## Supported Inputs

- `.zip`, `.tar.gz`, `.tgz`, `.tar`, `.7z`, `.rar`, `.tar.xz`, `.tar.bz2`, `.tar.zst`, extracted package folders, or exported `checkpoint.json`
- Streaming Web Worker processing for large `Activity/` logs
- **Last 365 Days** and **All Time** timeframes

## Development

```bash
bun install
bun run dev
```

Build static output (`dist/`):

```bash
bun run build
```

## Disclaimer & License

This project is an independent open-source tool and is **not affiliated with, endorsed by, or connected to Discord Inc.**

Licensed under the [MIT License](./LICENSE).
