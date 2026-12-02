import seedrandom from "seedrandom";

export interface RngCarrier {
	seed: string;
	rngCounter: number;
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
