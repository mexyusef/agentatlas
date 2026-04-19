# Release Checklist

## Build

1. Run `pnpm check`
2. Run `pnpm test`
3. Run `pnpm package:dir`
4. Run `node scripts/release-audit.mjs`

## Manual Smoke

1. Launch the app and verify the main workspace loads
2. Create a terminal node and confirm typing, `Enter`, and scrolling work
3. Create and remove a note/task node
4. Expand a node with `Large`, then `Reset`, then `Esc`
5. Collapse and expand both side rails
6. Open a browser node and navigate to a valid URL

## Publish

1. Verify `LICENSE`, `README.md`, and `package.json` metadata
2. Verify the GitHub repository URL and issue tracker URL are current
3. Verify `dist/win-unpacked/` launches before creating the installer
4. Tag the release and publish the source archive or installer
