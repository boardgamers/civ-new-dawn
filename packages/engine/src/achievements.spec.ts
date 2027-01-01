import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { achievementManifestSchema, achievementResultsSchema } from "@boardgamers/protocol/achievements";
import { initGame } from "./setup.js";
import * as wrapper from "./wrapper.js";

describe("BGS Achievements", () => {
	it("publishes a schema-valid achievement manifest", () => {
		const manifest = wrapper.achievementDefinitions();
		const parsed = achievementManifestSchema.parse(manifest);
		assert.equal(parsed.revision, 1);
		assert.ok(parsed.achievements.length >= 8);
	});

	it("returns empty results for ongoing or cancelled games", async () => {
		const ongoing = initGame(2, {}, "ach-ongoing");
		assert.deepEqual(wrapper.achievements(ongoing), []);

		const cancelled = await wrapper.dropPlayer(ongoing, 0);
		assert.equal(wrapper.cancelled(cancelled), true);
		assert.deepEqual(wrapper.achievements(cancelled), []);
	});

	it("awards schema-valid achievements deterministically on ended games", () => {
		const state = initGame(2, {}, "ach-ended");
		state.ended = true;
		state.winners = [0];
		const p0 = state.players[0]!;
		p0.wonders = ["stonehenge", "pyramids", "colosseum"];
		p0.tilesExplored = 3;
		p0.techLevel = 4;
		p0.combatVictories = 4;
		p0.diplomacy = [
			{ id: "d1", kind: "cityState", type: "geneva", name: "Geneva", description: "Tech" },
			{ id: "d2", kind: "cityState", type: "carthage", name: "Carthage", description: "Mil" },
			{ id: "d3", kind: "player", type: "embassy", fromPlayer: 1, name: "Embassy", description: "Econ" },
		];

		const manifest = wrapper.achievementDefinitions();
		const results = wrapper.achievements(state);
		const parsed = achievementResultsSchema(manifest, state.players.length).parse(results);
		assert.equal(parsed.length, 2);
		assert.equal(parsed[0]!.outcome, "win");
		assert.equal(parsed[1]!.outcome, "loss");
		for (const expectedId of [
			"first-dawn",
			"wonder-architect",
			"world-explorer",
			"tech-pioneer",
			"master-diplomat",
			"conqueror",
		]) {
			assert.ok(parsed[0]!.earned.includes(expectedId), `Expected seat 0 to earn ${expectedId}`);
		}
		assert.equal(parsed[1]!.earned.includes("first-dawn"), false);
	});
});
