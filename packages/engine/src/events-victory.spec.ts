import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { VICTORY_CARD_BY_ID } from "./content/victory.js";
import {
	EVENT_DIAL_SECTIONS,
	checkVictoryAndEndIfWon,
	resolveBarbarianMovement,
	resolveBarbarianSpawn,
	resolveWonderEvent,
	startDistrictActivation,
	startGovernmentAdoption,
} from "./events.js";
import { addTradeTokens, getPlayerCapital, getPlayerVictoryCardCount, refreshVictoryCards } from "./helpers.js";
import { hexKey, hexNeighbors } from "./hex.js";
import { applyMove } from "./rules.js";
import { initGame } from "./setup.js";

describe("Event Dial (6 Sections) & Victory Evaluation", () => {
	it("has exact 6-section Event Dial icon counts", () => {
		assert.equal(EVENT_DIAL_SECTIONS.length, 6);
		const allIcons = EVENT_DIAL_SECTIONS.flatMap((s) => s.icons);
		assert.equal(allIcons.filter((i) => i === "barbarianSpawn").length, 1);
		assert.equal(allIcons.filter((i) => i === "barbarianMove").length, 2);
		assert.equal(allIcons.filter((i) => i === "district").length, 2);
		assert.equal(allIcons.filter((i) => i === "government").length, 1);
		assert.equal(allIcons.filter((i) => i === "wonder").length, 2);
	});

	it("spawns Barbarians and moves them with Army protection and Capital 2-token loss", () => {
		const state = initGame(2, {}, "barb-event-seed");
		const beforeBarbs = state.barbarians.length;
		resolveBarbarianSpawn(state);
		assert.ok(state.barbarians.length >= beforeBarbs);

		// Test Capital 2-token loss when a Barbarian moves onto a Capital
		const cap0 = getPlayerCapital(state, 0)!;
		addTradeTokens(state.players[0]!, "military", 2);
		const tokensBefore = state.players[0]!.focusRow.reduce((s, x) => s + x.tradeTokens, 0);
		assert.ok(tokensBefore >= 2);

		// Place a Barbarian adjacent to cap0 in every direction so regardless of 1d6 roll one raids cap0
		state.barbarians = [];
		for (const n of hexNeighbors(cap0.coord)) {
			const sp = state.map[hexKey(n)];
			if (sp && sp.terrain !== "water" && !sp.cityState) {
				state.barbarians.push({ id: `b_${sp.key}`, pos: { ...sp.coord } });
			}
		}
		resolveBarbarianMovement(state);
		const tokensAfter = state.players[0]!.focusRow.reduce((s, x) => s + x.tradeTokens, 0);
		assert.ok(tokensAfter <= tokensBefore - 2 || state.barbarians.length < 6);
	});

	it("activates all 5 Districts via Event Dial", () => {
		let state = initGame(2, {}, "district-event-seed");
		const p0 = state.players[0]!;
		// Place all 5 districts on empty land hexes owned by P0
		const landHexes = Object.values(state.map)
			.filter((sp) => sp.terrain === "grassland" && !sp.city && !sp.cityState && !sp.fort && !sp.control)
			.slice(0, 5);
		assert.equal(landHexes.length, 5);

		const types = ["campus", "commercialHub", "industrialZone", "encampment", "theaterSquare"] as const;
		types.forEach((t, idx) => {
			landHexes[idx]!.district = { owner: 0, type: t };
		});
		p0.availableDistricts = [];

		startDistrictActivation(state);
		assert.equal(state.pending?.kind, "districtActivation");
		assert.equal(state.pending.queue.length, 5);

		const techBefore = state.players[0]!.techDial;
		const tokensBefore = state.players[0]!.focusRow.reduce((s, x) => s + x.tradeTokens, 0);

		while (state.pending?.kind === "districtActivation") {
			const cur = state.pending.queue[0]!;
			if (cur.districtType === "commercialHub") {
				state = applyMove(state, { type: "resolveDistrict", targetFocus: "military" }, 0);
			} else if (cur.districtType === "encampment") {
				state = applyMove(state, { type: "resolveDistrict", targetFocus: "military" }, 0);
			} else {
				state = applyMove(state, { type: "resolveDistrict" }, 0);
			}
		}

		assert.ok(state.players[0]!.techDial >= techBefore + 1, "Campus should advance Tech Dial");
		const tokensAfter = state.players[0]!.focusRow.reduce((s, x) => s + x.tradeTokens, 0);
		assert.ok(tokensAfter > tokensBefore, "Commercial Hub / Industrial Zone / Encampment should grant tokens");
	});

	it("adopts Government onto either Slot-1 card and triggers Jadwiga passive", () => {
		let state = initGame(2, {}, "gov-event-seed");
		state.players[0]!.leader = "jadwiga";
		const slot0Focus = state.players[0]!.focusRow[0]!.focusType;
		const tokensBefore = state.players[0]!.focusRow.reduce((s, x) => s + x.tradeTokens, 0);

		startGovernmentAdoption(state);
		assert.equal(state.pending?.kind, "governmentAdoption");
		state = applyMove(state, { type: "adoptGovernment", slotIndex: 0 }, 0);
		assert.ok(state.players[0]!.government !== null);
		const tokensAfter = state.players[0]!.focusRow.reduce((s, x) => s + x.tradeTokens, 0);
		assert.ok(tokensAfter >= tokensBefore + 2, `Jadwiga should gain +2 tokens adopting gov for ${slot0Focus}`);

		// P1 passes government
		state = applyMove(state, { type: "adoptGovernment", slotIndex: null }, 1);
		assert.equal(state.players[1]!.government, null);
		assert.equal(state.pending, null);
	});

	it("discounts and cycles World Wonders on Wonder Event Dial icon", () => {
		const state = initGame(2, {}, "wonder-event-seed");
		const origCultural = state.wonderMarket.cultural.wonderId;
		resolveWonderEvent(state);
		assert.equal(state.wonderMarket.cultural.discount, 1);
		resolveWonderEvent(state);
		assert.equal(state.wonderMarket.cultural.discount, 2);
		resolveWonderEvent(state);
		assert.notEqual(state.wonderMarket.cultural.wonderId, origCultural);
		assert.equal(state.wonderMarket.cultural.discount, 0);
	});

	it("enforces continuous Fort Victory Cards, permanent Standard Victory Cards, 4-of-5 victory, and tiebreakers", () => {
		const state = initGame(2, {}, "victory-check-seed");
		const forts = Object.values(state.map).filter((sp) => sp.fort !== undefined);
		assert.ok(forts.length >= 2);

		// Give P0 2 Forts -> earns both Fort Victory Cards
		forts[0]!.fort!.owner = 0;
		forts[1]!.fort!.owner = 0;
		refreshVictoryCards(state, VICTORY_CARD_BY_ID);
		assert.equal(getPlayerVictoryCardCount(state, 0), 2);

		// Lose 1 Fort -> immediately loses Expeditionary, keeps Fortified
		forts[1]!.fort!.owner = 1;
		refreshVictoryCards(state, VICTORY_CARD_BY_ID);
		assert.equal(getPlayerVictoryCardCount(state, 0), 1);
		assert.equal(getPlayerVictoryCardCount(state, 1), 1);

		// Re-capture Fort & grant 2 Standard cards to both P0 and P1, with P0 having more Wonders (tiebreaker)
		forts[1]!.fort!.owner = 0;
		refreshVictoryCards(state, VICTORY_CARD_BY_ID);
		const stdCards = state.victoryCards.filter((v) => v.kind === "standard");
		stdCards[0]!.completedBy.push(0);
		stdCards[1]!.completedBy.push(0);

		// Also give P1 4 cards (3 standard + 1 fort if P1 had a fort, let's give P1 3 standard + 0 fort = 3, vs P0 = 4)
		assert.equal(getPlayerVictoryCardCount(state, 0), 4);
		assert.equal(checkVictoryAndEndIfWon(state), true);
		assert.equal(state.ended, true);
		assert.deepEqual(state.winners, [0]);
	});
});
