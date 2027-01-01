import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { advanceTechDial, initGame } from "civ-new-dawn-engine";
import { compile } from "svelte/compiler";
import { render } from "svelte/server";
import { getNextTechUpgrade } from "../src/lib/tech-progress.ts";

registerHooks({
	resolve(specifier, context, nextResolve) {
		if (specifier.endsWith(".js") && specifier.startsWith(".") && context.parentURL?.includes("/viewer/src/")) {
			const source = new URL(specifier.replace(/\.js$/, ".ts"), context.parentURL);
			if (existsSync(source)) {
				return nextResolve(source.href, context);
			}
		}
		if (specifier.startsWith(".") && context.parentURL?.includes("/lucide-svelte/")) {
			for (const suffix of [".js", "/index.js"]) {
				const source = new URL(`${specifier}${suffix}`, context.parentURL);
				if (existsSync(source)) {
					return nextResolve(source.href, context);
				}
			}
		}
		return nextResolve(specifier, context);
	},
	load(url, context, nextLoad) {
		if (url.endsWith(".svelte")) {
			return {
				format: "module",
				shortCircuit: true,
				source: compile(readFileSync(new URL(url), "utf8"), { filename: new URL(url).pathname, generate: "server" }).js
					.code,
			};
		}
		return nextLoad(url, context);
	},
});
const { default: TopBar } = await import("../src/components/TopBar.svelte");

function fixture(dial = 0) {
	const state = initGame(2, {}, "tech-progress");
	advanceTechDial(state.players[0], dial);
	return state;
}
function renderTech(dial = 0, steps = null) {
	const state = fixture(dial);
	const player = state.players[0];
	const projected = { ...player };
	const unlockTiers = steps === null ? [] : advanceTechDial(projected, steps);
	const sciencePreview = steps === null ? null : { fromDial: dial, toDial: projected.techDial, steps, unlockTiers };
	const { body } = render(TopBar, {
		props: {
			state,
			viewedPlayer: player,
			viewerSeat: 0,
			preferences: null,
			activeDrawer: null,
			darkTheme: true,
			hostUndoVisible: false,
			hostUndoLocked: false,
			hostUndoSeconds: null,
			mapView: "3d",
			replayActive: false,
			sciencePreview,
			onHostUndo() {},
			onToggleDrawer() {},
			onToggleTheme() {},
			onSetMapView() {},
		},
	});
	return body.match(/<button\b[^>]*data-tech-pill[^>]*>[\s\S]*?<\/button>/)[0];
}
function visible(html) {
	return html
		.replace(/<svg[\s\S]*?<\/svg>/g, "")
		.replace(/<[^>]*>/g, "")
		.replace(/\s+/g, " ")
		.trim();
}

describe("Compact Tech progress", () => {
	it("finds the next milestone, including repeated tiers and the repeat loop", () => {
		for (const [dial, step, tier, distance] of [
			[0, 3, 2, 3],
			[2, 3, 2, 1],
			[3, 6, 2, 3],
			[6, 10, 3, 4],
			[10, 14, 3, 4],
			[14, 19, 4, 5],
			[19, 24, 4, 5],
			[23, 24, 4, 1],
			[24, 19, 4, 4],
		]) {
			assert.deepEqual(getNextTechUpgrade(fixture(dial).players[0]), { step, tier, distance, wrapped: dial === 24 });
		}
	});
	it("matches engine advancement at every position without mutating the live player", () => {
		for (let dial = 0; dial <= 24; dial++) {
			const player = Object.freeze(fixture(dial).players[0]);
			const before = structuredClone(player);
			const next = getNextTechUpgrade(player);
			const projected = structuredClone(player);
			assert.deepEqual(advanceTechDial(projected, next.distance - 1), []);
			assert.deepEqual(advanceTechDial(projected, 1), [next.tier]);
			assert.equal(projected.techDial, next.step);
			assert.deepEqual(player, before);
		}
	});
	it("replaces tiny ticks with readable progress and a descriptive accessible tooltip", () => {
		const html = renderTech();
		assert.equal(visible(html), "I 0/24 II in 3");
		assert.ok(html.includes("Next upgrade at 3 Tech: upgrade one Focus Card to Tier II."));
		assert.match(html, /aria-label="Tech Dial 0\/24/);
		assert.doesNotMatch(html, /cnd-tech-track|cnd-tech-tick/);
		assert.equal(visible(renderTech(3)), "II 3/24 II in 3");
		assert.equal(visible(renderTech(24)), "IV 24/24 IV in 4");
		assert.ok(renderTech(24).includes("19 Tech (after looping)"));
	});
	it("previews progress and distinguishes single, multiple, and wrap-crossing upgrades", () => {
		assert.equal(visible(renderTech(0, 2)), "I 0 → 2 II in 1");
		assert.equal(visible(renderTech(0, 4)), "I 0 → 4 II upgrade");
		assert.equal(visible(renderTech(0, 6)), "I 0 → 6 II + II upgrades");
		assert.equal(visible(renderTech(5, 5)), "II 5 → 10 II + III upgrades");
		assert.equal(visible(renderTech(23, 2)), "IV 23 → 16 IV upgrade");
		assert.equal(visible(renderTech(24, 1)), "IV 24 → 16 IV in 3");
		assert.ok(renderTech(0, 4).includes("Science preview: 0 → 4 (+4 Tech). Unlocks one Tier II Focus Card upgrade."));
	});
});
