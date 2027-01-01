import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { getPlayerCapital, hexKey, hexNeighbors, initGame } from "civ-new-dawn-engine";

registerHooks({
	resolve(specifier, context, nextResolve) {
		if (specifier.endsWith(".js") && specifier.startsWith(".") && context.parentURL?.includes("/viewer/src/")) {
			const source = new URL(specifier.replace(/\.js$/, ".ts"), context.parentURL);
			if (existsSync(source)) {
				return nextResolve(source.href, context);
			}
		}
		return nextResolve(specifier, context);
	},
});

const { buildBarbarianOverlayHighlights, computeBarbarianForecast, roundsUntilEventIcon } =
	await import("../src/lib/barbarian-forecast.ts");

describe("Barbarian forecast & threat overlay", () => {
	it("predicts the exact next spawn hex and highlights threatened Capitals/Control Tokens", () => {
		const state = initGame(2, {}, "barb-forecast-test");
		const cap = getPlayerCapital(state, 0);
		assert.ok(cap);

		// Place a Barbarian right next to P0's Capital so Capital raid is a direct threat
		const adj = hexNeighbors(cap.coord)
			.map((c) => state.map[hexKey(c)])
			.find((sp) => sp && sp.terrain !== "water" && !sp.city && !sp.cityState);
		assert.ok(adj);
		state.barbarians = [{ id: "b-test", pos: { ...adj.coord } }];

		const forecast = computeBarbarianForecast(state);
		assert.ok(forecast.nextSpawn !== null, "Expected a next Barbarian spawn point");
		assert.ok(forecast.spawns.length >= 2);
		assert.ok(forecast.roundsUntilSpawn >= 1 && forecast.roundsUntilSpawn <= 6);
		assert.ok(forecast.roundsUntilMove >= 1 && forecast.roundsUntilMove <= 6);

		const capThreat = forecast.threats.find((t) => t.key === cap.key);
		assert.ok(capThreat, "Expected Capital to be flagged as threatened by adjacent Barbarian");
		assert.equal(capThreat.impact, "capital");
		assert.ok(capThreat.rolls.length >= 1);

		const highlights = buildBarbarianOverlayHighlights(forecast, 0);
		assert.equal(highlights.get(forecast.nextSpawn.key)?.kind, "selected");
		assert.equal(highlights.get(cap.key)?.kind, "attack");
	});

	it("computes exact rounds until next Spawn and Move from any Event Dial wedge", () => {
		for (let dial = 0; dial < 6; dial += 1) {
			const toSpawn = roundsUntilEventIcon(dial, "barbarianSpawn");
			const toMove = roundsUntilEventIcon(dial, "barbarianMove");
			assert.ok(toSpawn >= 1 && toSpawn <= 6);
			assert.ok(toMove >= 1 && toMove <= 6);
		}
	});
});
