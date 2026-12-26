import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { InvalidMoveError } from "@boardgamers/protocol/engine";
import { getLegalMoves } from "./legal-moves.js";
import type { GameState } from "./types.js";
import * as wrapper from "./wrapper.js";

function assertCancelled(state: GameState, droppedSeat: number): void {
	assert.equal(state.cancelled, true);
	assert.equal(wrapper.cancelled(state), true);
	assert.equal(wrapper.ended(state), true);
	assert.deepEqual(state.winners, []);
	assert.equal(wrapper.currentPlayer(state), undefined);
	assert.equal(state.pending, null);
	assert.deepEqual(state.pendingEventIcons, []);
	assert.equal(state.players[droppedSeat]!.dropped, true);
	assert.deepEqual(wrapper.achievements(state), []);
	assert.equal(wrapper.canLaunchAnalysisMode(state), false);
	assert.throws(() => wrapper.createAnalysis(state, { to: state.log.length, sourceEnded: true }), /cancelled games/);
	for (const player of state.players) {
		assert.deepEqual(getLegalMoves(state, player.seat), []);
	}
	assert.equal(wrapper.logSlice(state, { player: 0 }).availableMoves, undefined);
}

async function advanceToRoundTwo(state: GameState): Promise<GameState> {
	let current = state;
	for (let steps = 0; current.round === 1 && !wrapper.ended(current) && steps < 200; steps += 1) {
		const actor = wrapper.currentPlayer(current);
		assert.equal(typeof actor, "number");
		current = await wrapper.moveAI(current, actor as number);
	}
	assert.equal(current.round, 2);
	assert.equal(wrapper.ended(current), false);
	return current;
}

describe("early-drop cancellation", () => {
	for (const playerCount of [2, 3, 4, 5]) {
		it(`cancels a ${playerCount}-player game on any Round 1 drop and replays it exactly`, async () => {
			const initial = await wrapper.init(playerCount, [], {}, `early-drop-${playerCount}`);
			const droppedSeat = playerCount - 1;
			const cancelled = await wrapper.dropPlayer(initial, droppedSeat);

			assertCancelled(cancelled, droppedSeat);
			assert.equal(initial.players[droppedSeat]!.dropped, false, "drop must not mutate its input");
			assert.equal(cancelled.log.at(-2)?.type, "drop");
			assert.equal(cancelled.log.at(-1)?.type, "gameEnd");
			assert.deepEqual(wrapper.replay(cancelled), cancelled);

			const repeated = await wrapper.dropPlayer(cancelled, 0);
			assert.deepEqual(repeated, cancelled, "drops after cancellation must be idempotent");
			assert.deepEqual(await wrapper.dropPlayer(cancelled, droppedSeat), cancelled);
			await assert.rejects(wrapper.move(cancelled, { type: "playScience" }, 0), InvalidMoveError);
		});
	}

	it("cancels during leader-draft setup without resolving the dropped player's prompt", async () => {
		const initial = await wrapper.init(4, [], { leaderDraft: true }, "early-drop-draft");
		assert.equal(initial.pending?.kind, "leaderDraft");
		const cancelled = await wrapper.dropPlayer(initial, 2);

		assertCancelled(cancelled, 2);
		assert.equal(cancelled.log.filter((entry) => entry.type === "move").length, 0);
		assert.deepEqual(wrapper.replay(cancelled), cancelled);
	});

	it("preserves cancellation and log length at replay prefixes around the drop", async () => {
		const initial = await wrapper.init(3, [], {}, "early-drop-prefix");
		const cancelled = await wrapper.dropPlayer(initial, 1);
		const dropIndex = cancelled.log.findIndex((entry) => entry.type === "drop");

		const beforeDrop = wrapper.replay(cancelled, { to: dropIndex });
		assert.equal(beforeDrop.log.length, dropIndex);
		assert.equal(wrapper.cancelled(beforeDrop), false);
		assert.equal(wrapper.ended(beforeDrop), false);

		const afterDrop = wrapper.replay(cancelled, { to: dropIndex + 1 });
		assert.equal(afterDrop.log.length, dropIndex + 1);
		assertCancelled(afterDrop, 1);
		assert.deepEqual(wrapper.replay(cancelled), cancelled);
	});
});

describe("later drops", () => {
	it("continues with surviving players after a Round 2+ drop and replays the drop", async () => {
		const initial = await wrapper.init(4, [], {}, "later-drop-continue");
		const roundTwo = await advanceToRoundTwo(initial);
		const dropped = await wrapper.dropPlayer(roundTwo, 2);

		assert.equal(dropped.players[2]!.dropped, true);
		assert.equal(dropped.cancelled, false);
		assert.equal(wrapper.cancelled(dropped), false);
		assert.equal(wrapper.ended(dropped), false);
		assert.deepEqual(dropped.winners, []);
		assert.notEqual(wrapper.currentPlayer(dropped), 2);
		assert.notEqual(wrapper.currentPlayer(dropped), undefined);
		assert.equal(wrapper.canLaunchAnalysisMode(dropped), false);
		assert.deepEqual(wrapper.achievements(dropped), []);
		assert.deepEqual(wrapper.createAnalysis(dropped, { to: dropped.log.length, sourceEnded: false }), dropped);
		assert.deepEqual(wrapper.replay(dropped), dropped);
	});

	it("replays a later active-player drop that finishes the round without duplicating its events", async () => {
		const initial = await wrapper.init(3, [], {}, "later-drop-round-end");
		let roundTwo = await advanceToRoundTwo(initial);
		while (roundTwo.turnIndex < 2 && !wrapper.ended(roundTwo)) {
			const actor = wrapper.currentPlayer(roundTwo);
			assert.equal(typeof actor, "number");
			roundTwo = await wrapper.moveAI(roundTwo, actor as number);
		}
		const actor = wrapper.currentPlayer(roundTwo);
		assert.equal(typeof actor, "number");
		assert.equal(roundTwo.turnIndex, 2, "fixture must drop the final active player of Round 2");

		const dropped = await wrapper.dropPlayer(roundTwo, actor as number);
		assert.equal(dropped.round, 3);
		assert.equal(wrapper.ended(dropped), false);
		assert.ok(dropped.log.length > roundTwo.log.length + 1, "drop should append its automatic round transition");
		assert.deepEqual(wrapper.replay(dropped), dropped);
		assert.equal(wrapper.replay(dropped, { to: dropped.log.length - 1 }).log.length, dropped.log.length - 1);
	});

	it("keeps the existing forfeit win when a later drop leaves one survivor", async () => {
		const initial = await wrapper.init(3, [], {}, "later-drop-forfeit");
		const roundTwo = await advanceToRoundTwo(initial);
		const firstDrop = await wrapper.dropPlayer(roundTwo, 2);
		assert.equal(wrapper.ended(firstDrop), false);

		const forfeited = await wrapper.dropPlayer(firstDrop, 1);
		assert.equal(forfeited.cancelled, false);
		assert.equal(wrapper.cancelled(forfeited), false);
		assert.equal(wrapper.ended(forfeited), true);
		assert.deepEqual(forfeited.winners, [0]);
		assert.equal(wrapper.currentPlayer(forfeited), undefined);
		assert.equal(forfeited.log.at(-1)?.type, "gameEnd");
		assert.equal(wrapper.canLaunchAnalysisMode(forfeited), true);
		assert.deepEqual(wrapper.createAnalysis(forfeited, { to: forfeited.log.length, sourceEnded: true }), forfeited);
		assert.deepEqual(wrapper.replay(forfeited), forfeited);
		assert.deepEqual(await wrapper.dropPlayer(forfeited, 0), forfeited);
	});
});
