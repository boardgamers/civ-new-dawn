import type { TutorialOptions } from "@boardgamers/protocol/tutorial";
import {
	applyMove,
	countPlayerCities,
	countPlayerDistricts,
	countPlayerForts,
	getExpectedActor,
	getFocusSlot,
	getLegalCityTargets,
	getPlayerCapital,
	getStandardFocusCard,
	hexDistance,
	hexKey,
	hexNeighbors,
	initGame,
	isMapEdge,
	LEADER_BY_ID,
	refreshVictoryCards,
	VICTORY_CARD_BY_ID,
	WONDER_BY_ID,
	type FocusType,
	type GameState,
	type LeaderId,
	type MapSpace,
	type Move,
} from "civ-new-dawn-engine";

export interface TutorialSectionMeta {
	id: string;
	title: string;
	description: string;
}

export interface TutorialChapterMeta {
	id: string;
	section: string;
	title: string;
	description: string;
	version: number;
}

export const TUTORIAL_SECTIONS: readonly TutorialSectionMeta[] = [
	{
		id: "basics",
		title: "Foundations",
		description: "Master the 6-slot Focus Row, Terrain Difficulty, Cities, World Wonders, and Caravan Trade.",
	},
	{
		id: "terra-incognita",
		title: "Terra Incognita & Victory",
		description:
			"Command Armies and Forts in combat, explore uncharted tiles, build Districts, adopt Governments, and win.",
	},
];

export const TUTORIAL_CHAPTERS: readonly TutorialChapterMeta[] = [
	{
		id: "focus-row-and-slots",
		section: "basics",
		title: "Focus Row & Terrain Difficulty",
		description:
			"Learn the 6-slot [1,1,2,3,4,5] Focus Row, Terrain Difficulty matching, slot sliding, and the Tech Dial.",
		version: 1,
	},
	{
		id: "cities-and-wonders",
		section: "basics",
		title: "Cities, Resources & World Wonders",
		description:
			"Found Cities with legal spacing, spend collected Resources, use matching Natural Wonders, and construct World Wonders.",
		version: 1,
	},
	{
		id: "caravans-and-diplomacy",
		section: "basics",
		title: "Caravans, Trade & City-States",
		description:
			"Route Caravans to City-States or Rival Cities for Trade Tokens and Diplomacy Cards, then spend tokens to boost Focus Cards.",
		version: 1,
	},
	{
		id: "armies-forts-and-combat",
		section: "terra-incognita",
		title: "Armies, Forts & Combat",
		description:
			"Deploy an Army, attack a Fort using 1d6 + slot bonuses, spend Military Trade Tokens to boost or reroll, and claim the Fort.",
		version: 1,
	},
	{
		id: "exploration-and-districts",
		section: "terra-incognita",
		title: "Exploration, Districts & Governments",
		description:
			"Explore a new map tile from a map edge, adopt a Government token for a slot shift, and build a District with Growth.",
		version: 1,
	},
	{
		id: "victory-and-event-dial",
		section: "terra-incognita",
		title: "Event Dial, Tech Upgrades & Victory",
		description:
			"Understand the 6-section Event Dial, trigger a Tier IV Tech upgrade, and claim 4 of 5 Victory Cards to win.",
		version: 1,
	},
];

function arrangeFocusRow(
	state: GameState,
	seat: number,
	order: readonly [FocusType, FocusType, FocusType, FocusType, FocusType, FocusType]
): void {
	const player = state.players[seat]!;
	player.focusRow = order.map((ft) => {
		const existing = player.focusRow.find((s) => s.focusType === ft);
		if (existing) {
			return existing;
		}
		const card = getStandardFocusCard(ft, 1);
		return { cardId: card.id, focusType: ft, tier: 1, tradeTokens: 0 };
	});
}

function createBaseTutorialState(
	seed: string,
	playerLeader: LeaderId = "trajan",
	rivalLeader: LeaderId = "cleopatra"
): GameState {
	const state = initGame(2, {}, seed);
	state.players[0]!.name = "You";
	state.players[0]!.leader = playerLeader;
	state.players[1]!.name = LEADER_BY_ID[rivalLeader].civilization;
	state.players[1]!.leader = rivalLeader;
	for (const slot of state.players[0]!.focusRow) {
		slot.tradeTokens = 0;
	}
	for (const slot of state.players[1]!.focusRow) {
		slot.tradeTokens = 0;
	}
	state.log = [];
	state.messages = [];
	return state;
}

/**
 * Deterministically resolves any scripted opponent turns or opponent-owned prompts
 * so control returns cleanly to seat 0 (unless the game has ended).
 */
function stepScriptedRival(state: GameState): GameState {
	let cur = state;
	let guard = 0;
	while (!cur.ended && guard < 24) {
		const actor = getExpectedActor(cur);
		if (actor === undefined || actor === 0) {
			break;
		}
		guard += 1;
		const p = cur.pending;
		if (!p) {
			cur = applyMove(cur, { type: "playScience" }, actor);
			continue;
		}
		switch (p.kind) {
			case "combat":
				cur = applyMove(cur, { type: "combatBoost", mode: "confirm" }, actor);
				break;
			case "techUpgrade": {
				const rival = cur.players[actor]!;
				const slot = rival.focusRow.find((s) => s.tier < p.unlockedTier);
				if (!slot) {
					return cur;
				}
				cur = applyMove(cur, { type: "upgradeFocusCard", focusType: slot.focusType, useUnique: false }, actor);
				break;
			}
			case "districtActivation":
				cur = applyMove(cur, { type: "resolveDistrict", skip: true }, actor);
				break;
			case "governmentAdoption":
				cur = applyMove(cur, { type: "adoptGovernment", slotIndex: null }, actor);
				break;
			case "exploreTile":
				cur = applyMove(cur, { type: "skipExplore" }, actor);
				break;
			case "bonusSlotOne":
				cur = applyMove(
					cur,
					{ type: "resolveBonusSlotOne", choice: "tokens", tokenTargets: ["military", "industry"] },
					actor
				);
				break;
			case "leaderDraft":
				cur = applyMove(cur, { type: "draftLeader", leader: p.availableLeaders[0]! }, actor);
				break;
		}
	}
	return cur;
}

function tutorialMove(state: GameState, move: Move): GameState {
	const next = applyMove(state, move, 0);
	return stepScriptedRival(next);
}

// ============================================================================
// Chapter 1: Focus Row & Terrain Difficulty
// ============================================================================

function focusRowInitialState(): GameState {
	const state = createBaseTutorialState("tutorial-focus-row-1", "teddy_roosevelt", "cleopatra");
	arrangeFocusRow(state, 0, ["economy", "growth", "industry", "culture", "military", "science"]);
	// Ensure at least two adjacent grassland/hills spaces next to seat 0's capital for clear Culture targets
	const cap = getPlayerCapital(state, 0)!;
	let ensured = 0;
	for (const n of hexNeighbors(cap.coord)) {
		const sp = state.map[hexKey(n)];
		if (sp && !sp.city && !sp.cityState && !sp.fort && !sp.control) {
			sp.terrain = ensured === 0 ? "grassland" : "hills";
			state.barbarians = state.barbarians.filter((b) => hexKey(b.pos) !== sp.key);
			ensured += 1;
			if (ensured >= 2) {
				break;
			}
		}
	}
	return state;
}

export const focusRowLesson: TutorialOptions<GameState, Move> = {
	game: "new-dawn",
	id: "focus-row-and-slots",
	version: 1,
	initialState: focusRowInitialState,
	move: tutorialMove,
	steps: [
		{
			id: "intro",
			title: "The 6-slot Focus Row",
			text: "Your empire runs on six Focus Cards across slots [1, 1, 2, 3, 4, 5]. Each slot number is both the card's strength and its {icon:difficulty} Terrain Difficulty limit, matching the {icon:difficulty} badge on every slot and map hex. Cards farther right resolve with greater power.",
			hint: "Click Continue to try your first {icon:control} Culture expansion.",
			target: "focus-row",
		},
		{
			id: "play-culture",
			title: "Expand with {icon:control} Culture (Slot 3)",
			text: "Culture sits in Slot 3 (Forest, {icon:difficulty} ≤ 3). Click the Culture Focus Card, select one or two glowing adjacent hexes on the map, and press Confirm to place {icon:control} Control Tokens.",
			hint: "Click Culture in the bottom Focus Row, pick a highlighted hex next to your territory, then press Confirm in the Action Tray.",
			target: "focus-card-culture",
			complete: (s) => s.players[0]!.focusRow[0]!.focusType === "culture",
			validateMove: (_s, m) =>
				m.type === "playCulture" && m.targets.length >= 1
					? undefined
					: "Select Culture, pick at least one glowing hex on the map, and click Confirm.",
			success: "Nice expansion! Watch how Culture slid back to Slot 1 while earlier cards shifted right.",
		},
		{
			id: "slot-slide",
			title: "Cards slide right and power up",
			text: "Whenever you resolve a Focus Card, it resets to Slot 1 and every card to its left shifts one slot right. Economy, Growth, and Industry all just grew stronger while Science waits at Slot 5.",
			target: "focus-row",
		},
		{
			id: "play-science",
			title: "Advance the {icon:tech} Tech Dial with Science",
			text: "Click Science (Slot 5) and press Confirm. Advancing your {icon:tech} Tech Dial by +5 crosses Step 3, unlocking your first Tier II Focus Card upgrade.",
			hint: "Select the blue Science card in Slot 5, then click Confirm.",
			target: "focus-card-science",
			complete: (s) => s.players[0]!.techDial >= 3,
			validateMove: (_s, m) =>
				m.type === "playScience"
					? undefined
					: "Select Science (Slot 5) and press Confirm to advance your {icon:tech} Tech Dial.",
		},
		{
			id: "upgrade-card",
			title: "Unlock a Tier II Focus Card",
			text: "Crossing {icon:tech} Tech Dial Step 3 triggered a Technology Upgrade! Pick any Focus Card in the upgrade window to replace it with its stronger Tier II version.",
			hint: "Click any Tier II card option in the Technology Upgrade modal.",
			target: "tech-dial",
			complete: (s) => s.pending === null && s.players[0]!.focusRow.some((slot) => slot.tier >= 2),
			validateMove: (_s, m) =>
				m.type === "upgradeFocusCard" ? undefined : "Choose any Tier II Focus Card in the upgrade modal.",
		},
	],
	completion: {
		title: "Focus Row mastered",
		text: "You expanded with {icon:control} Culture, saw slot sliding in action, advanced your {icon:tech} Tech Dial, and upgraded a Focus Card to Tier II. Every turn revolves around timing which card you reset to Slot 1.",
		target: "focus-row",
	},
};

// ============================================================================
// Chapter 2: Cities, Resources & World Wonders
// ============================================================================

function citiesAndWondersInitialState(): GameState {
	const state = createBaseTutorialState("tutorial-cities-wonders-2", "qin_shi_huang", "cleopatra");
	arrangeFocusRow(state, 0, ["culture", "economy", "growth", "science", "industry", "military"]);
	const cap = getPlayerCapital(state, 0)!;

	// Ensure a clear legal City site at distance 2 from Capital on Grassland (and a Fort nearby to show spacing rules)
	const dist2Spaces = Object.values(state.map).filter(
		(sp) =>
			hexDistance(sp.coord, cap.coord) === 2 && !sp.city && !sp.cityState && !sp.fort && sp.terrain !== "naturalWonder"
	);
	for (const sp of dist2Spaces.slice(0, 2)) {
		sp.terrain = "grassland";
		state.barbarians = state.barbarians.filter((b) => hexKey(b.pos) !== sp.key);
		for (const n of hexNeighbors(sp.coord)) {
			const mid = state.map[hexKey(n)];
			if (mid && hexDistance(mid.coord, cap.coord) === 1 && !mid.city && !mid.cityState && !mid.fort) {
				mid.terrain = "grassland";
				state.barbarians = state.barbarians.filter((b) => hexKey(b.pos) !== mid.key);
			}
		}
	}

	// Stock matching consumable tokens for the face-up Cultural Wonder.
	const culturalWonderId = state.wonderMarket.cultural.wonderId;
	const culturalDef = culturalWonderId ? WONDER_BY_ID[culturalWonderId] : null;
	const neededRes = culturalDef?.resources[0] ?? "marble";

	// These tokens have already been collected, not left as free map bonuses.
	// Move any token at the prepared City sites into the player's inventory too.
	for (const sp of dist2Spaces.slice(0, 2)) {
		if (sp.resource) {
			state.players[0]!.resources.push(sp.resource);
			delete sp.resource;
		}
	}
	for (let i = 0; i < 3; i += 1) {
		state.resourceSupply[neededRes] -= 1;
		state.players[0]!.resources.push(neededRes);
	}
	getFocusSlot(state.players[0]!, "industry").tradeTokens = 2;

	// Guarantee at least 1 legal city target exists
	if (getLegalCityTargets(state, 0, 4, false).length === 0 && dist2Spaces[0]) {
		const fallback = dist2Spaces[0];
		for (const n of hexNeighbors(fallback.coord)) {
			const adj = state.map[hexKey(n)];
			if (adj && adj.key !== cap.key) {
				delete adj.fort;
				delete adj.cityState;
				if (adj.terrain === "naturalWonder") {
					adj.terrain = "grassland";
					delete adj.naturalWonder;
					delete adj.naturalWonderResource;
				}
			}
		}
	}

	return state;
}

export const citiesAndWondersLesson: TutorialOptions<GameState, Move> = {
	game: "new-dawn",
	id: "cities-and-wonders",
	version: 1,
	initialState: citiesAndWondersInitialState,
	move: tutorialMove,
	steps: [
		{
			id: "intro",
			title: "{icon:city} Cities, {icon:resource} Resources & {icon:wonder} World Wonders",
			text: "Industry lets you found a new {icon:city} City or construct a {icon:wonder} World Wonder. New {icon:city} Cities must sit within 2 spaces of friendly territory, on terrain with {icon:difficulty} ≤ your Industry slot, and at distance ≥ 2 from all {icon:city} Cities, City-States, {icon:fort} Forts, and {icon:naturalWonder} Natural Wonders. Collect any Resource on the site first; uncollected tokens block Cities.",
			hint: "Click Continue to found your second {icon:city} City.",
			target: "map",
		},
		{
			id: "build-city",
			title: "Found a new {icon:city} City with Industry",
			text: "Click Industry (Slot 4). With Build {icon:city} City active, hover any blocked hex to see why it can't be targeted, then click a glowing legal site and press Confirm. (Tip: Mature {icon:city} Cities, which are Capitals, {icon:city} Cities with a {icon:wonder} Wonder, or {icon:city} Cities next to a friendly {icon:district} District, can deploy units.)",
			hint: "Click Industry, click a glowing CITY hex on the map, and press Confirm.",
			target: "focus-card-industry",
			complete: (s) => countPlayerCities(s, 0) >= 2,
			validateMove: (_s, m) =>
				m.type === "playIndustry" && m.buildCityAt !== undefined
					? undefined
					: "Select Industry, pick a glowing Build {icon:city} City hex on the map, and click Confirm.",
			success:
				"{icon:city} City founded! Industry reset to Slot 1, and your {icon:resource} Resources plus {icon:trade} Trade Tokens still let you build a {icon:wonder} World Wonder.",
		},
		{
			id: "wonders-intro",
			title: "Fuel {icon:wonder} World Wonders with {icon:resource} Resources (+2)",
			text: "Each {icon:wonder} World Wonder has a fixed printed Production cost. Meet it with your Industry slot, +2 per matching {icon:resource} Resource spent and +1 per Industry {icon:trade} Trade Token spent. You can already afford a Cultural Wonder.",
			target: "wonders",
		},
		{
			id: "build-wonder",
			title: "Construct a {icon:wonder} World Wonder",
			text: "Open Industry → Build {icon:wonder} Wonder → choose the Cultural Wonder. Review the suggested {icon:resource} Resources and {icon:trade} Trade Tokens to spend, then Confirm. Spent Resources return to supply; matching {icon:naturalWonder} Natural Wonders are reusable.",
			hint: "Click Industry → Build {icon:wonder} Wonder → click the highlighted Cultural Wonder → click Confirm.",
			target: "focus-card-industry",
			complete: (s) => s.players[0]!.wonders.length >= 1,
			validateMove: (_s, m) =>
				m.type === "playIndustry" && m.buildWonderCategory !== undefined
					? undefined
					: "Open Industry, switch to Build {icon:wonder} Wonder, select an affordable Wonder, and press Confirm.",
		},
	],
	completion: {
		title: "{icon:city} Cities & {icon:wonder} Wonders built",
		text: "Your {icon:wonder} Wonder now rests inside your {icon:city} City (making any new {icon:city} City Mature) and grants its permanent empire bonus. Collect {icon:resource} Resources into your stock, then spend them on matching Wonders. Controlled {icon:naturalWonder} Natural Wonders provide a reusable printed resource type, not a bonus to every Wonder. Production is calculated only while building, never stored.",
		target: "wonders",
	},
};

// ============================================================================
// Chapter 3: Caravans, Trade & City-States
// ============================================================================

function caravansInitialState(): GameState {
	const state = createBaseTutorialState("tutorial-caravans-3", "trajan", "cleopatra");
	arrangeFocusRow(state, 0, ["growth", "culture", "industry", "science", "economy", "military"]);
	const cap = getPlayerCapital(state, 0)!;

	// Put Trade Tokens at cap (3) on Military, Industry, Science, Growth so City-State trade tokens flow directly onto Culture!
	getFocusSlot(state.players[0]!, "military").tradeTokens = 3;
	getFocusSlot(state.players[0]!, "industry").tradeTokens = 3;
	getFocusSlot(state.players[0]!, "science").tradeTokens = 3;
	getFocusSlot(state.players[0]!, "growth").tradeTokens = 3;
	getFocusSlot(state.players[0]!, "culture").tradeTokens = 0;

	// Place Geneva City-State 2 hexes away from Capital along a clean Grassland path
	const adj1 = hexNeighbors(cap.coord)
		.map((c) => state.map[hexKey(c)])
		.find((sp): sp is MapSpace => sp !== undefined && !sp.city && !sp.cityState && !sp.fort);
	if (adj1) {
		adj1.terrain = "grassland";
		state.barbarians = state.barbarians.filter((b) => hexKey(b.pos) !== adj1.key);
		const csTarget = hexNeighbors(adj1.coord)
			.map((c) => state.map[hexKey(c)])
			.find(
				(sp): sp is MapSpace =>
					sp !== undefined && hexDistance(sp.coord, cap.coord) === 2 && !sp.city && !sp.fort && !sp.control
			);
		if (csTarget) {
			// Clear any existing Geneva elsewhere on the map so Geneva is unique
			for (const sp of Object.values(state.map)) {
				if (sp.cityState?.id === "geneva") {
					delete sp.cityState;
				}
			}
			csTarget.terrain = "grassland";
			delete csTarget.control;
			delete csTarget.district;
			csTarget.cityState = { id: "geneva", conqueredBy: null };
			state.barbarians = state.barbarians.filter((b) => hexKey(b.pos) !== csTarget.key);
		}
	}

	// Ensure a Hills (Difficulty 2) or Forest (Difficulty 3) adjacent hex exists so boosting Culture feels meaningful
	const adjCulture = hexNeighbors(cap.coord)
		.map((c) => state.map[hexKey(c)])
		.find((sp): sp is MapSpace => sp !== undefined && !sp.city && !sp.cityState && !sp.fort && !sp.control);
	if (adjCulture) {
		adjCulture.terrain = "hills";
		state.barbarians = state.barbarians.filter((b) => hexKey(b.pos) !== adjCulture.key);
	}

	return state;
}

export const caravansLesson: TutorialOptions<GameState, Move> = {
	game: "new-dawn",
	id: "caravans-and-diplomacy",
	version: 1,
	initialState: caravansInitialState,
	move: tutorialMove,
	steps: [
		{
			id: "intro",
			title: "{icon:caravan} Caravans & Diplomacy",
			text: "Economy deploys {icon:caravan} Caravans from your Mature {icon:city} Cities. Sending a {icon:caravan} Caravan to a City-State or Rival {icon:city} City earns {icon:trade} Trade Tokens (stored on Focus Cards, up to 3 per card) and grants a Diplomacy Card with an ongoing bonus.",
			target: "map",
		},
		{
			id: "trade-city-state",
			title: "Trade with Geneva City-State",
			text: "Click Economy (Slot 4) to deploy a {icon:caravan} Caravan from your Capital. Click the golden TRADE hex on Geneva (2 spaces away) and press Confirm to complete the trade route.",
			hint: "Click Economy, click the TRADE-labeled Geneva City-State hex, then press Confirm.",
			target: "focus-card-economy",
			complete: (s) => s.players[0]!.diplomacy.some((d) => d.kind === "cityState"),
			validateMove: (_s, m) =>
				m.type === "playEconomy" && m.caravanActions.length >= 1
					? undefined
					: "Select Economy and route your {icon:caravan} Caravan to the glowing TRADE City-State hex.",
			success:
				"Trade complete! Your {icon:caravan} Caravan returned to supply, awarding {icon:trade} Trade Tokens and Geneva's Diplomacy Card.",
		},
		{
			id: "trade-rewards",
			title: "Diplomacy & {icon:trade} Trade Tokens",
			text: "You gained Geneva's Diplomacy Card (+1 extra {icon:tech} Tech Dial step on Science) and {icon:trade} Trade Tokens landed on Culture. Spend {icon:trade} Trade Tokens right from the Action Tray to boost a Focus Card's effective Slot value by +1 per token.",
			target: "player-roster",
		},
		{
			id: "spend-token",
			title: "Spend a {icon:trade} Trade Token to boost Culture",
			text: "Click Culture, press + next to {icon:trade} in the Action Tray to spend at least 1 {icon:trade} Trade Token (boosting its effective Slot), pick a glowing hex if you like, and press Confirm.",
			hint: "Click Culture → click + next to {icon:trade} in the Action Tray top bar → click Confirm.",
			target: "focus-card-culture",
			complete: (s) =>
				s.players[0]!.focusRow[0]!.focusType === "culture" && getFocusSlot(s.players[0]!, "culture").tradeTokens <= 1,
			validateMove: (_s, m) =>
				m.type === "playCulture" && (m.spendTokens ?? 0) >= 1
					? undefined
					: "Select Culture and click + next to {icon:trade} in the Action Tray to spend at least 1 token before confirming.",
		},
	],
	completion: {
		title: "Trade network established",
		text: "{icon:caravan} Caravans fuel your Focus Row with {icon:trade} Trade Tokens and unlock powerful City-State and Rival Diplomacy Cards. Remember: each Focus Card can store up to 3 {icon:trade} Trade Tokens.",
		target: "focus-row",
	},
};

// ============================================================================
// Chapter 4: Armies, Forts & Combat
// ============================================================================

function combatInitialState(): GameState {
	const state = createBaseTutorialState("tutorial-combat-4", "shaka", "cleopatra");
	arrangeFocusRow(state, 0, ["culture", "economy", "growth", "science", "industry", "military"]);
	// Give Military 2 Trade Tokens so interactive Combat Boost/Reroll modal opens!
	getFocusSlot(state.players[0]!, "military").tradeTokens = 2;

	const cap = getPlayerCapital(state, 0)!;
	// Place a neutral Fort on Grassland 2 steps from Capital with clear Grassland hex in between
	const mid = hexNeighbors(cap.coord)
		.map((c) => state.map[hexKey(c)])
		.find((sp): sp is MapSpace => sp !== undefined && !sp.city && !sp.cityState);
	if (mid) {
		mid.terrain = "grassland";
		delete mid.fort;
		state.barbarians = state.barbarians.filter((b) => hexKey(b.pos) !== mid.key);
		const fortTarget = hexNeighbors(mid.coord)
			.map((c) => state.map[hexKey(c)])
			.find(
				(sp): sp is MapSpace =>
					sp !== undefined && hexDistance(sp.coord, cap.coord) === 2 && !sp.city && !sp.cityState && !sp.control
			);
		if (fortTarget) {
			fortTarget.terrain = "grassland";
			delete fortTarget.district;
			delete fortTarget.control;
			fortTarget.fort = { owner: null };
			state.barbarians = state.barbarians.filter((b) => hexKey(b.pos) !== fortTarget.key);
		}
	}

	// Give Shaka (+1 CV) + Slot 5 (+5 CV) = +6 base CV vs Neutral Fort on Grassland (1+3 = +4 Defense),
	// so spending +1 CV guarantees an easy victory even on a low die roll!
	refreshVictoryCards(state, VICTORY_CARD_BY_ID);
	return state;
}

export const combatLesson: TutorialOptions<GameState, Move> = {
	game: "new-dawn",
	id: "armies-forts-and-combat",
	version: 1,
	initialState: combatInitialState,
	move: tutorialMove,
	steps: [
		{
			id: "intro",
			title: "{icon:army} Armies, {icon:fort} Forts & Combat",
			text: "Military deploys {icon:army} Armies from Mature {icon:city} Cities to march, explore, or attack Barbarians, {icon:fort} Forts, and rivals. {icon:combat} Combat compares Attack (1d6 + Slot + Bonuses) against Defense (1d6 + {icon:difficulty} Terrain + Fortifications). Defenders win ties, and Military {icon:trade} Trade Tokens let you add {icon:combat} +1 Combat or reroll your die.",
			target: "map",
		},
		{
			id: "attack-fort",
			title: "Deploy an {icon:army} Army & assault the {icon:fort} Fort",
			text: "Click Military (Slot 5) to deploy an {icon:army} Army from your Capital, then click the red ATTACK hex on the nearby neutral {icon:fort} Fort and press Confirm.",
			hint: "Click Military, click the glowing red ATTACK {icon:fort} Fort hex (2 spaces from your Capital), then click Confirm.",
			target: "focus-card-military",
			complete: (s) => s.pending?.kind === "combat",
			validateMove: (_s, m) =>
				m.type === "playMilitary" && m.armyActions.length >= 1
					? undefined
					: "Select Military and send your deployed {icon:army} Army onto the red ATTACK {icon:fort} Fort hex.",
			success:
				"Battle joined! With Military {icon:trade} Trade Tokens available, you can boost your Combat Value or reroll your die.",
		},
		{
			id: "boost-combat",
			title: "Spend a Military {icon:trade} Trade Token in battle",
			text: "In the Battle modal, click {icon:combat} +1 Combat (1 {icon:trade}) or Reroll Die (1 {icon:trade}) to spend a Military {icon:trade} Trade Token and tip the odds in your favor.",
			hint: "Click either +1 Combat (1 {icon:trade}) or Reroll Die (1 {icon:trade}) in the Battle window.",
			target: "map",
			complete: (s) =>
				s.pending?.kind !== "combat" ||
				s.pending.combat.attackerTokensSpent > 0 ||
				s.pending.combat.attackerRerolls > 0,
			validateMove: (_s, m) =>
				m.type === "combatBoost" && (m.mode === "addStrength" || m.mode === "reroll")
					? undefined
					: "Spend a Military {icon:trade} Trade Token using +1 Combat or Reroll Die before resolving.",
		},
		{
			id: "resolve-combat",
			title: "Resolve the battle & claim the {icon:fort} Fort",
			text: "Spend your second {icon:trade} token if you need extra strength, then click Done / Resolve to capture the {icon:fort} Fort and immediately earn the continuous Fortified {icon:victory} Victory Card.",
			hint: "Click Done / Resolve (or +1 Combat if tied/behind) to finish the battle.",
			target: "map",
			complete: (s) => s.pending === null && countPlayerForts(s, 0) >= 1,
			validateMove: (_s, m) => (m.type === "combatBoost" ? undefined : "Resolve the battle in the Battle modal."),
		},
	],
	completion: {
		title: "{icon:fort} Fort captured!",
		text: "You deployed an {icon:army} Army, boosted Combat with a Military {icon:trade} Trade Token, and claimed a {icon:fort} Fort, earning the Fortified {icon:victory} Victory Card (1+ {icon:fort} Forts). Guard it well: {icon:fort} Fort {icon:victory} Victory Cards are continuous and can be stolen!",
		target: "victory-cards",
	},
};

// ============================================================================
// Chapter 5: Exploration, Districts & Governments
// ============================================================================

function explorationAndDistrictsInitialState(): GameState {
	const state = createBaseTutorialState("tutorial-explore-districts-5", "victoria", "cleopatra");
	// Economy at Slot 4 (index 4), Growth at Slot 3 (index 3 -> shifts to Slot 4 after Economy!)
	arrangeFocusRow(state, 0, ["science", "industry", "culture", "growth", "economy", "military"]);
	// Set Event Dial to Section 3 (index 2) so end of Round 1 advances to Section 4 (index 3: Government Adoption!)
	state.eventDial = 2;

	const cap = getPlayerCapital(state, 0)!;
	// Ensure easy Grassland path from Capital to an outer map-edge hex on the Capital tile + a Grassland hex adjacent to Capital for a District
	for (const sp of Object.values(state.map)) {
		if (hexDistance(sp.coord, cap.coord) <= 3 && !sp.city && !sp.cityState && !sp.fort) {
			if (sp.terrain === "water" || sp.terrain === "mountain" || sp.terrain === "desert") {
				sp.terrain = "grassland";
			}
			state.barbarians = state.barbarians.filter((b) => hexKey(b.pos) !== sp.key);
		}
	}
	// Make sure at least one edge hex within 3 steps is reachable
	const edgeNear = Object.values(state.map).find(
		(sp) =>
			hexDistance(sp.coord, cap.coord) >= 1 &&
			hexDistance(sp.coord, cap.coord) <= 3 &&
			isMapEdge(state.map, sp.coord) &&
			!sp.city &&
			!sp.cityState
	);
	if (edgeNear) {
		edgeNear.terrain = "grassland";
	}
	return state;
}

export const explorationAndDistrictsLesson: TutorialOptions<GameState, Move> = {
	game: "new-dawn",
	id: "exploration-and-districts",
	version: 1,
	initialState: explorationAndDistrictsInitialState,
	move: tutorialMove,
	steps: [
		{
			id: "intro",
			title: "Exploration, {icon:government} Governments & {icon:district} Districts",
			text: "In Terra Incognita, the map grows as {icon:caravan} Caravans and {icon:army} Armies step onto outer map edges. You'll also adopt {icon:government} Government tokens for permanent +1/+2 slot shifts and build specialized {icon:district} Districts next to your {icon:city} Cities.",
			target: "map",
		},
		{
			id: "move-to-edge",
			title: "Explore from a map edge",
			text: "Click Economy (Slot 4) to deploy a {icon:caravan} Caravan from your Capital, then click any green EXPLORE hex on the outer border of the map and press Confirm.",
			hint: "Click Economy, click a glowing EXPLORE edge hex on your Capital tile, then click Confirm.",
			target: "focus-card-economy",
			complete: (s) => s.pending?.kind === "exploreTile",
			validateMove: (_s, m) =>
				m.type === "playEconomy" && m.caravanActions.length >= 1
					? undefined
					: "Select Economy and send a {icon:caravan} Caravan to a green EXPLORE hex on the map border.",
			success: "Uncharted territory discovered! Preview Side A/B and rotation before placing the new tile.",
		},
		{
			id: "place-tile",
			title: "Place the newly explored map tile",
			text: "Use Side A/B and Prev/Next in the Explore bar to preview valid placements (each new tile touches at least 4 existing hexes and spawns a neutral {icon:fort} Fort), then click Place Tile Here.",
			hint: "Click Place Tile Here in the Explore Uncharted Tile bar.",
			target: "map",
			complete: (s) => s.players[0]!.tilesExplored >= 1,
			validateMove: (_s, m) =>
				m.type === "placeExploredTile" ? undefined : "Click Place Tile Here to attach the newly explored map tile.",
			success:
				"New land charted! End of Round 1 just reached the {icon:government} Government section on the {icon:event} Event Dial.",
		},
		{
			id: "adopt-government",
			title: "Adopt a {icon:government} Government (+1/+2 slot shift)",
			text: "When the {icon:event} Event Dial hits {icon:government} Government, you may adopt the {icon:government} Government tied to either of your two Slot-1 Focus Cards. Pick either {icon:government} Government card in the modal for a permanent slot shift.",
			hint: "Click either of the two Slot-1 {icon:government} Government cards in the Government Adoption modal.",
			target: "focus-row",
			complete: (s) => s.pending === null && s.players[0]!.government !== null,
			validateMove: (_s, m) =>
				m.type === "adoptGovernment" && m.slotIndex !== null
					? undefined
					: "Choose one of your two Slot-1 {icon:government} Government cards to adopt it.",
		},
		{
			id: "place-district",
			title: "Build a {icon:district} District with Growth",
			text: "Now click Growth (shifted up to Slot 4), choose any {icon:district} District type (Campus, Commercial Hub, Industrial Zone, Encampment, or Theater Square), click a glowing hex adjacent to your Capital, and press Confirm.",
			hint: "Click Growth → pick a {icon:district} District type → click a highlighted BUILD hex adjacent to your Capital → click Confirm.",
			target: "focus-card-growth",
			complete: (s) => countPlayerDistricts(s, 0) >= 1,
			validateMove: (_s, m) =>
				m.type === "playGrowth" && (m.districts?.length ?? 0) >= 1
					? undefined
					: "Select Growth, choose a {icon:district} District, click a glowing hex adjacent to your Capital, and press Confirm.",
		},
	],
	completion: {
		title: "Explorer & Empire Builder",
		text: "You expanded the world map, adopted a {icon:government} Government for permanent slot power, and built a {icon:district} District that activates whenever the {icon:event} Event Dial reaches a {icon:district} District section!",
		target: "focus-row",
	},
};

// ============================================================================
// Chapter 6: Event Dial, Tech Upgrades & Victory
// ============================================================================

function victoryAndEventDialInitialState(): GameState {
	const state = createBaseTutorialState("tutorial-victory-6", "qin_shi_huang", "cleopatra");
	arrangeFocusRow(state, 0, ["culture", "economy", "growth", "industry", "military", "science"]);

	// Configure deterministic 5 Victory Cards: 2 Fort + 3 Standard (including Technophile / Scholarly)
	state.victoryCards = [
		{ cardId: "fort_fortified", kind: "fort", completedBy: [] },
		{ cardId: "fort_expeditionary", kind: "fort", completedBy: [] },
		{ cardId: "vc_populous_preservationist", kind: "standard", completedBy: [0] },
		{ cardId: "vc_progressive_industrious", kind: "standard", completedBy: [0] },
		{ cardId: "vc_technophile_scholarly", kind: "standard", completedBy: [] },
	];

	// Give Seat 0 ownership of 1 Fort -> Fortified (1/4) + 2 permanent Standard cards = 3 of 4!
	const fortSp = Object.values(state.map).find((sp) => sp.fort !== undefined);
	if (fortSp?.fort) {
		fortSp.fort.owner = 0;
	}

	// Set Tech Dial to 16 (Tier III) so playing Science (Slot 5 -> +5 steps = 21) crosses Step 19 (Tier IV / Technophile!)
	state.players[0]!.techDial = 16;
	state.players[0]!.techLevel = 3;
	state.eventDial = 0;
	refreshVictoryCards(state, VICTORY_CARD_BY_ID);
	return state;
}

export const victoryAndEventDialLesson: TutorialOptions<GameState, Move> = {
	game: "new-dawn",
	id: "victory-and-event-dial",
	version: 1,
	initialState: victoryAndEventDialInitialState,
	move: tutorialMove,
	steps: [
		{
			id: "event-dial",
			title: "The 6-section {icon:event} Event Dial",
			text: "At the end of every round, the {icon:event} Event Dial advances one wedge clockwise, driving Barbarian spawns and raids, {icon:district} District activations, {icon:government} Government adoption, and {icon:wonder} World Wonder discounts or cycling. Click the {icon:event} Event Dial pill anytime to inspect upcoming events.",
			target: "event-dial",
		},
		{
			id: "victory-cards",
			title: "Claim 4 of 5 {icon:victory} Victory Cards to win",
			text: "Five {icon:victory} Victory Cards are active each game: 2 continuous {icon:fort} Fort cards (marked Hold, where losing a {icon:fort} Fort loses the marker) and 3 permanent Standard cards (each offering two agendas joined by OR). You already hold 3 of 4, and Technophile only needs {icon:tech} Tech Level IV (Step 19).",
			target: "victory-cards",
		},
		{
			id: "trigger-tech-iv",
			title: "Cross Step 19 for {icon:tech} Tech Level IV",
			text: "Your {icon:tech} Tech Dial is at 16/24. Click Science (Slot 5) and press Confirm to advance +5 steps past Step 19, triggering a Tier IV Focus Card upgrade and completing Technophile.",
			hint: "Click Science (Slot 5), then click Confirm in the Action Tray.",
			target: "focus-card-science",
			complete: (s) => s.pending?.kind === "techUpgrade" && s.players[0]!.techLevel >= 4,
			validateMove: (_s, m) =>
				m.type === "playScience"
					? undefined
					: "Select Science (Slot 5) and press Confirm to reach {icon:tech} Tech Level IV.",
			success:
				"{icon:tech} Tech Level IV reached! Choose your Tier IV Focus Card upgrade to finish the round and claim victory.",
		},
		{
			id: "upgrade-and-win",
			title: "Upgrade to Tier IV & win the round!",
			text: "Pick any Focus Card to upgrade to Tier IV. {icon:victory} Victory Cards are checked at the end of the round BEFORE the {icon:event} Event Dial advances. With 4 of 5 {icon:victory} Victory Cards complete, your civilization triumphs!",
			hint: "Click any Tier IV Focus Card in the Technology Upgrade modal.",
			target: "tech-dial",
			complete: (s) => s.ended && s.winners.includes(0),
			validateMove: (_s, m) =>
				m.type === "upgradeFocusCard" ? undefined : "Choose any Tier IV Focus Card upgrade in the modal.",
		},
	],
	completion: {
		title: "{icon:victory} A New Dawn: Victory!",
		text: "You claimed 4 of 5 {icon:victory} Victory Cards before the {icon:event} Event Dial advanced, winning the game! If multiple players reach 4+ {icon:victory} Victory Cards on the same round, ties break by {icon:wonder} World Wonders, then {icon:control} controlled spaces, then {icon:tech} Tech Dial progress.",
		target: "victory-cards",
	},
};

export const lessons: readonly TutorialOptions<GameState, Move>[] = [
	focusRowLesson,
	citiesAndWondersLesson,
	caravansLesson,
	combatLesson,
	explorationAndDistrictsLesson,
	victoryAndEventDialLesson,
];
