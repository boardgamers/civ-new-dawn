import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { InvalidMoveError } from "@boardgamers/protocol/engine";
import { getFocusSlot } from "./helpers.js";
import { getExpectedActor, getLegalMoves } from "./legal-moves.js";
import { applyMove } from "./rules.js";
import { canUndoSameTurn, MAX_SAME_TURN_UNDOS } from "./same-turn-undo.js";
import { initGame } from "./setup.js";
import type { GameState } from "./types.js";
import * as wrapper from "./wrapper.js";

/** Finds a real unmutated game state where seat `actor` has a legal Military attack + Military Trade Tokens. */
async function findRealCombatWithTokens(): Promise<{
	state: GameState;
	actor: number;
	attackMove: ReturnType<typeof getLegalMoves>[number];
}> {
	for (let s = 1; s <= 40; s += 1) {
		let state = initGame(3, {}, `real-combat-undo-${s}`);
		for (let step = 0; step < 30 && !state.ended; step += 1) {
			const actor = getExpectedActor(state);
			if (actor === undefined) {
				break;
			}
			if (!state.pending && getFocusSlot(state.players[actor]!, "military").tradeTokens >= 2) {
				const milMoves = getLegalMoves(state, actor).filter((m) => m.type === "playMilitary");
				for (const mv of milMoves) {
					const next = applyMove(state, mv, actor);
					if (next.pending?.kind === "combat" && next.pending.combat.stage === "attacker_boost") {
						return { state, actor, attackMove: mv };
					}
				}
			}
			state = await wrapper.moveAI(state, actor);
		}
	}
	throw new Error("Could not find a real combat state with >=2 Military Trade Tokens");
}

/** Finds a real unmutated game state where playing Science opens a Tech Upgrade prompt for the same actor. */
function findRealScienceToUpgrade(): { state: GameState; actor: number } {
	for (let s = 1; s <= 40; s += 1) {
		const state = initGame(2, {}, `real-sci-undo-${s}`);
		const after = applyMove(state, { type: "playScience" }, 0);
		if (after.pending?.kind === "techUpgrade" && getExpectedActor(after) === 0) {
			return { state, actor: 0 };
		}
	}
	throw new Error("Could not find a real Science -> Tech Upgrade initial state");
}

describe("Same-turn undo for non-final deterministic actions", () => {
	it("allows undoing +1 Combat boosts, blocks undoing combat start or Reroll Die, and replays identically", async () => {
		const { state, actor, attackMove } = await findRealCombatWithTokens();
		const tokensStart = getFocusSlot(state.players[actor]!, "military").tradeTokens;

		// Starting combat rolls dice -> NOT undoable
		const battle = applyMove(state, attackMove, actor);
		assert.equal(battle.pending?.kind, "combat");
		assert.equal(canUndoSameTurn(battle, actor), false);
		assert.throws(() => applyMove(battle, { type: "undo" }, actor), InvalidMoveError);

		// Add +1 Combat twice -> both undoable!
		const boost1 = applyMove(battle, { type: "combatBoost", mode: "addStrength" }, actor);
		assert.equal(canUndoSameTurn(boost1, actor), true);
		assert.equal(getFocusSlot(boost1.players[actor]!, "military").tradeTokens, tokensStart - 1);
		assert.equal(boost1.pending?.kind === "combat" ? boost1.pending.combat.attackerTokensSpent : -1, 1);

		const boost2 = applyMove(boost1, { type: "combatBoost", mode: "addStrength" }, actor);
		assert.equal(canUndoSameTurn(boost2, actor), true);
		assert.equal(getFocusSlot(boost2.players[actor]!, "military").tradeTokens, tokensStart - 2);
		assert.equal(boost2.pending?.kind === "combat" ? boost2.pending.combat.attackerTokensSpent : -1, 2);

		// Undo back twice -> restores exact tokens & attackerTokensSpent, then cannot undo past dice roll
		const undone1 = applyMove(boost2, { type: "undo" }, actor);
		assert.equal(getFocusSlot(undone1.players[actor]!, "military").tradeTokens, tokensStart - 1);
		assert.equal(undone1.pending?.kind === "combat" ? undone1.pending.combat.attackerTokensSpent : -1, 1);
		assert.equal(canUndoSameTurn(undone1, actor), true);

		const undone2 = applyMove(undone1, { type: "undo" }, actor);
		assert.equal(getFocusSlot(undone2.players[actor]!, "military").tradeTokens, tokensStart);
		assert.equal(undone2.pending?.kind === "combat" ? undone2.pending.combat.attackerTokensSpent : -1, 0);
		assert.equal(canUndoSameTurn(undone2, actor), false);

		// Spend +1 Combat, then Reroll Die -> reroll advances RNG, so neither reroll nor earlier +1 can be undone!
		const boost3 = applyMove(undone2, { type: "combatBoost", mode: "addStrength" }, actor);
		assert.equal(canUndoSameTurn(boost3, actor), true);
		const rerolled = applyMove(boost3, { type: "combatBoost", mode: "reroll" }, actor);
		assert.equal(canUndoSameTurn(rerolled, actor), false);
		assert.throws(() => applyMove(rerolled, { type: "undo" }, actor), InvalidMoveError);

		const finished = applyMove(rerolled, { type: "combatBoost", mode: "confirm" }, actor);
		assert.deepEqual(wrapper.replay(finished), finished);

		// Stripped replay also matches bit-for-bit at every prefix across undo entries!
		const stripped = wrapper.stripSecret(finished, actor);
		for (let to = 1; to <= finished.log.length; to += 1) {
			const fullPrefix = wrapper.stripSecret(wrapper.replay(finished, { to }), actor);
			const strippedPrefix = wrapper.replay(stripped, { to });
			assert.deepEqual(strippedPrefix.players, fullPrefix.players, `players mismatch at to=${to}`);
			assert.deepEqual(strippedPrefix.pending, fullPrefix.pending, `pending mismatch at to=${to}`);
			assert.deepEqual(strippedPrefix.map, fullPrefix.map, `map mismatch at to=${to}`);
		}
	});

	it("allows undoing Science -> Tech Upgrade back to main turn", () => {
		const { state, actor } = findRealScienceToUpgrade();
		assert.equal(canUndoSameTurn(state, actor), false);

		const afterSci = applyMove(state, { type: "playScience" }, actor);
		assert.equal(afterSci.pending?.kind, "techUpgrade");
		assert.equal(canUndoSameTurn(afterSci, actor), true);

		const undoneSci = applyMove(afterSci, { type: "undo" }, actor);
		assert.equal(undoneSci.pending, null);
		assert.equal(undoneSci.players[actor]!.techDial, 0);
		assert.equal(canUndoSameTurn(undoneSci, actor), false);
		assert.deepEqual(wrapper.replay(undoneSci), undoneSci);
	});

	it("enforces the per-turn undo cap so saved history stays strictly bounded", () => {
		const { state, actor } = findRealScienceToUpgrade();
		let cur = state;
		for (let i = 0; i < MAX_SAME_TURN_UNDOS; i += 1) {
			cur = applyMove(cur, { type: "playScience" }, actor);
			assert.equal(canUndoSameTurn(cur, actor), true, `Expected undo #${i + 1} allowed`);
			cur = applyMove(cur, { type: "undo" }, actor);
		}
		cur = applyMove(cur, { type: "playScience" }, actor);
		assert.equal(canUndoSameTurn(cur, actor), false, "Expected undo cap to stop further undos this turn");
		assert.throws(() => applyMove(cur, { type: "undo" }, actor), InvalidMoveError);
	});
});
