# Sid Meier's Civilization: A New Dawn — Terra Incognita

Unofficial open-source implementation of **Sid Meier's Civilization: A New Dawn** with the unified **Terra Incognita** ruleset for [boardgamers.space](https://boardgamers.space).

## Packages

- `packages/engine` (`civ-new-dawn-engine`): Pure, deterministic, JSON-serializable TypeScript rules engine implementing the `@boardgamers/protocol/engine` contract (2–5 players, 6-slot Focus Row with Growth, Armies, Exploration, Districts, Governments, Forts, 6-section Event Dial, 5 Victory Cards / 4-to-win, City-States, World Wonders, and all 18 Leaders).
- `packages/viewer` (`civ-new-dawn-viewer`): Interactive Svelte 5 viewer communicating over `@boardgamers/protocol` (IIFE bundle + local dev harness with AI opponents).

## Development

Requirements: Node `>=24`, `pnpm`.

```bash
pnpm install
pnpm dev      # Launch interactive Svelte 5 viewer + local dev backend
pnpm check    # fmt:check, lint, tsc, test, build
```
