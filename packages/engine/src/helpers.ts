import { CITY_STATE_BY_ID, CITY_STATES } from "./content/city-states.js";
import { GOVERNMENTS, getFocusCard } from "./content/cards.js";
import { MAP_TILE_BY_ID } from "./content/tiles.js";
import { WONDER_BY_ID } from "./content/wonders.js";
import { findEnclosedHoles, hexDistance, hexKey, hexNeighbors, transformTileCoords } from "./hex.js";
import {
	ALL_FOCUS_TYPES,
	FOCUS_BAR_SLOT_VALUES,
	TERRAIN_DIFFICULTY,
	type CityStateId,
	type FocusType,
	type GameState,
	type HexCoord,
	type MapSpace,
	type PlayerFocusSlot,
	type PlayerState,
	type ResourceType,
	type Terrain,
	type TileSide,
	type UnitInstance,
} from "./types.js";

export const MAX_TRADE_TOKENS_PER_CARD = 3;

/** Exact FFG Terra Incognita Tech Dial (0..24, looping 24 -> 15) breakpoints. */
export const TECH_BREAKPOINTS: readonly { step: number; tier: 2 | 3 | 4 }[] = [
	{ step: 3, tier: 2 },
	{ step: 6, tier: 2 },
	{ step: 10, tier: 3 },
	{ step: 14, tier: 3 },
	{ step: 19, tier: 4 },
	{ step: 24, tier: 4 },
];

export const BARBARIAN_SPAWN_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K"] as const;

export function allocateEntityId(state: GameState, prefix: string): string {
	const id = `${prefix}_${state.nextEntityId}`;
	state.nextEntityId += 1;
	return id;
}

export function getFocusSlotIndex(player: PlayerState, focusType: FocusType): number {
	const idx = player.focusRow.findIndex((s) => s.focusType === focusType);
	if (idx < 0) {
		throw new Error(`Player ${player.seat} missing focus card ${focusType}`);
	}
	return idx;
}

export function getFocusSlot(player: PlayerState, focusType: FocusType): PlayerFocusSlot {
	return player.focusRow[getFocusSlotIndex(player, focusType)]!;
}

/**
 * Computes effective slot value (1..5) for resolving a Focus Card using exact FFG 6-slot right-shift math:
 * Focus Bar slots are [1, 1, 2, 3, 4, 5] (indices 0..5).
 * Government arrows (+1 or +2) and passive wonder/leader/diplomacy shifts move the effective slot index right,
 * clamped to index 5 (value 5).
 */
export function getEffectiveSlotValue(state: GameState, seat: number, focusType: FocusType, extraShift = 0): number {
	const player = state.players[seat]!;
	const rawIndex = getFocusSlotIndex(player, focusType);

	let shift = extraShift;

	// Government arrow bonus
	if (player.government) {
		const gov = GOVERNMENTS[player.government];
		if (gov.focusType === focusType) {
			shift += gov.bonus;
		}
	}

	// Leader passives
	if ((player.leader === "gitarja" || player.leader === "amanitore") && focusType === "growth") {
		shift += 1;
	}

	// World Wonders granting slot shifts
	for (const wId of player.wonders) {
		const w = WONDER_BY_ID[wId];
		if (!w) {
			continue;
		}
		if (w.effectType === "culture_slot_bonus" && focusType === "culture") {
			shift += w.effectValue;
		} else if (w.effectType === "victory_tiebreak_bonus" && focusType === "culture") {
			shift += w.effectValue;
		} else if (w.effectType === "economy_slot_bonus" && focusType === "economy") {
			shift += w.effectValue;
		} else if (w.effectType === "growth_slot_bonus" && focusType === "growth") {
			shift += w.effectValue;
		} else if (w.effectType === "industry_slot_bonus" && focusType === "industry") {
			shift += w.effectValue;
		} else if (w.effectType === "military_slot_bonus" && focusType === "military") {
			shift += w.effectValue;
		} else if (w.effectType === "science_slot_bonus" && focusType === "science") {
			shift += w.effectValue;
		}
	}

	// Diplomacy cards granting slot shifts
	for (const dip of player.diplomacy) {
		if (dip.kind === "cityState") {
			const cs = CITY_STATE_BY_ID[dip.type as CityStateId];
			if (cs && cs.bonusType === "culture_slot" && focusType === "culture") {
				shift += cs.bonusValue;
			}
		} else if (dip.type === "peaceTreaty" && (focusType === "culture" || focusType === "science")) {
			shift += 1;
		}
	}

	const effectiveIndex = Math.max(0, Math.min(5, rawIndex + shift));
	return FOCUS_BAR_SLOT_VALUES[effectiveIndex]!;
}

/**
 * Resets a resolved Focus Card: removes it from `index`, shifts all cards to its left (`0..index-1`)
 * one slot to the right, and places the resolved card into leftmost index `0`.
 */
export function resetFocusCard(player: PlayerState, focusType: FocusType): void {
	const idx = getFocusSlotIndex(player, focusType);
	const [card] = player.focusRow.splice(idx, 1);
	if (!card) {
		throw new Error(`Unable to reset focus card ${focusType}`);
	}
	player.focusRow.unshift(card);
}

/** Places up to `amount` Trade Tokens on a player's Focus Card, respecting the cap of 3 per card. */
export function addTradeTokens(player: PlayerState, focusType: FocusType, amount: number): number {
	const slot = getFocusSlot(player, focusType);
	const room = MAX_TRADE_TOKENS_PER_CARD - slot.tradeTokens;
	const added = Math.max(0, Math.min(room, amount));
	slot.tradeTokens += added;
	return added;
}

/** Distributes Trade Tokens across Focus Cards with room (preferring `preferred` first). */
export function distributeTradeTokens(
	player: PlayerState,
	amount: number,
	preferred: FocusType[] = ["military", "industry", "science", "growth", "culture", "economy"]
): number {
	let remaining = amount;
	let totalAdded = 0;
	const order: FocusType[] = [...preferred, ...ALL_FOCUS_TYPES.filter((f) => !preferred.includes(f))];
	for (const f of order) {
		if (remaining <= 0) {
			break;
		}
		const added = addTradeTokens(player, f, remaining);
		remaining -= added;
		totalAdded += added;
	}
	return totalAdded;
}

export function spendTradeTokens(player: PlayerState, focusType: FocusType, amount: number): boolean {
	if (amount < 0) {
		return false;
	}
	const slot = getFocusSlot(player, focusType);
	if (slot.tradeTokens < amount) {
		return false;
	}
	slot.tradeTokens -= amount;
	return true;
}

export function getTerrainDifficulty(player: PlayerState, terrain: Terrain): number {
	if (player.leader === "pachacuti" && terrain === "mountain") {
		return 3;
	}
	return TERRAIN_DIFFICULTY[terrain];
}

export function isFriendlySpace(space: MapSpace, seat: number): boolean {
	if (space.city?.owner === seat) {
		return true;
	}
	if (space.district?.owner === seat) {
		return true;
	}
	if (space.control?.owner === seat) {
		return true;
	}
	if (space.fort?.owner === seat) {
		return true;
	}
	if (space.cityState?.conqueredBy === seat) {
		return true;
	}
	return false;
}

export function isHostileSpace(state: GameState, space: MapSpace, seat: number): boolean {
	if (hasBarbarianAt(state, space.coord)) {
		return true;
	}
	if (space.city && space.city.owner !== seat) {
		return true;
	}
	if (space.district && space.district.owner !== seat) {
		return true;
	}
	if (space.control && space.control.owner !== seat) {
		return true;
	}
	if (space.fort && space.fort.owner !== seat) {
		return true;
	}
	if (space.cityState && space.cityState.conqueredBy !== seat) {
		return true;
	}
	return false;
}

export function hasOpenBordersWith(player: PlayerState, otherSeat: number): boolean {
	return player.diplomacy.some((d) => d.kind === "player" && d.type === "openBorders" && d.fromPlayer === otherSeat);
}

export function hasBarbarianAt(state: GameState, coord: HexCoord): boolean {
	return state.barbarians.some((b) => b.pos.q === coord.q && b.pos.r === coord.r);
}

export function getUnitsAt(state: GameState, coord: HexCoord): UnitInstance[] {
	return state.units.filter((u) => u.pos.q === coord.q && u.pos.r === coord.r);
}

export function getPlayerUnits(state: GameState, seat: number, kind?: "caravan" | "army"): UnitInstance[] {
	return state.units.filter((u) => u.owner === seat && (!kind || u.kind === kind));
}

export function countPlayerControlTokens(state: GameState, seat: number): number {
	let count = 0;
	for (const sp of Object.values(state.map)) {
		if (sp.control?.owner === seat) {
			count += 1;
		}
	}
	return count;
}

export function countPlayerCities(state: GameState, seat: number): number {
	let count = 0;
	for (const sp of Object.values(state.map)) {
		if (sp.city?.owner === seat) {
			count += 1;
		}
	}
	return count;
}

export function countPlayerForts(state: GameState, seat: number): number {
	let count = 0;
	for (const sp of Object.values(state.map)) {
		if (sp.fort?.owner === seat) {
			count += 1;
		}
	}
	return count;
}

export function countPlayerDistricts(state: GameState, seat: number): number {
	let count = 0;
	for (const sp of Object.values(state.map)) {
		if (sp.district?.owner === seat) {
			count += 1;
		}
	}
	return count;
}

export function countPlayerFriendlySpaces(state: GameState, seat: number): number {
	let count = 0;
	for (const sp of Object.values(state.map)) {
		if (isFriendlySpace(sp, seat)) {
			count += 1;
		}
	}
	return count;
}

export function countPlayerNaturalWonders(state: GameState, seat: number): number {
	let count = 0;
	for (const sp of Object.values(state.map)) {
		if (sp.terrain === "naturalWonder" && isFriendlySpace(sp, seat)) {
			count += 1;
		}
	}
	return count;
}

/** Ordinary, consumable resource tokens in the player's inventory (not Natural Wonders). */
export function getPlayerControlledResources(state: GameState, seat: number): ResourceType[] {
	return [...state.players[seat]!.resources];
}

/** Each controlled Natural Wonder contributes its printed resource type, not a wildcard. */
export function getPlayerNaturalWonderResources(state: GameState, seat: number): ResourceType[] {
	return Object.values(state.map)
		.filter((sp) => sp.terrain === "naturalWonder" && isFriendlySpace(sp, seat))
		.flatMap((sp) => (sp.naturalWonderResource ? [sp.naturalWonderResource] : []));
}

/** Claim a map token immediately after ownership is placed. Never replenish it on loss of control. */
export function collectSpaceResource(state: GameState, space: MapSpace, seat: number): void {
	if (space.resource && isFriendlySpace(space, seat)) {
		state.players[seat]!.resources.push(space.resource);
		delete space.resource;
	}
}

/** A City is Mature if it is the player's Capital, has a World Wonder, or is adjacent to a friendly District. */
export function isMatureCity(state: GameState, space: MapSpace, seat: number): boolean {
	if (!space.city || space.city.owner !== seat) {
		return false;
	}
	if (space.city.isCapital || space.city.wonders.length > 0) {
		return true;
	}
	for (const n of hexNeighbors(space.coord)) {
		const adj = state.map[hexKey(n)];
		if (adj?.district?.owner === seat) {
			return true;
		}
	}
	return false;
}

export function getPlayerCities(state: GameState, seat: number): MapSpace[] {
	return Object.values(state.map).filter((sp) => sp.city?.owner === seat);
}

export function getPlayerCapital(state: GameState, seat: number): MapSpace | undefined {
	return Object.values(state.map).find((sp) => sp.city?.owner === seat && sp.city.isCapital);
}

export function distanceToNearestFriendlySpace(state: GameState, seat: number, coord: HexCoord): number {
	let minDist = Infinity;
	for (const sp of Object.values(state.map)) {
		if (!isFriendlySpace(sp, seat)) {
			continue;
		}
		const d = hexDistance(coord, sp.coord);
		if (d < minDist) {
			minDist = d;
		}
	}
	return minDist;
}

export function isAdjacentToTerrain(state: GameState, coord: HexCoord, terrain: Terrain): boolean {
	return hexNeighbors(coord).some((n) => state.map[hexKey(n)]?.terrain === terrain);
}

/**
 * Advances a player's Tech Dial (0..24, looping 24 -> 15) by `steps` and returns
 * any unlocked Focus Card upgrade tiers triggered along the way.
 * Exact FFG breakpoints: Level II at 3 & 6, Level III at 10 & 14, Level IV at 19 & 24.
 */
export function advanceTechDial(player: PlayerState, steps: number): (2 | 3 | 4)[] {
	const triggered: (2 | 3 | 4)[] = [];
	for (let s = 0; s < steps; s += 1) {
		if (player.techDial >= 24) {
			player.techDial = 15;
			player.techLoopCount += 1;
		}
		player.techDial += 1;

		for (const bp of TECH_BREAKPOINTS) {
			if (player.techDial === bp.step) {
				if (bp.tier > player.techLevel) {
					player.techLevel = bp.tier;
				}
				triggered.push(bp.tier);
			}
		}
	}
	return triggered;
}

export function canUpgradeAnyFocusCard(player: PlayerState, unlockedTier: 2 | 3 | 4): boolean {
	return player.focusRow.some((slot) => slot.tier < unlockedTier);
}

/**
 * Places a Map Tile onto `state.map`, assigns any City-States / Forts / Capital slot,
 * and fills any enclosed empty holes with Water tokens.
 */
export function applyTileToMap(
	state: GameState,
	tileId: string,
	side: TileSide,
	anchor: HexCoord,
	rotation: number,
	options?: {
		ownerSeat?: number;
		availableCityStates?: CityStateId[];
		spawnFort?: boolean;
	}
): MapSpace[] {
	const tile = MAP_TILE_BY_ID[tileId];
	if (!tile) {
		throw new Error(`Unknown tile ${tileId}`);
	}

	const transformed = transformTileCoords(tile, side, anchor, rotation);
	const template = tile.sides[side];
	const created: MapSpace[] = [];

	// Determine unused City-States on the current map
	const usedCs = new Set<CityStateId>();
	for (const sp of Object.values(state.map)) {
		if (sp.cityState) {
			usedCs.add(sp.cityState.id);
		}
	}
	const csPool: CityStateId[] =
		options?.availableCityStates ?? CITY_STATES.map((c) => c.id).filter((id) => !usedCs.has(id));

	for (const item of transformed) {
		const spec = template[item.index]!;
		const space: MapSpace = {
			coord: item.coord,
			key: item.key,
			tileId,
			terrain: spec.terrain,
			...(spec.naturalWonder ? { naturalWonder: spec.naturalWonder } : {}),
			...(spec.naturalWonderResource ? { naturalWonderResource: spec.naturalWonderResource } : {}),
			...(spec.barbarianSpawnLetter ? { barbarianSpawnLetter: spec.barbarianSpawnLetter } : {}),
		};

		// Setup and exploration draw from the same finite physical-token supply.
		if (spec.resource && state.resourceSupply[spec.resource] > 0) {
			space.resource = spec.resource;
			state.resourceSupply[spec.resource] -= 1;
		}

		if (spec.fortSlot && options?.spawnFort !== false) {
			space.fort = { owner: null };
		}

		if (spec.cityStateSlot && csPool.length > 0) {
			const csId = csPool.shift()!;
			space.cityState = { id: csId, conqueredBy: null };
		}

		if (spec.capitalSlot && options?.ownerSeat !== undefined) {
			space.city = { owner: options.ownerSeat, isCapital: true, wonders: [] };
		}

		state.map[item.key] = space;
		created.push(space);
	}

	state.placedTiles.push({
		tileId,
		side,
		anchor,
		rotation,
		...(options?.ownerSeat !== undefined ? { ownerSeat: options.ownerSeat } : {}),
	});

	// Fill any enclosed holes with Water tokens
	const holes = findEnclosedHoles(state.map);
	for (const hole of holes) {
		const hk = hexKey(hole);
		if (!state.map[hk]) {
			state.map[hk] = {
				coord: hole,
				key: hk,
				tileId: "water_hole",
				terrain: "water",
				isWaterHole: true,
			};
		}
	}

	return created;
}

/** Evaluates whether a player currently satisfies a specific Victory Agenda. */
export function playerSatisfiesAgenda(state: GameState, seat: number, agendaId: string): boolean {
	const player = state.players[seat]!;
	const wonderDefs = player.wonders.map((id) => WONDER_BY_ID[id]).filter((w) => w !== undefined);

	switch (agendaId) {
		case "fortified":
			return countPlayerForts(state, seat) >= 1;
		case "expeditionary":
			return countPlayerForts(state, seat) >= 2;
		case "civilized":
			return wonderDefs.filter((w) => w.category === "cultural").length >= 2;
		case "money_grubber":
			return wonderDefs.filter((w) => w.category === "economic").length >= 2;
		case "warmonger":
			return wonderDefs.filter((w) => w.category === "military").length >= 2;
		case "paranoid":
			return wonderDefs.filter((w) => w.category === "scientific").length >= 2;
		case "explorer": {
			const tiles = new Set<string>();
			for (const sp of Object.values(state.map)) {
				if (isFriendlySpace(sp, seat) && !sp.isWaterHole) {
					tiles.add(sp.tileId);
				}
			}
			return tiles.size >= 5;
		}
		case "aesthetic":
			return countPlayerNaturalWonders(state, seat) >= 2;
		case "technophile":
			return player.techLevel >= 4 || player.techDial >= 19;
		case "scholarly":
			return player.focusRow.filter((s) => s.tier >= 3).length >= 3;
		case "populous":
			return countPlayerCities(state, seat) >= 4;
		case "preservationist":
			return countPlayerFriendlySpaces(state, seat) >= 10;
		case "progressive":
			return countPlayerDistricts(state, seat) >= 3;
		case "industrious":
			return player.wonders.length >= 3;
		case "hoarder":
			return player.resources.length + countPlayerNaturalWonders(state, seat) >= 5;
		case "diplomatic":
			return player.diplomacy.length >= 3;
		case "defensive": {
			let reinforced = 0;
			for (const sp of Object.values(state.map)) {
				if (sp.control?.owner === seat && sp.control.reinforced) {
					reinforced += 1;
				}
			}
			return reinforced >= 5;
		}
		case "destroyer":
			return player.combatVictories >= 3;
		case "patron":
			return player.diplomacy.filter((d) => d.kind === "cityState").length >= 2;
		case "expansionist":
			return countPlayerFriendlySpaces(state, seat) >= 12;
		case "investor":
			// Unlike Hoarder, this agenda counts ordinary Resource tokens only.
			return getPlayerControlledResources(state, seat).length >= 4;
		case "governor":
			return player.government !== null && countPlayerDistricts(state, seat) >= 2;
		default:
			return false;
	}
}

/**
 * Updates all 5 active Victory Cards:
 * - Fort Victory Cards are continuous (players can both gain and lose markers immediately).
 * - Standard Victory Cards are permanent once earned.
 */
export function refreshVictoryCards(
	state: GameState,
	victoryDefs: Record<string, { agendas: { id: string }[] }>
): void {
	for (const vc of state.victoryCards) {
		const def = victoryDefs[vc.cardId];
		if (!def) {
			continue;
		}
		if (vc.kind === "fort") {
			const nextOwners: number[] = [];
			for (const p of state.players) {
				if (def.agendas.some((a) => playerSatisfiesAgenda(state, p.seat, a.id))) {
					nextOwners.push(p.seat);
				}
			}
			vc.completedBy = nextOwners;
		} else {
			for (const p of state.players) {
				if (vc.completedBy.includes(p.seat)) {
					continue;
				}
				if (def.agendas.some((a) => playerSatisfiesAgenda(state, p.seat, a.id))) {
					vc.completedBy.push(p.seat);
				}
			}
		}
	}
}

export function getPlayerVictoryCardCount(state: GameState, seat: number): number {
	return state.victoryCards.filter((vc) => vc.completedBy.includes(seat)).length;
}

/** Computes tiebreak tuple: [victoryCards, wonders, friendlySpaces, techProgress]. */
export function getPlayerRankingTuple(state: GameState, seat: number): [number, number, number, number] {
	const player = state.players[seat]!;
	return [
		getPlayerVictoryCardCount(state, seat),
		player.wonders.length,
		countPlayerFriendlySpaces(state, seat),
		player.techDial + player.techLoopCount * 9,
	];
}

export function compareRankingTuples(a: [number, number, number, number], b: [number, number, number, number]): number {
	for (let i = 0; i < 4; i += 1) {
		if (a[i]! !== b[i]!) {
			return b[i]! - a[i]!;
		}
	}
	return 0;
}

export function getFocusCardTier(cardId: string): 1 | 2 | 3 | 4 {
	return getFocusCard(cardId).tier;
}
