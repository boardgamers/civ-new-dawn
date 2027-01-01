import { getExpectedActor } from "./legal-moves.js";
import { ALL_WONDER_CATEGORIES, type GameState, type LogEntry, type Move } from "./types.js";

/** Hard per-turn cap on same-turn undos so saved history stays strictly bounded. */
export const MAX_SAME_TURN_UNDOS = 16;

/** Collects all log indices reverted by `undo` entries within `log[0..limit)`. */
export function collectUndoneIndices(log: readonly LogEntry[], limit = log.length): Set<number> {
	const skipped = new Set<number>();
	const end = Math.min(limit, log.length);
	for (let i = 0; i < end; i += 1) {
		const entry = log[i]!;
		if (entry.type === "undo") {
			skipped.add(entry.undoneIndex);
		}
	}
	return skipped;
}

/**
 * Returns the log index of the most recent active non-final deterministic move by `seat`
 * that can be safely undone within the current turn, or `null` if none exists.
 */
export function findUndoableMoveIndex(state: GameState, seat: number): number | null {
	if (state.ended || state.cancelled) {
		return null;
	}
	if (!Number.isInteger(seat) || seat < 0 || seat >= state.players.length) {
		return null;
	}
	if (getExpectedActor(state) !== seat) {
		return null;
	}

	// Count how many undos this player has already performed in the current round's contiguous turn slice.
	let undosThisTurn = 0;
	for (let i = state.log.length - 1; i >= 1; i -= 1) {
		const entry = state.log[i]!;
		if (entry.type === "undo") {
			if (entry.player !== seat) {
				break;
			}
			undosThisTurn += 1;
		} else if (entry.type === "move") {
			if (entry.player !== seat) {
				break;
			}
		} else {
			break;
		}
	}
	if (undosThisTurn >= MAX_SAME_TURN_UNDOS) {
		return null;
	}

	const skipped = new Set<number>();
	for (let i = state.log.length - 1; i >= 1; i -= 1) {
		const entry = state.log[i]!;
		if (entry.type === "undo") {
			if (entry.player !== seat) {
				return null;
			}
			skipped.add(entry.undoneIndex);
			continue;
		}
		if (skipped.has(i)) {
			continue;
		}
		if (entry.type === "move" && entry.player === seat && entry.automatic !== true && entry.undoable === true) {
			return i;
		}
		return null;
	}

	return null;
}

/** True when `seat` can undo their latest non-final deterministic action in the current turn. */
export function canUndoSameTurn(state: GameState, seat: number | undefined): boolean {
	if (seat === undefined) {
		return false;
	}
	return findUndoableMoveIndex(state, seat) !== null;
}

/**
 * Checks whether `move` stayed on `seat`'s turn, appended exactly one move log entry,
 * and revealed zero hidden information (no RNG/rolls, no tile draws, no Wonder deck draws).
 */
export function isMoveEligibleForSameTurnUndo(before: GameState, after: GameState, seat: number, move: Move): boolean {
	if (move.type === "undo") {
		return false;
	}
	if (move.type === "combatBoost" && move.mode === "reroll") {
		return false;
	}
	if (after.ended || after.cancelled) {
		return false;
	}
	if (getExpectedActor(after) !== seat) {
		return false;
	}
	if (after.pending?.kind === "exploreTile") {
		return false;
	}
	if (after.log.length !== before.log.length + 1) {
		return false;
	}
	const last = after.log[after.log.length - 1];
	if (!last || last.type !== "move" || last.player !== seat) {
		return false;
	}
	if (before.rngCounter !== after.rngCounter) {
		return false;
	}
	if (before.unexploredTileStack.length !== after.unexploredTileStack.length) {
		return false;
	}
	for (const cat of ALL_WONDER_CATEGORIES) {
		if (before.wonderDecks[cat].length !== after.wonderDecks[cat].length) {
			return false;
		}
		if (before.wonderMarket[cat].wonderId !== after.wonderMarket[cat].wonderId) {
			return false;
		}
	}
	return true;
}
