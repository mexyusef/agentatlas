# OS-Level Extension Sandboxing

This document records the next implementation seam for moving beyond the current child-process plus VM extension sandbox.

## Current State

- `ExtensionRegistry` validates manifests and blocks obviously unsafe source patterns.
- Power extensions execute through `src/app/main/host/extensionSandbox.ts`.
- Isolation is process-based, but not OS-policy-enforced.

## Goal

Run non-safe extensions with OS-enforced filesystem, process, and network limits while preserving the existing control-surface contract.

## Platform Strategy

### Windows

- Launch a dedicated runner process with a restricted token and Job Object.
- Deny desktop interaction and child-process escape.
- Mount a read-only workspace projection when only `workspace.read` is granted.

### macOS

- Use `sandbox-exec` replacement strategy or App Sandbox-compatible helper target.
- Restrict filesystem bookmarks to explicit workspace paths.
- Gate network access behind a dedicated permission flag in a future SDK version.

### Linux

- Prefer `bubblewrap` or a comparable namespace-based runner.
- Bind-mount extension assets read-only.
- Bind-mount a writable scratch directory for temp output only.

## Control-Surface Seam

Keep `ExtensionRegistry.runPowerCommand()` as the stable call site and route execution through a future `ExtensionRunner` abstraction:

- `VmExtensionRunner`: current implementation.
- `OsSandboxExtensionRunner`: future platform-specific implementation.

## Minimal Code Work Needed

1. Introduce an `ExtensionRunner` interface in the main process.
2. Move child-process execution out of `ExtensionRegistry` into the runner.
3. Add manifest-to-runner policy translation for filesystem and command permissions.
4. Add operator-visible runtime provenance so the UI can distinguish VM-only from OS-sandboxed execution.

## Deferred Items

- Per-extension network policy.
- Read-only observer tokens for remote extension inspection.
- Signed extension bundles.
- Marketplace trust chain.
