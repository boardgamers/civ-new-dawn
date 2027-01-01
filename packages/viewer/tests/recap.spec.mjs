import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { wrapper } from "civ-new-dawn-engine";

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

const { buildRecapFrames, canDeterministicReplay, diffStatesForHighlights, findSinceLastTurnRange } =
	await import("../src/lib/recap.ts");

describe("Since-last-turn recap & stripped replay", () => {
	it("finds unseen entries since the viewer's own last move and builds diffed frames on stripped state", async () => {
		let state = await wrapper.init(3, [], { maxRounds: 8 }, "recap-test-seed");
		// Play 6 AI turns across all 3 seats so seat 0 has a move followed by opponent moves + round end
		for (let i = 0; i < 6 && !wrapper.ended(state); i += 1) {
			const actor = wrapper.currentPlayer(state);
			if (typeof actor !== "number") {
				break;
			}
			state = await wrapper.moveAI(state, actor);
		}

		const stripped = wrapper.stripSecret(state, 0);
		assert.equal(stripped.seed, "");
		assert.equal(canDeterministicReplay(stripped), true);

		// Find range for seat 0 after opponents moved (or spectator range)
		const range = findSinceLastTurnRange(stripped, 0) ?? findSinceLastTurnRange(stripped, undefined);
		assert.ok(range !== null && range.count > 0, "Expected non-empty recap range");

		const frames = buildRecapFrames(stripped, range.from, range.to);
		assert.ok(frames.length >= 1, "Expected at least one recap frame");
		assert.equal(frames[frames.length - 1].endLogIndex, range.to);
		for (const frame of frames) {
			assert.ok(frame.summaries.length >= 1);
			assert.ok(frame.title.length > 0);
		}

		const firstDiff = diffStatesForHighlights(wrapper.replay(stripped, { to: 1 }), stripped);
		assert.ok(firstDiff.highlights.size >= 1, "Expected board highlights across multiple turns");
	});
});
