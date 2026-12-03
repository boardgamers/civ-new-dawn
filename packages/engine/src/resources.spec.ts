import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { InvalidMoveError } from "@boardgamers/protocol/engine";
import { chooseAIMove } from "./ai.js";
import { computeAttackerBaseBonus, startCombat } from "./combat.js";
import { getStandardFocusCard } from "./content/cards.js";
import { MAP_TILES } from "./content/tiles.js";
import { NATURAL_WONDER_RESOURCES, type NaturalWonderName } from "./content/natural-wonders.js";
import {
	applyTileToMap,
	getFocusSlot,
	getPlayerControlledResources,
	getPlayerNaturalWonderResources,
	isFriendlySpace,
	playerSatisfiesAgenda,
} from "./helpers.js";
import { hexKey, hexNeighbors, isMapEdge } from "./hex.js";
import {
	chooseWonderPayment,
	computeWonderProduction,
	getLegalCityTargets,
	getLegalCultureTargets,
	getLegalDistrictTargets,
	getLegalExplorePlacements,
	getLegalMoves,
} from "./legal-moves.js";
import { applyMove } from "./rules.js";
import { initGame } from "./setup.js";
import {
	ALL_RESOURCES,
	ALL_WONDER_CATEGORIES,
	type FocusTier,
	type FocusType,
	type GameState,
	type MapSpace,
	type Move,
	type ResourceType,
} from "./types.js";

/** A small, deterministic, otherwise ordinary board; test tokens still come from supply. */
function fixture(): GameState {
	const state = initGame(2, {}, "resource-lifecycle");
	state.map = {};
	state.units = [];
	state.barbarians = [];
	state.victoryCards = [];
	state.unexploredTileStack = [];
	for (const resource of ALL_RESOURCES) {
		state.resourceSupply[resource] = 10;
	}
	for (const player of state.players) {
		player.leader = "teddy_roosevelt";
		player.resources = [];
		player.wonders = [];
		player.wonderDiscountBonus = 0;
		player.diplomacy = [];
		for (const slot of player.focusRow) {
			slot.tradeTokens = 0;
		}
	}
	for (let q = -2; q <= 10; q += 1) {
		for (let r = -3; r <= 3; r += 1) {
			const coord = { q, r };
			const key = hexKey(coord);
			state.map[key] = { coord, key, terrain: "grassland", tileId: "test" };
		}
	}
	state.map["0,0"]!.city = { owner: 0, isCapital: true, wonders: [] };
	state.map["9,0"]!.city = { owner: 1, isCapital: true, wonders: [] };
	state.map["1,0"]!.control = { owner: 0, reinforced: false };
	for (const category of ALL_WONDER_CATEGORIES) {
		state.wonderMarket[category] = { category, wonderId: null, discount: 0 };
		state.wonderDecks[category] = [];
	}
	state.wonderMarket.cultural.wonderId = "stonehenge";
	return state;
}

function focus(state: GameState, type: FocusType, tier: FocusTier = 1): void {
	const player = state.players[0]!;
	const slot = getFocusSlot(player, type);
	slot.cardId = getStandardFocusCard(type, tier).id;
	slot.tier = tier;
	player.focusRow = [...player.focusRow.filter((s) => s.focusType !== type), slot];
	state.activePlayer = 0;
	state.pending = null;
}

function give(state: GameState, resource: ResourceType, count = 1, seat = 0): void {
	assert.ok(state.resourceSupply[resource] >= count);
	state.resourceSupply[resource] -= count;
	state.players[seat]!.resources.push(...Array<ResourceType>(count).fill(resource));
}

function populate(state: GameState, key: string, resource: ResourceType): void {
	assert.equal(state.map[key]!.resource, undefined);
	assert.ok(state.resourceSupply[resource] > 0);
	state.resourceSupply[resource] -= 1;
	state.map[key]!.resource = resource;
}

function natural(state: GameState, key: string, resource: ResourceType, owner = 0): MapSpace {
	const sp = state.map[key]!;
	sp.terrain = "naturalWonder";
	sp.naturalWonder = "Synthetic typed test wonder";
	sp.naturalWonderResource = resource;
	sp.control = { owner, reinforced: false };
	return sp;
}

function conserved(state: GameState): void {
	for (const resource of ALL_RESOURCES) {
		const inventory = state.players.reduce((sum, p) => sum + p.resources.filter((r) => r === resource).length, 0);
		const onMap = Object.values(state.map).filter((sp) => sp.resource === resource).length;
		assert.ok(Number.isInteger(state.resourceSupply[resource]) && state.resourceSupply[resource] >= 0);
		assert.equal(state.resourceSupply[resource] + inventory + onMap, 10, resource);
	}
}

function rejectsAtomically(state: GameState, move: Move): void {
	const before = structuredClone(state);
	assert.throws(() => applyMove(state, move, 0), InvalidMoveError);
	assert.deepEqual(state, before);
}

function build(
	overrides: Partial<Extract<Move, { type: "playIndustry" }>> = {}
): Extract<Move, { type: "playIndustry" }> {
	return { type: "playIndustry", buildWonderCategory: "cultural", ...overrides };
}

describe("Resource collection and finite token supply", () => {
	it("propagates every verified Natural Wonder token type without using ordinary supply", () => {
		assert.equal(Object.keys(NATURAL_WONDER_RESOURCES).length, 12);
		for (const resource of ALL_RESOURCES) {
			assert.equal(Object.values(NATURAL_WONDER_RESOURCES).filter((r) => r === resource).length, 3);
		}
		assert.equal(NATURAL_WONDER_RESOURCES["Crater Lake"], "mercury");
		assert.equal(NATURAL_WONDER_RESOURCES["Grand Mesa"], "diamond");
		assert.equal(NATURAL_WONDER_RESOURCES["The Dead Sea"], "marble");
		let checked = 0;
		for (const tile of MAP_TILES) {
			for (const side of ["A", "B"] as const) {
				const state = fixture();
				const created = applyTileToMap(state, tile.id, side, { q: 40, r: 40 }, 0);
				for (const [index, template] of tile.sides[side].entries()) {
					if (template.terrain !== "naturalWonder") {
						continue;
					}
					const resource = NATURAL_WONDER_RESOURCES[template.naturalWonder as NaturalWonderName];
					assert.ok(resource, `Unverified Natural Wonder ${template.naturalWonder}`);
					assert.equal(template.naturalWonderResource, resource);
					assert.equal(created[index]!.naturalWonderResource, resource);
					assert.equal(created[index]!.resource, undefined);
					checked += 1;
				}
				conserved(state);
			}
		}
		assert.ok(checked > 0);
	});

	it("rolls back earlier resource collections when a later Culture placement is invalid", () => {
		const state = fixture();
		focus(state, "culture");
		populate(state, "2,0", "marble");
		rejectsAtomically(state, {
			type: "playCulture",
			targets: [
				{ q: 2, r: 0 },
				{ q: 100, r: 100 },
			],
		});
		assert.equal(state.map["2,0"]!.resource, "marble");
		conserved(state);
	});

	it("collects on Culture placement, never recollects after loss, and keeps collected tokens with their owner", () => {
		let state = fixture();
		focus(state, "culture");
		populate(state, "2,0", "marble");
		const original = structuredClone(state);
		state = applyMove(state, { type: "playCulture", targets: [{ q: 2, r: 0 }] }, 0);
		assert.equal(original.map["2,0"]!.resource, "marble");
		assert.equal(state.map["2,0"]!.resource, undefined);
		assert.deepEqual(getPlayerControlledResources(state, 0), ["marble"]);
		delete state.map["2,0"]!.control;
		focus(state, "culture");
		state = applyMove(state, { type: "playCulture", targets: [{ q: 2, r: 0 }] }, 0);
		assert.deepEqual(state.players[0]!.resources, ["marble"]);
		state.map["2,0"]!.control = { owner: 1, reinforced: false };
		assert.deepEqual(getPlayerControlledResources(state, 1), []);
		assert.deepEqual(getPlayerControlledResources(state, 0), ["marble"]);
		conserved(state);
	});

	it("collects at moved/replaced Culture tokens and Growth districts", () => {
		let state = fixture();
		focus(state, "culture", 2);
		populate(state, "2,0", "diamond");
		state = applyMove(state, { type: "playCulture", targets: [], moveFrom: { q: 1, r: 0 }, moveTo: { q: 2, r: 0 } }, 0);
		assert.equal(state.map["2,0"]!.resource, undefined);
		assert.deepEqual(state.players[0]!.resources, ["diamond"]);
		// A synthetic resource under rival control verifies replacement's immediate collection path.
		focus(state, "culture", 4);
		populate(state, "3,0", "oil");
		state.map["3,0"]!.control = { owner: 1, reinforced: false };
		state = applyMove(state, { type: "playCulture", targets: [], replaceTarget: { q: 3, r: 0 } }, 0);
		assert.equal(state.map["3,0"]!.resource, undefined);
		focus(state, "growth");
		populate(state, "0,1", "mercury");
		state = applyMove(state, { type: "playGrowth", districts: [{ type: "campus", target: { q: 0, r: 1 } }] }, 0);
		assert.equal(state.map["0,1"]!.resource, undefined);
		assert.deepEqual(state.players[0]!.resources, ["diamond", "oil", "mercury"]);
		conserved(state);
	});

	it("collects during automatic Trajan, Wonder burst, and bonus Culture placements", () => {
		let state = fixture();
		focus(state, "industry");
		state.players[0]!.leader = "trajan";
		const city = state.map["2,0"]!;
		const adjacent = hexNeighbors(city.coord)
			.map((c) => state.map[hexKey(c)]!)
			.find((sp) => !sp.control && !sp.city)!;
		populate(state, adjacent.key, "oil");
		state = applyMove(state, { type: "playIndustry", buildCityAt: city.coord }, 0);
		assert.equal(state.map[adjacent.key]!.resource, undefined);
		assert.deepEqual(state.players[0]!.resources, ["oil"]);
		conserved(state);

		state = fixture();
		focus(state, "industry");
		state.wonderMarket.cultural = { category: "cultural", wonderId: "colosseum", discount: 9 };
		const target = getLegalCultureTargets(state, 0, 4, 1)[0]!;
		populate(state, target.key, "marble");
		state = applyMove(state, build(), 0);
		assert.equal(state.map[target.key]!.resource, undefined);
		assert.deepEqual(state.players[0]!.resources, ["marble"]);
		conserved(state);

		state = fixture();
		const player = state.players[0]!;
		const culture = getFocusSlot(player, "culture");
		player.focusRow = [culture, ...player.focusRow.filter((s) => s.focusType !== "culture")];
		state.pending = { kind: "bonusSlotOne", player: 0 };
		const bonusTarget = getLegalCultureTargets(state, 0, 1, 1)[0]!;
		populate(state, bonusTarget.key, "mercury");
		state = applyMove(state, { type: "resolveBonusSlotOne", choice: "culture" }, 0);
		assert.equal(state.map[bonusTarget.key]!.resource, undefined);
		assert.deepEqual(state.players[0]!.resources, ["mercury"]);
		conserved(state);
	});

	for (const explicit of [true, false]) {
		it(`collects on Theater Square placement (${explicit ? "explicit" : "automatic"})`, () => {
			let state = fixture();
			const district = state.map["0,1"]!;
			district.district = { owner: 0, type: "theaterSquare" };
			state.pending = {
				kind: "districtActivation",
				queue: [{ player: 0, districtKey: district.key, districtType: "theaterSquare" }],
			};
			const target = hexNeighbors(district.coord)
				.map((c) => state.map[hexKey(c)]!)
				.find((sp) => !sp.control && !sp.city && !sp.district)!;
			populate(state, target.key, "diamond");
			state = applyMove(state, { type: "resolveDistrict", ...(explicit ? { targetHex: target.coord } : {}) }, 0);
			assert.equal(state.map[target.key]!.resource, undefined);
			assert.deepEqual(state.players[0]!.resources, ["diamond"]);
			conserved(state);
		});
	}

	for (const kind of ["control", "district", "fort"] as const) {
		it(`collects immediately after combat ${kind === "fort" ? "Jadwiga bonus" : kind + " capture"}`, () => {
			let state = fixture();
			const target = state.map["2,0"]!;
			if (kind === "control") {
				target.control = { owner: 1, reinforced: false };
			}
			if (kind === "district") {
				target.district = { owner: 1, type: "campus" };
			}
			if (kind === "fort") {
				target.fort = { owner: null };
				state.players[0]!.leader = "jadwiga";
			}
			const resourceSpace =
				kind === "fort"
					? hexNeighbors(target.coord)
							.map((c) => state.map[hexKey(c)]!)
							.find((sp) => !sp.control && !sp.city)!
					: target;
			populate(state, resourceSpace.key, "marble");
			getFocusSlot(state.players[0]!, "military").tradeTokens = 1;
			state.units.push({ id: "test-army", owner: 0, kind: "army", pos: { q: 1, r: 0 } });
			startCombat(state, {
				attacker: 0,
				armyId: "test-army",
				from: { q: 1, r: 0 },
				target: target.coord,
				focusSlotValue: 5,
				cardId: "military_1",
				remainingMoves: 0,
				remainingArmyActions: 0,
			});
			assert.equal(state.pending?.kind, "combat");
			state.pending.combat.attackerBaseBonus = 100;
			state = applyMove(state, { type: "combatBoost", mode: "confirm" }, 0);
			assert.equal(state.map[resourceSpace.key]!.resource, undefined);
			assert.deepEqual(state.players[0]!.resources, ["marble"]);
			conserved(state);
		});
	}

	it("conserves all ten tokens per type during 2–5p setup, including starting-control collections", () => {
		let collected = 0;
		for (const players of [2, 3, 4, 5]) {
			for (let seed = 0; seed < 8; seed += 1) {
				const state = initGame(players, {}, `resource-setup-${players}-${seed}`);
				conserved(state);
				for (const sp of Object.values(state.map)) {
					assert.ok(!sp.resource || !state.players.some((p) => isFriendlySpace(sp, p.seat)));
				}
				collected += state.players.reduce((sum, p) => sum + p.resources.length, 0);
			}
		}
		assert.ok(collected > 0, "seed sweep exercises starting control on a resource");
	});

	it("populates newly explored resource icons from supply, and skips unavailable tokens", () => {
		let state = initGame(2, {}, "resource-exploration");
		const edge = Object.values(state.map).find((sp) => sp.terrain !== "water" && isMapEdge(state.map, sp.coord))!;
		const tileId = state.unexploredTileStack.pop()!;
		state.units.push({ id: "explorer", owner: 0, kind: "caravan", pos: { ...edge.coord } });
		state.pending = {
			kind: "exploreTile",
			player: 0,
			unitId: "explorer",
			unitKind: "caravan",
			edgeCoord: edge.coord,
			drawnTileId: tileId,
			remainingMoves: 0,
			focusSlotValue: 5,
			cardId: "economy_1",
		};
		const placement = getLegalExplorePlacements(state)[0]!;
		assert.ok(placement);
		const before = { ...state.resourceSupply };
		state = applyMove(state, { type: "placeExploredTile", ...placement }, 0);
		for (const resource of ALL_RESOURCES) {
			const newTokens = Object.values(state.map).filter(
				(sp) => sp.tileId === tileId && sp.resource === resource
			).length;
			assert.equal(state.resourceSupply[resource], before[resource] - newTokens);
		}
		conserved(state);

		state = fixture();
		for (const resource of ALL_RESOURCES) {
			give(state, resource, 10);
		}
		const tile = MAP_TILES.find((t) => t.sides.A.some((sp) => sp.resource))!;
		const created = applyTileToMap(state, tile.id, "A", { q: 40, r: 40 }, 0);
		assert.ok(created.every((sp) => sp.resource === undefined));
		conserved(state);
	});
});

describe("Wonder resources, payment, and housing", () => {
	it("consumes only the selected eligible ordinary tokens and returns them to supply", () => {
		let state = fixture();
		focus(state, "industry");
		give(state, "marble", 3);
		give(state, "oil");
		state = applyMove(state, build({ spendResources: ["marble"] }), 0);
		assert.deepEqual(state.players[0]!.resources, ["marble", "marble", "oil"]);
		assert.equal(state.resourceSupply.marble, 8);
		assert.equal(state.players[0]!.wonders[0], "stonehenge");
		conserved(state);
	});

	it("returns payment before immediate Wonder resource rewards, without manufacturing when supply is empty", () => {
		let state = fixture();
		focus(state, "industry");
		state.wonderMarket.military.wonderId = "petra";
		for (const resource of ALL_RESOURCES) {
			give(state, resource, 10);
		}
		state = applyMove(state, build({ buildWonderCategory: "military", spendResources: ["marble"] }), 0);
		assert.equal(
			state.players[0]!.resources.filter((r) => r === "marble").length,
			10,
			"returned marble can fund the immediate reward"
		);
		assert.equal(state.resourceSupply.marble, 0);
		conserved(state);

		state = fixture();
		focus(state, "industry");
		state.wonderMarket.military = { category: "military", wonderId: "petra", discount: 7 };
		for (const resource of ALL_RESOURCES) {
			give(state, resource, 10);
		}
		state = applyMove(state, build({ buildWonderCategory: "military" }), 0);
		assert.equal(state.players[0]!.resources.length, 40);
		conserved(state);
	});

	it("rejects overcounted, ineligible, unknown, and insufficient resource payments atomically", () => {
		const state = fixture();
		focus(state, "industry");
		give(state, "marble");
		give(state, "oil");
		getFocusSlot(state.players[0]!, "industry").tradeTokens = 3;
		for (const resources of [["marble", "marble"], ["oil"], ["not-a-resource"]]) {
			rejectsAtomically(state, build({ spendResources: resources as ResourceType[], spendTokens: 2 }));
		}
		rejectsAtomically(state, build());
		assert.equal(
			computeWonderProduction(state, 0, "cultural", 5, "industry_1", ["marble", "marble"], 0).affordable,
			false
		);
		assert.equal(computeWonderProduction(state, 0, "cultural", 5, "industry_1", ["oil"], 3).affordable, false);
	});

	it("supports duplicate types only up to the number of owned tokens, including Wilhelmina's +3", () => {
		let state = fixture();
		focus(state, "industry");
		give(state, "marble", 2);
		state.wonderMarket.cultural.wonderId = "colosseum";
		assert.equal(computeWonderProduction(state, 0, "cultural", 5, "industry_1", ["marble", "marble"], 0).production, 9);
		state = applyMove(state, build({ spendResources: ["marble", "marble"] }), 0);
		assert.deepEqual(state.players[0]!.resources, []);
		assert.equal(state.resourceSupply.marble, 10);
		conserved(state);

		state = fixture();
		state.players[0]!.leader = "wilhelmina";
		give(state, "marble");
		assert.equal(computeWonderProduction(state, 0, "cultural", 4, "industry_1", ["marble"], 0).production, 7);
		natural(state, "0,1", "marble");
		assert.equal(computeWonderProduction(state, 0, "cultural", 4, "industry_1", [], 0).production, 7);
		assert.equal(computeWonderProduction(state, 0, "cultural", 4, "industry_1", ["marble"], 0).production, 10);
	});

	it("uses only matching Natural Wonder types, automatically once per build, without consuming them", () => {
		let state = fixture();
		focus(state, "industry");
		natural(state, "0,1", "marble");
		natural(state, "1,1", "oil");
		natural(state, "2,1", "diamond", 1);
		assert.deepEqual(getPlayerNaturalWonderResources(state, 0).sort(), ["marble", "oil"]);
		assert.deepEqual(getPlayerControlledResources(state, 0), []);
		assert.equal(computeWonderProduction(state, 0, "cultural", 5, "industry_1", [], 0).production, 7);
		rejectsAtomically(state, build({ spendResources: ["marble"] }));
		state = applyMove(state, build(), 0);
		assert.equal(state.map["0,1"]!.naturalWonderResource, "marble");
		assert.deepEqual(state.players[0]!.resources, []);
		focus(state, "industry");
		state.map["3,0"]!.city = { owner: 0, isCapital: false, wonders: [] };
		state.wonderMarket.cultural.wonderId = "hanging_gardens";
		getFocusSlot(state.players[0]!, "industry").tradeTokens = 1;
		state = applyMove(state, build({ spendTokens: 1 }), 0);
		assert.deepEqual(state.players[0]!.wonders, ["stonehenge", "hanging_gardens"]);
		assert.deepEqual(getPlayerNaturalWonderResources(state, 0).sort(), ["marble", "oil"]);
		delete state.map["0,1"]!.control;
		assert.deepEqual(getPlayerNaturalWonderResources(state, 0), ["oil"]);
		state.map["0,1"]!.control = { owner: 1, reinforced: false };
		assert.ok(getPlayerNaturalWonderResources(state, 1).includes("marble"));
		conserved(state);
	});

	it("does not treat an untyped or nonmatching Natural Wonder as wildcard production", () => {
		const state = fixture();
		natural(state, "0,1", "oil");
		const untyped = natural(state, "1,1", "marble");
		delete untyped.naturalWonderResource;
		assert.equal(computeWonderProduction(state, 0, "cultural", 5, "industry_1", [], 0).production, 5);
		assert.equal(chooseWonderPayment(state, 0, "cultural", 5, "industry_1", 0), null);
	});

	it("reports actual production separately from printed cost and clamped discounts", () => {
		const state = fixture();
		state.wonderMarket.cultural.discount = 2;
		state.players[0]!.wonderDiscountBonus = 1;
		assert.deepEqual(computeWonderProduction(state, 0, "cultural", 4, "industry_1", [], 0), {
			production: 4,
			printedCost: 7,
			discount: 3,
			cost: 4,
			affordable: true,
		});
		state.players[0]!.wonderDiscountBonus = 20;
		assert.deepEqual(computeWonderProduction(state, 0, "cultural", 1, "industry_1", [], 0), {
			production: 1,
			printedCost: 7,
			discount: 22,
			cost: 0,
			affordable: true,
		});
	});

	it("chooses sufficient deterministic payments conserving ordinary resources first, then Trade Tokens", () => {
		const state = fixture();
		focus(state, "industry");
		give(state, "diamond", 2);
		give(state, "marble", 3);
		const slot = getFocusSlot(state.players[0]!, "industry");
		slot.tradeTokens = 3;
		assert.deepEqual(chooseWonderPayment(state, 0, "cultural", 5, slot.cardId, 3), {
			spendResources: [],
			spendTokens: 2,
		});
		assert.deepEqual(chooseWonderPayment(state, 0, "cultural", 5, slot.cardId, 1), {
			spendResources: ["marble"],
			spendTokens: 0,
		});
		assert.deepEqual(chooseWonderPayment(state, 0, "cultural", 2, slot.cardId, 3), {
			spendResources: ["marble"],
			spendTokens: 3,
		});
		state.wonderMarket.cultural.discount = 7;
		assert.deepEqual(chooseWonderPayment(state, 0, "cultural", 1, slot.cardId, 3), {
			spendResources: [],
			spendTokens: 0,
		});
		state.wonderMarket.cultural.wonderId = null;
		assert.equal(chooseWonderPayment(state, 0, "cultural", 5, slot.cardId, 3), null);
	});

	it("AI and legal moves use the same non-wasteful payment and free-city housing", () => {
		const state = fixture();
		focus(state, "industry");
		give(state, "marble", 5);
		const slot = getFocusSlot(state.players[0]!, "industry");
		slot.tradeTokens = 3;
		state.map["0,0"]!.city!.wonders.push("oracle");
		state.map["3,0"]!.city = { owner: 0, isCapital: false, wonders: [] };
		const expected = build({ spendResources: [], spendTokens: 2, wonderCityAt: { q: 3, r: 0 } });
		assert.deepEqual(
			getLegalMoves(state, 0).find((m) => m.type === "playIndustry" && m.buildWonderCategory),
			expected
		);
		assert.deepEqual(chooseAIMove(state, 0), expected);
		const result = applyMove(state, expected, 0);
		assert.equal(result.players[0]!.resources.length, 5);
		assert.equal(getFocusSlot(result.players[0]!, "industry").tradeTokens, 1);
		conserved(result);
	});

	it("rejects invalid explicit Wonder housing without consuming anything; omitted housing finds a free friendly city", () => {
		const state = fixture();
		focus(state, "industry");
		give(state, "marble", 2);
		getFocusSlot(state.players[0]!, "industry").tradeTokens = 3;
		state.map["0,0"]!.city!.wonders.push("oracle");
		state.map["3,0"]!.city = { owner: 0, isCapital: false, wonders: [] };
		for (const at of [
			{ q: 0, r: 0 },
			{ q: 9, r: 0 },
			{ q: 2, r: 0 },
			{ q: 100, r: 100 },
		]) {
			rejectsAtomically(state, build({ wonderCityAt: at, spendResources: ["marble"], spendTokens: 1 }));
		}
		const result = applyMove(state, build({ spendResources: ["marble"] }), 0);
		assert.deepEqual(result.map["3,0"]!.city!.wonders, ["stonehenge"]);
		conserved(result);
		delete state.map["3,0"]!.city;
		rejectsAtomically(state, build({ spendResources: ["marble"] }));
		assert.ok(!getLegalMoves(state, 0).some((m) => m.type === "playIndustry" && m.buildWonderCategory));
	});
});

describe("Resource-adjacent legality and objectives", () => {
	it("forbids Cities on uncollected resources, but allows them after Culture collection", () => {
		let state = fixture();
		focus(state, "industry");
		populate(state, "2,0", "oil");
		assert.ok(!getLegalCityTargets(state, 0, 5, false).some((sp) => sp.key === "2,0"));
		rejectsAtomically(state, { type: "playIndustry", buildCityAt: { q: 2, r: 0 } });
		focus(state, "culture");
		state = applyMove(state, { type: "playCulture", targets: [{ q: 2, r: 0 }] }, 0);
		focus(state, "industry");
		assert.ok(getLegalCityTargets(state, 0, 5, false).some((sp) => sp.key === "2,0"));
		state = applyMove(state, { type: "playIndustry", buildCityAt: { q: 2, r: 0 } }, 0);
		assert.deepEqual(state.players[0]!.resources, ["oil"]);
		conserved(state);
	});

	it("allows Districts to claim Natural Wonders at difficulty five, not Cities", () => {
		let state = fixture();
		focus(state, "growth");
		const sp = natural(state, "0,1", "diamond");
		delete sp.control;
		assert.ok(!getLegalDistrictTargets(state, 0, 4, 1).some((s) => s.key === sp.key));
		assert.ok(getLegalDistrictTargets(state, 0, 5, 1).some((s) => s.key === sp.key));
		assert.ok(!getLegalCityTargets(state, 0, 5, true).some((s) => s.key === sp.key));
		state = applyMove(state, { type: "playGrowth", districts: [{ type: "campus", target: sp.coord }] }, 0);
		assert.deepEqual(getPlayerNaturalWonderResources(state, 0), ["diamond"]);
		assert.deepEqual(state.players[0]!.resources, []);
		conserved(state);
	});

	it("Science III cannot acquire an already owned type or draw from an empty supply", () => {
		let state = fixture();
		focus(state, "science", 3);
		give(state, "marble");
		rejectsAtomically(state, { type: "playScience", bonusResource: "marble" });
		const legal = getLegalMoves(state, 0).find((m) => m.type === "playScience")!;
		assert.equal(legal.type, "playScience");
		assert.notEqual(legal.bonusResource, "marble");
		const resource = legal.bonusResource!;
		const supply = state.resourceSupply[resource];
		state = applyMove(state, legal, 0);
		assert.equal(state.resourceSupply[resource], supply - 1);
		assert.deepEqual(state.players[0]!.resources, ["marble", resource]);
		conserved(state);

		state = fixture();
		focus(state, "science", 3);
		for (const r of ALL_RESOURCES) {
			give(state, r, 10, 1);
		}
		rejectsAtomically(state, { type: "playScience", bonusResource: "oil" });
		assert.deepEqual(
			getLegalMoves(state, 0).find((m) => m.type === "playScience"),
			{ type: "playScience" }
		);
		conserved(applyMove(state, { type: "playScience" }, 0));
	});

	it("Economy exchange validates both runtime resource types and conserves supply", () => {
		const state = fixture();
		focus(state, "economy", 3);
		give(state, "marble");
		for (const overrides of [
			{ swapResourceGive: "marble", swapResourceTake: "not-a-resource" },
			{ swapResourceGive: "not-a-resource", swapResourceTake: "oil" },
			{ swapResourceGive: "marble" },
			{ swapResourceTake: "oil" },
		]) {
			rejectsAtomically(state, { type: "playEconomy", caravanActions: [], ...overrides } as Move);
		}
		const result = applyMove(
			state,
			{ type: "playEconomy", caravanActions: [], swapResourceGive: "marble", swapResourceTake: "oil" },
			0
		);
		assert.deepEqual(result.players[0]!.resources, ["oil"]);
		assert.equal(result.resourceSupply.marble, 10);
		assert.equal(result.resourceSupply.oil, 9);
		conserved(result);
		give(state, "oil", 10, 1);
		rejectsAtomically(state, {
			type: "playEconomy",
			caravanActions: [],
			swapResourceGive: "marble",
			swapResourceTake: "oil",
		});
	});

	it("Hoarder counts five ordinary resources and/or Natural Wonders, never Trade Tokens", () => {
		const state = fixture();
		for (const slot of state.players[0]!.focusRow) {
			slot.tradeTokens = 3;
		}
		assert.equal(playerSatisfiesAgenda(state, 0, "hoarder"), false);
		give(state, "marble", 4);
		assert.equal(playerSatisfiesAgenda(state, 0, "hoarder"), false);
		natural(state, "0,1", "oil");
		assert.equal(playerSatisfiesAgenda(state, 0, "hoarder"), true);
		delete state.map["0,1"]!.control;
		assert.equal(playerSatisfiesAgenda(state, 0, "hoarder"), false);
		give(state, "diamond");
		assert.equal(playerSatisfiesAgenda(state, 0, "hoarder"), true);
	});

	it("keeps Montezuma and Investor ordinary-inventory bonuses separate from reusable Natural Wonders", () => {
		const state = fixture();
		state.players[0]!.leader = "montezuma";
		give(state, "marble", 3);
		natural(state, "0,1", "oil");
		natural(state, "1,1", "diamond");
		const target = state.map["2,0"]!;
		assert.equal(computeAttackerBaseBonus(state, 0, target, "control", 5, "military_1"), 6);
		assert.equal(playerSatisfiesAgenda(state, 0, "investor"), false);
		give(state, "mercury");
		assert.equal(computeAttackerBaseBonus(state, 0, target, "control", 5, "military_1"), 7);
		assert.equal(playerSatisfiesAgenda(state, 0, "investor"), true);
	});
});
