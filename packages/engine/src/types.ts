export type HexKey = string;

export interface HexCoord {
	q: number;
	r: number;
}

export type Terrain = "grassland" | "hills" | "forest" | "desert" | "mountain" | "water" | "naturalWonder";

export const TERRAIN_DIFFICULTY: Record<Terrain, number> = {
	grassland: 1,
	hills: 2,
	forest: 3,
	desert: 4,
	mountain: 5,
	water: 6,
	naturalWonder: 5,
};

export const TERRAIN_DEFENSE: Record<Terrain, number> = {
	grassland: 1,
	hills: 2,
	forest: 3,
	desert: 4,
	mountain: 5,
	water: 6,
	naturalWonder: 5,
};

export type ResourceType = "marble" | "mercury" | "oil" | "diamond";
export const ALL_RESOURCES: readonly ResourceType[] = ["marble", "mercury", "oil", "diamond"];

export type FocusType = "culture" | "economy" | "growth" | "industry" | "military" | "science";
export const ALL_FOCUS_TYPES: readonly FocusType[] = [
	"culture",
	"economy",
	"growth",
	"industry",
	"military",
	"science",
];

/** 6-slot Terra Incognita focus bar: two slot-1 positions plus slots 2..5. */
export const FOCUS_BAR_SLOT_VALUES = [1, 1, 2, 3, 4, 5] as const;

export type FocusTier = 1 | 2 | 3 | 4;

export interface FocusCardDef {
	id: string;
	name: string;
	focusType: FocusType;
	tier: FocusTier;
	uniqueForLeader?: LeaderId;
	description: string;
}

export interface PlayerFocusSlot {
	cardId: string;
	focusType: FocusType;
	tier: FocusTier;
	tradeTokens: number;
}

export type DistrictType = "campus" | "commercialHub" | "industrialZone" | "encampment" | "theaterSquare";
export const ALL_DISTRICTS: readonly DistrictType[] = [
	"campus",
	"commercialHub",
	"industrialZone",
	"encampment",
	"theaterSquare",
];

export interface DistrictDef {
	id: DistrictType;
	name: string;
	focusType: FocusType;
	description: string;
}

export type GovernmentType = "republic" | "oligarchy" | "monarchy" | "communism" | "autocracy" | "democracy";
export const ALL_GOVERNMENTS: readonly GovernmentType[] = [
	"republic",
	"oligarchy",
	"monarchy",
	"communism",
	"autocracy",
	"democracy",
];

export interface GovernmentDef {
	id: GovernmentType;
	name: string;
	focusType: FocusType;
	bonus: 1 | 2;
	description: string;
}

export type LeaderId =
	| "teddy_roosevelt"
	| "montezuma"
	| "cleopatra"
	| "catherine_de_medici"
	| "hojo_tokimune"
	| "trajan"
	| "tomyris"
	| "gilgamesh"
	| "qin_shi_huang"
	| "victoria"
	| "tamar"
	| "pachacuti"
	| "gitarja"
	| "wilhelmina"
	| "amanitore"
	| "suleiman"
	| "jadwiga"
	| "shaka";

export interface LeaderDef {
	id: LeaderId;
	name: string;
	civilization: string;
	color: string;
	startingFocusOrder: [FocusType, FocusType, FocusType, FocusType, FocusType, FocusType];
	abilityName: string;
	abilityDescription: string;
	uniqueCardId: string;
}

export type WonderCategory = "cultural" | "economic" | "military" | "scientific";
export const ALL_WONDER_CATEGORIES: readonly WonderCategory[] = ["cultural", "economic", "military", "scientific"];

export type WonderEra = "ancient" | "medieval" | "modern";

export type WonderEffectType =
	| "culture_slot_bonus"
	| "economy_slot_bonus"
	| "growth_slot_bonus"
	| "industry_slot_bonus"
	| "military_slot_bonus"
	| "science_slot_bonus"
	| "combat_bonus"
	| "defense_bonus"
	| "wonder_discount"
	| "trade_token_burst"
	| "tech_burst"
	| "resource_gain"
	| "control_burst"
	| "trade_cap_bonus"
	| "movement_bonus"
	| "victory_tiebreak_bonus";

export interface WorldWonderDef {
	id: string;
	name: string;
	category: WonderCategory;
	era: WonderEra;
	cost: number;
	resources: ResourceType[];
	effectType: WonderEffectType;
	effectValue: number;
	description: string;
}

export type CityStateId =
	| "geneva"
	| "seoul"
	| "kumasi"
	| "vilnius"
	| "jakarta"
	| "lisbon"
	| "carthage"
	| "kabul"
	| "bologna"
	| "cahokia"
	| "akkad"
	| "antananarivo";

export interface CityStateDef {
	id: CityStateId;
	name: string;
	focusType: FocusType;
	defense: number;
	diplomacyBonus: string;
	bonusType:
		| "science_dial"
		| "culture_slot"
		| "economy_tokens"
		| "military_combat"
		| "growth_reinforce"
		| "industry_production"
		| "defense_cities";
	bonusValue: number;
}

export type PlayerDiplomacyType = "embassy" | "jointWar" | "defensivePact" | "openBorders" | "peaceTreaty";

export interface DiplomacyCard {
	id: string;
	kind: "player" | "cityState";
	type: PlayerDiplomacyType | CityStateId;
	fromPlayer?: number;
	name: string;
	description: string;
}

export type VictoryCardKind = "fort" | "standard";

export type VictoryAgendaId =
	| "fortified"
	| "expeditionary"
	| "civilized"
	| "money_grubber"
	| "warmonger"
	| "paranoid"
	| "explorer"
	| "aesthetic"
	| "technophile"
	| "scholarly"
	| "populous"
	| "preservationist"
	| "progressive"
	| "industrious"
	| "hoarder"
	| "diplomatic"
	| "defensive"
	| "destroyer"
	| "patron"
	| "expansionist"
	| "investor"
	| "governor";

export interface VictoryAgendaDef {
	id: VictoryAgendaId;
	name: string;
	description: string;
}

export interface VictoryCardDef {
	id: string;
	kind: VictoryCardKind;
	agendas: VictoryAgendaDef[];
}

export interface ActiveVictoryCard {
	cardId: string;
	kind: VictoryCardKind;
	/** Player seats who currently have a Victory Marker on this card. */
	completedBy: number[];
}

export type TileSide = "A" | "B";

export interface TileSpaceTemplate {
	offset: HexCoord;
	terrain: Terrain;
	/** Printed icon populated from the finite ordinary-resource supply. */
	resource?: ResourceType;
	naturalWonder?: string;
	/** Reusable resource printed on this Natural Wonder's token; never ordinary inventory. */
	naturalWonderResource?: ResourceType;
	cityStateSlot?: boolean;
	fortSlot?: boolean;
	capitalSlot?: boolean;
	barbarianSpawnLetter?: string;
}

export interface MapTileDef {
	id: string;
	kind: "capital" | "core" | "unexplored";
	sides: Record<TileSide, TileSpaceTemplate[]>;
}

export interface PlacedTile {
	tileId: string;
	side: TileSide;
	anchor: HexCoord;
	rotation: number;
	ownerSeat?: number;
}

export interface SpaceControl {
	owner: number;
	reinforced: boolean;
}

export interface SpaceCity {
	owner: number;
	isCapital: boolean;
	wonders: string[];
}

export interface SpaceDistrict {
	owner: number;
	type: DistrictType;
}

export interface SpaceCityState {
	id: CityStateId;
	conqueredBy: number | null;
}

export interface SpaceFort {
	owner: number | null;
}

export interface UnitInstance {
	id: string;
	owner: number;
	kind: "caravan" | "army";
	pos: HexCoord;
}

export interface BarbarianInstance {
	id: string;
	pos: HexCoord;
}

export interface MapSpace {
	coord: HexCoord;
	key: HexKey;
	tileId: string;
	terrain: Terrain;
	/** Ordinary resource token currently on the map; removed when collected. */
	resource?: ResourceType;
	naturalWonder?: string;
	/** Reusable resource printed on this Natural Wonder's token; never ordinary inventory. */
	naturalWonderResource?: ResourceType;
	barbarianSpawnLetter?: string;
	control?: SpaceControl;
	city?: SpaceCity;
	district?: SpaceDistrict;
	cityState?: SpaceCityState;
	fort?: SpaceFort;
	isWaterHole?: boolean;
}

export type EventIcon = "barbarianSpawn" | "barbarianMove" | "district" | "government" | "wonder";

export interface EventDialSection {
	index: number;
	icons: EventIcon[];
}

export interface CombatState {
	attacker: number;
	defender: number | null;
	armyId: string;
	from: HexCoord;
	target: HexCoord;
	targetKind: "barbarian" | "control" | "district" | "city" | "capital" | "cityState" | "fort" | "unit";
	attackerDie: number;
	defenderDie: number;
	attackerBaseBonus: number;
	defenderBaseBonus: number;
	attackerTokensSpent: number;
	defenderTokensSpent: number;
	attackerRerolls: number;
	defenderRerolls: number;
	stage: "attacker_boost" | "defender_boost";
	remainingMoves: number;
	remainingArmyActions: number;
	focusSlotValue: number;
	cardId: string;
}

export interface ExplorePrompt {
	kind: "exploreTile";
	player: number;
	unitId: string;
	unitKind: "caravan" | "army";
	edgeCoord: HexCoord;
	drawnTileId: string;
	remainingMoves: number;
	focusSlotValue: number;
	cardId: string;
}

export interface TechUpgradePrompt {
	kind: "techUpgrade";
	player: number;
	unlockedTier: 2 | 3 | 4;
	remainingUpgrades: (2 | 3 | 4)[];
}

export interface DistrictActivationPrompt {
	kind: "districtActivation";
	queue: { player: number; districtKey: HexKey; districtType: DistrictType }[];
}

export interface GovernmentAdoptionPrompt {
	kind: "governmentAdoption";
	queue: number[];
}

export interface BonusSlotOnePrompt {
	kind: "bonusSlotOne";
	player: number;
}

export interface LeaderDraftPrompt {
	kind: "leaderDraft";
	availableLeaders: LeaderId[];
	queue: number[];
}

export type PendingPrompt =
	| { kind: "combat"; combat: CombatState }
	| ExplorePrompt
	| TechUpgradePrompt
	| DistrictActivationPrompt
	| GovernmentAdoptionPrompt
	| BonusSlotOnePrompt
	| LeaderDraftPrompt;

export interface PlayerState {
	seat: number;
	name: string;
	leader: LeaderId;
	dropped: boolean;
	focusRow: PlayerFocusSlot[];
	government: GovernmentType | null;
	techDial: number;
	techLevel: 1 | 2 | 3 | 4;
	/** Highest tech thresholds already passed on the current 0..24 loop. */
	techLoopCount: number;
	/** Collected consumable resource tokens; Natural Wonders remain separate. */
	resources: ResourceType[];
	wonders: string[];
	diplomacy: DiplomacyCard[];
	/** Districts remaining in personal supply (1 of each of 5 types). */
	availableDistricts: DistrictType[];
	/** Component pool limits: 34 control tokens, 8 cities (1 capital + 7 cities), 3 caravans, 2 armies. */
	maxControlTokens: number;
	maxCities: number;
	maxArmies: number;
	maxCaravans: number;
	combatVictories: number;
	/** Permanent Wonder discount accumulated from Event Dial / effects. */
	wonderDiscountBonus: number;
	/** Tiles explored by this player. */
	tilesExplored: number;
}

export interface WonderMarketSlot {
	category: WonderCategory;
	wonderId: string | null;
	discount: number;
}

export interface GameOptions {
	leaderDraft?: boolean;
	maxRounds?: number;
}

export type LogEntry =
	| {
			type: "init";
			players: number;
			options: GameOptions;
			seed: string;
			leaders: LeaderId[];
			/** When true (custom scenarios/tutorials), replay starts from `state.replayBase` instead of `initGame`. */
			useReplayBase?: boolean;
			simple?: string;
	  }
	| {
			type: "move";
			round: number;
			player: number;
			/** Engine/bot-generated move, never eligible for a human undo window. */
			automatic?: boolean;
			/** True when this non-final move revealed no hidden info and can be undone within the same turn. */
			undoable?: boolean;
			move: Move;
			summary: string;
			simple?: string;
	  }
	| {
			type: "undo";
			round: number;
			player: number;
			undoneIndex: number;
			summary: string;
			simple?: string;
	  }
	| {
			type: "drop";
			round: number;
			player: number;
			summary: string;
			simple?: string;
	  }
	| {
			type: "event";
			round: number;
			summary: string;
			simple?: string;
	  }
	| {
			type: "roundEnd";
			round: number;
			summary: string;
			simple?: string;
	  }
	| {
			type: "gameEnd";
			round: number;
			winners: number[];
			summary: string;
			simple?: string;
	  };

/** Already-revealed public outcomes recorded during play so client-side replay works on stripped states. */
export interface PublicReveals {
	dice: number[];
	tiles: string[];
	wonders: Record<WonderCategory, (string | null)[]>;
}

/** Masked post-setup state (no seed, rngCounter 0, hidden decks) used for stripped-state client replay. */
export type PublicReplayBase = Omit<GameState, "replayBase" | "publicReveals">;

export interface GameState {
	version: number;
	seed: string;
	rngCounter: number;
	options: GameOptions;
	round: number;
	turnIndex: number;
	activePlayer: number;
	firstPlayer: number;
	ended: boolean;
	/** True only when a setup/Round 1 drop cancelled the game without a winner. */
	cancelled: boolean;
	winners: number[];
	/** Current 0..5 section on the 6-section Event Dial. */
	eventDial: number;
	/** Pending Event Dial icons still to process for this round-end. */
	pendingEventIcons: EventIcon[];
	/** Next barbarian spawn letter index (A..K). */
	barbarianSpawnIndex: number;
	players: PlayerState[];
	map: Record<HexKey, MapSpace>;
	placedTiles: PlacedTile[];
	/** Facedown unexplored map tiles stack (top is last element). */
	unexploredTileStack: string[];
	units: UnitInstance[];
	barbarians: BarbarianInstance[];
	victoryCards: ActiveVictoryCard[];
	/** Facedown remaining standard victory card deck (secret order). */
	victoryDeck: string[];
	/** 4 open World Wonder slots (1 per category) + facedown decks per category. */
	wonderMarket: Record<WonderCategory, WonderMarketSlot>;
	wonderDecks: Record<WonderCategory, string[]>;
	/** Resource supply counts. */
	resourceSupply: Record<ResourceType, number>;
	/** Active interactive prompt, if any. */
	pending: PendingPrompt | null;
	/** Monotonic counter for unit/barbarian/diplomacy IDs. */
	nextEntityId: number;
	log: LogEntry[];
	messages: string[];
	/** Masked initial public setup snapshot for client-side replay without leaking seed/decks. */
	replayBase?: PublicReplayBase;
	/** Chronological tape of already-revealed public outcomes (dice, drawn tiles, revealed wonders). */
	publicReveals?: PublicReveals;
}

export type Move =
	| {
			type: "draftLeader";
			leader: LeaderId;
	  }
	| {
			type: "playCulture";
			targets: HexCoord[];
			moveFrom?: HexCoord;
			moveTo?: HexCoord;
			replaceTarget?: HexCoord;
			spendTokens?: number;
	  }
	| {
			type: "playEconomy";
			/** Actions for 1 or 2 caravans (deploy optional, path of hexes to move). */
			caravanActions: {
				caravanId?: string;
				deployAt?: HexCoord;
				path: HexCoord[];
				tradeDiplomacyType?: PlayerDiplomacyType;
				/** Focus Card(s) chosen to receive Trade Tokens when trading with a Rival City. */
				tradeTokenTargets?: FocusType[];
			}[];
			swapResourceGive?: ResourceType;
			swapResourceTake?: ResourceType;
			spendTokens?: number;
	  }
	| {
			type: "playGrowth";
			districts?: { type: DistrictType; target: HexCoord }[];
			reinforceTargets?: HexCoord[];
			spendTokens?: number;
	  }
	| {
			type: "playIndustry";
			buildCityAt?: HexCoord;
			buildWonderCategory?: WonderCategory;
			wonderCityAt?: HexCoord;
			spendResources?: ResourceType[];
			spendTokens?: number;
	  }
	| {
			type: "playMilitary";
			armyActions: {
				armyId?: string;
				deployAt?: HexCoord;
				path: HexCoord[];
			}[];
			spendTokens?: number;
	  }
	| {
			type: "playScience";
			spendTokens?: number;
			bonusTokenCard?: FocusType;
			bonusResource?: ResourceType;
			nukeTarget?: HexCoord;
	  }
	| {
			type: "combatBoost";
			mode: "addStrength" | "reroll" | "confirm";
	  }
	| {
			type: "placeExploredTile";
			anchor: HexCoord;
			rotation: number;
			side: TileSide;
	  }
	| {
			type: "skipExplore";
	  }
	| {
			type: "upgradeFocusCard";
			focusType: FocusType;
			useUnique?: boolean;
	  }
	| {
			type: "resolveDistrict";
			targetFocus?: FocusType;
			targetFocuses?: FocusType[];
			targetHex?: HexCoord;
			reinforceHex?: HexCoord;
			moveArmyId?: string;
			moveArmyTo?: HexCoord;
			skip?: boolean;
	  }
	| {
			type: "adoptGovernment";
			slotIndex: 0 | 1 | null;
	  }
	| {
			type: "resolveBonusSlotOne";
			choice: "tokens" | FocusType;
			tokenTargets?: [FocusType, FocusType];
	  }
	| {
			type: "undo";
	  };
