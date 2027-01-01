import type { AchievementManifest, Engine, EngineContext, SeatAchievements } from "@boardgamers/protocol/engine";
import { achievementDefinitions as getAchievementManifest, evaluateAchievements } from "./achievements.js";
import { moveAICore } from "./ai.js";
import { LEADER_BY_ID } from "./content/leaders.js";
import {
	compareRankingTuples,
	countPlayerFriendlySpaces,
	getPlayerRankingTuple,
	getPlayerVictoryCardCount,
} from "./helpers.js";
import { getExpectedActor, getLegalMoves } from "./legal-moves.js";
import { createEmptyPublicReveals, withReplayReveals } from "./rng.js";
import { applyMove, dropPlayerCore } from "./rules.js";
import { initGame } from "./setup.js";
import { canUndoHandoff } from "./undo.js";
import {
	ALL_WONDER_CATEGORIES,
	type GameOptions,
	type GameState,
	type LogEntry,
	type Move,
	type WonderCategory,
} from "./types.js";

export async function init(
	players: number,
	_expansions: string[],
	options: Record<string, unknown>,
	seed: string,
	_creator?: number,
	_context?: EngineContext
): Promise<GameState> {
	const gameOptions: GameOptions = {};
	if (options?.leaderDraft === true) {
		gameOptions.leaderDraft = true;
	}
	if (typeof options?.maxRounds === "number" && Number.isInteger(options.maxRounds) && options.maxRounds > 0) {
		gameOptions.maxRounds = options.maxRounds;
	}
	return initGame(players, gameOptions, seed);
}

export async function move(data: GameState, mv: Move, player: number, _context?: EngineContext): Promise<GameState> {
	return applyMove(data, mv, player);
}

export function ended(data: GameState): boolean {
	return data.ended || data.cancelled === true;
}

export function scores(data: GameState): number[] {
	return data.players.map((p) => {
		const vc = getPlayerVictoryCardCount(data, p.seat);
		const wonders = p.wonders.length;
		const friendly = countPlayerFriendlySpaces(data, p.seat);
		return vc * 100 + wonders * 10 + friendly;
	});
}

export function rankings(data: GameState): number[] {
	const tuples = data.players.map((p) => ({
		seat: p.seat,
		tuple: getPlayerRankingTuple(data, p.seat),
		dropped: p.dropped,
	}));

	const sorted = [...tuples].sort((a, b) => {
		if (a.dropped !== b.dropped) {
			return a.dropped ? 1 : -1;
		}
		return compareRankingTuples(a.tuple, b.tuple);
	});

	const ranks = Array.from<number>({ length: data.players.length }).fill(1);
	for (let i = 0; i < sorted.length; i += 1) {
		const cur = sorted[i]!;
		if (i === 0) {
			ranks[cur.seat] = 1;
		} else {
			const prev = sorted[i - 1]!;
			const sameRank = cur.dropped === prev.dropped && compareRankingTuples(cur.tuple, prev.tuple) === 0;
			ranks[cur.seat] = sameRank ? ranks[prev.seat]! : i + 1;
		}
	}
	return ranks;
}

export async function dropPlayer(data: GameState, player: number, _context?: EngineContext): Promise<GameState> {
	return dropPlayerCore(data, player);
}

export function currentPlayer(data: GameState): number | number[] | undefined {
	return ended(data) ? undefined : getExpectedActor(data);
}

export function logLength(data: GameState): number {
	return data.log.length;
}

export function canUndoMove(before: GameState, after: GameState, player: number): boolean {
	return canUndoHandoff(before, after, player, replay);
}

function maskLogEntry(entry: LogEntry): LogEntry {
	if (entry.type === "init") {
		return { ...entry, seed: "" };
	}
	return entry;
}

export interface LogSliceOptions {
	player?: number;
	start?: number;
	end?: number;
}

export interface LogSliceResult {
	log: LogEntry[];
	availableMoves?: Move[];
}

export function logSlice(data: GameState, options?: LogSliceOptions): LogSliceResult {
	const start = Math.max(0, options?.start ?? 0);
	const end = options?.end ?? data.log.length;
	const log = data.log.slice(start, end).map(maskLogEntry);
	const result: LogSliceResult = { log };
	if (!ended(data) && options?.end === undefined && options?.player !== undefined && options.player >= 0) {
		result.availableMoves = getLegalMoves(data, options.player);
	}
	return result;
}

/**
 * Masks secret information before sending GameState to clients:
 * - hides PRNG `seed` and `rngCounter`
 * - hides facedown `unexploredTileStack` order & identities (preserves length)
 * - hides facedown `wonderDecks` orders & identities (preserves lengths)
 * - hides facedown `victoryDeck` order & identities (preserves length)
 * - hides `seed` inside the `init` log entry
 */
export function stripSecret(data: GameState, _player?: number, _context?: EngineContext): GameState {
	const maskedWonderDecks = Object.fromEntries(
		ALL_WONDER_CATEGORIES.map((cat: WonderCategory) => [cat, data.wonderDecks[cat].map(() => "hidden")])
	) as Record<WonderCategory, string[]>;

	return {
		...structuredClone(data),
		seed: "",
		rngCounter: 0,
		unexploredTileStack: data.unexploredTileStack.map(() => "hidden"),
		wonderDecks: maskedWonderDecks,
		victoryDeck: data.victoryDeck.map(() => "hidden"),
		log: data.log.map(maskLogEntry),
	};
}

export async function moveAI(data: GameState, player: number): Promise<GameState> {
	return moveAICore(data, player);
}

export function round(data: GameState): number {
	return data.round;
}

export function cancelled(data: GameState): boolean {
	return data.cancelled === true;
}

export function achievementDefinitions(): AchievementManifest {
	return getAchievementManifest();
}

export function achievements(data: GameState): SeatAchievements[] {
	return evaluateAchievements(data);
}

export function canLaunchAnalysisMode(data: GameState): boolean {
	return ended(data) && !cancelled(data);
}

export function createAnalysis(data: GameState, options: { to: number; sourceEnded: boolean }): GameState {
	if (cancelled(data)) {
		throw new Error("Analysis is disabled for cancelled games");
	}
	const position = replay(data, { to: options.to });
	if (logLength(position) !== options.to) {
		throw new Error("This engine cannot restore the requested history position");
	}
	return position;
}

export function factions(data: GameState): string[] {
	return data.players.map((p) => LEADER_BY_ID[p.leader].civilization);
}

export function messages(data: GameState): { messages: string[]; data: GameState } {
	const drained = [...data.messages];
	const next = { ...data, messages: [] };
	return { messages: drained, data: next };
}

export function replay(data: GameState, options?: { to?: number }): GameState {
	const first = data.log[0];
	if (!first || first.type !== "init") {
		throw new Error("Cannot replay state without init log entry");
	}
	const limit = options?.to !== undefined ? Math.max(0, Math.min(options.to, data.log.length)) : data.log.length;

	const runReplayLoop = (initial: GameState): GameState => {
		let reconstructed = initial;
		for (let seat = 0; seat < reconstructed.players.length; seat += 1) {
			const origName = data.players[seat]?.name;
			if (origName) {
				reconstructed.players[seat]!.name = origName;
			}
		}

		for (let i = 1; i < limit; i += 1) {
			const entry = data.log[i]!;
			if (entry.type === "move") {
				const start = reconstructed.log.length;
				reconstructed = applyMove(reconstructed, entry.move, entry.player);
				// Provenance is not a game rule, but must survive replay/save boundaries.
				if (entry.automatic !== undefined) {
					for (const generated of reconstructed.log.slice(start)) {
						if (generated.type === "move") {
							generated.automatic = entry.automatic;
						}
					}
				}
			} else if (entry.type === "drop") {
				reconstructed = dropPlayerCore(reconstructed, entry.player);
				// A drop may automatically resolve a prompt or finish a round, appending
				// several records. Consume that whole transition instead of replaying its
				// automatic moves a second time; trim it if the prefix ends inside it.
				const transitionEnd = reconstructed.log.length;
				if (transitionEnd > limit) {
					reconstructed.log.length = limit;
					break;
				}
				i = transitionEnd - 1;
			}
		}
		return reconstructed;
	};

	if (first.seed) {
		return runReplayLoop(initGame(first.players, first.options, first.seed));
	}

	if (!data.replayBase) {
		throw new Error("Cannot replay stripped state without replayBase");
	}

	const base: GameState = {
		...structuredClone(data.replayBase),
		replayBase: structuredClone(data.replayBase),
		publicReveals: createEmptyPublicReveals(),
	};
	const reveals = data.publicReveals ?? createEmptyPublicReveals();
	return withReplayReveals(reveals, () => runReplayLoop(base));
}

export function toSave(data: GameState): GameState {
	return data;
}

export function setPlayerMetaData(data: GameState, player: number, metaData: { name: string }): GameState {
	const next = structuredClone(data);
	const target = next.players[player];
	if (target) {
		target.name = metaData.name;
	}
	return next;
}

// Protocol 0.11 predates the optional async handoff hook; keep the local shape
// explicit until the dependency's Engine interface includes it.
export const engine: Engine<GameState, Move> & { canUndoMove: typeof canUndoMove } = {
	init,
	move,
	ended,
	scores,
	rankings,
	dropPlayer,
	currentPlayer,
	logLength,
	canUndoMove,
	logSlice,
	stripSecret,
	moveAI,
	round,
	cancelled,
	achievementDefinitions,
	achievements,
	canLaunchAnalysisMode,
	createAnalysis,
	factions,
	messages,
	replay,
	toSave,
	setPlayerMetaData,
};
