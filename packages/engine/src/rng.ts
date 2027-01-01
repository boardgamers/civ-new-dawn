import seedrandom from "seedrandom";
import type { GameState, PublicReveals, WonderCategory } from "./types.js";

export interface RngCarrier {
	seed: string;
	rngCounter: number;
}

interface ReplayCursor {
	dice: readonly number[];
	diceIdx: number;
	tiles: readonly string[];
	tileIdx: number;
	wonders: Record<WonderCategory, readonly (string | null)[]>;
	wonderIdx: Record<WonderCategory, number>;
}

let activeReplayCursor: ReplayCursor | null = null;

export function createEmptyPublicReveals(): PublicReveals {
	return {
		dice: [],
		tiles: [],
		wonders: {
			cultural: [],
			economic: [],
			military: [],
			scientific: [],
		},
	};
}

export function withReplayReveals<T>(reveals: PublicReveals, fn: () => T): T {
	const prev = activeReplayCursor;
	activeReplayCursor = {
		dice: reveals.dice,
		diceIdx: 0,
		tiles: reveals.tiles,
		tileIdx: 0,
		wonders: reveals.wonders,
		wonderIdx: {
			cultural: 0,
			economic: 0,
			military: 0,
			scientific: 0,
		},
	};
	try {
		return fn();
	} finally {
		activeReplayCursor = prev;
	}
}

export function isStrippedReplayActive(): boolean {
	return activeReplayCursor !== null;
}

function ensureReveals(state: GameState): PublicReveals {
	if (!state.publicReveals) {
		state.publicReveals = createEmptyPublicReveals();
	}
	return state.publicReveals;
}

/** Rolls a public die (1..sides), recording or replaying its revealed outcome. */
export function rollPublicDie(state: GameState, sides = 6): number {
	const reveals = ensureReveals(state);
	if (activeReplayCursor) {
		const value = activeReplayCursor.dice[activeReplayCursor.diceIdx];
		if (value === undefined) {
			throw new Error("Missing recorded die roll during stripped-state replay");
		}
		activeReplayCursor.diceIdx += 1;
		reveals.dice.push(value);
		return value;
	}
	const value = rollDie(state, sides);
	reveals.dice.push(value);
	return value;
}

/** Draws the top unexplored tile, recording or replaying its revealed tile ID. */
export function drawPublicUnexploredTile(state: GameState): string | undefined {
	if (state.unexploredTileStack.length === 0) {
		return undefined;
	}
	const reveals = ensureReveals(state);
	if (activeReplayCursor) {
		state.unexploredTileStack.pop();
		const tileId = activeReplayCursor.tiles[activeReplayCursor.tileIdx];
		if (tileId === undefined) {
			throw new Error("Missing recorded explored tile during stripped-state replay");
		}
		activeReplayCursor.tileIdx += 1;
		reveals.tiles.push(tileId);
		return tileId;
	}
	const tileId = state.unexploredTileStack.pop()!;
	reveals.tiles.push(tileId);
	return tileId;
}

/** Returns an unplaced/skipped explored tile to the bottom of the stack while keeping stripped stacks masked. */
export function returnPublicUnexploredTile(state: GameState, tileId: string): void {
	state.unexploredTileStack.unshift(activeReplayCursor ? "hidden" : tileId);
}

/** Pops the next Wonder from a category deck, recording or replaying its revealed Wonder ID. */
export function drawPublicWonder(state: GameState, cat: WonderCategory): string | null {
	const reveals = ensureReveals(state);
	if (activeReplayCursor) {
		state.wonderDecks[cat].pop();
		const idx = activeReplayCursor.wonderIdx[cat];
		const wonderId = activeReplayCursor.wonders[cat][idx] ?? null;
		activeReplayCursor.wonderIdx[cat] = idx + 1;
		reveals.wonders[cat].push(wonderId);
		return wonderId;
	}
	const wonderId = state.wonderDecks[cat].pop() ?? null;
	reveals.wonders[cat].push(wonderId);
	return wonderId;
}

/** Deterministic float in [0, 1) advancing `state.rngCounter`. */
export function nextFloat(state: RngCarrier): number {
	const prng = seedrandom(`${state.seed}#${state.rngCounter}`);
	state.rngCounter += 1;
	return prng();
}

/** Deterministic integer in [0, maxExclusive). */
export function nextInt(state: RngCarrier, maxExclusive: number): number {
	if (maxExclusive <= 0) {
		throw new Error(`nextInt requires maxExclusive > 0, got ${maxExclusive}`);
	}
	return Math.floor(nextFloat(state) * maxExclusive);
}

/** Deterministic die roll 1..sides (defaults to 1d6). */
export function rollDie(state: RngCarrier, sides = 6): number {
	return nextInt(state, sides) + 1;
}

/** Deterministic in-place Fisher-Yates shuffle. */
export function shuffle<T>(state: RngCarrier, items: T[]): T[] {
	for (let i = items.length - 1; i > 0; i -= 1) {
		const j = nextInt(state, i + 1);
		const tmp = items[i]!;
		items[i] = items[j]!;
		items[j] = tmp;
	}
	return items;
}
