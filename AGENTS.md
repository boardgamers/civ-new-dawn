# AGENTS.md

Guidelines for working on `civ-new-dawn` (Sid Meier's Civilization: A New Dawn — Terra Incognita).

## Architecture

- Monorepo managed with `pnpm` workspaces (`packages/engine`, `packages/viewer`).
- **Unified Terra Incognita ruleset**: There is no separate base-game vs expansion toggle. Every game uses the complete Terra Incognita 2–5 player ruleset:
  - 6-slot Focus Row (`Culture`, `Economy`, `Growth`, `Industry`, `Military`, `Science`)
  - Armies, Exploration of facedown map tiles, Districts (5 types), Governments (6 types), Forts
  - 6-section Event Dial (Barbarian Spawning, 2x Barbarian Movement, 2x District Activation, 1x Government Adoption, 2x World Wonder Discount/Cycle)
  - 5 Victory Cards (2 Fort Victory Cards + 3 Standard Victory Cards), win at 4 of 5 checked at end of round before Event Dial
  - All 18 Leaders (8 Base + 10 Terra Incognita) with Unique Focus Cards
- **Determinism**: Never call `Math.random()` or `Date.now()` inside `packages/engine`. All randomness flows through `src/rng.ts` using `seedrandom` and the monotonic `state.rngCounter`.
- **Immutability on invalid moves**: Move validation runs before mutating `GameState` (or on a working clone) and throws `InvalidMoveError` from `@boardgamers/protocol/engine` on illegal moves without corrupting the caller's state.
- **Secret masking**: `stripSecret(state, viewer)` must hide `seed`, `rngCounter`, facedown map tile stack order, facedown wonder deck orders, and facedown victory deck order.

## Commands

```bash
pnpm fmt
pnpm fmt:check
pnpm lint
pnpm tsc
pnpm test
pnpm build
```
