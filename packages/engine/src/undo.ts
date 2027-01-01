import { isMapEdge } from "./hex.js";
import { getExpectedActor } from "./legal-moves.js";
import { applyMove } from "./rules.js";
import type { GameState } from "./types.js";

/** JSON state equality independent of object insertion order (including saved games). */
export function sameStateValue(a: unknown, b: unknown): boolean {
	if (a === b) {
		return true;
	}
	if (a === null || b === null || typeof a !== "object" || typeof b !== "object") {
		return false;
	}
	if (Array.isArray(a) !== Array.isArray(b)) {
		return false;
	}
	const left = a as Record<string, unknown>;
	const right = b as Record<string, unknown>;
	const keys = Object.keys(left);
	return (
		keys.length === Object.keys(right).length &&
		keys.every((key) => Object.hasOwn(right, key) && sameStateValue(left[key], right[key]))
	);
}

function eligibleState(state: GameState, player: number): boolean {
	return (
		typeof state.seed === "string" &&
		state.seed.length > 0 &&
		state.ended === false &&
		state.winners.length === 0 &&
		Number.isInteger(state.rngCounter) &&
		state.rngCounter >= 0 &&
		state.players.length >= 2 &&
		state.players.length <= 5 &&
		player < state.players.length &&
		state.players.every((seat, index) => seat.seat === index && seat.dropped === false) &&
		state.log[0]?.type === "init" &&
		state.log[0].seed === state.seed
	);
}

/** Compare all secret-bearing surfaces, not just the PRNG: draws need no randomness. */
function noReveal(before: GameState, after: GameState): boolean {
	return (
		before.rngCounter === after.rngCounter &&
		before.pending?.kind !== "exploreTile" &&
		after.pending?.kind !== "exploreTile" &&
		before.pending?.kind !== "combat" &&
		after.pending?.kind !== "combat" &&
		sameStateValue(before.unexploredTileStack, after.unexploredTileStack) &&
		sameStateValue(before.placedTiles, after.placedTiles) &&
		sameStateValue(before.wonderDecks, after.wonderDecks) &&
		sameStateValue(before.wonderMarket, after.wonderMarket) &&
		sameStateValue(before.victoryDeck, after.victoryDeck)
	);
}

/** Fail closed: the host may only roll back an exact, deterministic actor handoff. */
export function canUndoHandoff(
	before: GameState,
	after: GameState,
	player: number,
	replay: (state: GameState, options: { to: number }) => GameState
): boolean {
	try {
		if (!Number.isInteger(player) || player < 0 || !eligibleState(before, player) || !eligibleState(after, player)) {
			return false;
		}
		const nextActor = getExpectedActor(after);
		if (
			before.players.length !== after.players.length ||
			before.seed !== after.seed ||
			getExpectedActor(before) !== player ||
			nextActor === player ||
			!Number.isInteger(nextActor) ||
			nextActor! < 0 ||
			nextActor! >= after.players.length ||
			after.log.length <= before.log.length ||
			!noReveal(before, after)
		) {
			return false;
		}
		if (!sameStateValue(before.log, after.log.slice(0, before.log.length))) {
			return false;
		}

		const entries = after.log.slice(before.log.length);
		if (entries.some((entry) => entry.type === "undo")) {
			return false;
		}
		const moves = entries.filter((entry) => entry.type === "move");
		if (!moves.length || moves.some((entry) => entry.player !== player || entry.automatic === true)) {
			return false;
		}
		// Generated event / roundEnd entries must be reproduced by applyMove, never
		// treated as standalone moves or silently discarded at a replay boundary.
		if (!sameStateValue(replay(after, { to: before.log.length }), before)) {
			return false;
		}
		let cursor = before;
		for (const entry of moves) {
			if (
				entry.move.type === "combatBoost" ||
				entry.move.type === "placeExploredTile" ||
				entry.move.type === "skipExplore"
			) {
				return false;
			}
			// An unplaceable tile is drawn and immediately returned to the bottom.
			// With one tile left this leaves both stack and pending prompt unchanged.
			// Conservatively reject edge-bound movement while any tiles remain.
			const actions =
				entry.move.type === "playEconomy"
					? entry.move.caravanActions
					: entry.move.type === "playMilitary"
						? entry.move.armyActions
						: [];
			if (
				cursor.unexploredTileStack.length &&
				actions.some((action) => {
					const destination = action.path.at(-1);
					return destination !== undefined && isMapEdge(cursor.map, destination);
				})
			) {
				return false;
			}
			const next = applyMove(cursor, entry.move, entry.player);
			if (!noReveal(cursor, next) || next.ended) {
				return false;
			}
			cursor = next;
		}
		return sameStateValue(cursor, after);
	} catch {
		// Malformed, stripped, obsolete or unreplayable snapshots are never eligible.
		return false;
	}
}
