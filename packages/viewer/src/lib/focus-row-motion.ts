import type { FocusType, GameState } from "civ-new-dawn-engine";

export const FOCUS_ROW_SLIDE_MS = 650;
export interface FocusRowMotion {
	played: FocusType;
	startedAt: number;
}

/** A tiny public-history gate for the keyed Focus Row's layout animation. */
export class FocusRowMotionGate {
	private previous: { seat: number; order: FocusType[]; history: string[]; round: number } | null = null;
	private current: FocusRowMotion | null = null;

	private readonly now: () => number;

	constructor(now: () => number = Date.now) {
		this.now = now;
	}

	observe(state: GameState, seat: number, enabled: boolean): FocusRowMotion | null {
		if (!enabled) {
			this.previous = null;
			this.current = null;
			return null;
		}
		const order = state.players.find((player) => player.seat === seat)?.focusRow.map((slot) => slot.focusType) ?? [];
		// Init entries contain private setup information; it is neither read nor retained.
		// Other entries are public actions/outcomes, copied as strings against in-place updates.
		const history = state.log.map((entry) => (entry.type === "init" ? "init" : JSON.stringify(entry)));
		const before = this.previous;
		this.previous = { seat, order, history, round: state.round };
		if (
			!before ||
			before.seat !== seat ||
			!before.history.every((entry, index) => entry === history[index]) ||
			state.round < before.round ||
			state.round > before.round + 1
		) {
			return (this.current = null);
		}
		const appended = state.log.slice(before.history.length);
		if (
			appended.length > 24 ||
			appended.filter((entry) => entry.type === "move").length > 8 ||
			appended.some(
				(entry) =>
					entry.type === "undo" || entry.type === "init" || (entry.type === "move" && entry.move.type === "undo")
			)
		) {
			return (this.current = null);
		}
		if (order.join() === before.order.join()) {
			// Refreshes, upgrades and rewards must not replay or interrupt an ongoing slide.
			return this.current && this.now() - this.current.startedAt < FOCUS_ROW_SLIDE_MS
				? this.current
				: (this.current = null);
		}
		const played = order[0];
		if (
			!played ||
			order.length !== 6 ||
			new Set(order).size !== 6 ||
			before.order.indexOf(played) <= 0 ||
			[played, ...before.order.filter((focus) => focus !== played)].join() !== order.join() ||
			!appended.some(
				(entry) =>
					entry.type === "move" &&
					entry.player === seat &&
					entry.move.type === `play${played[0]!.toUpperCase()}${played.slice(1)}`
			)
		) {
			return (this.current = null);
		}
		return (this.current = { played, startedAt: this.now() });
	}
}
