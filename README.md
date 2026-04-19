# AgentAtlas

AgentAtlas is an Electron-based infinite-canvas workspace for running shell agents, collecting context, reviewing outputs, and coordinating parallel work from a single operational surface.

![AgentAtlas application screenshot](docs/screenshot.png)

## What It Does

- Launch and manage live shell sessions directly on the canvas
- Organize work with task, note, terminal, browser, document, and extension nodes
- Package context into agent sessions through attached workspace artifacts
- Switch between spaces, panel layouts, and archived workspace snapshots
- Expose a loopback remote control surface with token-based access
- Run extensions with permission-aware sandboxing

## Current Highlights

- PTY-backed terminal runtime with recovery and stdio fallback
- Dedicated host supervisor process for runtime isolation
- Extension sandbox execution with explicit permission controls and timeout enforcement
- Desktop UI plus browser-accessible remote shell surface
- Saved themes, layout presets, panel mode, and workspace preferences

## Tech Stack

- Electron
- React 19
- TypeScript
- React Flow
- xterm.js
- better-sqlite3

## Project Structure

```text
src/
  app/
    main/       Electron main process, runtime, services, remote control
    preload/    Secure preload bridge
    renderer/   React canvas UI
  platform/
    persistence/sqlite/
  shared/
    contracts/  Shared IPC and control-surface contracts
    types/      Shared application types
extensions/     Built-in extension manifests and scripts
docs/           Release notes, architecture docs, screenshot
scripts/        Repository and release automation
```

## Getting Started

### Prerequisites

- Node.js 22 or newer
- pnpm 9 or newer
- Windows is the primary target for packaged builds

### Development

```bash
pnpm install
pnpm dev
```

### Quality Checks

```bash
pnpm check
pnpm test
pnpm release:check
```

`pnpm release:check` runs TypeScript validation, tests, an unpacked Electron package build, and the repository audit defined in [docs/release-checklist.md](docs/release-checklist.md).

### Build

```bash
pnpm build
pnpm dist:win
```

## Repository Notes

- Generated outputs such as `node_modules/`, `dist/`, `out/`, coverage data, and temporary probe files are intentionally ignored
- Architecture notes live in [docs/architecture](docs/architecture)
- Built-in extensions are stored in [extensions](extensions)

## Diagnostics

AgentAtlas writes runtime diagnostics to Electron's log directory as `agentatlas.log`, including main-process crashes, unhandled rejections, renderer crashes, and unresponsive window events.

For renderer hotspot tracing during development, enable:

```js
localStorage.setItem('agentatlas:perf', '1')
```

Then reload the app and inspect the DevTools console.

## License

[MIT](LICENSE)

Copyright (c) 2026 Yusef Ulum
