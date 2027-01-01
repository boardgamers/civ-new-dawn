import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createTutorial } from "@boardgamers/protocol/tutorial";
import { ALL_DISTRICTS, getLegalMoves } from "civ-new-dawn-engine";
import { explorationAndDistrictsLesson as lesson, theFiveDistrictsLesson } from "../src/tutorial/lessons.ts";

function memoryStorage() {
	const values = new Map();
	return {
		getItem: (key) => values.get(key) ?? null,
		setItem: (key, value) => values.set(key, value),
	};
}

// This is an actual v1 Chapter 5 history. Keep it valid so existing completed
// saves can replay into the new final step without making learners start over.
const discoveryMoves = [
	{ type: "playEconomy", caravanActions: [{ deployAt: { q: -2, r: 3 }, path: [{ q: -1, r: 3 }] }] },
	{ type: "placeExploredTile", anchor: { q: 2, r: 2 }, rotation: 2, side: "A" },
];
async function reachActivation(controller, district = "campus", government = 0) {
	await controller.continue();
	for (const move of discoveryMoves) {
		await controller.play(move);
		assert.equal(controller.snapshot.error, "");
	}
	await controller.play({ type: "adoptGovernment", slotIndex: government });
	assert.equal(controller.snapshot.error, "");
	await controller.play({ type: "playGrowth", districts: [{ type: district, target: { q: -1, r: 2 } }] });
	assert.equal(controller.snapshot.error, "");
	assert.equal(controller.snapshot.state.pending?.kind, "districtActivation");
}

describe("Chapter 5 District activation", () => {
	it("restores an old completed v1 history at the new activation step instead of freezing Campus", async () => {
		const storage = memoryStorage();
		const old = await createTutorial({ ...lesson, steps: lesson.steps.slice(0, 5), storage });
		await reachActivation(old);
		assert.equal(old.snapshot.completed, true, "Reproduce the old stranded activation");
		const beforeTech = old.snapshot.state.players[0].techDial;
		old.destroy();

		const restored = await createTutorial({ ...lesson, storage });
		assert.equal(restored.snapshot.version, 1, "A version bump would discard the saved history");
		assert.equal(restored.snapshot.step, 5);
		assert.equal(restored.snapshot.completed, false);
		assert.equal(restored.snapshot.canContinue, false);
		assert.equal(restored.snapshot.state.pending?.kind, "districtActivation");
		const before = structuredClone(restored.snapshot.state);
		await restored.play({ type: "playScience" });
		assert.ok(restored.snapshot.error);
		assert.deepEqual(restored.snapshot.state, before, "Reject unrelated moves without changing state");
		await restored.play({ type: "resolveDistrict" });
		assert.equal(restored.snapshot.error, "");
		assert.equal(restored.snapshot.completed, true);
		assert.equal(restored.snapshot.state.pending, null);
		assert.ok(restored.snapshot.state.players[0].techDial > beforeTech);
		restored.destroy();

		const complete = await createTutorial({ ...lesson, storage });
		assert.equal(complete.snapshot.completed, true);
		assert.equal(complete.snapshot.state.pending, null);
		complete.destroy();
	});

	for (const district of ALL_DISTRICTS) {
		for (const government of [0, 1]) {
			it(`waits for ${district} activation after government choice ${government + 1}`, async () => {
				const controller = await createTutorial({ ...lesson, storage: memoryStorage() });
				try {
					await reachActivation(controller, district, government);
					assert.equal(controller.snapshot.completed, false);
					const move = getLegalMoves(controller.snapshot.state, 0).find((move) => move.type === "resolveDistrict");
					assert.ok(move);
					await controller.play(move);
					assert.equal(controller.snapshot.error, "");
					assert.equal(controller.snapshot.completed, true);
					assert.equal(controller.snapshot.state.pending, null);
				} finally {
					controller.destroy();
				}
			});
		}
	}

	it("also waits for any Focus Card upgrade triggered by a Campus", async () => {
		const controller = await createTutorial({
			...lesson,
			storage: memoryStorage(),
			initialState: () => {
				const state = lesson.initialState();
				state.players[0].techDial = 2;
				return state;
			},
		});
		try {
			await reachActivation(controller);
			await controller.play({ type: "resolveDistrict" });
			assert.equal(controller.snapshot.completed, false);
			assert.equal(controller.snapshot.state.pending?.kind, "techUpgrade");
			assert.match(controller.snapshot.text, /Campus.*milestone/);
			const upgrade = getLegalMoves(controller.snapshot.state, 0).find((move) => move.type === "upgradeFocusCard");
			assert.ok(upgrade);
			await controller.play(upgrade);
			assert.equal(controller.snapshot.error, "");
			assert.equal(controller.snapshot.completed, true);
			assert.equal(controller.snapshot.state.pending, null);
		} finally {
			controller.destroy();
		}
	});

	it("allows the district panel's Skip action when a Theater Square has no target", () => {
		const finalStep = lesson.steps.find((step) => step.id === "activate-district");
		const state = lesson.initialState();
		state.pending = {
			kind: "districtActivation",
			queue: [{ player: 0, districtKey: "-1,2", districtType: "theaterSquare" }],
		};
		assert.equal(finalStep.validateMove(state, { type: "resolveDistrict", skip: true }), undefined);
		assert.equal(finalStep.complete(state), false);
	});
});

describe("Chapter 6: The Five Districts tutorial", () => {
	it("walks cleanly through building Campus (+2 Tech) and activating all 5 Districts in order", async () => {
		const controller = await createTutorial({ ...theFiveDistrictsLesson, storage: memoryStorage() });
		try {
			// Step 1: Overview (Continue)
			assert.equal(controller.snapshot.canContinue, true);
			await controller.continue();

			// Step 2: Build Campus beside Mountain (-1,2) -> triggers District Activation for all 5 Districts
			await controller.play({ type: "playGrowth", districts: [{ type: "campus", target: { q: -1, r: 2 } }] });
			assert.equal(controller.snapshot.error, "");
			assert.equal(controller.snapshot.state.pending?.kind, "districtActivation");
			assert.deepEqual(
				controller.snapshot.state.pending.queue.map((q) => q.districtType),
				["campus", "commercialHub", "theaterSquare", "industrialZone", "encampment"]
			);

			// Step 3: Campus (+2 Tech from Mountain adjacency!)
			await controller.play({ type: "resolveDistrict" });
			assert.equal(controller.snapshot.error, "");
			assert.equal(controller.snapshot.state.players[0].techDial, 2);

			// Step 4: Commercial Hub (+2 Trade Tokens from Water adjacency!)
			await controller.play({ type: "resolveDistrict", targetFocus: "culture" });
			assert.equal(controller.snapshot.error, "");
			const culSlot = controller.snapshot.state.players[0].focusRow.find((s) => s.focusType === "culture");
			assert.equal(culSlot.tradeTokens, 2);

			// Step 5: Theater Square (free Control Token on adjacent Grassland)
			const tsMove = getLegalMoves(controller.snapshot.state, 0).find((m) => m.type === "resolveDistrict" && !m.skip);
			assert.ok(tsMove, "Expected legal Theater Square placement/reinforce move");
			await controller.play(tsMove);
			assert.equal(controller.snapshot.error, "");

			// Step 6: Industrial Zone (+1 Trade Token on Industry)
			await controller.play({ type: "resolveDistrict" });
			assert.equal(controller.snapshot.error, "");
			const indSlot = controller.snapshot.state.players[0].focusRow.find((s) => s.focusType === "industry");
			assert.equal(indSlot.tradeTokens, 1);

			// Step 7: Encampment (+1 Military Token or Move Army) -> completes chapter!
			await controller.play({ type: "resolveDistrict" });
			assert.equal(controller.snapshot.error, "");
			assert.equal(controller.snapshot.completed, true);
			assert.equal(controller.snapshot.state.pending, null);
		} finally {
			controller.destroy();
		}
	});
});
