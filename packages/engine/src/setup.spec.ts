import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ALL_LEADER_IDS, LEADER_BY_ID } from "./content/leaders.js";
import { DISTRICTS, GOVERNMENTS, UNIQUE_FOCUS_CARDS, getFocusCard } from "./content/cards.js";
import { MAP_TILE_BY_ID, MAP_TILES } from "./content/tiles.js";
import { CITY_STATES } from "./content/city-states.js";
import { WONDER_BY_ID, WORLD_WONDERS } from "./content/wonders.js";
import { ALL_VICTORY_CARDS } from "./content/victory.js";
import { findEnclosedHoles, hexKey, validateTilePlacement } from "./hex.js";
import { countPlayerCities, countPlayerForts } from "./helpers.js";
import { applyMove } from "./rules.js";
import { initGame } from "./setup.js";
import { ALL_DISTRICTS, ALL_FOCUS_TYPES, ALL_GOVERNMENTS, FOCUS_BAR_SLOT_VALUES, type MapSpace } from "./types.js";

describe("Terra Incognita Setup & Content", () => {
	it("includes all verified Terra Incognita content counts", () => {
		assert.equal(ALL_LEADER_IDS.length, 18);
		assert.equal(UNIQUE_FOCUS_CARDS.length, 18);
		assert.equal(ALL_DISTRICTS.length, 5);
		assert.equal(Object.keys(DISTRICTS).length, 5);
		assert.equal(ALL_GOVERNMENTS.length, 6);
		assert.equal(Object.keys(GOVERNMENTS).length, 6);
		assert.equal(ALL_VICTORY_CARDS.length, 12);
		assert.equal(CITY_STATES.length, 12);
		assert.equal(WORLD_WONDERS.length, 36);
		for (const cat of ["cultural", "economic", "military", "scientific"] as const) {
			const catWonders = WORLD_WONDERS.filter((w) => w.category === cat);
			assert.equal(catWonders.length, 9, `Expected 9 ${cat} wonders`);
			for (const era of ["ancient", "medieval", "modern"] as const) {
				assert.equal(catWonders.filter((w) => w.era === era).length, 3, `Expected 3 ${era} ${cat} wonders`);
			}
		}
		// Spot-check official FFG A New Dawn + Terra Incognita categories, eras & costs
		assert.deepEqual(
			{ c: WONDER_BY_ID["oracle"]!.category, e: WONDER_BY_ID["oracle"]!.era, k: WONDER_BY_ID["oracle"]!.cost },
			{ c: "scientific", e: "ancient", k: 8 }
		);
		assert.deepEqual(
			{ c: WONDER_BY_ID["petra"]!.category, e: WONDER_BY_ID["petra"]!.era, k: WONDER_BY_ID["petra"]!.cost },
			{ c: "military", e: "ancient", k: 7 }
		);
		assert.deepEqual(
			{
				c: WONDER_BY_ID["great_lighthouse"]!.category,
				e: WONDER_BY_ID["great_lighthouse"]!.era,
				k: WONDER_BY_ID["great_lighthouse"]!.cost,
			},
			{ c: "economic", e: "ancient", k: 8 }
		);
		assert.deepEqual(
			{
				c: WONDER_BY_ID["stonehenge"]!.category,
				e: WONDER_BY_ID["stonehenge"]!.era,
				k: WONDER_BY_ID["stonehenge"]!.cost,
			},
			{ c: "cultural", e: "ancient", k: 7 }
		);
		assert.deepEqual(
			{ c: WONDER_BY_ID["pyramids"]!.category, e: WONDER_BY_ID["pyramids"]!.era, k: WONDER_BY_ID["pyramids"]!.cost },
			{ c: "scientific", e: "ancient", k: 9 }
		);
		assert.equal(MAP_TILES.length, 21);
		assert.deepEqual([...FOCUS_BAR_SLOT_VALUES], [1, 1, 2, 3, 4, 5]);

		// Verify every leader maps to an official FFG Unique Focus Card
		const expectedUniqueNames: Record<string, string> = {
			teddy_roosevelt: "Radio",
			montezuma: "Mysticism",
			cleopatra: "Wheel",
			catherine_de_medici: "Humanism",
			hojo_tokimune: "Industrialization",
			trajan: "Military Engineering",
			tomyris: "Horseback Riding",
			gilgamesh: "Craftsmanship",
			qin_shi_huang: "Writing",
			victoria: "Natural History",
			tamar: "Siege Tactics",
			pachacuti: "State Workforce",
			gitarja: "Shipbuilding",
			wilhelmina: "Cartography",
			amanitore: "Construction",
			suleiman: "Banking",
			jadwiga: "Astronomy",
			shaka: "Scorched Earth",
		};
		for (const leaderId of ALL_LEADER_IDS) {
			const def = LEADER_BY_ID[leaderId];
			const card = getFocusCard(def.uniqueCardId);
			assert.equal(card.name, expectedUniqueNames[leaderId]);
			assert.equal(card.uniqueForLeader, leaderId);
		}
	});

	for (const playerCount of [2, 3, 4, 5]) {
		it(`initializes a valid balanced ${playerCount}-player game`, () => {
			const state = initGame(playerCount, {}, `setup-seed-${playerCount}`);
			assert.equal(state.players.length, playerCount);
			assert.equal(state.round, 1);
			assert.equal(state.eventDial, 0);
			assert.equal(state.ended, false);

			// 5 active Victory Cards: 2 Fort + 3 Standard
			assert.equal(state.victoryCards.length, 5);
			assert.equal(state.victoryCards.filter((v) => v.kind === "fort").length, 2);
			assert.equal(state.victoryCards.filter((v) => v.kind === "standard").length, 3);

			// Each player has 6 unique focus types, 1 Capital, component pools, 5 districts
			const usedLeaders = new Set<string>();
			for (let seat = 0; seat < playerCount; seat += 1) {
				const p = state.players[seat]!;
				assert.equal(usedLeaders.has(p.leader), false);
				usedLeaders.add(p.leader);
				assert.equal(p.focusRow.length, 6);
				assert.deepEqual(p.focusRow.map((s) => s.focusType).sort(), [...ALL_FOCUS_TYPES].sort());
				assert.equal(p.maxControlTokens, 34);
				assert.equal(p.maxCities, 8);
				assert.equal(p.maxCaravans, 3);
				assert.equal(p.maxArmies, 2);
				assert.equal(p.availableDistricts.length, 5);
				assert.equal(countPlayerCities(state, seat), 1);
				assert.equal(countPlayerForts(state, seat), 0);
			}

			// Map spaces, Forts, Barbarians, Wonders
			const fortsOnMap = Object.values(state.map).filter((sp) => sp.fort !== undefined);
			assert.ok(fortsOnMap.length >= 2, `Expected >=2 forts on ${playerCount}p map`);
			assert.equal(state.barbarians.length, playerCount);
			for (const cat of ["cultural", "economic", "military", "scientific"] as const) {
				assert.ok(state.wonderMarket[cat].wonderId !== null);
			}

			// Deterministic check
			const state2 = initGame(playerCount, {}, `setup-seed-${playerCount}`);
			assert.deepEqual(state, state2);
		});
	}

	it("supports optional leader draft before Round 1", () => {
		let state = initGame(2, { leaderDraft: true }, "draft-seed");
		assert.equal(state.pending?.kind, "leaderDraft");

		state = applyMove(state, { type: "draftLeader", leader: "pachacuti" }, 0);
		assert.equal(state.players[0]!.leader, "pachacuti");
		assert.equal(state.pending?.kind, "leaderDraft");

		state = applyMove(state, { type: "draftLeader", leader: "victoria" }, 1);
		assert.equal(state.players[1]!.leader, "victoria");
		assert.equal(state.pending, null);
		assert.equal(state.activePlayer, 0);
	});

	it("detects enclosed hex holes for automatic Water filling and validates >=4 tile contacts", () => {
		const map: Record<string, MapSpace> = {};
		// Surround (0,0) completely with 6 neighbors
		const ring = [
			{ q: 1, r: 0 },
			{ q: 1, r: -1 },
			{ q: 0, r: -1 },
			{ q: -1, r: 0 },
			{ q: -1, r: 1 },
			{ q: 0, r: 1 },
		];
		for (const coord of ring) {
			const k = hexKey(coord);
			map[k] = { coord, key: k, tileId: "test", terrain: "grassland" };
		}
		const holes = findEnclosedHoles(map);
		assert.equal(holes.length, 1);
		assert.deepEqual(holes[0], { q: 0, r: 0 });

		// Validate contact threshold rejects weak 1-contact placement
		const tile = MAP_TILE_BY_ID["exp_1"]!;
		const badPlacement = validateTilePlacement(map, tile, "A", { q: 3, r: 0 }, 0, { minContacts: 4 });
		assert.equal(badPlacement.valid, false);
		assert.ok(badPlacement.contactCount < 4);
	});
});
