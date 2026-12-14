import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chooseAIMove } from "./ai.js";
import { getPlayerCapital } from "./helpers.js";
import { hexKey, hexNeighbors } from "./hex.js";
import { getExpectedActor, getLegalMoves } from "./legal-moves.js";
import { applyMove, dropPlayerCore } from "./rules.js";
import { initGame } from "./setup.js";
import type { GameState, Move } from "./types.js";
import { canUndoMove, moveAI, replay, stripSecret } from "./wrapper.js";

function clone(state: GameState): GameState {
	return structuredClone(state);
}

function play(state: GameState, move: Move): GameState {
	const actor = getExpectedActor(state);
	assert.notEqual(actor, undefined);
	assert.ok(getLegalMoves(state, actor!).length > 0);
	return applyMove(state, move, actor!);
}

function first(state: GameState, type: Move["type"]): Move {
	const actor = getExpectedActor(state);
	const move = getLegalMoves(state, actor!).find((candidate) => candidate.type === type);
	assert.ok(move, `expected legal ${type} for player ${actor}, pending ${state.pending?.kind ?? "none"}`);
	return move;
}

function progress(state: GameState): GameState {
	const actor = getExpectedActor(state);
	const legal = getLegalMoves(state, actor!);
	const chosen = state.pending
		? (legal.find((move) => move.type === "adoptGovernment" && move.slotIndex === 0) ?? legal[0]!)
		: legal.find((move) => move.type === "playScience")!;
	return play(state, chosen);
}

function until(state: GameState, predicate: (state: GameState) => boolean, max = 100): GameState {
	for (let i = 0; i < max && !predicate(state) && !state.ended; i++) {
		state = progress(state);
	}
	assert.ok(
		predicate(state),
		`condition not reached in ${max} moves (round ${state.round}, pending ${state.pending?.kind ?? "none"})`
	);
	return state;
}

function assertExactHandoff(before: GameState, after: GameState, actor: number): void {
	assert.deepEqual(replay(after, { to: before.log.length }), before, "before must be an actual replay boundary");
	assert.deepEqual(replay(after), after, "all generated log entries must replay exactly");
	assert.notEqual(getExpectedActor(after), actor, "an undo window requires a handoff");
	assert.equal(canUndoMove(before, after, actor), true);
}

describe("engine multiplayer undo: exact deterministic handoffs", () => {
	it("accepts real Culture, Growth, Science, Economy and Military resolutions, not just no-op snapshots", () => {
		for (const type of ["playCulture", "playGrowth", "playScience", "playEconomy", "playMilitary"] as const) {
			// Representative generated moves may explore or fight. Search reproducible initial maps
			// for a genuinely safe resolution, rather than altering the map or the log.
			let found = false;
			for (let n = 0; n < 36 && !found; n++) {
				const before = initGame(2, {}, `undo-${type}-${n}`);
				const candidates = getLegalMoves(before, 0).filter((move) => move.type === type);
				if (type === "playMilitary") {
					// Deploying an army without crossing an unknown edge or attacking is a real
					// safe Military turn; the generated sample path often attacks a fort.
					candidates.push({
						type: "playMilitary",
						armyActions: [{ deployAt: getPlayerCapital(before, 0)!.coord, path: [] }],
					});
				}
				if (type === "playEconomy") {
					// Snapshot before appending shorter paths to this candidate list.
					for (const move of candidates.slice()) {
						if (move.type === "playEconomy" && move.caravanActions[0]?.path.length) {
							candidates.push({
								...move,
								caravanActions: [{ ...move.caravanActions[0], path: move.caravanActions[0].path.slice(0, 1) }],
							});
						}
					}
				}
				for (const candidate of candidates) {
					const after = applyMove(before, candidate, 0);
					if (
						getExpectedActor(after) === 0 ||
						before.rngCounter !== after.rngCounter ||
						before.unexploredTileStack.length !== after.unexploredTileStack.length ||
						!canUndoMove(before, after, 0)
					) {
						continue;
					}
					assertExactHandoff(before, after, 0);
					assert.equal(after.log.at(-1)?.type, "move");
					found = true;
					break;
				}
			}
			assert.ok(found, `no safe reachable ${type} handoff found`);
		}
	});

	it("accepts a complete science tech-upgrade prompt chain only when the last choice hands off", () => {
		const start = initGame(2, {}, "undo-tech-chain");
		const before = until(
			start,
			(s) =>
				s.pending === null &&
				s.activePlayer === 0 &&
				applyMove(s, first(s, "playScience"), 0).pending?.kind === "techUpgrade"
		);
		const science = play(before, first(before, "playScience"));
		assert.equal(science.pending?.kind, "techUpgrade");
		assert.equal(canUndoMove(before, science, 0), false, "same actor still choosing an upgrade");
		let after = science;
		while (after.pending?.kind === "techUpgrade") {
			after = play(after, first(after, "upgradeFocusCard"));
		}
		assert.ok(after.log.slice(before.log.length).filter((entry) => entry.type === "move").length >= 2);
		assertExactHandoff(before, after, 0);
	});

	it("accepts a real government adoption from the event dial when it passes to the next seat", () => {
		const before = until(
			initGame(2, {}, "undo-government"),
			(s) => s.pending?.kind === "governmentAdoption" && s.pending.queue[0] === 0
		);
		const after = play(before, { type: "adoptGovernment", slotIndex: 0 });
		assert.equal(after.players[0]!.government !== null, true);
		assertExactHandoff(before, after, 0);
	});

	it("accepts a roundEnd generated by the last government choice; rejects real wonder market cycling", () => {
		const roundTwo = until(
			initGame(2, {}, "undo-round-end"),
			(s) => s.round === 2 && s.pending === null && s.activePlayer === 1
		);
		const revealed = play(roundTwo, { type: "playEconomy", caravanActions: [] });
		assert.ok(revealed.log.slice(roundTwo.log.length).some((entry) => entry.type === "event"));
		assert.ok(revealed.log.slice(roundTwo.log.length).some((entry) => entry.type === "roundEnd"));
		assert.notDeepEqual(revealed.wonderMarket, roundTwo.wonderMarket);
		assert.equal(canUndoMove(roundTwo, revealed, 1), false, "wonder discounts disclose a changing market");

		const before = until(
			revealed,
			(s) => s.pending?.kind === "governmentAdoption" && s.pending.queue.length === 1 && s.pending.queue[0] === 1
		);
		const after = play(before, { type: "adoptGovernment", slotIndex: 0 });
		assert.ok(after.log.slice(before.log.length).some((entry) => entry.type === "roundEnd"));
		assertExactHandoff(before, after, 1);
	});

	it("rejects an actually cycled Wonder deck at a later round end", () => {
		let before = initGame(2, {}, "undo-wonder-cycle");
		let cycled: GameState | undefined;
		for (let i = 0; i < 80 && !cycled && !before.ended; i++) {
			const actor = getExpectedActor(before)!;
			const next = play(
				before,
				before.pending ? getLegalMoves(before, actor)[0]! : { type: "playEconomy", caravanActions: [] }
			);
			if (
				Object.keys(before.wonderMarket).some((key) => {
					const category = key as keyof GameState["wonderMarket"];
					return before.wonderMarket[category].wonderId !== next.wonderMarket[category].wonderId;
				})
			) {
				cycled = next;
			} else {
				before = next;
			}
		}
		assert.ok(cycled, "a face-up Wonder should cycle after successive discounts");
		assert.equal(before.rngCounter, cycled.rngCounter, "cycling draws from a pre-shuffled deck without rolling");
		assert.notDeepEqual(before.wonderDecks, cycled.wonderDecks);
		assert.equal(canUndoMove(before, cycled, getExpectedActor(before)!), false);
	});

	it("does not undo a reachable round-end barbarian die, even when the actor changes", () => {
		const before = initGame(2, {}, "undo-barbarian-die");
		const middle = play(before, { type: "playEconomy", caravanActions: [] });
		const after = play(middle, { type: "playEconomy", caravanActions: [] });
		assert.ok(after.rngCounter > middle.rngCounter);
		assert.ok(
			after.log
				.slice(middle.log.length)
				.some((entry) => entry.type === "event" && entry.summary.includes("Barbarians moved"))
		);
		assert.equal(canUndoMove(middle, after, 1), false);
	});
});

describe("engine multiplayer undo: reject leaks, opponent actions and forged history", () => {
	it("rejects a reachable Wonder build and its face-down market refill", () => {
		let before = initGame(2, {}, "undo-wonder-build-0");
		for (let step = 0; step < 100; step++) {
			const actor = getExpectedActor(before)!;
			const build = getLegalMoves(before, actor).find(
				(move) => move.type === "playIndustry" && move.buildWonderCategory
			);
			if (build) {
				const after = applyMove(before, build, actor);
				assert.notDeepEqual(before.wonderDecks, after.wonderDecks);
				assert.notDeepEqual(before.wonderMarket, after.wonderMarket);
				assert.deepEqual(replay(after, { to: before.log.length }), before);
				assert.equal(canUndoMove(before, after, actor), false);
				return;
			}
			before = applyMove(before, chooseAIMove(before, actor), actor);
		}
		assert.fail("Expected a reachable Wonder build");
	});

	it("rejects a reachable reroll plus combat confirmation all the way through handoff", () => {
		let before = initGame(2, {}, "undo-reroll-0");
		for (let step = 0; step < 100; step++) {
			const actor = getExpectedActor(before)!;
			const reroll = getLegalMoves(before, actor).find((move) => move.type === "combatBoost" && move.mode === "reroll");
			if (reroll) {
				let after = applyMove(before, reroll, actor);
				while (getExpectedActor(after) === actor && after.pending?.kind === "combat") {
					after = applyMove(after, { type: "combatBoost", mode: "confirm" }, actor);
				}
				assert.notEqual(getExpectedActor(after), actor);
				assert.ok(after.rngCounter > before.rngCounter);
				assert.deepEqual(replay(after, { to: before.log.length }), before);
				assert.equal(canUndoMove(before, after, actor), false);
				return;
			}
			before = applyMove(before, chooseAIMove(before, actor), actor);
		}
		assert.fail("Expected a reachable reroll");
	});

	it("marks real AI moves automatic and preserves their provenance in replay", async () => {
		const before = initGame(3, {}, "undo-ai-provenance");
		const after = await moveAI(before, 0);
		assert.ok(after.log.slice(before.log.length).some((entry) => entry.type === "move" && entry.automatic));
		assert.equal(canUndoMove(before, after, 0), false);
		assert.deepEqual(replay(after), after);
		// An older AI turn must not prevent a later human's deterministic handoff.
		if (getExpectedActor(after) === 1 && after.pending === null) {
			assertExactHandoff(after, applyMove(after, { type: "playGrowth" }, 1), 1);
		}
	});
	it("rejects combat rolls, rerolls and exploration draws/placement (including reachable prompts)", () => {
		let exploration: { before: GameState; after: GameState } | undefined;
		let rolledCombat: { before: GameState; after: GameState } | undefined;
		for (let n = 0; n < 60 && (!rolledCombat || !exploration); n++) {
			const state = initGame(2, {}, `undo-danger-${n}`);
			for (const type of ["playMilitary", "playEconomy"] as const) {
				const move = getLegalMoves(state, 0).find((candidate) => candidate.type === type);
				if (!move) {
					continue;
				}
				const after = play(state, move);
				if (after.rngCounter > state.rngCounter && !rolledCombat) {
					rolledCombat = { before: state, after };
				}
				if (after.pending?.kind === "exploreTile" && !exploration) {
					exploration = { before: state, after };
				}
			}
		}
		assert.ok(rolledCombat, "expected a reachable automatically resolved combat roll");
		assert.ok(exploration, "expected a reachable tile draw");
		assert.equal(canUndoMove(rolledCombat.before, rolledCombat.after, 0), false);
		assert.equal(canUndoMove(exploration.before, exploration.after, 0), false);
		const placement = first(exploration.after, "placeExploredTile");
		const placed = play(exploration.after, placement);
		assert.notDeepEqual(placed.placedTiles, exploration.after.placedTiles);
		assert.equal(canUndoMove(exploration.after, placed, 0), false);

		// Targeted fixture: supply Military tokens and put an army next to a neutral
		// fort to force the interactive reroll branch. This before-state is intentionally
		// not a replay boundary; the roll and prompt must still fail closed.
		const combatBefore = initGame(2, {}, "undo-reroll-fixture");
		const fort = Object.values(combatBefore.map).find((sp) => sp.fort?.owner === null)!;
		const neighbor = hexNeighbors(fort.coord)
			.map((coord) => combatBefore.map[hexKey(coord)])
			.find((sp) => sp && sp.terrain !== "water" && !sp.city && !sp.cityState)!;
		fort.terrain = "grassland";
		combatBefore.units.push({ id: "army_reroll", owner: 0, kind: "army", pos: neighbor.coord });
		combatBefore.players[0]!.focusRow.find((slot) => slot.focusType === "military")!.tradeTokens = 2;
		const combatPrompt = play(combatBefore, {
			type: "playMilitary",
			armyActions: [{ armyId: "army_reroll", path: [fort.coord] }],
		});
		assert.equal(combatPrompt.pending?.kind, "combat");
		assert.ok(combatPrompt.rngCounter > combatBefore.rngCounter);
		assert.equal(canUndoMove(combatBefore, combatPrompt, 0), false);
		const rerolled = play(combatPrompt, { type: "combatBoost", mode: "reroll" });
		assert.ok(rerolled.rngCounter > combatPrompt.rngCounter);
		assert.equal(canUndoMove(combatPrompt, rerolled, 0), false);
	});

	it("accepts JSON saved snapshots even when object keys are inserted in a different order", () => {
		const raw = initGame(2, {}, "undo-json-save");
		const state = play(raw, first(raw, "playCulture"));
		const reorder = (value: unknown): unknown => {
			if (Array.isArray(value)) {
				return value.map(reorder);
			}
			if (value !== null && typeof value === "object") {
				return Object.fromEntries(
					Object.entries(value)
						.reverse()
						.map(([key, val]) => [key, reorder(val)])
				);
			}
			return value;
		};
		const savedBefore = reorder(JSON.parse(JSON.stringify(raw))) as GameState;
		const savedAfter = reorder(JSON.parse(JSON.stringify(state))) as GameState;
		assert.equal(canUndoMove(savedBefore, savedAfter, 0), true);
	});

	it("rejects changed hidden surfaces, even when public turn and move log still look safe", () => {
		const before = initGame(2, {}, "undo-hidden");
		const safe = play(before, first(before, "playCulture"));
		assertExactHandoff(before, safe, 0);
		const changes: [string, (state: GameState) => void][] = [
			[
				"rng counter",
				(s) => {
					s.rngCounter++;
				},
			],
			[
				"tile stack order",
				(s) => {
					s.unexploredTileStack.reverse();
				},
			],
			[
				"placed tile geometry",
				(s) => {
					s.placedTiles[0]!.rotation = (s.placedTiles[0]!.rotation + 1) % 6;
				},
			],
			[
				"wonder deck",
				(s) => {
					s.wonderDecks.cultural.reverse();
				},
			],
			[
				"wonder market refill",
				(s) => {
					s.wonderMarket.cultural.wonderId = s.wonderDecks.cultural.pop()!;
				},
			],
			[
				"wonder market discount",
				(s) => {
					s.wonderMarket.scientific.discount++;
				},
			],
			[
				"victory deck",
				(s) => {
					s.victoryDeck.reverse();
				},
			],
			[
				"explore prompt",
				(s) => {
					s.pending = {
						kind: "exploreTile",
						player: 1,
						unitId: "forged",
						unitKind: "army",
						edgeCoord: { q: 0, r: 0 },
						drawnTileId: "hidden",
						remainingMoves: 0,
						focusSlotValue: 1,
						cardId: "military_1",
					};
				},
			],
		];
		for (const [label, change] of changes) {
			const altered = clone(safe);
			change(altered);
			assert.equal(canUndoMove(before, altered, 0), false, label);
		}
	});

	it("rejects a real opponent turn, automatic AI moves and another player's rollback request", () => {
		const before = initGame(2, {}, "undo-opponent");
		const middle = play(before, first(before, "playCulture"));
		const after = play(middle, first(middle, "playScience"));
		assert.equal(canUndoMove(before, after, 0), false, "opponent has acted after the requested boundary");
		assert.equal(canUndoMove(before, middle, 1), false, "not the requesting seat's turn");
		const aiMove = chooseAIMove(before, 0);
		const aiAfter = play(before, aiMove);
		const automatic = clone(aiAfter);
		for (const entry of automatic.log.slice(before.log.length)) {
			if (entry.type === "move") {
				entry.automatic = true;
			}
		}
		assert.equal(canUndoMove(before, automatic, 0), false);
	});

	it("rejects dropped seats, ended games, stripped secrets and malformed or non-replayable snapshots", () => {
		const before = initGame(2, {}, "undo-invalid");
		const after = play(before, first(before, "playScience"));
		assertExactHandoff(before, after, 0);
		for (const seat of [0, 1]) {
			assert.equal(canUndoMove(dropPlayerCore(before, seat), after, 0), false);
			assert.equal(canUndoMove(before, dropPlayerCore(after, seat), 0), false);
		}
		const ended = clone(after);
		ended.ended = true;
		ended.winners = [0];
		assert.equal(canUndoMove(before, ended, 0), false);
		assert.equal(canUndoMove(stripSecret(before), after, 0), false);
		assert.equal(canUndoMove(before, stripSecret(after), 0), false);
		for (const player of [-1, 2, NaN, 0.5]) {
			assert.equal(canUndoMove(before, after, player), false);
		}
		assert.equal(canUndoMove(before, before, 0), false);
		assert.equal(canUndoMove(null as unknown as GameState, after, 0), false);
		assert.equal(canUndoMove(before, {} as GameState, 0), false);
		const differentCount = clone(after);
		differentCount.players.pop();
		assert.equal(canUndoMove(before, differentCount, 0), false);
		for (const seat of [0, 1]) {
			const droppedBefore = clone(before);
			const droppedAfter = clone(after);
			droppedBefore.players[seat]!.dropped = true;
			droppedAfter.players[seat]!.dropped = true;
			assert.equal(canUndoMove(droppedBefore, droppedAfter, 0), false, "unchanged dropped seats also block undo");
		}
		const forgedEvent = clone(after);
		forgedEvent.log.push({ type: "event", round: 1, summary: "Unaccounted automatic effect" });
		assert.equal(canUndoMove(before, forgedEvent, 0), false);
		const missingInit = clone(before);
		missingInit.log.shift();
		assert.equal(canUndoMove(missingInit, after, 0), false);
		const changedSeed = clone(after);
		changedSeed.seed += "-tampered";
		assert.equal(canUndoMove(before, changedSeed, 0), false);
		const changedPrefix = clone(after);
		changedPrefix.log[0] = { ...changedPrefix.log[0]!, simple: "altered" };
		assert.equal(canUndoMove(before, changedPrefix, 0), false);
		const forgedBefore = clone(before);
		forgedBefore.players[0]!.techDial++;
		assert.equal(canUndoMove(forgedBefore, after, 0), false, "before must match replay, not just the log prefix");
		const forgedAfter = clone(after);
		forgedAfter.players[0]!.techDial++;
		assert.equal(canUndoMove(before, forgedAfter, 0), false, "after must match incremental reapplication");
		const malformed = clone(after);
		malformed.log.push({ type: "move", player: 0, round: 1, move: { type: "playScience" }, summary: "unreplayable" });
		assert.equal(canUndoMove(before, malformed, 0), false);
	});
});
