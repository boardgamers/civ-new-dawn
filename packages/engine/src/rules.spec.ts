import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getFocusCard, getStandardFocusCard } from "./content/cards.js";
import { VICTORY_CARD_BY_ID } from "./content/victory.js";
import { WONDER_BY_ID } from "./content/wonders.js";
import {
	addTradeTokens,
	advanceTechDial,
	countPlayerCities,
	countPlayerControlTokens,
	countPlayerDistricts,
	countPlayerForts,
	getEffectiveSlotValue,
	getFocusSlot,
	getFocusSlotIndex,
	getPlayerCapital,
	getPlayerUnits,
	MAX_TRADE_TOKENS_PER_CARD,
	resetFocusCard,
} from "./helpers.js";
import { hexKey, hexNeighbors } from "./hex.js";
import {
	getLegalCityTargets,
	getLegalCultureTargets,
	getLegalDistrictTargets,
	getLegalExplorePlacements,
	getLegalReinforceTargets,
} from "./legal-moves.js";
import { applyMove } from "./rules.js";
import { initGame } from "./setup.js";

describe("Terra Incognita Focus Row & Core Actions", () => {
	it("computes FFG 6-slot right-shift effective values with Governments and resets left-to-right", () => {
		const state = initGame(2, {}, "focus-row-seed");
		const p0 = state.players[0]!;
		// Arrange deterministic focus order: [culture, science, economy, growth, industry, military]
		p0.focusRow = (["culture", "science", "economy", "growth", "industry", "military"] as const).map((f) => ({
			cardId: getStandardFocusCard(f, 1).id,
			focusType: f,
			tier: 1,
			tradeTokens: 0,
		}));
		p0.leader = "teddy_roosevelt"; // no passive slot shift

		// Base values: [1, 1, 2, 3, 4, 5]
		assert.equal(getEffectiveSlotValue(state, 0, "culture"), 1);
		assert.equal(getEffectiveSlotValue(state, 0, "science"), 1);
		assert.equal(getEffectiveSlotValue(state, 0, "economy"), 2);
		assert.equal(getEffectiveSlotValue(state, 0, "growth"), 3);
		assert.equal(getEffectiveSlotValue(state, 0, "industry"), 4);
		assert.equal(getEffectiveSlotValue(state, 0, "military"), 5);

		// Democracy (+1 Science): index 1 + 1 = index 2 -> value 2
		p0.government = "democracy";
		assert.equal(getEffectiveSlotValue(state, 0, "science"), 2);

		// Move science to index 0: index 0 + 1 = index 1 -> still value 1!
		resetFocusCard(p0, "science");
		assert.equal(getFocusSlotIndex(p0, "science"), 0);
		assert.equal(getEffectiveSlotValue(state, 0, "science"), 1);

		// Republic (+2 Culture): culture is now at index 1 -> index 1 + 2 = index 3 -> value 3
		p0.government = "republic";
		assert.equal(getEffectiveSlotValue(state, 0, "culture"), 3);

		// Move culture to index 0 -> index 0 + 2 = index 2 -> value 2!
		resetFocusCard(p0, "culture");
		assert.equal(getEffectiveSlotValue(state, 0, "culture"), 2);

		// Autocracy (+2 Military) at index 5 -> capped at index 5 -> value 5
		p0.government = "autocracy";
		assert.equal(getEffectiveSlotValue(state, 0, "military"), 5);

		// Reset military (index 5) -> shifts 0..4 right to 1..5 and places military at index 0
		const beforeOrder = p0.focusRow.map((s) => s.focusType);
		resetFocusCard(p0, "military");
		assert.deepEqual(
			p0.focusRow.map((s) => s.focusType),
			["military", ...beforeOrder.slice(0, 5)]
		);

		// Trade token cap = 3 per card
		assert.equal(addTradeTokens(p0, "military", 5), MAX_TRADE_TOKENS_PER_CARD);
		assert.equal(getFocusSlot(p0, "military").tradeTokens, 3);
		assert.equal(addTradeTokens(p0, "military", 2), 0);
	});

	it("executes Culture I–IV including Drama & Poetry move and Mass Media rival replace", () => {
		let state = initGame(2, {}, "culture-seed");
		const p0 = state.players[0]!;
		// Place Culture in slot index 5 (value 5)
		const cultSlot = getFocusSlot(p0, "culture");
		p0.focusRow = [...p0.focusRow.filter((s) => s.focusType !== "culture"), cultSlot];

		const beforeCount = countPlayerControlTokens(state, 0);
		const targets = getLegalCultureTargets(state, 0, 5, 1).slice(0, 2);
		assert.ok(targets.length >= 1);

		state = applyMove(state, { type: "playCulture", targets: targets.map((t) => t.coord) }, 0);
		assert.equal(countPlayerControlTokens(state, 0), beforeCount + targets.length);
		assert.equal(getFocusSlotIndex(state.players[0]!, "culture"), 0);

		// Test Mass Media (Culture IV) unreinforcing a rival control token
		state.activePlayer = 0;
		state.turnIndex = 0;
		const p0After = state.players[0]!;
		const cSlot = getFocusSlot(p0After, "culture");
		cSlot.cardId = "culture_4";
		cSlot.tier = 4;
		p0After.focusRow = [...p0After.focusRow.filter((s) => s.focusType !== "culture"), cSlot];

		// Place an adjacent rival reinforced control token next to P0's capital
		const cap0 = getPlayerCapital(state, 0)!;
		const rivalHex = hexNeighbors(cap0.coord)
			.map((c) => state.map[hexKey(c)])
			.find((sp) => sp && sp.terrain !== "water" && !sp.city && !sp.fort && !sp.cityState)!;
		rivalHex.control = { owner: 1, reinforced: true };

		state = applyMove(state, { type: "playCulture", targets: [], replaceTarget: rivalHex.coord }, 0);
		assert.equal(state.map[rivalHex.key]!.control?.owner, 1);
		assert.equal(state.map[rivalHex.key]!.control?.reinforced, false);
	});

	it("executes Economy Caravan deploy, City-State trade + Diplomacy card, and map-edge Exploration", () => {
		let state = initGame(2, {}, "economy-seed");
		const p0 = state.players[0]!;
		const econSlot = getFocusSlot(p0, "economy");
		p0.focusRow = [...p0.focusRow.filter((s) => s.focusType !== "economy"), econSlot];
		const cap0 = getPlayerCapital(state, 0)!;

		// Put a City-State adjacent to P0's capital for deterministic trade test
		const adj = hexNeighbors(cap0.coord)
			.map((c) => state.map[hexKey(c)])
			.find((sp) => sp && sp.terrain !== "water" && !sp.city && !sp.control)!;
		adj.cityState = { id: "geneva", conqueredBy: null };

		const tokensBefore = p0.focusRow.reduce((s, x) => s + x.tradeTokens, 0);
		state = applyMove(
			state,
			{
				type: "playEconomy",
				caravanActions: [{ deployAt: cap0.coord, path: [adj.coord] }],
			},
			0
		);
		// Caravan traded and returned to supply, player gained Geneva diplomacy card + Trade Tokens on Science (Geneva's type)
		assert.equal(getPlayerUnits(state, 0, "caravan").length, 0);
		assert.ok(state.players[0]!.diplomacy.some((d) => d.kind === "cityState" && d.type === "geneva"));
		assert.equal(getFocusSlot(state.players[0]!, "science").tradeTokens, 2);
		const tokensAfter = state.players[0]!.focusRow.reduce((s, x) => s + x.tradeTokens, 0);
		assert.ok(tokensAfter >= tokensBefore + 2);

		// Rival City trade places Trade Tokens on player-chosen Focus Cards
		const rivalState = initGame(2, {}, "rival-trade-tokens");
		const rp0 = rivalState.players[0]!;
		const rEcon = getFocusSlot(rp0, "economy");
		rp0.focusRow = [...rp0.focusRow.filter((s) => s.focusType !== "economy"), rEcon];
		const rCap0 = getPlayerCapital(rivalState, 0)!;
		const rAdj = hexNeighbors(rCap0.coord)
			.map((c) => rivalState.map[hexKey(c)])
			.find((sp) => sp && sp.terrain !== "water" && !sp.city && !sp.control)!;
		rAdj.city = { owner: 1, isCapital: false, wonders: [] };
		const afterRival = applyMove(
			rivalState,
			{
				type: "playEconomy",
				caravanActions: [
					{
						deployAt: rCap0.coord,
						path: [rAdj.coord],
						tradeDiplomacyType: "openBorders",
						tradeTokenTargets: ["economy", "culture"],
					},
				],
			},
			0
		);
		assert.equal(getFocusSlot(afterRival.players[0]!, "economy").tradeTokens, 1);
		assert.equal(getFocusSlot(afterRival.players[0]!, "culture").tradeTokens, 1);
		assert.ok(afterRival.players[0]!.diplomacy.some((d) => d.kind === "player" && d.type === "openBorders"));

		// Now test Exploration at map edge!
		state.activePlayer = 0;
		state.turnIndex = 0;
		const eSlot2 = getFocusSlot(state.players[0]!, "economy");
		state.players[0]!.focusRow = [...state.players[0]!.focusRow.filter((s) => s.focusType !== "economy"), eSlot2];

		// Find an outer edge space adjacent to cap0 (or move to an edge space)
		const edgeSpace = Object.values(state.map).find(
			(sp) =>
				sp.terrain === "grassland" &&
				!sp.city &&
				!sp.cityState &&
				!sp.fort &&
				hexNeighbors(sp.coord).some((n) => !state.map[hexKey(n)]) &&
				hexNeighbors(sp.coord).some((n) => {
					const a = state.map[hexKey(n)];
					return a !== undefined && a.terrain !== "water";
				})
		)!;
		const startAdj = hexNeighbors(edgeSpace.coord)
			.map((n) => state.map[hexKey(n)])
			.find((a) => a !== undefined && a.terrain !== "water")!;

		// Spawn a Caravan on startAdj and move 1 step onto edgeSpace
		state.units.push({ id: "car_exp", owner: 0, kind: "caravan", pos: startAdj.coord });
		const mapSizeBefore = Object.keys(state.map).length;
		const stackBefore = state.unexploredTileStack.length;

		state = applyMove(
			state,
			{
				type: "playEconomy",
				caravanActions: [{ caravanId: "car_exp", path: [edgeSpace.coord] }],
			},
			0
		);

		assert.equal(state.pending?.kind, "exploreTile");
		const placements = getLegalExplorePlacements(state);
		assert.ok(placements.length > 0);
		const chosen = placements[0]!;
		state = applyMove(
			state,
			{
				type: "placeExploredTile",
				anchor: chosen.anchor,
				rotation: chosen.rotation,
				side: chosen.side,
			},
			0
		);
		assert.equal(state.pending, null);
		assert.ok(Object.keys(state.map).length >= mapSizeBefore + 8);
		assert.equal(state.unexploredTileStack.length, stackBefore - 1);
		assert.equal(state.players[0]!.tilesExplored, 1);
	});

	it("executes Growth (Districts + Reinforce + Trade Token extra reinforce) and Industry (City + World Wonder)", () => {
		let state = initGame(2, {}, "growth-industry-seed");
		const p0 = state.players[0]!;
		const gSlot = getFocusSlot(p0, "growth");
		gSlot.tradeTokens = 1;
		p0.focusRow = [...p0.focusRow.filter((s) => s.focusType !== "growth"), gSlot];

		const distTargets = getLegalDistrictTargets(state, 0, 5, 1);
		const reinfTargets = getLegalReinforceTargets(state, 0, 5);
		assert.ok(distTargets.length > 0);
		assert.ok(reinfTargets.length > 0);

		// Pick a district target distinct from the reinforce target so both succeed in 1 Growth action via 1 Trade Token
		const distSpace = distTargets.find((sp) => sp.key !== reinfTargets[0]!.key) ?? distTargets[0]!;
		const reinfSpace = reinfTargets.find((sp) => sp.key !== distSpace.key);

		state = applyMove(
			state,
			{
				type: "playGrowth",
				districts: [{ type: "campus", target: distSpace.coord }],
				...(reinfSpace ? { reinforceTargets: [reinfSpace.coord], spendTokens: 1 } : {}),
			},
			0
		);
		assert.equal(countPlayerDistricts(state, 0), 1);
		assert.equal(state.map[distSpace.key]!.district?.type, "campus");
		if (reinfSpace) {
			assert.equal(state.map[reinfSpace.key]!.control?.reinforced, true);
		}

		// Industry: build a City and then a World Wonder
		state.activePlayer = 0;
		state.turnIndex = 0;
		const iSlot = getFocusSlot(state.players[0]!, "industry");
		state.players[0]!.focusRow = [...state.players[0]!.focusRow.filter((s) => s.focusType !== "industry"), iSlot];
		const cityTargets = getLegalCityTargets(state, 0, 5, false);
		assert.ok(cityTargets.length > 0);
		const citiesBefore = countPlayerCities(state, 0);
		state = applyMove(state, { type: "playIndustry", buildCityAt: cityTargets[0]!.coord }, 0);
		assert.equal(countPlayerCities(state, 0), citiesBefore + 1);

		// Build an Ancient World Wonder using slot + resources + trade tokens
		state.activePlayer = 0;
		state.turnIndex = 0;
		const iSlot2 = getFocusSlot(state.players[0]!, "industry");
		iSlot2.tradeTokens = 2;
		state.players[0]!.focusRow = [...state.players[0]!.focusRow.filter((s) => s.focusType !== "industry"), iSlot2];
		state.players[0]!.resources.push("marble", "mercury", "diamond", "oil");
		const wonderBefore = state.wonderMarket.cultural.wonderId!;
		const wonderDef = WONDER_BY_ID[wonderBefore]!;
		const cap0 = getPlayerCapital(state, 0)!;

		state = applyMove(
			state,
			{
				type: "playIndustry",
				buildWonderCategory: "cultural",
				wonderCityAt: cap0.coord,
				spendResources: [...wonderDef.resources],
				spendTokens: 1,
			},
			0
		);
		assert.ok(state.players[0]!.wonders.includes(wonderBefore));
		assert.notEqual(state.wonderMarket.cultural.wonderId, wonderBefore);
	});

	it("executes Military Army Combat with Trade Token boost/reroll and Fort capture", () => {
		let state = initGame(2, {}, "combat-seed");
		const p0 = state.players[0]!;
		const mSlot = getFocusSlot(p0, "military");
		mSlot.tradeTokens = 2;
		p0.focusRow = [...p0.focusRow.filter((s) => s.focusType !== "military"), mSlot];

		// Place an unowned Fort adjacent to a friendly space and spawn P0 Army next to it
		const fortSpace = Object.values(state.map).find((sp) => sp.fort !== undefined)!;
		fortSpace.terrain = "grassland";
		const adjToFort = hexNeighbors(fortSpace.coord)
			.map((c) => state.map[hexKey(c)])
			.find((sp) => sp !== undefined && sp.terrain !== "water" && !sp.city && !sp.cityState)!;

		state.units.push({ id: "army_test", owner: 0, kind: "army", pos: adjToFort.coord });

		state = applyMove(
			state,
			{
				type: "playMilitary",
				armyActions: [{ armyId: "army_test", path: [fortSpace.coord] }],
			},
			0
		);

		// Attacker has 2 Military tokens -> interactive combat prompt!
		assert.equal(state.pending?.kind, "combat");
		// Spend 1 token to reroll, then 1 token for +1 CV -> stays open at 0 tokens until explicit confirm!
		state = applyMove(state, { type: "combatBoost", mode: "reroll" }, 0);
		assert.equal(state.pending?.kind, "combat");
		assert.equal(state.pending.combat.attackerRerolls, 1);

		state = applyMove(state, { type: "combatBoost", mode: "addStrength" }, 0);
		assert.equal(state.pending?.kind, "combat");
		assert.equal(getFocusSlot(state.players[0]!, "military").tradeTokens, 0);

		state = applyMove(state, { type: "combatBoost", mode: "confirm" }, 0);
		assert.equal(state.pending, null);

		// Verify Fort Victory Card synced if P0 won the battle
		const fortCard = state.victoryCards.find((v) => v.cardId === "fort_fortified")!;
		if (countPlayerForts(state, 0) >= 1) {
			assert.ok(fortCard.completedBy.includes(0));
		} else {
			assert.equal(fortCard.completedBy.includes(0), false);
		}
		assert.ok(VICTORY_CARD_BY_ID["fort_fortified"]);
	});

	it("tracks exact FFG Tech Dial breakpoints (3, 6, 10, 14, 19, 24) and loops 24 -> 15", () => {
		const state = initGame(2, {}, "tech-dial-seed");
		const p0 = state.players[0]!;

		// Step 1..2: no upgrade
		assert.deepEqual(advanceTechDial(p0, 2), []);
		assert.equal(p0.techDial, 2);
		assert.equal(p0.techLevel, 1);

		// Step 3: Level II breakpoint #1
		assert.deepEqual(advanceTechDial(p0, 1), [2]);
		assert.equal(p0.techDial, 3);
		assert.equal(p0.techLevel, 2);

		// Step 4..6: Level II breakpoint #2 at 6
		assert.deepEqual(advanceTechDial(p0, 3), [2]);
		assert.equal(p0.techDial, 6);

		// Step 7..10: Level III breakpoint #1 at 10
		assert.deepEqual(advanceTechDial(p0, 4), [3]);
		assert.equal(p0.techDial, 10);
		assert.equal(p0.techLevel, 3);

		// Step 11..14: Level III breakpoint #2 at 14
		assert.deepEqual(advanceTechDial(p0, 4), [3]);
		assert.equal(p0.techDial, 14);

		// Step 15..19: Level IV breakpoint #1 at 19
		assert.deepEqual(advanceTechDial(p0, 5), [4]);
		assert.equal(p0.techDial, 19);
		assert.equal(p0.techLevel, 4);

		// Step 20..24: Level IV breakpoint #2 at 24
		assert.deepEqual(advanceTechDial(p0, 5), [4]);
		assert.equal(p0.techDial, 24);

		// Looping 24 -> 15: next step lands on 16 (loopCount = 1), 3 more hits 19 -> Level IV upgrade again!
		assert.deepEqual(advanceTechDial(p0, 1), []);
		assert.equal(p0.techDial, 16);
		assert.equal(p0.techLoopCount, 1);
		assert.deepEqual(advanceTechDial(p0, 3), [4]);
		assert.equal(p0.techDial, 19);

		// Test interactive upgradeFocusCard including Leader Unique Focus Card!
		let s2 = initGame(2, {}, "tech-upgrade-seed");
		s2.players[0]!.leader = "qin_shi_huang"; // Unique card: Writing (Science II)
		s2.players[0]!.techDial = 2;
		const sciSlot = getFocusSlot(s2.players[0]!, "science");
		s2.players[0]!.focusRow = [...s2.players[0]!.focusRow.filter((s) => s.focusType !== "science"), sciSlot];

		// Tech dial 2 + slot 5 = 7, crossing BOTH Level II breakpoints (3 & 6) -> 2 upgrades!
		s2 = applyMove(s2, { type: "playScience" }, 0);
		assert.equal(s2.pending?.kind, "techUpgrade");
		assert.equal(s2.pending.unlockedTier, 2);
		assert.deepEqual(s2.pending.remainingUpgrades, [2]);

		// Upgrade #1: Leader's Unique Focus Card (Qin Shi Huang -> Writing)
		s2 = applyMove(s2, { type: "upgradeFocusCard", focusType: "science", useUnique: true }, 0);
		assert.equal(getFocusCard(getFocusSlot(s2.players[0]!, "science").cardId).name, "Writing");
		assert.equal(s2.pending?.kind, "techUpgrade");

		// Upgrade #2: Standard Military II (Stirrups)
		s2 = applyMove(s2, { type: "upgradeFocusCard", focusType: "military" }, 0);
		assert.equal(s2.pending, null);
		assert.equal(getFocusCard(getFocusSlot(s2.players[0]!, "military").cardId).name, "Stirrups");
	});
});
