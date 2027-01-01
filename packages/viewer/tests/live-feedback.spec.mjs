import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	ALL_FOCUS_TYPES,
	WONDER_BY_ID,
	applyMove,
	getExpectedActor,
	getFocusSlot,
	getLegalCityTargets,
	getLegalMoves,
	hexKey,
	hexNeighbors,
	initGame,
	resolveBarbarianMovement,
	resolveBarbarianSpawn,
	wrapper,
} from "civ-new-dawn-engine";
import { LiveFeedbackTracker } from "../src/lib/live-feedback.ts";

const at = (q, r = 0) => ({ q, r });
function fixture() {
	const state = initGame(2, {}, "live-feedback-test");
	state.pending = null;
	state.activePlayer = 0;
	state.firstPlayer = 0;
	state.turnIndex = 0;
	state.barbarians = [];
	state.units = [];
	state.unexploredTileStack = [];
	state.map = {};
	for (let q = -4; q <= 6; q += 1) {
		for (let r = -4; r <= 4; r += 1) {
			const coord = at(q, r);
			state.map[hexKey(coord)] = { key: hexKey(coord), coord, tileId: "feedback-fixture", terrain: "grassland" };
		}
	}
	state.map[hexKey(at(0))].city = { owner: 0, isCapital: true, wonders: [] };
	state.map[hexKey(at(5))].city = { owner: 1, isCapital: true, wonders: [] };
	for (const player of state.players) {
		player.leader = "teddy_roosevelt";
		player.resources = [];
		player.focusRow = ALL_FOCUS_TYPES.map((focusType) => ({
			focusType,
			cardId: `${focusType}_1`,
			tier: 1,
			tradeTokens: 0,
		}));
	}
	return state;
}
function focus(state, type, tier = 1, seat = 0) {
	const player = state.players[seat];
	const slot = getFocusSlot(player, type);
	slot.tier = tier;
	slot.cardId = `${type}_${tier}`;
	player.focusRow = [...player.focusRow.filter((s) => s.focusType !== type), slot];
	return slot;
}
// Deliberately keep the outer object: observers must also support mutable engine
// builds and parent/store updates which replace the contents in place.
function play(state, move, seat = getExpectedActor(state)) {
	Object.assign(state, applyMove(state, move, seat));
	return state;
}
function start(state, seat = 0) {
	let time = 100;
	const tracker = new LiveFeedbackTracker(() => time++);
	assert.equal(tracker.observe(state, true, seat), null);
	return tracker;
}
function labels(batch, icon) {
	assert.ok(batch);
	return batch.callouts.filter((callout) => !icon || callout.icon === icon).map((callout) => callout.label);
}
function event(state, summary = "Public event") {
	state.log.push({ type: "event", round: state.round, summary });
}
function freeze(value) {
	if (value && typeof value === "object" && !Object.isFrozen(value)) {
		Object.freeze(value);
		Object.values(value).forEach(freeze);
	}
	return value;
}

describe("Live feedback lifecycle", () => {
	it("rebases first load and reuses the same batch/time on identical in-place or cloned snapshots", () => {
		const state = fixture();
		const tracker = start(state);
		assert.equal(tracker.observe(structuredClone(state), true, 0), null);
		play(state, { type: "playCulture", targets: [at(1)] });
		const batch = tracker.observe(state, true, 0);
		assert.equal(batch.createdAt, 100);
		assert.equal(batch.afterLogLength, state.log.length);
		assert.strictEqual(tracker.observe(state, true, 0), batch);
		assert.strictEqual(tracker.observe(structuredClone(state), true, 0), batch);
		state.messages.push("Unrelated UI message");
		assert.strictEqual(tracker.observe(state, true, 0), batch);
		play(state, { type: "playEconomy", caravanActions: [] });
		const next = tracker.observe(state, true, 0);
		assert.notStrictEqual(next, batch);
		assert.equal(next.createdAt, 101);
		assert.ok(next.id > batch.id);
	});

	it("clears on seat changes (including spectator), null, reset, disabled and reenabled", () => {
		for (const mode of ["seat", "spectator", "null", "reset", "disabled"]) {
			const state = fixture();
			const tracker = start(state);
			play(state, { type: "playCulture", targets: [at(1)] });
			assert.ok(tracker.observe(state, true, 0));
			if (mode === "seat" || mode === "spectator") {
				assert.equal(tracker.observe(state, true, mode === "seat" ? 1 : undefined), null);
				assert.equal(tracker.observe(state, true, 0), null);
			} else if (mode === "null") {
				assert.equal(tracker.observe(null, true, 0), null);
			} else if (mode === "reset") {
				tracker.reset();
			} else {
				assert.equal(tracker.observe(state, false, 0), null);
				play(state, { type: "playEconomy", caravanActions: [] });
				assert.equal(tracker.observe(state, false, 0), null);
			}
			assert.equal(tracker.observe(state, true, 0), null, mode);
		}
	});

	it("rebases rewind and changed same-length public state rather than treating edits as gains", () => {
		const state = fixture();
		const initial = structuredClone(state);
		const tracker = start(state);
		play(state, { type: "playCulture", targets: [at(1)] });
		assert.ok(tracker.observe(state, true, 0));
		assert.equal(tracker.observe(initial, true, 0), null);
		initial.players[0].resources.push("oil");
		assert.equal(tracker.observe(initial, true, 0), null);
		assert.equal(tracker.observe(initial, true, 0), null);
	});

	it("rejects replaced move/event history even when the new log is longer", () => {
		for (const replacement of ["move", "event"]) {
			const state = fixture();
			play(state, { type: "playCulture", targets: [at(1)] });
			if (replacement === "event") {
				event(state, "Original public event");
			}
			const tracker = start(state);
			if (replacement === "move") {
				state.log[1].move.targets = [at(2)];
			} else {
				state.log.at(-1).summary = "Different public event";
			}
			event(state);
			assert.equal(tracker.observe(state, true, 0), null);
		}
	});

	it("rebases actual appended same-turn undo, not a compensating reward animation", () => {
		let before;
		let after;
		for (let n = 1; n <= 40; n += 1) {
			before = initGame(2, {}, `real-sci-undo-${n}`);
			after = applyMove(before, { type: "playScience" }, 0);
			if (after.pending?.kind === "techUpgrade") {
				break;
			}
		}
		assert.equal(after.pending?.kind, "techUpgrade");
		const tracker = start(before);
		assert.ok(tracker.observe(after, true, 0));
		const undone = applyMove(after, { type: "undo" }, 0);
		assert.ok(undone.log.length > after.log.length);
		assert.equal(undone.log.at(-1).type, "undo");
		assert.equal(tracker.observe(undone, true, 0), null);
		const replayed = applyMove(undone, { type: "playScience" }, 0);
		assert.ok(tracker.observe(replayed, true, 0));
	});

	it("rebases huge log catchup, many actions and round jumps", () => {
		for (const mode of ["logs", "actions", "rounds"]) {
			const state = fixture();
			const tracker = start(state);
			if (mode === "logs") {
				for (let i = 0; i < 30; i += 1) {
					event(state);
				}
			}
			if (mode === "actions") {
				for (let i = 0; i < 9; i += 1) {
					state.log.push({
						type: "move",
						round: 1,
						player: 0,
						move: { type: "playEconomy", caravanActions: [] },
						summary: "Economy resolved",
					});
				}
			}
			if (mode === "rounds") {
				state.round += 3;
				event(state);
			}
			assert.equal(tracker.observe(state, true, 0), null, mode);
			event(state);
			assert.ok(tracker.observe(state, true, 0), "catchup establishes the next baseline");
		}
	});

	it("does not double-play actual replay prefixes which resolve the same automatic event chain", () => {
		let state = initGame(2, {}, "live-prefix-chain");
		for (let i = 0; i < 20 && state.round < 2; i += 1) {
			const actor = getExpectedActor(state);
			const move = state.pending ? getLegalMoves(state, actor)[0] : { type: "playEconomy", caravanActions: [] };
			state = applyMove(state, move, actor);
		}
		const states = Array.from({ length: state.log.length }, (_, i) => wrapper.replay(state, { to: i + 1 }));
		const tracker = new LiveFeedbackTracker(() => 123);
		let previous;
		let previousState;
		let duplicateCount = 0;
		for (const current of states) {
			const batch = tracker.observe(current, true, undefined);
			if (previousState && JSON.stringify(current) === JSON.stringify(previousState)) {
				assert.strictEqual(batch, previous);
				duplicateCount += 1;
			}
			previous = batch;
			previousState = current;
		}
		assert.ok(duplicateCount > 0);
	});
});

describe("Actual public gains, never nominal summaries", () => {
	it("groups resource multisets, reports own action gains, and only locates known collection sources", () => {
		const state = fixture();
		state.map[hexKey(at(1))].resource = "marble";
		state.map[hexKey(at(2))].resource = "marble";
		focus(state, "culture");
		const tracker = start(state);
		play(state, { type: "playCulture", targets: [at(1), at(2)] });
		const batch = tracker.observe(state, true, 0);
		assert.deepEqual(labels(batch, "resource"), ["+2 Marble"]);
		assert.equal(batch.callouts.find((c) => c.icon === "resource").seat, 0);
		assert.equal(batch.callouts.find((c) => c.icon === "resource").coord, undefined);

		const single = fixture();
		single.map[hexKey(at(1))].resource = "oil";
		const one = start(single);
		play(single, { type: "playCulture", targets: [at(1)] });
		assert.deepEqual(one.observe(single, true, 0).callouts.find((c) => c.icon === "resource").coord, at(1));
	});

	it("never invents a source for Science rewards or calls Natural Wonder resource consumable", () => {
		const state = fixture();
		focus(state, "science", 3);
		const tracker = start(state);
		play(state, { type: "playScience", bonusResource: "mercury" });
		const gain = tracker.observe(state, true, 0).callouts.find((c) => c.icon === "resource");
		assert.equal(gain.label, "+1 Mercury");
		assert.equal(gain.coord, undefined);

		const nw = fixture();
		focus(nw, "culture");
		Object.assign(nw.map[hexKey(at(1))], {
			terrain: "naturalWonder",
			naturalWonder: "Cliffs of Dover",
			naturalWonderResource: "marble",
		});
		const natural = start(nw);
		play(nw, { type: "playCulture", targets: [at(1)] });
		const batch = natural.observe(nw, true, 0);
		assert.deepEqual(labels(batch, "resource"), []);
		assert.deepEqual(labels(batch, "naturalWonder"), ["Cliffs of Dover controlled"]);
	});

	it("matches Trade Tokens by seat and focus across slot reorder/card upgrades", () => {
		const state = fixture();
		focus(state, "science", 2).tradeTokens = 2;
		getFocusSlot(state.players[0], "industry").tradeTokens = 1;
		const tracker = start(state);
		play(state, { type: "playScience", spendTokens: 1, bonusTokenCard: "industry" });
		assert.deepEqual(labels(tracker.observe(state, true, 0), "trade"), [
			"+1 Trade Token · Industry",
			"−1 Trade Token · Science",
		]);
		assert.equal(state.pending.kind, "techUpgrade");
		play(state, { type: "upgradeFocusCard", focusType: "industry" });
		const batch = tracker.observe(state, true, 0);
		assert.deepEqual(labels(batch, "trade"), []);
		assert.ok(labels(batch, "tech").some((text) => text.includes("Tier 2")));
	});

	it("counts City-State trade cap correctly and describes returned caravans without a fake piece", () => {
		const state = fixture();
		focus(state, "economy", 2);
		getFocusSlot(state.players[0], "science").tradeTokens = 2;
		state.map[hexKey(at(1))].cityState = { id: "geneva", conqueredBy: null };
		state.units.push({ id: "trader", kind: "caravan", owner: 0, pos: at(0) });
		const tracker = start(state);
		play(state, { type: "playEconomy", caravanActions: [{ caravanId: "trader", path: [at(1)] }] });
		const batch = tracker.observe(state, true, 0);
		assert.deepEqual(labels(batch, "trade"), ["+1 Trade Token · Science"]);
		assert.deepEqual(batch.movements, []);
		assert.ok(labels(batch, "caravan").includes("Caravan returned after trade"));
		assert.ok(!batch.callouts.some((c) => c.tone === "loss"));
	});

	it("suppresses a capped District nominal +1 and locates real district yields", () => {
		for (const capped of [false, true]) {
			const state = fixture();
			state.map[hexKey(at(1))].district = { owner: 0, type: "encampment" };
			state.pending = {
				kind: "districtActivation",
				queue: [{ player: 0, districtKey: hexKey(at(1)), districtType: "encampment" }],
			};
			getFocusSlot(state.players[0], "military").tradeTokens = capped ? 3 : 2;
			const tracker = start(state);
			play(state, { type: "resolveDistrict" });
			const batch = tracker.observe(state, true, 0);
			if (capped) {
				assert.deepEqual(labels(batch, "trade"), []);
				assert.deepEqual(labels(batch), ["District resolved"]);
			} else {
				assert.deepEqual(labels(batch, "trade"), ["+1 Trade Token · Military"]);
				assert.deepEqual(batch.callouts[0].coord, at(1));
			}
		}
	});

	it("counts a Commercial Hub's real split gains across focus types at its known source", () => {
		const state = fixture();
		state.map[hexKey(at(1))].district = { owner: 0, type: "commercialHub" };
		state.map[hexKey(at(1, 1))].terrain = "water";
		state.pending = {
			kind: "districtActivation",
			queue: [{ player: 0, districtKey: hexKey(at(1)), districtType: "commercialHub" }],
		};
		getFocusSlot(state.players[0], "economy").tradeTokens = 2;
		const tracker = start(state);
		play(state, { type: "resolveDistrict", targetFocus: "economy", targetFocuses: ["economy", "culture"] });
		const batch = tracker.observe(state, true, 0);
		assert.deepEqual(labels(batch, "trade"), ["+2 Trade Tokens"]);
		assert.deepEqual(batch.callouts[0].coord, at(1));
	});

	it("labels actual captured control without claiming a reusable resource was collected", () => {
		const state = fixture();
		focus(state, "culture", 4);
		state.map[hexKey(at(1))].control = { owner: 1, reinforced: false };
		const tracker = start(state);
		play(state, { type: "playCulture", targets: [], replaceTarget: at(1) });
		const batch = tracker.observe(state, true, 0);
		assert.deepEqual(labels(batch, "control"), ["Control captured"]);
		assert.deepEqual(batch.callouts.find((callout) => callout.icon === "control").coord, at(1));
	});

	it("handles Science overflow across other full cards without overstating the gain", () => {
		const state = fixture();
		focus(state, "science", 2);
		for (const slot of state.players[0].focusRow) {
			slot.tradeTokens = 3;
		}
		const tracker = start(state);
		play(state, { type: "playScience", bonusTokenCard: "industry" });
		assert.deepEqual(labels(tracker.observe(state, true, 0), "trade"), []);
	});

	it("uses techDial + 9 * techLoopCount across 24→15 wrap", () => {
		const state = fixture();
		state.players[0].techDial = 24;
		state.players[0].techLevel = 4;
		focus(state, "science", 3);
		const tracker = start(state);
		play(state, { type: "playScience" });
		assert.equal(state.players[0].techLoopCount, 1);
		assert.equal(state.players[0].techDial, 21);
		assert.deepEqual(labels(tracker.observe(state, true, 0), "tech"), ["+6 Tech Dial"]);
	});

	it("reports resource swap losses/gains from inventory, not resource-supply or log totals", () => {
		const state = fixture();
		state.players[0].resources = ["marble", "marble"];
		focus(state, "economy", 3);
		const tracker = start(state);
		play(state, { type: "playEconomy", caravanActions: [], swapResourceGive: "marble", swapResourceTake: "oil" });
		const batch = tracker.observe(state, true, 0);
		assert.deepEqual(labels(batch, "resource"), ["−1 Marble", "+1 Oil"]);
		assert.ok(batch.callouts.every((c) => !c.coord));
	});

	it("uses proper names for built districts and wonders, cities and government adoption", () => {
		for (const kind of ["district", "city", "wonder", "government"]) {
			const state = fixture();
			let move;
			let expected;
			if (kind === "district") {
				move = { type: "playGrowth", districts: [{ type: "commercialHub", target: at(1) }] };
				expected = "Commercial Hub built";
			}
			if (kind === "city") {
				focus(state, "industry");
				const target = getLegalCityTargets(state, 0, 5, false)[0];
				assert.ok(target);
				move = { type: "playIndustry", buildCityAt: target.coord };
				expected = "City founded";
			}
			if (kind === "wonder") {
				focus(state, "industry");
				state.players[0].wonderDiscountBonus = 100;
				const category = Object.keys(state.wonderMarket)[0];
				expected = `${WONDER_BY_ID[state.wonderMarket[category].wonderId].name} built`;
				move = { type: "playIndustry", buildWonderCategory: category, wonderCityAt: at(0) };
			}
			if (kind === "government") {
				state.pending = { kind: "governmentAdoption", queue: [0] };
				move = { type: "adoptGovernment", slotIndex: 0 };
				expected = "Republic adopted";
			}
			const tracker = start(state);
			play(state, move);
			assert.ok(labels(tracker.observe(state, true, 0), kind).includes(expected), expected);
		}
	});

	it("shows a localized reinforcement rather than just a generic Growth notice", () => {
		const state = fixture();
		state.map[hexKey(at(1))].control = { owner: 0, reinforced: false };
		const tracker = start(state);
		play(state, { type: "playGrowth", reinforceTargets: [at(1)] });
		const batch = tracker.observe(state, true, 0);
		const reinforced = batch.callouts.find((callout) => callout.label === "Control reinforced");
		assert.ok(reinforced);
		assert.deepEqual(reinforced.coord, at(1));
	});

	it("bounds simultaneous bursts to ten callouts with unique batch-local IDs", () => {
		const state = fixture();
		const tracker = start(state);
		for (const player of state.players) {
			player.resources.push("oil", "marble", "mercury", "diamond");
			player.focusRow.forEach((slot) => {
				slot.tradeTokens = 3;
				slot.tier = 2;
				slot.cardId = `${slot.focusType}_2`;
			});
			player.techDial += 4;
		}
		event(state);
		const batch = tracker.observe(state, true, 0);
		assert.equal(batch.callouts.length, 10);
		assert.equal(new Set(batch.callouts.map((c) => c.id)).size, 10);
	});
});

describe("Committed public movement", () => {
	it("animates every surviving army action, with actual stable IDs and full paths", () => {
		const state = fixture();
		focus(state, "military", 2);
		state.units.push(
			{ id: "army-a", kind: "army", owner: 0, pos: at(0) },
			{ id: "army-b", kind: "army", owner: 0, pos: at(0, 1) }
		);
		const tracker = start(state);
		play(state, {
			type: "playMilitary",
			armyActions: [
				{ armyId: "army-a", path: [at(1), at(2)] },
				{ armyId: "army-b", path: [at(1, 1), at(2, 1)] },
			],
		});
		assert.deepEqual(tracker.observe(state, true, 0).movements, [
			{ id: "army-a", kind: "army", owner: 0, path: [at(0), at(1), at(2)], spawn: false },
			{ id: "army-b", kind: "army", owner: 0, path: [at(0, 1), at(1, 1), at(2, 1)], spawn: false },
		]);
	});

	it("uses exact bent Caravan routes, including water only when the public route supplies it", () => {
		const state = fixture();
		focus(state, "economy", 3);
		state.map[hexKey(at(1))].terrain = "water";
		state.units.push({ id: "car", kind: "caravan", owner: 0, pos: at(0) });
		const tracker = start(state);
		play(state, { type: "playEconomy", caravanActions: [{ caravanId: "car", path: [at(1), at(1, 1), at(2, 1)] }] });
		assert.deepEqual(tracker.observe(state, true, 0).movements[0].path, [at(0), at(1), at(1, 1), at(2, 1)]);
	});

	it("trims a pending combat intention at the army's actual position, never the enemy", () => {
		const state = fixture();
		focus(state, "military");
		state.units.push({ id: "attacker", kind: "army", owner: 0, pos: at(0) });
		state.map[hexKey(at(2))].fort = { owner: null };
		getFocusSlot(state.players[0], "military").tradeTokens = 1;
		const tracker = start(state);
		play(state, { type: "playMilitary", armyActions: [{ armyId: "attacker", path: [at(1), at(2)] }] });
		assert.equal(state.pending.kind, "combat");
		assert.deepEqual(state.units[0].pos, at(1));
		assert.deepEqual(tracker.observe(state, true, 0).movements[0].path, [at(0), at(1)]);
	});

	it("does not animate a stationary army merely because it submitted an adjacent attack", () => {
		const state = fixture();
		state.units.push({ id: "attacker", kind: "army", owner: 0, pos: at(0) });
		state.map[hexKey(at(1))].fort = { owner: null };
		getFocusSlot(state.players[0], "military").tradeTokens = 1;
		const tracker = start(state);
		play(state, { type: "playMilitary", armyActions: [{ armyId: "attacker", path: [at(1)] }] });
		assert.equal(state.pending.kind, "combat");
		assert.deepEqual(tracker.observe(state, true, 0).movements, []);
	});

	it("matches unambiguous deployed units to routes, but ambiguous deployments only pop at arrival", () => {
		for (const ambiguous of [false, true]) {
			const state = fixture();
			focus(state, "military", 2);
			const tracker = start(state);
			const armyActions = [{ deployAt: at(0), path: [at(1), at(2)] }];
			if (ambiguous) {
				armyActions.push({ deployAt: at(0), path: [at(1), at(2)] });
			}
			play(state, { type: "playMilitary", armyActions });
			const batch = tracker.observe(state, true, 0);
			assert.equal(batch.movements.length, armyActions.length);
			for (const movement of batch.movements) {
				assert.equal(movement.spawn, true);
				assert.deepEqual(movement.path, ambiguous ? [at(2)] : [at(0), at(1), at(2)]);
				assert.ok(state.units.some((u) => u.id === movement.id));
			}
		}
	});

	it("supports deployment-only arrival and a newly deployed army stopped before combat", () => {
		for (const battle of [false, true]) {
			const state = fixture();
			focus(state, "military");
			state.map[hexKey(at(2))].fort = { owner: null };
			getFocusSlot(state.players[0], "military").tradeTokens = 1;
			const tracker = start(state);
			play(state, { type: "playMilitary", armyActions: [{ deployAt: at(0), path: battle ? [at(1), at(2)] : [] }] });
			const movement = tracker.observe(state, true, 0).movements[0];
			assert.equal(movement.spawn, true);
			assert.deepEqual(movement.path, battle ? [at(0), at(1)] : [at(0)]);
		}
	});

	it("retains clearly committed same-endpoint excursions", () => {
		const state = fixture();
		focus(state, "military");
		state.units.push({ id: "loop", kind: "army", owner: 0, pos: at(0) });
		const tracker = start(state);
		play(state, { type: "playMilitary", armyActions: [{ armyId: "loop", path: [at(1), at(0)] }] });
		assert.deepEqual(tracker.observe(state, true, 0).movements[0].path, [at(0), at(1), at(0)]);
	});

	it("processes every new move in a bounded update, not only the last log entry", () => {
		const state = fixture();
		state.units.push(
			{ id: "ours", kind: "army", owner: 0, pos: at(0) },
			{ id: "theirs", kind: "army", owner: 1, pos: at(5) }
		);
		focus(state, "military", 1, 0);
		focus(state, "military", 1, 1);
		const tracker = start(state);
		play(state, { type: "playMilitary", armyActions: [{ armyId: "ours", path: [at(1), at(2)] }] });
		play(state, { type: "playMilitary", armyActions: [{ armyId: "theirs", path: [at(4), at(3)] }] });
		const batch = tracker.observe(state, true, 0);
		assert.equal(batch.movements.length, 2);
		assert.deepEqual(batch.movements.find((m) => m.id === "ours").path, [at(0), at(1), at(2)]);
		assert.deepEqual(batch.movements.find((m) => m.id === "theirs").path, [at(5), at(4), at(3)]);
	});

	it("chains two turns of the same surviving army across an automatic round boundary", () => {
		const state = fixture();
		focus(state, "military");
		state.units.push({ id: "march", kind: "army", owner: 0, pos: at(0) });
		const tracker = start(state);
		play(state, { type: "playMilitary", armyActions: [{ armyId: "march", path: [at(1), at(2)] }] });
		play(state, { type: "playEconomy", caravanActions: [] });
		play(state, { type: "playMilitary", armyActions: [{ armyId: "march", path: [at(2, 1), at(3, 1)] }] });
		const batch = tracker.observe(state, true, 0);
		assert.equal(batch.movements.length, 1);
		assert.deepEqual(batch.movements[0].path, [at(0), at(1), at(2), at(2, 1), at(3, 1)]);
	});

	it("combines multiple District steps for one army into a single endpoint-correct route", () => {
		const state = fixture();
		state.units.push({ id: "drill", kind: "army", owner: 0, pos: at(0) });
		for (const q of [1, 2]) {
			state.map[hexKey(at(q, 1))].district = { owner: 0, type: "encampment" };
		}
		state.pending = {
			kind: "districtActivation",
			queue: [1, 2].map((q) => ({ player: 0, districtKey: hexKey(at(q, 1)), districtType: "encampment" })),
		};
		const tracker = start(state);
		play(state, { type: "resolveDistrict", moveArmyId: "drill", moveArmyTo: at(1) });
		play(state, { type: "resolveDistrict", moveArmyId: "drill", moveArmyTo: at(2) });
		assert.deepEqual(tracker.observe(state, true, 0).movements[0].path, [at(0), at(1), at(2)]);
	});

	it("never invents a cross-map/BFS path for unexplained endpoint changes", () => {
		const state = fixture();
		state.units.push({ id: "army", kind: "army", owner: 0, pos: at(0) });
		const tracker = start(state);
		state.units[0].pos = at(4);
		event(state);
		assert.deepEqual(tracker.observe(state, true, 0).movements[0].path, [at(4)]);
		state.units[0].pos = at(3);
		event(state);
		assert.deepEqual(tracker.observe(state, true, 0).movements[0].path, [at(4), at(3)]);
	});

	it("uses actual adjacent barbarian endpoints/spawns without accessing random outcomes", () => {
		const state = fixture();
		state.barbarians.push({ id: "barb", pos: at(1, 1) });
		state.map[hexKey(at(-2, -2))].barbarianSpawnLetter = "A";
		state.barbarianSpawnIndex = 0;
		const tracker = start(state);
		resolveBarbarianMovement(state);
		const batch = tracker.observe(state, true, 0);
		assert.equal(batch.movements[0].kind, "barbarian");
		assert.deepEqual(batch.movements[0].path, [at(1, 1), state.barbarians[0].pos]);
		resolveBarbarianSpawn(state);
		const next = tracker.observe(state, true, 0);
		assert.ok(next.movements.some((m) => m.spawn && m.kind === "barbarian" && m.path.length === 1));
	});

	it("uses only an arrival for a real Barbarian water-skip, never a straight across-water route", () => {
		const state = fixture();
		state.barbarians.push({ id: "barb", pos: at(1, 1) });
		for (const neighbor of hexNeighbors(at(1, 1))) {
			state.map[hexKey(neighbor)].terrain = "water";
		}
		const tracker = start(state);
		resolveBarbarianMovement(state);
		const batch = tracker.observe(state, true, 0);
		assert.deepEqual(batch.movements[0].path, [state.barbarians[0].pos]);
		assert.equal(batch.movements[0].spawn, false);
	});

	it("reports actual fort capture and killed army removal without moving nonexistent pieces", () => {
		for (const win of [true, false]) {
			const state = fixture();
			focus(state, "military");
			state.units.push({ id: "attacker", kind: "army", owner: 0, pos: at(0) });
			state.map[hexKey(at(1))].fort = { owner: null };
			getFocusSlot(state.players[0], "military").tradeTokens = 1;
			play(state, { type: "playMilitary", armyActions: [{ armyId: "attacker", path: [at(1)] }] });
			state.pending.combat.attackerBaseBonus = win ? 100 : -100;
			const tracker = start(state);
			play(state, { type: "combatBoost", mode: "confirm" });
			const batch = tracker.observe(state, true, 0);
			if (win) {
				assert.ok(labels(batch, "fort").includes("Fort captured"));
				assert.deepEqual(batch.movements[0].path, [at(0), at(1)]);
			} else {
				assert.deepEqual(batch.movements, []);
				assert.ok(labels(batch, "army").includes("Army removed"));
			}
		}
	});
});

describe("Read-only public projection", () => {
	it("does not mutate frozen states and does not retain coordinate/state aliases", () => {
		const state = fixture();
		state.units.push({ id: "army", kind: "army", owner: 0, pos: at(0) });
		const after = applyMove(state, { type: "playMilitary", armyActions: [{ armyId: "army", path: [at(1)] }] }, 0);
		const tracker = start(freeze(state));
		const beforeJSON = JSON.stringify(after);
		const batch = tracker.observe(freeze(after), true, 0);
		assert.equal(JSON.stringify(after), beforeJSON);
		assert.notStrictEqual(batch.movements[0].path.at(-1), after.units[0].pos);
		batch.movements[0].path[0].q = 100;
		assert.equal(state.units[0].pos.q, 0);
		assert.strictEqual(tracker.observe(after, true, 0), batch);
	});

	it("never reads secret fields, replayBase, arbitrary extra data, init payloads or player identities", () => {
		const before = fixture();
		const after = applyMove(before, { type: "playCulture", targets: [at(1)] }, 0);
		const guard = (value, key) =>
			Object.defineProperty(value, key, {
				configurable: true,
				enumerable: true,
				get() {
					throw new Error(`read forbidden ${key}`);
				},
			});
		for (const state of [before, after]) {
			for (const key of [
				"seed",
				"rngCounter",
				"unexploredTileStack",
				"victoryDeck",
				"wonderDecks",
				"replayBase",
				"publicReveals",
				"surpriseSecret",
			]) {
				guard(state, key);
			}
			for (const key of ["seed", "leaders", "options", "simple", "useReplayBase"]) {
				guard(state.log[0], key);
			}
			for (const player of state.players) {
				guard(player, "name");
				guard(player, "secretIdentity");
			}
		}
		const tracker = start(before);
		const batch = tracker.observe(after, true, 0);
		assert.ok(batch);
		assert.ok(!JSON.stringify(tracker).includes("surpriseSecret"));
		assert.ok(!JSON.stringify(batch).includes("Player 1"));
	});

	it("ignores changes solely in setup secrets, display names or misleading move summaries", () => {
		const state = fixture();
		const tracker = start(state);
		play(state, { type: "playCulture", targets: [at(1)] });
		const batch = tracker.observe(state, true, 0);
		state.seed = "other-secret";
		state.rngCounter += 100;
		state.log[0].seed = "changed init secret";
		state.players[0].name = "changed identity";
		state.log[1].summary = "Gain 9001 Trade Tokens (not actual inventory)";
		assert.strictEqual(tracker.observe(state, true, 0), batch);
	});
});
