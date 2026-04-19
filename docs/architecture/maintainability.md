# AgentAtlas Maintainability Guardrails

## Module Boundaries

### Main process

- `src/app/main/index.ts` should stay bootstrap-only.
- `src/app/main/controlSurface/` owns command/query registration and invocation.
- `src/app/main/runtime/` owns process/session runtime behavior.
- `src/app/main/services/` owns external tool access, discovery, health synthesis, git queries, and usage aggregation.

### Persistence

- `src/platform/persistence/sqlite/store.ts` owns durable truth.
- Store methods should persist and query state, not render UI decisions.
- Derived operational summaries that need external tools should live in services, not in the store.

### Renderer

- `src/app/renderer/App.tsx` should orchestrate screens and state wiring only.
- Complex panes and modals should move into `src/app/renderer/components/`.
- The renderer should not reconstruct domain logic that can be returned from the control surface.

### Shared contracts

- `src/shared/types/app.ts` owns transport-safe data shapes.
- `src/shared/contracts/controlSurface.ts` remains the only command/query contract surface.

## Review Rules

- Add a control-surface command/query before adding renderer-only behavior for durable features.
- Keep OS and filesystem access inside main-process services.
- Prefer store or service methods over large inline callbacks in React components.
- Split files before they become difficult to navigate. Treat ~700 lines as a warning sign.

## Feature Pattern

For most new features:

1. extend shared types
2. add or extend store/service logic
3. expose through control-surface handlers
4. consume from preload API
5. render in React
