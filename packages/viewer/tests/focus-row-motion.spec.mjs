import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyMove, getStandardFocusCard, initGame } from "civ-new-dawn-engine";
import { FOCUS_ROW_SLIDE_MS, FocusRowMotionGate } from "../src/lib/focus-row-motion.ts";

function fixture() {
	const state = initGame(2, {}, "focus-row-sliding");
	state.players[0].leader = "victoria";
	state.players[0].focusRow = ["economy", "growth", "industry", "culture", "military", "science"].map((focusType) => ({
		focusType,
		cardId: getStandardFocusCard(focusType, 1).id,
		tier: 1,
		tradeTokens: 0,
	}));
	return state;
}
function play(state) {
	return applyMove(state, { type: "playCulture", targets: [] }, 0);
}

describe("Focus Row motion gate", () => {
	it("animates the actual played card's reset and copies the original order before in-place updates", () => {
		const state = fixture();
		const gate = new FocusRowMotionGate(() => 100);
		assert.equal(gate.observe(state, 0, true), null);
		Object.assign(state, play(state));
		assert.deepEqual(gate.observe(state, 0, true), { played: "culture", startedAt: 100 });
		assert.deepEqual(
			state.players[0].focusRow.map((slot) => slot.focusType),
			["culture", "economy", "growth", "industry", "military", "science"]
		);
	});
	it("preserves the original lifetime across refreshes, opponent actions, and card upgrades", () => {
		let time = 100;
		const gate = new FocusRowMotionGate(() => time);
		const state = fixture();
		gate.observe(state, 0, true);
		const after = play(state);
		const motion = gate.observe(after, 0, true);
		time += 200;
		assert.equal(gate.observe(structuredClone(after), 0, true), motion);
		after.players[0].focusRow[0].tier = 2;
		after.players[0].focusRow[0].cardId = "culture_2";
		assert.equal(gate.observe(after, 0, true), motion);
		const rival = applyMove(after, { type: "playGrowth" }, 1);
		assert.equal(gate.observe(rival, 0, true), motion);
		time = 100 + FOCUS_ROW_SLIDE_MS;
		assert.equal(gate.observe(rival, 0, true), null);
	});
	for (const reset of ["rewind", "undo", "replacement", "seat", "disabled", "catchup"]) {
		it(`snaps rather than playing a fresh slide on ${reset}`, () => {
			const gate = new FocusRowMotionGate(() => 100);
			const state = fixture();
			gate.observe(state, 0, true);
			const after = play(state);
			assert.ok(gate.observe(after, 0, true));
			if (reset === "rewind") {
				assert.equal(gate.observe(state, 0, true), null);
			}
			if (reset === "seat") {
				assert.equal(gate.observe(after, 1, true), null);
			}
			if (reset === "disabled") {
				assert.equal(gate.observe(after, 0, false), null);
				assert.equal(gate.observe(after, 0, true), null);
			}
			if (reset === "undo") {
				after.players[0].focusRow = state.players[0].focusRow;
				after.log.push({ type: "undo", player: 0, round: 1, undoneIndex: 1, summary: "Undo" });
				assert.equal(gate.observe(after, 0, true), null);
			}
			if (reset === "replacement") {
				after.log[1] = { ...after.log[1], summary: "Different history" };
				assert.equal(gate.observe(after, 0, true), null);
			}
			if (reset === "catchup") {
				for (let i = 0; i < 25; i++) {
					after.log.push({ type: "event", round: 1, summary: `Event ${i}` });
				}
				assert.equal(gate.observe(after, 0, true), null);
			}
		});
	}
	it("does not animate arbitrary setup/seat reorderings or a different actor's move", () => {
		for (const reason of ["noMove", "wrongActor", "differentOrder"]) {
			const state = fixture();
			const gate = new FocusRowMotionGate();
			gate.observe(state, 0, true);
			const after = play(state);
			if (reason === "noMove") {
				after.log = state.log;
			}
			if (reason === "wrongActor") {
				after.log[1].player = 1;
			}
			if (reason === "differentOrder") {
				after.players[0].focusRow.reverse();
			}
			assert.equal(gate.observe(after, 0, true), null);
		}
	});
	it("never reads secret init information or mutates caller-owned data", () => {
		const state = fixture();
		Object.defineProperty(state.log[0], "seed", {
			get() {
				throw new Error("private setup");
			},
		});
		state.players[0].focusRow.forEach(Object.freeze);
		Object.freeze(state.players[0].focusRow);
		const gate = new FocusRowMotionGate();
		assert.equal(gate.observe(state, 0, true), null);
	});
});
