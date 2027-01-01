import {
	collectUndoneIndices,
	hexKey,
	LEADER_BY_ID,
	type GameState,
	type HexCoord,
	type HexKey,
	type LogEntry,
	wrapper,
} from "civ-new-dawn-engine";
import type { HexHighlight } from "./ui-helpers.js";

export interface RecapRange {
	/** Inclusive log index of the first unseen/recap entry (>= 1). */
	from: number;
	/** Exclusive log index (= state.log.length). */
	to: number;
	/** Number of log entries in this range. */
	count: number;
}

export interface RecapFrame {
	id: string;
	round: number;
	title: string;
	actorSeat: number | null;
	summaries: string[];
	endLogIndex: number;
	state: GameState;
	highlights: Map<HexKey, HexHighlight>;
	focusCoord: HexCoord | null;
}

export function canDeterministicReplay(state: GameState | null | undefined): boolean {
	if (!state) {
		return false;
	}
	const first = state.log[0];
	if (!first || first.type !== "init") {
		return false;
	}
	return Boolean(first.seed || state.replayBase);
}

/**
 * Finds the log slice since the viewer's own last move (or last up to 10 entries for spectators).
 */
export function findSinceLastTurnRange(state: GameState, viewerSeat: number | undefined): RecapRange | null {
	if (state.log.length <= 1 || !canDeterministicReplay(state)) {
		return null;
	}

	if (viewerSeat !== undefined && state.players[viewerSeat]) {
		let lastOwnMove = -1;
		for (let i = state.log.length - 1; i >= 1; i -= 1) {
			const entry = state.log[i]!;
			if (entry.type === "move" && entry.player === viewerSeat) {
				lastOwnMove = i;
				break;
			}
		}
		const from = lastOwnMove >= 1 ? lastOwnMove + 1 : 1;
		if (from >= state.log.length) {
			return null;
		}
		return { from, to: state.log.length, count: state.log.length - from };
	}

	// Spectator: show recent up to 10 log entries
	const from = Math.max(1, state.log.length - 10);
	return { from, to: state.log.length, count: state.log.length - from };
}

/**
 * Computes map highlights & a focal coordinate describing everything that changed between `before` and `after`.
 */
export function diffStatesForHighlights(
	before: GameState,
	after: GameState
): { highlights: Map<HexKey, HexHighlight>; focusCoord: HexCoord | null } {
	const highlights = new Map<HexKey, HexHighlight>();
	let focusCoord: HexCoord | null = null;
	let focusPriority = 0;

	const mark = (coord: HexCoord, hl: HexHighlight, priority: number) => {
		const key = hexKey(coord);
		const existing = highlights.get(key);
		if (!existing || priority >= focusPriority) {
			highlights.set(key, hl);
		}
		if (priority > focusPriority) {
			focusPriority = priority;
			focusCoord = coord;
		}
	};

	for (const [key, spAfter] of Object.entries(after.map)) {
		const spBefore = before.map[key];
		if (!spBefore) {
			mark(spAfter.coord, { kind: "explore", label: "NEW" }, 3);
			continue;
		}
		if (spAfter.city && !spBefore.city) {
			mark(spAfter.coord, { kind: "selected", label: "CITY" }, 8);
		} else if (spAfter.city && spBefore.city && spAfter.city.wonders.length > spBefore.city.wonders.length) {
			mark(spAfter.coord, { kind: "selected", label: "WONDER" }, 9);
		} else if (spAfter.city && spBefore.city && spAfter.city.owner !== spBefore.city.owner) {
			mark(spAfter.coord, { kind: "attack", label: "CAPTURED" }, 9);
		}
		if (
			spAfter.district &&
			(!spBefore.district ||
				spAfter.district.owner !== spBefore.district.owner ||
				spAfter.district.type !== spBefore.district.type)
		) {
			mark(spAfter.coord, { kind: "selected", label: "DIST" }, 7);
		}
		if (spAfter.fort && spBefore.fort && spAfter.fort.owner !== spBefore.fort.owner) {
			mark(spAfter.coord, { kind: "attack", label: "FORT" }, 8);
		}
		if (spAfter.control && !spBefore.control) {
			mark(spAfter.coord, { kind: "target", label: "CTRL" }, 4);
		} else if (
			spAfter.control &&
			spBefore.control &&
			(spAfter.control.owner !== spBefore.control.owner || spAfter.control.reinforced !== spBefore.control.reinforced)
		) {
			mark(spAfter.coord, { kind: "target", label: spAfter.control.reinforced ? "REINF" : "CTRL" }, 5);
		}
		if (spBefore.control && !spAfter.control && !spAfter.city && !spAfter.district) {
			mark(spAfter.coord, { kind: "attack", label: "LOST" }, 5);
		}
	}

	// Units that spawned or moved
	const beforeUnits = new Map(before.units.map((u) => [u.id, hexKey(u.pos)]));
	for (const u of after.units) {
		const prevKey = beforeUnits.get(u.id);
		const curKey = hexKey(u.pos);
		if (prevKey !== curKey) {
			mark(u.pos, { kind: "move", label: u.kind === "army" ? "ARMY" : "CARAVAN" }, 6);
		}
	}

	// Barbarians that spawned or moved
	const beforeBarbs = new Map(before.barbarians.map((b) => [b.id, hexKey(b.pos)]));
	for (const b of after.barbarians) {
		if (beforeBarbs.get(b.id) !== hexKey(b.pos)) {
			mark(b.pos, { kind: "attack", label: "BARB" }, 5);
		}
	}

	return { highlights, focusCoord };
}

function entrySummary(entry: LogEntry): string {
	return "summary" in entry ? entry.summary : (entry.simple ?? "Game started");
}

function entryRound(entry: LogEntry, fallback: number): number {
	return "round" in entry ? entry.round : fallback;
}

/**
 * Builds step-by-step recap frames for the log range `[from, to)` by replaying each step boundary
 * and diffing consecutive public board states.
 */
export function buildRecapFrames(state: GameState, from: number, to: number): RecapFrame[] {
	if (!canDeterministicReplay(state) || from >= to || from < 1) {
		return [];
	}

	// Group contiguous non-move event/roundEnd/gameEnd entries into a single Event Dial frame.
	interface RawGroup {
		start: number;
		end: number; // exclusive
		kind: "move" | "drop" | "events";
		actorSeat: number | null;
		round: number;
		summaries: string[];
	}

	const undone = collectUndoneIndices(state.log, to);
	const groups: RawGroup[] = [];
	let i = from;
	while (i < to) {
		const entry = state.log[i]!;
		if (entry.type === "undo" || undone.has(i)) {
			i += 1;
			continue;
		}
		if (entry.type === "move" || entry.type === "drop") {
			groups.push({
				start: i,
				end: i + 1,
				kind: entry.type,
				actorSeat: entry.player,
				round: entry.round,
				summaries: [entrySummary(entry)],
			});
			i += 1;
			continue;
		}
		const start = i;
		const summaries: string[] = [];
		const round = entryRound(entry, state.round);
		while (
			i < to &&
			state.log[i]!.type !== "move" &&
			state.log[i]!.type !== "drop" &&
			state.log[i]!.type !== "undo" &&
			!undone.has(i)
		) {
			summaries.push(entrySummary(state.log[i]!));
			i += 1;
		}
		groups.push({
			start,
			end: i,
			kind: "events",
			actorSeat: null,
			round,
			summaries,
		});
	}

	const frames: RecapFrame[] = [];
	let prevState = wrapper.replay(state, { to: from });

	for (const group of groups) {
		const nextState = wrapper.replay(state, { to: group.end });
		const { highlights, focusCoord } = diffStatesForHighlights(prevState, nextState);
		let title = `Round ${group.round} · Event Dial`;
		if (group.actorSeat !== null) {
			const player = nextState.players[group.actorSeat];
			if (player) {
				const civ = LEADER_BY_ID[player.leader].civilization;
				title = group.kind === "drop" ? `Round ${group.round} · ${civ} dropped` : `Round ${group.round} · ${civ}`;
			}
		}
		frames.push({
			id: `recap:${group.start}:${group.end}`,
			round: group.round,
			title,
			actorSeat: group.actorSeat,
			summaries: group.summaries.slice(0, 5),
			endLogIndex: group.end,
			state: nextState,
			highlights,
			focusCoord,
		});
		prevState = nextState;
	}

	return frames;
}

/** Stable public storage key for tracking which log index the viewer has already seen. */
export function getRecapStorageKey(state: GameState, viewerSeat: number | undefined): string {
	const leaders = state.players.map((p) => p.leader).join(",");
	const firstTile = state.placedTiles[0]?.tileId ?? "map";
	const vc = state.victoryCards.map((v) => v.cardId).join(",");
	return `cnd:recap-seen:${state.players.length}:${leaders}:${firstTile}:${vc}:${viewerSeat ?? "spec"}`;
}

export function readRecapSeenIndex(state: GameState, viewerSeat: number | undefined): number {
	try {
		const raw = localStorage.getItem(getRecapStorageKey(state, viewerSeat));
		const parsed = raw ? Number.parseInt(raw, 10) : 0;
		return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
	} catch {
		return 0;
	}
}

export function writeRecapSeenIndex(state: GameState, viewerSeat: number | undefined, logIndex: number): void {
	try {
		localStorage.setItem(getRecapStorageKey(state, viewerSeat), String(logIndex));
	} catch {
		// Private browsing or sandboxed iframes may block storage.
	}
}
