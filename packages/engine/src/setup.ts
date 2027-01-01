import { CITY_STATES } from "./content/city-states.js";
import { getStandardFocusCard } from "./content/cards.js";
import { ALL_LEADER_IDS, LEADER_BY_ID } from "./content/leaders.js";
import { CAPITAL_TILE_IDS, CORE_TILE_IDS, UNEXPLORED_TILE_IDS } from "./content/tiles.js";
import { FORT_VICTORY_CARDS, STANDARD_VICTORY_CARDS, VICTORY_CARD_BY_ID } from "./content/victory.js";
import { getWondersByCategory } from "./content/wonders.js";
import {
	allocateEntityId,
	applyTileToMap,
	BARBARIAN_SPAWN_LETTERS,
	collectSpaceResource,
	refreshVictoryCards,
} from "./helpers.js";
import { hexNeighbors, hexKey } from "./hex.js";
import { createEmptyPublicReveals, nextInt, shuffle } from "./rng.js";
import {
	ALL_DISTRICTS,
	ALL_WONDER_CATEGORIES,
	type ActiveVictoryCard,
	type CityStateId,
	type GameOptions,
	type GameState,
	type HexCoord,
	type LeaderId,
	type PlayerFocusSlot,
	type PlayerState,
	type TileSide,
	type WonderCategory,
	type WonderMarketSlot,
} from "./types.js";

interface TilePlacementSpec {
	anchor: HexCoord;
	rotation: number;
}

const CORE_LAYOUTS: Record<number, readonly TilePlacementSpec[]> = {
	2: [
		{ anchor: { q: 0, r: 0 }, rotation: 0 },
		{ anchor: { q: 3, r: -1 }, rotation: 0 },
	],
	3: [
		{ anchor: { q: 0, r: 0 }, rotation: 0 },
		{ anchor: { q: 3, r: -1 }, rotation: 0 },
		{ anchor: { q: 2, r: 2 }, rotation: 0 },
	],
	4: [
		{ anchor: { q: 0, r: 0 }, rotation: 0 },
		{ anchor: { q: 3, r: -1 }, rotation: 0 },
		{ anchor: { q: 2, r: 2 }, rotation: 0 },
		{ anchor: { q: -1, r: 3 }, rotation: 0 },
	],
	5: [
		{ anchor: { q: 0, r: 0 }, rotation: 0 },
		{ anchor: { q: 3, r: -1 }, rotation: 0 },
		{ anchor: { q: 2, r: 2 }, rotation: 0 },
		{ anchor: { q: -1, r: 3 }, rotation: 0 },
		{ anchor: { q: 1, r: -3 }, rotation: 0 },
	],
};

const CAPITAL_LAYOUTS: Record<number, readonly TilePlacementSpec[]> = {
	2: [
		{ anchor: { q: -2, r: 3 }, rotation: 5 },
		{ anchor: { q: 6, r: -2 }, rotation: 0 },
	],
	3: [
		{ anchor: { q: 6, r: -3 }, rotation: 1 },
		{ anchor: { q: 2, r: 5 }, rotation: 3 },
		{ anchor: { q: -2, r: 3 }, rotation: 5 },
	],
	4: [
		{ anchor: { q: 6, r: -2 }, rotation: 0 },
		{ anchor: { q: -4, r: 3 }, rotation: 5 },
		{ anchor: { q: 1, r: 5 }, rotation: 0 },
		{ anchor: { q: 1, r: -3 }, rotation: 0 },
	],
	5: [
		{ anchor: { q: 4, r: -5 }, rotation: 1 },
		{ anchor: { q: 6, r: -1 }, rotation: 3 },
		{ anchor: { q: 2, r: 5 }, rotation: 3 },
		{ anchor: { q: -3, r: 2 }, rotation: 1 },
		{ anchor: { q: -2, r: -2 }, rotation: 0 },
	],
};

export function buildStartingFocusRow(leaderId: LeaderId): PlayerFocusSlot[] {
	const leader = LEADER_BY_ID[leaderId];
	return leader.startingFocusOrder.map((focusType) => {
		const card = getStandardFocusCard(focusType, 1);
		return {
			cardId: card.id,
			focusType,
			tier: 1,
			tradeTokens: 0,
		};
	});
}

function createPlayer(seat: number, leaderId: LeaderId): PlayerState {
	return {
		seat,
		name: `Player ${seat + 1}`,
		leader: leaderId,
		dropped: false,
		focusRow: buildStartingFocusRow(leaderId),
		government: null,
		techDial: 0,
		techLevel: 1,
		techLoopCount: 0,
		resources: [],
		wonders: [],
		diplomacy: [],
		availableDistricts: [...ALL_DISTRICTS],
		maxControlTokens: 34,
		maxCities: 8,
		maxArmies: 2,
		maxCaravans: 3,
		combatVictories: 0,
		wonderDiscountBonus: 0,
		tilesExplored: 0,
	};
}

export function initGame(playerCount: number, options: GameOptions = {}, seed = "civ-new-dawn"): GameState {
	if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 5) {
		throw new Error(`Terra Incognita supports 2-5 players, got ${playerCount}`);
	}

	const normalizedOptions: GameOptions = {
		...(options.leaderDraft ? { leaderDraft: true } : {}),
		...(options.maxRounds !== undefined ? { maxRounds: options.maxRounds } : {}),
	};

	const state: GameState = {
		version: 1,
		seed,
		rngCounter: 0,
		options: normalizedOptions,
		round: 1,
		turnIndex: 0,
		activePlayer: 0,
		firstPlayer: 0,
		ended: false,
		cancelled: false,
		winners: [],
		eventDial: 0,
		pendingEventIcons: [],
		barbarianSpawnIndex: 0,
		players: [],
		map: {},
		placedTiles: [],
		unexploredTileStack: [],
		units: [],
		barbarians: [],
		victoryCards: [],
		victoryDeck: [],
		wonderMarket: {} as Record<WonderCategory, WonderMarketSlot>,
		wonderDecks: {} as Record<WonderCategory, string[]>,
		resourceSupply: {
			marble: 10,
			mercury: 10,
			oil: 10,
			diamond: 10,
		},
		pending: null,
		nextEntityId: 1,
		log: [],
		messages: [],
	};

	// Shuffle leaders deterministically
	const leaderPool: LeaderId[] = shuffle(state, [...ALL_LEADER_IDS]);
	const assignedLeaders = leaderPool.slice(0, playerCount);

	for (let seat = 0; seat < playerCount; seat += 1) {
		state.players.push(createPlayer(seat, assignedLeaders[seat]!));
	}

	// Setup 5 Victory Cards: 2 Fort Victory Cards + 3 random Standard Victory Cards
	const shuffledStandardVictory = shuffle(
		state,
		STANDARD_VICTORY_CARDS.map((v) => v.id)
	);
	const drawnStandard = shuffledStandardVictory.slice(0, 3);
	state.victoryDeck = shuffledStandardVictory.slice(3);

	const activeVictory: ActiveVictoryCard[] = [
		...FORT_VICTORY_CARDS.map((vc) => ({ cardId: vc.id, kind: vc.kind, completedBy: [] })),
		...drawnStandard.map((cardId) => ({ cardId, kind: "standard" as const, completedBy: [] })),
	];
	state.victoryCards = activeVictory;

	// Setup World Wonder decks (Ancient on top -> Medieval -> Modern at bottom, shuffled within each era)
	for (const category of ALL_WONDER_CATEGORIES) {
		const catWonders = getWondersByCategory(category);
		const ancient = shuffle(
			state,
			catWonders.filter((w) => w.era === "ancient").map((w) => w.id)
		);
		const medieval = shuffle(
			state,
			catWonders.filter((w) => w.era === "medieval").map((w) => w.id)
		);
		const modern = shuffle(
			state,
			catWonders.filter((w) => w.era === "modern").map((w) => w.id)
		);
		// Stack ordered so pop() draws Ancient first, then Medieval, then Modern
		const stack = [...modern, ...medieval, ...ancient];
		const topWonder = stack.pop() ?? null;
		state.wonderDecks[category] = stack;
		state.wonderMarket[category] = {
			category,
			wonderId: topWonder,
			discount: 0,
		};
	}

	// Setup Map: Core tiles + Capital tiles + Unexplored facedown tile stack
	const cityStatePool: CityStateId[] = shuffle(
		state,
		CITY_STATES.map((c) => c.id)
	);
	const coreIds = shuffle(state, [...CORE_TILE_IDS]);
	const capIds = shuffle(state, [...CAPITAL_TILE_IDS]);

	const coreSpecs = CORE_LAYOUTS[playerCount]!;
	for (let i = 0; i < coreSpecs.length; i += 1) {
		const spec = coreSpecs[i]!;
		const tileId = coreIds[i]!;
		const side: TileSide = nextInt(state, 2) === 0 ? "A" : "B";
		applyTileToMap(state, tileId, side, spec.anchor, spec.rotation, {
			availableCityStates: cityStatePool,
			spawnFort: true,
		});
	}

	const capSpecs = CAPITAL_LAYOUTS[playerCount]!;
	for (let seat = 0; seat < playerCount; seat += 1) {
		const spec = capSpecs[seat]!;
		const tileId = capIds[seat]!;
		const side: TileSide = nextInt(state, 2) === 0 ? "A" : "B";
		applyTileToMap(state, tileId, side, spec.anchor, spec.rotation, {
			ownerSeat: seat,
			availableCityStates: cityStatePool,
			spawnFort: false,
		});
	}

	// Unused Core + Capital + all Unexplored tiles go into the facedown unexplored tile stack
	const remainingTiles = [...UNEXPLORED_TILE_IDS, ...coreIds.slice(coreSpecs.length), ...capIds.slice(playerCount)];
	state.unexploredTileStack = shuffle(state, remainingTiles);

	// Starting Control Tokens: each player starts with 1 control token adjacent to their Capital (on lowest difficulty land hex)
	for (let seat = 0; seat < playerCount; seat += 1) {
		const cap = Object.values(state.map).find((sp) => sp.city?.owner === seat && sp.city.isCapital);
		if (cap) {
			const adjLand = hexNeighbors(cap.coord)
				.map((c) => state.map[hexKey(c)])
				.filter(
					(sp): sp is NonNullable<typeof sp> =>
						sp !== undefined &&
						sp.terrain !== "water" &&
						sp.terrain !== "naturalWonder" &&
						!sp.city &&
						!sp.cityState &&
						!sp.fort &&
						!sp.control
				);
			if (adjLand.length > 0) {
				adjLand[0]!.control = { owner: seat, reinforced: false };
				collectSpaceResource(state, adjLand[0]!, seat);
			}
		}
	}

	// Starting Barbarians: place 1 Barbarian per player on available Barbarian spawn spaces (A..K)
	const spawnSpaces = Object.values(state.map)
		.filter((sp) => sp.barbarianSpawnLetter && !sp.city && !sp.cityState && !sp.fort && !sp.control)
		.sort((a, b) => (a.barbarianSpawnLetter ?? "").localeCompare(b.barbarianSpawnLetter ?? ""));

	const initialBarbs = Math.min(playerCount, spawnSpaces.length);
	for (let i = 0; i < initialBarbs; i += 1) {
		state.barbarians.push({
			id: allocateEntityId(state, "barb"),
			pos: { ...spawnSpaces[i]!.coord },
		});
	}
	state.barbarianSpawnIndex = initialBarbs % BARBARIAN_SPAWN_LETTERS.length;

	// Starting Trade Token boost for later seats in turn order (balances first-player advantage)
	for (let seat = 1; seat < playerCount; seat += 1) {
		const p = state.players[seat]!;
		const firstSlot = p.focusRow[0];
		if (firstSlot) {
			firstSlot.tradeTokens = Math.min(3, firstSlot.tradeTokens + (seat >= 3 ? 2 : 1));
		}
	}

	// Optional Leader Draft before Round 1 begins
	if (normalizedOptions.leaderDraft) {
		state.pending = {
			kind: "leaderDraft",
			availableLeaders: [...ALL_LEADER_IDS],
			queue: Array.from({ length: playerCount }, (_, i) => i),
		};
	}

	refreshVictoryCards(state, VICTORY_CARD_BY_ID);

	state.log.push({
		type: "init",
		players: playerCount,
		options: normalizedOptions,
		seed,
		leaders: assignedLeaders,
		simple: `Started ${playerCount}-player Terra Incognita game`,
	});

	state.publicReveals = createEmptyPublicReveals();
	const maskedWonderDecks = Object.fromEntries(
		ALL_WONDER_CATEGORIES.map((cat) => [cat, state.wonderDecks[cat].map(() => "hidden")])
	) as Record<WonderCategory, string[]>;
	const { replayBase: _rb, publicReveals: _pr, ...baseCopy } = structuredClone(state);
	state.replayBase = {
		...baseCopy,
		seed: "",
		rngCounter: 0,
		unexploredTileStack: state.unexploredTileStack.map(() => "hidden"),
		wonderDecks: maskedWonderDecks,
		victoryDeck: state.victoryDeck.map(() => "hidden"),
		log: state.log.map((entry) => (entry.type === "init" ? { ...entry, seed: "" } : entry)),
		messages: [],
	};

	return state;
}

/**
 * Captures the current state as the exact replay origin for custom scenarios / tutorials
 * (which mutate an initialized state before play begins).
 */
export function captureScenarioReplayBase(state: GameState): void {
	const first = state.log[0];
	if (first && first.type === "init") {
		first.useReplayBase = true;
	} else {
		state.log.unshift({
			type: "init",
			players: state.players.length,
			options: state.options,
			seed: state.seed,
			leaders: state.players.map((p) => p.leader),
			useReplayBase: true,
			simple: `Started ${state.players.length}-player scenario`,
		});
	}
	state.publicReveals = createEmptyPublicReveals();
	const { replayBase: _rb, publicReveals: _pr, ...baseCopy } = structuredClone(state);
	state.replayBase = baseCopy;
}
