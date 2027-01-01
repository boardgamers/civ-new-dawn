import type { TutorialOptions } from "@boardgamers/protocol/tutorial";
import {
	applyMove,
	captureScenarioReplayBase,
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
		id: "the-five-districts",
		section: "terra-incognita",
		title: "The Five Districts",
		description:
			"Master all 5 unique Districts (Campus, Commercial Hub, Theater Square, Industrial Zone, Encampment) and their adjacency bonuses.",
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

function finalizeTutorialState(state: GameState): GameState {
	captureScenarioReplayBase(state);
	return state;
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
	initialState: () => finalizeTutorialState(focusRowInitialState()),
	move: tutorialMove,
	steps: [
		{
			id: "intro",
			title: "The 6-slot Focus Row",
			text: [
				"Your empire runs on 6 Focus Cards in slots **[1, 1, 2, 3, 4, 5]**.",
				"- Each slot number is both the card's **power** and its {icon:difficulty} **Terrain Difficulty** limit.",
				"- Match that limit against the {icon:difficulty} badge on map hexes.",
				"- Cards farther right resolve stronger.",
			].join("\n"),
			hint: "Click **Continue** to try your first {icon:control} Culture expansion.",
			target: "focus-row",
		},
		{
			id: "play-culture",
			title: "Expand with {icon:control} Culture",
			text: [
				"Culture sits in **Slot 3** (Forest, {icon:difficulty} ≤ 3).",
				"Next: Click **Culture** → select 1–2 glowing adjacent hexes → press **Confirm**.",
				"- Places {icon:control} **Control Tokens** to claim nearby territory.",
			].join("\n"),
			hint: "Click **Culture** in the bottom Focus Row, pick a highlighted hex next to your territory, then press **Confirm**.",
			target: "focus-card-culture",
			complete: (s) => s.players[0]!.focusRow[0]!.focusType === "culture",
			validateMove: (_s, m) =>
				m.type === "playCulture" && m.targets.length >= 1
					? undefined
					: "Select Culture, pick at least one glowing hex on the map, and click Confirm.",
			success: "Nice expansion! Culture reset to **Slot 1** while earlier cards shifted right.",
		},
		{
			id: "slot-slide",
			title: "Cards slide right and power up",
			text: [
				"Resolving a Focus Card resets it to **Slot 1** and shifts every card to its left one slot right.",
				"- Economy, Growth, and Industry all just grew stronger.",
				"- **Science** is now primed in **Slot 5**.",
			].join("\n"),
			target: "focus-row",
		},
		{
			id: "play-science",
			title: "Advance the {icon:tech} Tech Dial",
			text: [
				"Science advances your {icon:tech} **Tech Dial** by its slot value.",
				"Next: Click **Science (Slot 5)** → press **Confirm**.",
				"- Advancing +5 crosses **Step 3**, unlocking your first **Tier II** card upgrade.",
			].join("\n"),
			hint: "Select the blue **Science** card in Slot 5, then click **Confirm**.",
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
			text: [
				"Crossing {icon:tech} **Step 3** triggered a **Technology Upgrade**.",
				"Next: Pick any Focus Card in the upgrade window to replace it with its **Tier II** version.",
			].join("\n"),
			hint: "Click any **Tier II** card option in the Technology Upgrade window.",
			target: "tech-dial",
			complete: (s) => s.pending === null && s.players[0]!.focusRow.some((slot) => slot.tier >= 2),
			validateMove: (_s, m) =>
				m.type === "upgradeFocusCard" ? undefined : "Choose any Tier II Focus Card in the upgrade modal.",
		},
	],
	completion: {
		title: "Focus Row mastered",
		text: [
			"Every turn revolves around timing which Focus Card you reset to Slot 1.",
			"- Expanded with {icon:control} **Culture** and saw slot sliding in action",
			"- Advanced the {icon:tech} **Tech Dial** and upgraded a card to **Tier II**",
		].join("\n"),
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
	initialState: () => finalizeTutorialState(citiesAndWondersInitialState()),
	move: tutorialMove,
	steps: [
		{
			id: "intro",
			title: "{icon:city} Cities & {icon:wonder} World Wonders",
			text: [
				"**Industry** founds a new {icon:city} City or builds a {icon:wonder} World Wonder.",
				"New City rules:",
				"- Within **2 hexes** of friendly territory",
				"- Terrain {icon:difficulty} **≤ your Industry slot**",
				"- At least **2 hexes** from all Cities, City-States, {icon:fort} Forts & {icon:naturalWonder} Natural Wonders",
				"- No uncollected {icon:resource} Resource token on the site",
			].join("\n"),
			hint: "Click **Continue** to found your second {icon:city} City.",
			target: "map",
		},
		{
			id: "build-city",
			title: "Found a new {icon:city} City",
			text: [
				"Next: Click **Industry (Slot 4)** → pick a glowing **CITY** hex → press **Confirm**.",
				"- Hover any blocked hex to see why it can't be targeted.",
				"- **Mature Cities** (Capitals, or Cities with a {icon:wonder} Wonder or adjacent {icon:district} District) can deploy units.",
			].join("\n"),
			hint: "Click **Industry**, select a glowing **CITY** hex on the map, then press **Confirm**.",
			target: "focus-card-industry",
			complete: (s) => countPlayerCities(s, 0) >= 2,
			validateMove: (_s, m) =>
				m.type === "playIndustry" && m.buildCityAt !== undefined
					? undefined
					: "Select Industry, pick a glowing Build {icon:city} City hex on the map, and click Confirm.",
			success:
				"{icon:city} City founded! Industry reset to Slot 1, and your {icon:resource} Resources + {icon:trade} Trade Tokens still fund a Wonder.",
		},
		{
			id: "wonders-intro",
			title: "Pay for {icon:wonder} World Wonders",
			text: [
				"Each {icon:wonder} World Wonder has a printed **Production** cost met during the build:",
				"- **Industry slot** value (base Production)",
				"- **+2** per matching {icon:resource} **Resource** spent",
				"- **+1** per Industry {icon:trade} **Trade Token** spent",
				"You can already afford a **Cultural Wonder**.",
			].join("\n"),
			target: "wonders",
		},
		{
			id: "build-wonder",
			title: "Construct a {icon:wonder} World Wonder",
			text: [
				"Next: Open **Industry** → switch to **Build Wonder** → select the **Cultural Wonder** → press **Confirm**.",
				"- Spent {icon:resource} Resources return to supply.",
				"- Controlled {icon:naturalWonder} Natural Wonders are reusable on matching Wonders.",
			].join("\n"),
			hint: "Click **Industry** → **Build Wonder** → click the highlighted **Cultural Wonder** → **Confirm**.",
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
		text: [
			"Your {icon:wonder} Wonder now sits in your City, making it **Mature** and granting its permanent bonus.",
			"- Collect {icon:resource} Resources into your stock, then spend them on matching Wonders.",
			"- Controlled {icon:naturalWonder} Natural Wonders provide a reusable printed resource type.",
			"- Production is calculated per build and never stored.",
		].join("\n"),
		target: "wonders",
	},
};

// ============================================================================
// Chapter 3: Caravans, Trade & City-States
// ============================================================================

function caravansInitialState(): GameState {
	const state = createBaseTutorialState("tutorial-caravans-3", "trajan", "cleopatra");
	// Economy in Slot 2 (movement 3): reaches Kumasi cleanly without unrelated distant City-States in range.
	arrangeFocusRow(state, 0, ["growth", "culture", "economy", "industry", "science", "military"]);
	const cap = getPlayerCapital(state, 0)!;

	// Clear Barbarians near Rome's Capital so an off-script Round 1 raid cannot strip the newly earned Trade Tokens.
	state.barbarians = state.barbarians.filter((b) => hexDistance(b.pos, cap.coord) > 3);

	// Place Kumasi (Culture City-State) 2 hexes away from Capital along a clean Grassland path
	// so trading with Kumasi places +2 Trade Tokens directly onto Culture per the tabletop rule!
	const adj1 = hexNeighbors(cap.coord)
		.map((c) => state.map[hexKey(c)])
		.find((sp): sp is MapSpace => sp !== undefined && !sp.city && !sp.cityState && !sp.fort);
	if (adj1) {
		adj1.terrain = "grassland";
		const csTarget = hexNeighbors(adj1.coord)
			.map((c) => state.map[hexKey(c)])
			.find(
				(sp): sp is MapSpace =>
					sp !== undefined && hexDistance(sp.coord, cap.coord) === 2 && !sp.city && !sp.fort && !sp.control
			);
		if (csTarget) {
			for (const sp of Object.values(state.map)) {
				if (sp.cityState?.id === "kumasi") {
					delete sp.cityState;
				}
			}
			csTarget.terrain = "grassland";
			delete csTarget.control;
			delete csTarget.district;
			csTarget.cityState = { id: "kumasi", conqueredBy: null };
		}
	}

	// Ensure a Forest (Difficulty 3) adjacent hex exists so boosting Culture feels meaningful
	const adjCulture = hexNeighbors(cap.coord)
		.map((c) => state.map[hexKey(c)])
		.find((sp): sp is MapSpace => sp !== undefined && !sp.city && !sp.cityState && !sp.fort && !sp.control);
	if (adjCulture) {
		adjCulture.terrain = "forest";
	}

	return state;
}

export const caravansLesson: TutorialOptions<GameState, Move> = {
	game: "new-dawn",
	id: "caravans-and-diplomacy",
	version: 1,
	initialState: () => finalizeTutorialState(caravansInitialState()),
	move: tutorialMove,
	steps: [
		{
			id: "intro",
			title: "{icon:caravan} Caravans & Diplomacy",
			text: [
				"**Economy** deploys {icon:caravan} Caravans from your **Mature Cities**.",
				"Completing a trade earns **+2** {icon:trade} Trade Tokens (max **3** per card) + a **Diplomacy Card**:",
				"- **City-State:** Tokens go onto the Focus Card matching its specialty; you take its fixed Diplomacy Card (hover/click to preview).",
				"- **Rival City:** You choose which Focus Card(s) get the tokens and pick a Rival Diplomacy Card.",
			].join("\n"),
			target: "map",
		},
		{
			id: "trade-city-state",
			title: "Trade with Kumasi",
			text: [
				"Next: Click **Economy (Slot 2)** → click the golden **TRADE** hex on **Kumasi (CUL)** → press **Confirm**.",
				"- Your {icon:caravan} Caravan deploys from your Capital and completes the route immediately.",
			].join("\n"),
			hint: "Click **Economy**, select the **TRADE**-labeled **Kumasi** hex, then press **Confirm**.",
			target: "focus-card-economy",
			complete: (s) => s.players[0]!.diplomacy.some((d) => d.kind === "cityState" && d.type === "kumasi"),
			validateMove: (s, m) => {
				if (m.type !== "playEconomy" || m.caravanActions.length === 0) {
					return "Select Economy and route your {icon:caravan} Caravan to **Kumasi (CUL)**.";
				}
				const tradedKumasi = m.caravanActions.some((act) => {
					const end = act.path[act.path.length - 1];
					return end !== undefined && s.map[hexKey(end)]?.cityState?.id === "kumasi";
				});
				return tradedKumasi
					? undefined
					: "Route your {icon:caravan} Caravan to **Kumasi (CUL)** (2 hexes from Rome) so its +2 Trade Tokens land on Culture.";
			},
			success:
				"Trade complete! Your {icon:caravan} Caravan returned to supply with +2 {icon:trade} Trade Tokens on Culture and Kumasi's Diplomacy Card.",
		},
		{
			id: "trade-rewards",
			title: "Diplomacy & {icon:trade} Trade Tokens",
			text: [
				"Trading with **Kumasi (Culture)** paid off immediately:",
				"- **+2** {icon:trade} **Trade Tokens** went onto **Culture** (matching Kumasi's specialty).",
				"- **Kumasi's Diplomacy Card** grants **+1** effective slot on Culture (click **Diplomacy** in the top bar anytime to inspect).",
				"Spend tokens from the Action Tray to boost a card's effective slot by **+1 per token**.",
			].join("\n"),
			target: "player-roster",
		},
		{
			id: "spend-token",
			title: "Boost Culture with a {icon:trade} Token",
			text: [
				"Next: Click **Culture** → press **+** next to {icon:trade} in the Action Tray → pick a glowing hex (optional) → press **Confirm**.",
				"- Spending 1+ token boosts Culture's effective slot for this turn.",
			].join("\n"),
			hint: "Click **Culture** → click **+** next to {icon:trade} in the Action Tray top bar → click **Confirm**.",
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
		text: [
			"{icon:caravan} Caravans fuel your Focus Row and unlock City-State and Rival Diplomacy bonuses.",
			"- Each Focus Card stores up to **3** {icon:trade} Trade Tokens.",
			"- Spend tokens in the Action Tray whenever you need extra reach or power.",
		].join("\n"),
		target: "focus-row",
	},
};

// ============================================================================
// Chapter 4: Armies, Forts & Combat
// ============================================================================

function combatInitialState(): GameState {
	// Deterministic seed "tutorial-combat-tactical-5" rolls Attacker 1 vs Defender 1,
	// so every reachable neutral Fort (Forest 7 vs 7, Desert 7 vs 8) starts tied or behind by 1
	// and genuinely needs 1-2 Military Trade Tokens (+1 Combat or Reroll Die) to win.
	const state = createBaseTutorialState("tutorial-combat-tactical-5", "shaka", "cleopatra");
	arrangeFocusRow(state, 0, ["culture", "economy", "growth", "science", "industry", "military"]);
	// Give Military 2 Trade Tokens so interactive Combat Boost/Reroll modal opens!
	getFocusSlot(state.players[0]!, "military").tradeTokens = 2;

	const cap = getPlayerCapital(state, 0)!;
	// Clear nearby Barbarians so the Forest Fort is the clear attack target.
	state.barbarians = state.barbarians.filter((b) => hexDistance(b.pos, cap.coord) > 3);

	// Place a neutral Fort on Forest (Difficulty 3 + Fort 3 = +6 Defense) 2 steps from Capital.
	const mid = hexNeighbors(cap.coord)
		.map((c) => state.map[hexKey(c)])
		.find((sp): sp is MapSpace => sp !== undefined && !sp.city && !sp.cityState);
	if (mid) {
		mid.terrain = "grassland";
		delete mid.fort;
		const fortTarget = hexNeighbors(mid.coord)
			.map((c) => state.map[hexKey(c)])
			.find(
				(sp): sp is MapSpace =>
					sp !== undefined && hexDistance(sp.coord, cap.coord) === 2 && !sp.city && !sp.cityState && !sp.control
			);
		if (fortTarget) {
			fortTarget.terrain = "forest";
			delete fortTarget.district;
			delete fortTarget.control;
			fortTarget.fort = { owner: null };
		}
	}

	refreshVictoryCards(state, VICTORY_CARD_BY_ID);
	return state;
}

export const combatLesson: TutorialOptions<GameState, Move> = {
	game: "new-dawn",
	id: "armies-forts-and-combat",
	version: 1,
	initialState: () => finalizeTutorialState(combatInitialState()),
	move: tutorialMove,
	steps: [
		{
			id: "intro",
			title: "{icon:army} Armies, {icon:fort} Forts & Combat",
			text: [
				"**Military** deploys {icon:army} Armies from **Mature Cities** to march, explore, or attack.",
				"How {icon:combat} Combat works:",
				"- **Attack:** 1d6 + Military slot + bonuses",
				"- **Defense:** 1d6 + {icon:difficulty} Terrain + fortifications (defenders win ties)",
				"- Military {icon:trade} **Trade Tokens** add **+1 Combat** or **reroll** your die",
			].join("\n"),
			target: "map",
		},
		{
			id: "attack-fort",
			title: "Assault the neutral {icon:fort} Fort",
			text: [
				"Next: Click **Military (Slot 5)** → click the red **ATTACK** hex on the neutral {icon:fort} Fort → press **Confirm**.",
				"- Your {icon:army} Army deploys from your Capital and engages the Fort.",
			].join("\n"),
			hint: "Click **Military**, click the glowing red **ATTACK** Fort hex (2 spaces from your Capital), then click **Confirm**.",
			target: "focus-card-military",
			complete: (s) => s.pending?.kind === "combat",
			validateMove: (_s, m) =>
				m.type === "playMilitary" && m.armyActions.length >= 1
					? undefined
					: "Select Military and send your deployed {icon:army} Army onto the red ATTACK {icon:fort} Fort hex.",
			success: "Battle joined! Spend Military {icon:trade} Trade Tokens to boost Combat or reroll your die.",
		},
		{
			id: "boost-combat",
			title: "Turn the tide with a {icon:trade} Token",
			text: [
				"You're **tied or behind**, and **defenders win ties**! Without a boost, your attack will fail.",
				"Next: Click {icon:combat} **+1 Combat (1 {icon:trade})** or **Reroll Die (1 {icon:trade})** to pull ahead before resolving.",
			].join("\n"),
			hint: "Click **+1 Combat (1 {icon:trade})** (twice if behind by 1) or **Reroll Die** until your Attack exceeds Defense.",
			target: "map",
			complete: (s) =>
				s.pending?.kind !== "combat" ||
				s.pending.combat.attackerTokensSpent > 0 ||
				s.pending.combat.attackerRerolls > 0,
			validateMove: (_s, m) =>
				m.type === "combatBoost" && (m.mode === "addStrength" || m.mode === "reroll")
					? undefined
					: "Defenders win ties! Spend a Military {icon:trade} Trade Token (+1 Combat or Reroll Die) to win the battle.",
		},
		{
			id: "resolve-combat",
			title: "Resolve & claim the {icon:fort} Fort",
			text: [
				"Next: Spend your second {icon:trade} token if needed, then click **Done / Resolve** to capture the Fort.",
				"- Capturing a Fort immediately claims the continuous **Fortified** {icon:victory} Victory Card.",
			].join("\n"),
			hint: "Click **Done / Resolve** (or **+1 Combat** if tied/behind) to finish the battle.",
			target: "map",
			complete: (s) => s.pending === null && countPlayerForts(s, 0) >= 1,
			validateMove: (_s, m) =>
				m.type === "combatBoost" || m.type === "undo" ? undefined : "Resolve the battle in the Battle modal.",
		},
	],
	completion: {
		title: "{icon:fort} Fort captured!",
		text: [
			"You deployed an {icon:army} Army, boosted {icon:combat} Combat, and earned the **Fortified** {icon:victory} Victory Card (1+ Forts).",
			"- Guard your Forts: Fort Victory Cards are **continuous** and can be stolen if lost.",
		].join("\n"),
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
	initialState: () => finalizeTutorialState(explorationAndDistrictsInitialState()),
	move: tutorialMove,
	steps: [
		{
			id: "intro",
			title: "Exploration, {icon:government} Governments & {icon:district} Districts",
			text: [
				"Terra Incognita grows the map and specializes your empire:",
				"- **Explore:** Move a {icon:caravan} Caravan or {icon:army} Army onto a map edge to attach a new tile.",
				"- {icon:government} **Governments:** Adopt for a permanent **+1/+2** slot shift.",
				"- {icon:district} **Districts:** Build beside Cities for recurring Event Dial activations.",
			].join("\n"),
			target: "map",
		},
		{
			id: "move-to-edge",
			title: "Explore from a map edge",
			text: [
				"Next: Click **Economy (Slot 4)** → click any green **EXPLORE** hex on the outer border → press **Confirm**.",
				"- Stopping on an outer edge draws a new tile from the Unexplored stack.",
			].join("\n"),
			hint: "Click **Economy**, select a glowing **EXPLORE** edge hex on your Capital tile, then press **Confirm**.",
			target: "focus-card-economy",
			complete: (s) => s.pending?.kind === "exploreTile",
			validateMove: (_s, m) =>
				m.type === "playEconomy" && m.caravanActions.length >= 1
					? undefined
					: "Select Economy and send a {icon:caravan} Caravan to a green EXPLORE hex on the map border.",
			success: "Uncharted territory discovered! Flip or rotate the tile to preview its terrain before placing.",
		},
		{
			id: "place-tile",
			title: "Place the new map tile",
			text: [
				"Next: **Flip** the tile or use the curved arrows to rotate it. **Move tile** tries another spot. Click **Place tile** to confirm the map preview.",
				"- Rotation stays in the same spot and skips orientations that do not fit.",
				"- Each new tile touches at least **4 existing hexes** and spawns neutral {icon:fort} Forts.",
			].join("\n"),
			hint: "Click **Place tile** in the Explore tile bar to confirm the preview.",
			target: "map",
			complete: (s) => s.players[0]!.tilesExplored >= 1,
			validateMove: (_s, m) =>
				m.type === "placeExploredTile" ? undefined : "Click Place tile to attach the newly explored map tile.",
			success:
				"New land charted! End of Round 1 reached the {icon:government} Government wedge on the {icon:event} Event Dial.",
		},
		{
			id: "adopt-government",
			title: "Adopt a {icon:government} Government",
			text: [
				"When the {icon:event} Event Dial hits **Government**, you may adopt the Government tied to either **Slot 1** Focus Card.",
				"Next: Pick either {icon:government} **Government** card in the window for a permanent **+1/+2** slot shift.",
			].join("\n"),
			hint: "Click either of the two Slot 1 {icon:government} Government cards in the modal.",
			target: "focus-row",
			complete: (s) => s.pending === null && s.players[0]!.government !== null,
			validateMove: (_s, m) =>
				m.type === "adoptGovernment" && m.slotIndex !== null
					? undefined
					: "Choose one of your two Slot-1 {icon:government} Government cards to adopt it.",
		},
		{
			id: "place-district",
			title: "Build a {icon:district} District",
			text: [
				"**Growth** just shifted up to **Slot 4**.",
				"Next: Click **Growth** → choose any {icon:district} District type → click a glowing hex next to your Capital → press **Confirm**.",
			].join("\n"),
			hint: "Click **Growth** → pick a District → click a highlighted **BUILD** hex adjacent to your Capital → **Confirm**.",
			target: "focus-card-growth",
			complete: (s) => countPlayerDistricts(s, 0) >= 1,
			validateMove: (_s, m) =>
				m.type === "playGrowth" && (m.districts?.length ?? 0) >= 1
					? undefined
					: "Select Growth, choose a {icon:district} District, click a glowing hex adjacent to your Capital, and press Confirm.",
		},
		{
			id: "activate-district",
			title: "Activate your {icon:district} District",
			text: (s) =>
				s.pending?.kind === "techUpgrade"
					? "Your **Campus** reached a {icon:tech} Tech milestone! Next: Choose a Focus Card to upgrade before finishing the chapter."
					: [
							"The {icon:event} Event Dial has reached a **District** wedge. Your new District now produces its benefit.",
							"Next: Use the **district activation panel** to collect its reward or choose its action. A **Campus** advances your {icon:tech} Tech Dial.",
						].join("\n"),
			hint: (s) =>
				s.pending?.kind === "techUpgrade"
					? "Choose a Focus Card in the Tech upgrade window."
					: "Resolve your District’s action in the panel. For a Campus, click **Activate Campus**.",
			target: "map",
			complete: (s) => countPlayerDistricts(s, 0) >= 1 && s.pending === null,
			validateMove: (s, m) =>
				(s.pending?.kind === "districtActivation" && m.type === "resolveDistrict") ||
				(s.pending?.kind === "techUpgrade" && m.type === "upgradeFocusCard")
					? undefined
					: "Resolve the pending District activation or its Tech upgrade before continuing.",
		},
	],
	completion: {
		title: "Explorer & Empire Builder",
		text: [
			"Your empire expanded on every front:",
			"- Charted a new map tile along the world border",
			"- Adopted a {icon:government} **Government** for permanent slot power",
			"- Built a {icon:district} **District** and resolved its first {icon:event} Event Dial activation",
		].join("\n"),
		target: "focus-row",
	},
};

// ============================================================================
// Chapter 6: The Five Districts
// ============================================================================

function theFiveDistrictsInitialState(): GameState {
	const state = createBaseTutorialState("tutorial-five-districts-6", "hojo_tokimune", "cleopatra");
	// Growth at Slot 4 (index 4) so placing Campus on Grassland is effortless
	arrangeFocusRow(state, 0, ["science", "industry", "culture", "economy", "growth", "military"]);
	// Section 1 (index 0) -> end of Round 1 advances to Section 2 (index 1: Barbarian Move + District Activation!)
	state.eventDial = 0;

	const cap = getPlayerCapital(state, 0)!;
	// Clear nearby Barbarians so no raid disrupts the District showcase
	state.barbarians = state.barbarians.filter((b) => hexDistance(b.pos, cap.coord) > 4);

	// 6 neighbors of Capital (-2,3) sorted by key:
	// [0] -1,2 (Campus build spot, adjacent to 0,1 Mountain for +2 Tech!)
	// [1] -1,3 (Commercial Hub, adjacent to -2,4 Water for +2 Trade Tokens!)
	// [2] -2,2 (Theater Square, adjacent to empty Grassland -1,1!)
	// [3] -2,4 (Water - keeps -1,2 the single build spot next to Capital & boosts Commercial Hub!)
	// [4] -3,3 (Industrial Zone)
	// [5] -3,4 (Encampment, adjacent to Capital for +1 City Defense!)
	const ring = hexNeighbors(cap.coord)
		.map((c) => state.map[hexKey(c)])
		.filter((sp): sp is MapSpace => sp !== undefined)
		.sort((a, b) => a.key.localeCompare(b.key));

	const [campusSpot, hubSpot, theaterSpot, waterSpot, indSpot, encampSpot] = ring;
	if (campusSpot) {
		campusSpot.terrain = "grassland";
		delete campusSpot.district;
		delete campusSpot.control;
		delete campusSpot.fort;
		delete campusSpot.resource;
		delete campusSpot.naturalWonder;
		// Place a Mountain adjacent to campusSpot (distance 2 from Capital) for +2 Tech adjacency!
		const mtnSpot = hexNeighbors(campusSpot.coord)
			.map((c) => state.map[hexKey(c)])
			.find((sp) => sp && hexDistance(sp.coord, cap.coord) === 2 && !sp.city && !sp.cityState);
		if (mtnSpot) {
			mtnSpot.terrain = "mountain";
			delete mtnSpot.control;
			delete mtnSpot.district;
			delete mtnSpot.fort;
		}
	}
	if (waterSpot) {
		waterSpot.terrain = "water";
		delete waterSpot.control;
		delete waterSpot.district;
		delete waterSpot.fort;
		delete waterSpot.resource;
		delete waterSpot.naturalWonder;
	}
	if (hubSpot) {
		hubSpot.terrain = "hills";
		delete hubSpot.control;
		delete hubSpot.fort;
		hubSpot.district = { owner: 0, type: "commercialHub" };
	}
	if (theaterSpot) {
		theaterSpot.terrain = "hills";
		delete theaterSpot.control;
		delete theaterSpot.fort;
		theaterSpot.district = { owner: 0, type: "theaterSquare" };
		// Ensure an open Grassland hex adjacent to Theater Square for free Control Token placement
		const openAdj = hexNeighbors(theaterSpot.coord)
			.map((c) => state.map[hexKey(c)])
			.find(
				(sp) => sp && hexDistance(sp.coord, cap.coord) === 2 && sp.terrain !== "mountain" && !sp.city && !sp.cityState
			);
		if (openAdj) {
			openAdj.terrain = "grassland";
			delete openAdj.control;
			delete openAdj.district;
			delete openAdj.fort;
		}
	}
	if (indSpot) {
		indSpot.terrain = "forest";
		delete indSpot.control;
		delete indSpot.fort;
		indSpot.district = { owner: 0, type: "industrialZone" };
	}
	if (encampSpot) {
		encampSpot.terrain = "hills";
		delete encampSpot.control;
		delete encampSpot.fort;
		encampSpot.district = { owner: 0, type: "encampment" };
	}

	// Only Campus remains in player's supply (the other 4 are already built on the board!)
	state.players[0]!.availableDistricts = ["campus"];
	state.players[0]!.techDial = 0;

	// Deploy 1 friendly Army on Capital so Encampment can either move it 1 hex OR grant +1 Military Token
	state.units.push({
		id: "tut_army_encamp",
		owner: 0,
		kind: "army",
		pos: { q: cap.coord.q, r: cap.coord.r },
	});

	refreshVictoryCards(state, VICTORY_CARD_BY_ID);
	return state;
}

export const theFiveDistrictsLesson: TutorialOptions<GameState, Move> = {
	game: "new-dawn",
	id: "the-five-districts",
	version: 1,
	initialState: () => finalizeTutorialState(theFiveDistrictsInitialState()),
	move: tutorialMove,
	steps: [
		{
			id: "intro",
			title: "The Five {icon:district} Districts",
			text: [
				"Each civilization has **5 unique Districts** that trigger on {icon:event} **District** Event Dial wedges:",
				"- **Campus:** +1 {icon:tech} Tech (**+2** beside Mountain or Natural Wonder)",
				"- **Commercial Hub:** +1 {icon:trade} Token on any card (**+2** beside Water or City-State)",
				"- **Theater Square:** Place 1 free {icon:control} Control Token (terrain <= 3) or reinforce adjacent",
				"- **Industrial Zone:** +1 {icon:trade} Token on Industry (or +1 {icon:wonder} Wonder discount)",
				"- **Encampment:** Passive +1 City Defense; move an {icon:army} Army 1 hex or +1 {icon:trade} on Military",
			].join("\n"),
			target: "map",
		},
		{
			id: "build-campus",
			title: "Build a Campus beside a Mountain",
			text: [
				"4 Districts already surround your Capital. Your last District is the **Campus**.",
				"Next: Click **Growth** → pick **Campus** → click the glowing Grassland beside the **Mountain** → press **Confirm**.",
				"- Building beside a Mountain doubles Campus output to **+2** {icon:tech} Tech per activation!",
			].join("\n"),
			hint: "Click **Growth (Slot 4)**, select **Campus**, click the glowing hex next to your Capital and the Mountain, then click **Confirm**.",
			target: "focus-card-growth",
			complete: (s) => countPlayerDistricts(s, 0) >= 5 && s.pending?.kind === "districtActivation",
			validateMove: (_s, m) =>
				m.type === "playGrowth" && m.districts?.some((d) => d.type === "campus")
					? undefined
					: "Use Growth to build your Campus on the glowing hex beside the Mountain.",
			success: "All 5 Districts are built! Round 1 ended on the District wedge, so every District activates in order.",
		},
		{
			id: "activate-campus",
			title: "1/5: Activate Campus (+2 {icon:tech} Tech)",
			text: [
				"**Campus** advances your {icon:tech} Tech Dial by **+1** (or **+2** when adjacent to a **Mountain** or **Natural Wonder**).",
				"Next: Click **Activate Campus** in the district panel to gain **+2** {icon:tech} Tech.",
			].join("\n"),
			hint: "Click **Activate Campus** in the bottom district activation panel.",
			target: "tech-dial",
			complete: (s) => s.pending?.kind === "districtActivation" && s.pending.queue[0]?.districtType !== "campus",
			validateMove: (_s, m) =>
				m.type === "resolveDistrict" ? undefined : "Click Activate Campus in the district activation panel.",
			success: "Campus gave +2 {icon:tech} Tech thanks to its Mountain adjacency!",
		},
		{
			id: "activate-commercial-hub",
			title: "2/5: Activate Commercial Hub (+2 {icon:trade})",
			text: [
				"**Commercial Hub** places **+1** {icon:trade} Trade Token on any Focus Card of your choice (or **+2** when adjacent to **Water** or a **City-State**).",
				"Next: Click **Focus Cards below** (same card twice or two different cards), then click **Collect +2 Trade Tokens**.",
			].join("\n"),
			hint: "Click Focus Cards in the bottom row for both tokens (same card allowed), then click **Collect +2 Trade Tokens**.",
			target: "focus-row",
			complete: (s) => s.pending?.kind === "districtActivation" && s.pending.queue[0]?.districtType !== "commercialHub",
			validateMove: (_s, m) =>
				m.type === "resolveDistrict" || m.type === "undo"
					? undefined
					: "Pick a Focus Card and activate your Commercial Hub.",
			success: "Commercial Hub placed +2 {icon:trade} Trade Tokens thanks to its Water adjacency!",
		},
		{
			id: "activate-theater-square",
			title: "3/5: Activate Theater Square (Free {icon:control})",
			text: [
				"**Theater Square** spreads borders without spending Culture: place **1 free** {icon:control} Control Token on an adjacent space (terrain <= 3) or reinforce an adjacent token.",
				"Next: Click any highlighted hex (or button in the panel) to expand from your Theater Square.",
			].join("\n"),
			hint: "Click one of the glowing target hexes next to your Theater Square (or choose it in the panel).",
			target: "map",
			complete: (s) => s.pending?.kind === "districtActivation" && s.pending.queue[0]?.districtType !== "theaterSquare",
			validateMove: (_s, m) =>
				m.type === "resolveDistrict" || m.type === "undo"
					? undefined
					: "Place or reinforce a Control Token from your Theater Square.",
			success: "Theater Square expanded your borders for free!",
		},
		{
			id: "activate-industrial-zone",
			title: "4/5: Activate Industrial Zone (+1 Industry {icon:trade})",
			text: [
				"**Industrial Zone** fuels Wonders: places **+1** {icon:trade} Trade Token on **Industry** (or grants a permanent **+1** {icon:wonder} Wonder discount if Industry already holds 3 tokens).",
				"Next: Click **Activate Industrial Zone** in the panel.",
			].join("\n"),
			hint: "Click **Activate Industrial Zone** in the district activation panel.",
			target: "focus-card-industry",
			complete: (s) =>
				s.pending?.kind === "districtActivation" && s.pending.queue[0]?.districtType !== "industrialZone",
			validateMove: (_s, m) =>
				m.type === "resolveDistrict" || m.type === "undo"
					? undefined
					: "Click Activate Industrial Zone in the district panel.",
			success: "Industrial Zone added +1 {icon:trade} Trade Token to your Industry card!",
		},
		{
			id: "activate-encampment",
			title: "5/5: Activate Encampment ({icon:army} / Military)",
			text: [
				"**Encampment** passively gives **+1 Defense** to adjacent friendly Cities.",
				"On activation: **move 1 {icon:army} Army 1 hex** (great for positioning or protecting against Barbarians) OR place **+1** {icon:trade} Trade Token on **Military**.",
				"Next: Choose either option in the Encampment panel to finish.",
			].join("\n"),
			hint: "Click **+1 Military Trade Token** or pick an adjacent hex to move your Army in the Encampment panel.",
			target: "map",
			complete: (s) => s.pending === null && countPlayerDistricts(s, 0) >= 5,
			validateMove: (_s, m) =>
				m.type === "resolveDistrict" || m.type === "undo"
					? undefined
					: "Choose an Encampment action (move Army or gain +1 Military Token).",
		},
	],
	completion: {
		title: "{icon:district} All Five Districts mastered!",
		text: [
			"Plan District placement early to snowball every {icon:event} District wedge:",
			"- **Campus** by Mountains/Natural Wonders -> **+2** {icon:tech} Tech",
			"- **Commercial Hub** by Water/City-States -> **+2** {icon:trade} Tokens",
			"- **Theater Square** -> free {icon:control} expansion; **Industrial Zone** -> {icon:wonder} Wonder fuel",
			"- **Encampment** -> **+1** City Defense + free {icon:army} movement or Military {icon:trade}",
		].join("\n"),
		target: "map",
	},
};

// ============================================================================
// Chapter 7: Event Dial, Tech Upgrades & Victory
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
	initialState: () => finalizeTutorialState(victoryAndEventDialInitialState()),
	move: tutorialMove,
	steps: [
		{
			id: "event-dial",
			title: "The 6-section {icon:event} Event Dial",
			text: [
				"At the end of every round, the {icon:event} **Event Dial** clicks 1 wedge clockwise.",
				"Events driven by the dial:",
				"- Barbarian spawns and raids",
				"- {icon:district} District activations and {icon:government} Government adoption",
				"- {icon:wonder} World Wonder discounts and cycling",
				"Click the Event Dial pill anytime to inspect upcoming wedges.",
			].join("\n"),
			target: "event-dial",
		},
		{
			id: "victory-cards",
			title: "Claim 4 of 5 {icon:victory} Victory Cards",
			text: [
				"Five {icon:victory} **Victory Cards** are active each game:",
				"- **2 Fort cards** (continuous Hold: lose the {icon:fort} Fort, lose the marker)",
				"- **3 Standard cards** (permanent, two agendas joined by **OR**)",
				"You hold **3 of 4** now. **Technophile** only needs {icon:tech} **Tech Level IV** (Step 19).",
			].join("\n"),
			target: "victory-cards",
		},
		{
			id: "trigger-tech-iv",
			title: "Reach {icon:tech} Tech Level IV",
			text: [
				"Your {icon:tech} Tech Dial is at **16/24**.",
				"Next: Click **Science (Slot 5)** → press **Confirm**.",
				"- Advancing +5 crosses **Step 19**, triggering a **Tier IV** upgrade and completing **Technophile**.",
			].join("\n"),
			hint: "Click **Science (Slot 5)**, then click **Confirm** in the Action Tray.",
			target: "focus-card-science",
			complete: (s) => s.pending?.kind === "techUpgrade" && s.players[0]!.techLevel >= 4,
			validateMove: (_s, m) =>
				m.type === "playScience"
					? undefined
					: "Select Science (Slot 5) and press Confirm to reach {icon:tech} Tech Level IV.",
			success: "{icon:tech} Tech Level IV reached! Pick your Tier IV Focus Card upgrade to finish the round and win.",
		},
		{
			id: "upgrade-and-win",
			title: "Upgrade to Tier IV & win",
			text: [
				"Next: Pick any Focus Card to upgrade to **Tier IV**.",
				"- {icon:victory} Victory Cards are checked at round end **before** the {icon:event} Event Dial advances.",
				"- With **4 of 5** complete, your civilization triumphs!",
			].join("\n"),
			hint: "Click any **Tier IV** Focus Card in the Technology Upgrade window.",
			target: "tech-dial",
			complete: (s) => s.ended && s.winners.includes(0),
			validateMove: (_s, m) =>
				m.type === "upgradeFocusCard" ? undefined : "Choose any Tier IV Focus Card upgrade in the modal.",
		},
	],
	completion: {
		title: "{icon:victory} A New Dawn: Victory!",
		text: [
			"You claimed **4 of 5** {icon:victory} Victory Cards before the {icon:event} Event Dial advanced!",
			"Tiebreakers (same round):",
			"- Most {icon:wonder} **World Wonders**",
			"- Most {icon:control} **controlled spaces**",
			"- Furthest {icon:tech} **Tech Dial** progress",
		].join("\n"),
		target: "victory-cards",
	},
};

export const lessons: readonly TutorialOptions<GameState, Move>[] = [
	focusRowLesson,
	citiesAndWondersLesson,
	caravansLesson,
	combatLesson,
	explorationAndDistrictsLesson,
	theFiveDistrictsLesson,
	victoryAndEventDialLesson,
];
