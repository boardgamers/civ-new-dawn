import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { InvalidMoveError, inspectEngine } from "@boardgamers/protocol/engine";
import { countPlayerCities, countPlayerControlTokens, getPlayerUnits, MAX_TRADE_TOKENS_PER_CARD } from "./helpers.js";
import { ALL_FOCUS_TYPES, ALL_RESOURCES, ALL_WONDER_CATEGORIES, type GameState } from "./types.js";
import * as wrapper from "./wrapper.js";

function assertInvariants(state: GameState): void {
	for (const resource of ALL_RESOURCES) {
		const inSupply = state.resourceSupply[resource];
		const onMap = Object.values(state.map).filter((sp) => sp.resource === resource).length;
		const inInventories = state.players.reduce((sum, p) => sum + p.resources.filter((r) => r === resource).length, 0);
		assert.ok(Number.isInteger(inSupply) && inSupply >= 0, `Invalid ${resource} supply: ${inSupply}`);
		assert.equal(inSupply + onMap + inInventories, 10, `${resource} tokens must be conserved`);
	}
	for (const sp of Object.values(state.map)) {
		assert.ok(!sp.resource || (!sp.control && !sp.district && !sp.city), `Uncollected owned resource at ${sp.key}`);
	}
	for (const p of state.players) {
		assert.equal(p.focusRow.length, 6, "Focus Row must always have 6 cards");
		const focusTypes = new Set(p.focusRow.map((s) => s.focusType));
		assert.equal(focusTypes.size, 6, "Focus Row must have 6 distinct focus types");
		for (const slot of p.focusRow) {
			assert.ok(
				slot.tradeTokens >= 0 && slot.tradeTokens <= MAX_TRADE_TOKENS_PER_CARD,
				`Trade tokens out of bounds: ${slot.tradeTokens}`
			);
		}
		assert.ok(p.techDial >= 0 && p.techDial <= 24, `Tech dial out of bounds: ${p.techDial}`);
		assert.ok(countPlayerControlTokens(state, p.seat) <= p.maxControlTokens, "Control token pool exceeded");
		assert.ok(countPlayerCities(state, p.seat) <= p.maxCities, "City pool exceeded");
		assert.ok(getPlayerUnits(state, p.seat, "caravan").length <= p.maxCaravans, "Caravan pool exceeded");
		assert.ok(getPlayerUnits(state, p.seat, "army").length <= p.maxArmies, "Army pool exceeded");
	}
	// JSON-serializable check
	const roundTripped = JSON.parse(JSON.stringify(state)) as GameState;
	assert.equal(roundTripped.round, state.round);
}

describe("BGS Protocol Wrapper & Full 2–5p AI Simulations", () => {
	it("satisfies @boardgamers/protocol/engine contract, stripSecret, replay, and immutability on invalid moves", async () => {
		const report = inspectEngine(wrapper.engine);
		assert.equal(report.compatible, true);
		assert.equal(report.required.missing.length, 0);

		let state = await wrapper.init(3, [], {}, "protocol-seed-1");
		state = wrapper.setPlayerMetaData(state, 0, { name: "Alice" });
		state = wrapper.setPlayerMetaData(state, 1, { name: "Bob" });
		state = wrapper.setPlayerMetaData(state, 2, { name: "Carol" });

		assert.equal(wrapper.round(state), 1);
		assert.equal(wrapper.ended(state), false);
		assert.equal(wrapper.cancelled(state), false);
		assert.equal(wrapper.factions(state).length, 3);
		assert.equal(wrapper.currentPlayer(state), 0);

		// Invalid move throws InvalidMoveError and does NOT mutate original state
		const snapshotBefore = JSON.stringify(state);
		await assert.rejects(
			async () => {
				await wrapper.move(state, { type: "playScience" }, 1); // wrong player
			},
			(err: unknown) => err instanceof InvalidMoveError
		);
		assert.equal(JSON.stringify(state), snapshotBefore);

		// Play several AI turns
		for (let i = 0; i < 12 && !wrapper.ended(state); i += 1) {
			const actor = wrapper.currentPlayer(state);
			assert.equal(typeof actor, "number");
			state = await wrapper.moveAI(state, actor as number);
			assertInvariants(state);
		}

		// stripSecret hides seed, rngCounter, and facedown stacks
		const stripped = wrapper.stripSecret(state, 0);
		assert.equal(stripped.seed, "");
		assert.equal(stripped.rngCounter, 0);
		assert.equal(stripped.log[0]?.type === "init" ? stripped.log[0].seed : "bad", "");
		assert.ok(stripped.unexploredTileStack.every((x) => x === "hidden"));
		assert.ok(stripped.victoryDeck.every((x) => x === "hidden"));
		for (const cat of ALL_WONDER_CATEGORIES) {
			assert.ok(stripped.wonderDecks[cat].every((x) => x === "hidden"));
		}

		// logSlice & logLength
		assert.equal(wrapper.logLength(state), state.log.length);
		const slice = wrapper.logSlice(state, { player: wrapper.currentPlayer(state) as number, start: 0 });
		assert.equal(slice.log.length, state.log.length);
		assert.ok(Array.isArray(slice.availableMoves));

		// Deterministic replay produces exact identical state!
		const replayed = wrapper.replay(state);
		assert.deepEqual(replayed, state);

		// Stripped-state replay works cleanly at every log prefix without leaking secrets!
		assert.ok(stripped.replayBase);
		assert.equal(stripped.replayBase.seed, "");
		assert.equal(stripped.replayBase.rngCounter, 0);
		assert.ok(stripped.replayBase.unexploredTileStack.every((x) => x === "hidden"));
		for (let to = 1; to <= state.log.length; to += 1) {
			const fullPrefix = wrapper.stripSecret(wrapper.replay(state, { to }), 0);
			const strippedPrefix = wrapper.replay(stripped, { to });
			assert.deepEqual(strippedPrefix.map, fullPrefix.map, `map mismatch at to=${to}`);
			assert.deepEqual(strippedPrefix.players, fullPrefix.players, `players mismatch at to=${to}`);
			assert.deepEqual(strippedPrefix.units, fullPrefix.units, `units mismatch at to=${to}`);
			assert.deepEqual(strippedPrefix.barbarians, fullPrefix.barbarians, `barbarians mismatch at to=${to}`);
			assert.deepEqual(strippedPrefix.wonderMarket, fullPrefix.wonderMarket, `wonderMarket mismatch at to=${to}`);
			assert.deepEqual(strippedPrefix.victoryCards, fullPrefix.victoryCards, `victoryCards mismatch at to=${to}`);
			assert.equal(strippedPrefix.round, fullPrefix.round, `round mismatch at to=${to}`);
			assert.equal(strippedPrefix.eventDial, fullPrefix.eventDial, `eventDial mismatch at to=${to}`);
			assert.deepEqual(strippedPrefix.pending, fullPrefix.pending, `pending mismatch at to=${to}`);
			assert.equal(
				strippedPrefix.unexploredTileStack.length,
				fullPrefix.unexploredTileStack.length,
				`unexplored length mismatch at to=${to}`
			);
		}

		// Partial replay works cleanly
		const partial = wrapper.replay(state, { to: 3 });
		assert.ok(partial.log.length <= state.log.length);

		// scores, rankings, messages, dropPlayer
		assert.equal(wrapper.scores(state).length, 3);
		assert.equal(wrapper.rankings(state).length, 3);
		const drained = wrapper.messages(state);
		assert.equal(drained.data.messages.length, 0);

		const afterDrop = await wrapper.dropPlayer(state, 2);
		assert.equal(afterDrop.players[2]!.dropped, true);
		assert.equal(wrapper.toSave(afterDrop), afterDrop);
		assert.equal(ALL_FOCUS_TYPES.length, 6);
	});

	for (const playerCount of [2, 3, 4, 5]) {
		it(`runs a complete deterministic ${playerCount}-player AI-vs-AI game with zero invariant violations`, async () => {
			let state = await wrapper.init(playerCount, [], { maxRounds: 20 }, `sim-${playerCount}p-seed`);
			let steps = 0;
			const maxSteps = 800;

			while (!wrapper.ended(state) && steps < maxSteps) {
				const actor = wrapper.currentPlayer(state);
				assert.equal(typeof actor, "number", `Expected active seat at step ${steps}`);
				state = await wrapper.moveAI(state, actor as number);
				assertInvariants(state);
				steps += 1;
			}

			assert.equal(wrapper.ended(state), true, `${playerCount}p game should finish cleanly`);
			assert.ok(state.winners.length >= 1, `${playerCount}p game should have at least 1 winner`);
			assert.ok(steps > playerCount * 2, "Game should progress across multiple rounds");

			const finalRanks = wrapper.rankings(state);
			assert.equal(finalRanks.length, playerCount);
			assert.ok(finalRanks.includes(1));

			// Replay full game from log and confirm byte-for-byte state equivalence!
			const replayed = wrapper.replay(state);
			assert.deepEqual(replayed, state);
		});
	}
});
