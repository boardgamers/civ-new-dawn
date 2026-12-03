import type { HexCoord, MapTileDef, ResourceType, Terrain, TileSpaceTemplate } from "../types.js";
import { NATURAL_WONDER_RESOURCES, type NaturalWonderName } from "./natural-wonders.js";

/**
 * Standard interlocking 8-hex tile footprint (a 7-hex rosette plus one interlock lobe at (1,1)).
 * Index 0 is the center (0, 0).
 */
export const TILE_HEX_OFFSETS: readonly HexCoord[] = [
	{ q: 0, r: 0 }, // 0: center
	{ q: 1, r: 0 }, // 1: east
	{ q: 1, r: -1 }, // 2: northeast
	{ q: 0, r: -1 }, // 3: northwest
	{ q: -1, r: 0 }, // 4: west
	{ q: -1, r: 1 }, // 5: southwest
	{ q: 0, r: 1 }, // 6: southeast
	{ q: 1, r: 1 }, // 7: interlock lobe
];

interface SpaceSpec {
	terrain: Terrain;
	resource?: ResourceType;
	naturalWonder?: NaturalWonderName;
	cityStateSlot?: boolean;
	fortSlot?: boolean;
	capitalSlot?: boolean;
	barbarianSpawnLetter?: string;
}

function makeSide(
	specs: readonly [SpaceSpec, SpaceSpec, SpaceSpec, SpaceSpec, SpaceSpec, SpaceSpec, SpaceSpec, SpaceSpec]
): TileSpaceTemplate[] {
	return specs.map((sp, i) => ({
		offset: TILE_HEX_OFFSETS[i]!,
		...sp,
		...(sp.naturalWonder ? { naturalWonderResource: NATURAL_WONDER_RESOURCES[sp.naturalWonder] } : {}),
	}));
}

/**
 * 21 Terra Incognita Map Tiles:
 * - 5 Capital Tiles (cap_1..cap_5) — one per player seat up to 5 players
 * - 5 Core Tiles (core_1..core_5) — central tiles featuring Forts, Resources, City-States, Barbarians
 * - 11 Unexplored Tiles (exp_1..exp_11) — facedown exploration deck with Natural Wonders, City-States, Resources, Forts, and Barbarian spawns A–K
 */
export const MAP_TILES: readonly MapTileDef[] = [
	// ==================== 5 CAPITAL TILES ====================
	{
		id: "cap_1",
		kind: "capital",
		sides: {
			A: makeSide([
				{ terrain: "grassland", capitalSlot: true },
				{ terrain: "hills", resource: "marble" },
				{ terrain: "forest" },
				{ terrain: "grassland" },
				{ terrain: "desert" },
				{ terrain: "hills" },
				{ terrain: "grassland", barbarianSpawnLetter: "A" },
				{ terrain: "water" },
			]),
			B: makeSide([
				{ terrain: "grassland", capitalSlot: true },
				{ terrain: "forest" },
				{ terrain: "hills", resource: "mercury" },
				{ terrain: "grassland" },
				{ terrain: "water" },
				{ terrain: "grassland" },
				{ terrain: "desert", barbarianSpawnLetter: "A" },
				{ terrain: "forest" },
			]),
		},
	},
	{
		id: "cap_2",
		kind: "capital",
		sides: {
			A: makeSide([
				{ terrain: "grassland", capitalSlot: true },
				{ terrain: "forest", resource: "mercury" },
				{ terrain: "grassland" },
				{ terrain: "hills" },
				{ terrain: "grassland" },
				{ terrain: "desert", barbarianSpawnLetter: "B" },
				{ terrain: "hills" },
				{ terrain: "water" },
			]),
			B: makeSide([
				{ terrain: "grassland", capitalSlot: true },
				{ terrain: "hills" },
				{ terrain: "desert", resource: "oil" },
				{ terrain: "forest" },
				{ terrain: "grassland" },
				{ terrain: "water" },
				{ terrain: "grassland", barbarianSpawnLetter: "B" },
				{ terrain: "hills" },
			]),
		},
	},
	{
		id: "cap_3",
		kind: "capital",
		sides: {
			A: makeSide([
				{ terrain: "grassland", capitalSlot: true },
				{ terrain: "desert", resource: "oil" },
				{ terrain: "hills" },
				{ terrain: "grassland" },
				{ terrain: "forest" },
				{ terrain: "grassland", barbarianSpawnLetter: "C" },
				{ terrain: "hills" },
				{ terrain: "water" },
			]),
			B: makeSide([
				{ terrain: "grassland", capitalSlot: true },
				{ terrain: "grassland" },
				{ terrain: "hills", resource: "diamond" },
				{ terrain: "forest" },
				{ terrain: "desert" },
				{ terrain: "water" },
				{ terrain: "hills", barbarianSpawnLetter: "C" },
				{ terrain: "grassland" },
			]),
		},
	},
	{
		id: "cap_4",
		kind: "capital",
		sides: {
			A: makeSide([
				{ terrain: "grassland", capitalSlot: true },
				{ terrain: "hills", resource: "diamond" },
				{ terrain: "grassland" },
				{ terrain: "forest" },
				{ terrain: "hills" },
				{ terrain: "water" },
				{ terrain: "desert", barbarianSpawnLetter: "D" },
				{ terrain: "grassland" },
			]),
			B: makeSide([
				{ terrain: "grassland", capitalSlot: true },
				{ terrain: "forest" },
				{ terrain: "grassland", resource: "marble" },
				{ terrain: "hills" },
				{ terrain: "water" },
				{ terrain: "grassland" },
				{ terrain: "forest", barbarianSpawnLetter: "D" },
				{ terrain: "desert" },
			]),
		},
	},
	{
		id: "cap_5",
		kind: "capital",
		sides: {
			A: makeSide([
				{ terrain: "grassland", capitalSlot: true },
				{ terrain: "forest", resource: "marble" },
				{ terrain: "hills" },
				{ terrain: "grassland" },
				{ terrain: "water" },
				{ terrain: "desert", barbarianSpawnLetter: "E" },
				{ terrain: "grassland" },
				{ terrain: "hills" },
			]),
			B: makeSide([
				{ terrain: "grassland", capitalSlot: true },
				{ terrain: "hills", resource: "mercury" },
				{ terrain: "forest" },
				{ terrain: "desert" },
				{ terrain: "grassland" },
				{ terrain: "hills", barbarianSpawnLetter: "E" },
				{ terrain: "water" },
				{ terrain: "grassland" },
			]),
		},
	},

	// ==================== 5 CORE TILES (Central Map with Forts & City-States) ====================
	{
		id: "core_1",
		kind: "core",
		sides: {
			A: makeSide([
				{ terrain: "hills", fortSlot: true },
				{ terrain: "grassland" },
				{ terrain: "forest", resource: "marble" },
				{ terrain: "grassland", cityStateSlot: true },
				{ terrain: "desert" },
				{ terrain: "hills", barbarianSpawnLetter: "F" },
				{ terrain: "grassland" },
				{ terrain: "mountain" },
			]),
			B: makeSide([
				{ terrain: "forest", fortSlot: true },
				{ terrain: "hills" },
				{ terrain: "grassland", cityStateSlot: true },
				{ terrain: "desert", resource: "oil" },
				{ terrain: "grassland" },
				{ terrain: "mountain" },
				{ terrain: "hills", barbarianSpawnLetter: "F" },
				{ terrain: "grassland" },
			]),
		},
	},
	{
		id: "core_2",
		kind: "core",
		sides: {
			A: makeSide([
				{ terrain: "grassland", fortSlot: true },
				{ terrain: "forest" },
				{ terrain: "hills", resource: "mercury" },
				{ terrain: "naturalWonder", naturalWonder: "Mount Kilimanjaro" },
				{ terrain: "grassland" },
				{ terrain: "desert", barbarianSpawnLetter: "G" },
				{ terrain: "hills" },
				{ terrain: "grassland", cityStateSlot: true },
			]),
			B: makeSide([
				{ terrain: "hills", fortSlot: true },
				{ terrain: "grassland" },
				{ terrain: "naturalWonder", naturalWonder: "Grand Mesa" },
				{ terrain: "forest", resource: "diamond" },
				{ terrain: "water" },
				{ terrain: "grassland", cityStateSlot: true },
				{ terrain: "desert", barbarianSpawnLetter: "G" },
				{ terrain: "hills" },
			]),
		},
	},
	{
		id: "core_3",
		kind: "core",
		sides: {
			A: makeSide([
				{ terrain: "desert", fortSlot: true },
				{ terrain: "grassland", cityStateSlot: true },
				{ terrain: "hills", resource: "oil" },
				{ terrain: "forest" },
				{ terrain: "grassland" },
				{ terrain: "mountain" },
				{ terrain: "grassland", barbarianSpawnLetter: "H" },
				{ terrain: "hills" },
			]),
			B: makeSide([
				{ terrain: "grassland", fortSlot: true },
				{ terrain: "forest" },
				{ terrain: "desert", resource: "marble" },
				{ terrain: "hills", cityStateSlot: true },
				{ terrain: "grassland" },
				{ terrain: "hills", barbarianSpawnLetter: "H" },
				{ terrain: "water" },
				{ terrain: "forest" },
			]),
		},
	},
	{
		id: "core_4",
		kind: "core",
		sides: {
			A: makeSide([
				{ terrain: "hills", fortSlot: true },
				{ terrain: "grassland" },
				{ terrain: "naturalWonder", naturalWonder: "Crater Lake" },
				{ terrain: "forest", resource: "diamond" },
				{ terrain: "grassland", cityStateSlot: true },
				{ terrain: "hills" },
				{ terrain: "desert", barbarianSpawnLetter: "I" },
				{ terrain: "grassland" },
			]),
			B: makeSide([
				{ terrain: "forest", fortSlot: true },
				{ terrain: "desert", resource: "mercury" },
				{ terrain: "grassland" },
				{ terrain: "hills", cityStateSlot: true },
				{ terrain: "naturalWonder", naturalWonder: "Pantanal" },
				{ terrain: "grassland" },
				{ terrain: "hills", barbarianSpawnLetter: "I" },
				{ terrain: "mountain" },
			]),
		},
	},
	{
		id: "core_5",
		kind: "core",
		sides: {
			A: makeSide([
				{ terrain: "forest", fortSlot: true },
				{ terrain: "hills", resource: "marble" },
				{ terrain: "grassland" },
				{ terrain: "desert" },
				{ terrain: "grassland", cityStateSlot: true },
				{ terrain: "mountain" },
				{ terrain: "hills", barbarianSpawnLetter: "J" },
				{ terrain: "grassland" },
			]),
			B: makeSide([
				{ terrain: "grassland", fortSlot: true },
				{ terrain: "hills" },
				{ terrain: "forest", resource: "oil" },
				{ terrain: "grassland", cityStateSlot: true },
				{ terrain: "water" },
				{ terrain: "desert", barbarianSpawnLetter: "J" },
				{ terrain: "hills" },
				{ terrain: "grassland" },
			]),
		},
	},

	// ==================== 11 UNEXPLORED TILES ====================
	{
		id: "exp_1",
		kind: "unexplored",
		sides: {
			A: makeSide([
				{ terrain: "grassland", cityStateSlot: true },
				{ terrain: "hills", resource: "diamond" },
				{ terrain: "forest" },
				{ terrain: "grassland" },
				{ terrain: "desert", barbarianSpawnLetter: "K" },
				{ terrain: "water" },
				{ terrain: "hills" },
				{ terrain: "grassland" },
			]),
			B: makeSide([
				{ terrain: "naturalWonder", naturalWonder: "Galapagos Islands" },
				{ terrain: "water" },
				{ terrain: "grassland" },
				{ terrain: "hills", resource: "marble" },
				{ terrain: "forest" },
				{ terrain: "grassland", barbarianSpawnLetter: "K" },
				{ terrain: "desert" },
				{ terrain: "hills" },
			]),
		},
	},
	{
		id: "exp_2",
		kind: "unexplored",
		sides: {
			A: makeSide([
				{ terrain: "hills", fortSlot: true },
				{ terrain: "grassland" },
				{ terrain: "forest", resource: "mercury" },
				{ terrain: "desert" },
				{ terrain: "grassland", barbarianSpawnLetter: "A" },
				{ terrain: "mountain" },
				{ terrain: "hills" },
				{ terrain: "grassland" },
			]),
			B: makeSide([
				{ terrain: "grassland" },
				{ terrain: "hills", cityStateSlot: true },
				{ terrain: "desert", resource: "oil" },
				{ terrain: "forest" },
				{ terrain: "grassland" },
				{ terrain: "hills", barbarianSpawnLetter: "A" },
				{ terrain: "water" },
				{ terrain: "grassland" },
			]),
		},
	},
	{
		id: "exp_3",
		kind: "unexplored",
		sides: {
			A: makeSide([
				{ terrain: "naturalWonder", naturalWonder: "Cliffs of Dover" },
				{ terrain: "water" },
				{ terrain: "grassland", resource: "marble" },
				{ terrain: "hills" },
				{ terrain: "forest" },
				{ terrain: "grassland", barbarianSpawnLetter: "B" },
				{ terrain: "hills" },
				{ terrain: "desert" },
			]),
			B: makeSide([
				{ terrain: "forest" },
				{ terrain: "grassland", cityStateSlot: true },
				{ terrain: "hills", resource: "diamond" },
				{ terrain: "grassland" },
				{ terrain: "mountain" },
				{ terrain: "desert", barbarianSpawnLetter: "B" },
				{ terrain: "grassland" },
				{ terrain: "hills" },
			]),
		},
	},
	{
		id: "exp_4",
		kind: "unexplored",
		sides: {
			A: makeSide([
				{ terrain: "grassland", cityStateSlot: true },
				{ terrain: "desert", resource: "oil" },
				{ terrain: "hills" },
				{ terrain: "forest" },
				{ terrain: "grassland" },
				{ terrain: "hills", barbarianSpawnLetter: "C" },
				{ terrain: "water" },
				{ terrain: "grassland" },
			]),
			B: makeSide([
				{ terrain: "hills" },
				{ terrain: "grassland" },
				{ terrain: "naturalWonder", naturalWonder: "Mount Everest" },
				{ terrain: "mountain" },
				{ terrain: "forest", resource: "mercury" },
				{ terrain: "grassland", barbarianSpawnLetter: "C" },
				{ terrain: "hills" },
				{ terrain: "grassland" },
			]),
		},
	},
	{
		id: "exp_5",
		kind: "unexplored",
		sides: {
			A: makeSide([
				{ terrain: "forest" },
				{ terrain: "hills", resource: "diamond" },
				{ terrain: "grassland" },
				{ terrain: "desert" },
				{ terrain: "naturalWonder", naturalWonder: "The Dead Sea" },
				{ terrain: "grassland", barbarianSpawnLetter: "D" },
				{ terrain: "hills" },
				{ terrain: "water" },
			]),
			B: makeSide([
				{ terrain: "grassland", fortSlot: true },
				{ terrain: "forest" },
				{ terrain: "hills", resource: "marble" },
				{ terrain: "grassland" },
				{ terrain: "desert", barbarianSpawnLetter: "D" },
				{ terrain: "hills" },
				{ terrain: "forest" },
				{ terrain: "grassland" },
			]),
		},
	},
	{
		id: "exp_6",
		kind: "unexplored",
		sides: {
			A: makeSide([
				{ terrain: "hills" },
				{ terrain: "grassland", cityStateSlot: true },
				{ terrain: "forest", resource: "mercury" },
				{ terrain: "grassland" },
				{ terrain: "water" },
				{ terrain: "desert", barbarianSpawnLetter: "E" },
				{ terrain: "hills" },
				{ terrain: "grassland" },
			]),
			B: makeSide([
				{ terrain: "desert" },
				{ terrain: "hills", resource: "oil" },
				{ terrain: "grassland" },
				{ terrain: "forest" },
				{ terrain: "hills" },
				{ terrain: "grassland", barbarianSpawnLetter: "E" },
				{ terrain: "mountain" },
				{ terrain: "grassland" },
			]),
		},
	},
	{
		id: "exp_7",
		kind: "unexplored",
		sides: {
			A: makeSide([
				{ terrain: "naturalWonder", naturalWonder: "Torres del Paine" },
				{ terrain: "hills" },
				{ terrain: "grassland", resource: "marble" },
				{ terrain: "forest" },
				{ terrain: "grassland" },
				{ terrain: "mountain" },
				{ terrain: "hills", barbarianSpawnLetter: "F" },
				{ terrain: "grassland" },
			]),
			B: makeSide([
				{ terrain: "grassland", cityStateSlot: true },
				{ terrain: "forest" },
				{ terrain: "hills", resource: "diamond" },
				{ terrain: "desert" },
				{ terrain: "grassland", barbarianSpawnLetter: "F" },
				{ terrain: "water" },
				{ terrain: "hills" },
				{ terrain: "grassland" },
			]),
		},
	},
	{
		id: "exp_8",
		kind: "unexplored",
		sides: {
			A: makeSide([
				{ terrain: "grassland" },
				{ terrain: "hills", resource: "oil" },
				{ terrain: "forest" },
				{ terrain: "grassland", cityStateSlot: true },
				{ terrain: "desert", barbarianSpawnLetter: "G" },
				{ terrain: "hills" },
				{ terrain: "water" },
				{ terrain: "grassland" },
			]),
			B: makeSide([
				{ terrain: "hills" },
				{ terrain: "forest", resource: "mercury" },
				{ terrain: "grassland" },
				{ terrain: "mountain" },
				{ terrain: "grassland" },
				{ terrain: "desert", barbarianSpawnLetter: "G" },
				{ terrain: "hills" },
				{ terrain: "grassland" },
			]),
		},
	},
	{
		id: "exp_9",
		kind: "unexplored",
		sides: {
			A: makeSide([
				{ terrain: "forest" },
				{ terrain: "grassland", resource: "marble" },
				{ terrain: "hills" },
				{ terrain: "naturalWonder", naturalWonder: "Mato Tipila" },
				{ terrain: "grassland" },
				{ terrain: "desert", barbarianSpawnLetter: "H" },
				{ terrain: "hills" },
				{ terrain: "grassland" },
			]),
			B: makeSide([
				{ terrain: "grassland", cityStateSlot: true },
				{ terrain: "hills" },
				{ terrain: "desert", resource: "diamond" },
				{ terrain: "forest" },
				{ terrain: "grassland", barbarianSpawnLetter: "H" },
				{ terrain: "water" },
				{ terrain: "grassland" },
				{ terrain: "hills" },
			]),
		},
	},
	{
		id: "exp_10",
		kind: "unexplored",
		sides: {
			A: makeSide([
				{ terrain: "hills" },
				{ terrain: "grassland" },
				{ terrain: "forest", resource: "mercury" },
				{ terrain: "desert" },
				{ terrain: "grassland", cityStateSlot: true },
				{ terrain: "mountain" },
				{ terrain: "hills", barbarianSpawnLetter: "I" },
				{ terrain: "grassland" },
			]),
			B: makeSide([
				{ terrain: "grassland" },
				{ terrain: "desert", resource: "oil" },
				{ terrain: "hills" },
				{ terrain: "forest" },
				{ terrain: "grassland" },
				{ terrain: "hills", barbarianSpawnLetter: "I" },
				{ terrain: "water" },
				{ terrain: "grassland" },
			]),
		},
	},
	{
		id: "exp_11",
		kind: "unexplored",
		sides: {
			A: makeSide([
				{ terrain: "naturalWonder", naturalWonder: "Ha Long Bay" },
				{ terrain: "water" },
				{ terrain: "hills", resource: "diamond" },
				{ terrain: "grassland" },
				{ terrain: "forest" },
				{ terrain: "grassland", barbarianSpawnLetter: "J" },
				{ terrain: "desert" },
				{ terrain: "hills" },
			]),
			B: makeSide([
				{ terrain: "grassland", fortSlot: true },
				{ terrain: "hills" },
				{ terrain: "forest", resource: "marble" },
				{ terrain: "grassland" },
				{ terrain: "desert", barbarianSpawnLetter: "J" },
				{ terrain: "hills" },
				{ terrain: "grassland" },
				{ terrain: "mountain" },
			]),
		},
	},
];

export const MAP_TILE_BY_ID: Record<string, MapTileDef> = Object.fromEntries(MAP_TILES.map((t) => [t.id, t]));

export const CAPITAL_TILE_IDS: readonly string[] = MAP_TILES.filter((t) => t.kind === "capital").map((t) => t.id);
export const CORE_TILE_IDS: readonly string[] = MAP_TILES.filter((t) => t.kind === "core").map((t) => t.id);
export const UNEXPLORED_TILE_IDS: readonly string[] = MAP_TILES.filter((t) => t.kind === "unexplored").map((t) => t.id);
