# Extension SDK Contract

AgentAtlas currently supports a pragmatic extension surface with explicit manifest validation and approval gates.

## Manifest

`extension.json` fields:

- `id`: unique extension identifier.
- `name`: human-readable display name.
- `version`: extension version string.
- `sdkVersion`: current supported value is `1`.
- `tier`: `safe`, `trusted`, or `power`.
- `description`: optional user-facing description.
- `main`: required for `trusted` and `power`, forbidden for `safe`.
- `permissions`: optional list of `workspace.read`, `workspace.write`, `control.invoke`.
- `contributes.nodes`: optional canvas node contributions.
- `contributes.actions`: optional power actions.

## Capability Model

The renderer exposes derived capabilities so operators can see what an extension is able to do before approval:

- `canvas-node`
- `power-command`
- `workspace-read`
- `workspace-write`
- `control-invoke`

Capabilities are derived from the manifest and permissions, not declared separately.

## Validation Rules

- Unknown permissions are blocked.
- `safe` extensions cannot execute code.
- `trusted` and `power` extensions must declare a `main` entry.
- `main` must stay inside the extension directory.
- The current runtime supports only `sdkVersion: 1`.
- Sandboxed sources are rejected if they contain disallowed constructs such as `require`, `process`, `eval`, `Function`, `WebAssembly`, or `globalThis`.

## Runtime States

Renderer status values:

- `ready`: valid, enabled, and approved if approval is required.
- `approval-required`: valid and enabled, but waiting for operator approval.
- `disabled`: valid but disabled.
- `blocked`: invalid manifest or blocked code pattern.

## Operator Expectations

- `safe` extensions are auto-approved because they contribute static UI metadata only.
- `trusted` and `power` extensions require explicit approval.
- Power commands still execute inside the current child-process plus VM sandbox and should be treated as constrained, not fully isolated.
