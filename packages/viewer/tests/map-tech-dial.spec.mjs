import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { advanceTechDial, initGame, TECH_BREAKPOINTS } from "civ-new-dawn-engine";
import { compile } from "svelte/compiler";
import { render } from "svelte/server";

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

const { default: MapTechDial } = await import("../src/components/MapTechDial.svelte");
const { getNextTechUpgrade } = await import("../src/lib/tech-progress.ts");
const { TIER_ROMAN } = await import("../src/lib/ui-helpers.ts");
const source = readFileSync(new URL("../src/components/MapTechDial.svelte", import.meta.url), "utf8");

function fixture(advances = 0) {
	const player = initGame(2, {}, "map-tech-dial").players[0];
	player.name = "Ada";
	advanceTechDial(player, advances);
	return player;
}

function renderDial(player = fixture(), preview = null, open = false) {
	return render(MapTechDial, { props: { player, preview, open, onOpen() {} } }).body;
}

function sciencePreview(player, steps) {
	const projected = { ...player };
	const unlockTiers = advanceTechDial(projected, steps);
	return { fromDial: player.techDial, toDial: projected.techDial, steps, unlockTiers };
}

function marker(html, kind) {
	return html.match(new RegExp(`<circle[^>]*data-tech-${kind}="(\\d+)"[^>]*cx="([^"]+)" cy="([^"]+)"[^>]*>`))?.slice(1);
}

function actualProgress(html) {
	return html.match(/<path[^>]*data-tech-progress="\d+"[^>]*d="([^"]+)"/)?.[1] ?? null;
}

describe("desktop map Tech Dial", () => {
	it("labels every actual upgrade milestone using the engine breakpoints", () => {
		const html = renderDial();
		assert.deepEqual(
			[...html.matchAll(/data-tech-milestone="(\d+)"/g)].map((match) => Number(match[1])),
			TECH_BREAKPOINTS.map((milestone) => milestone.step)
		);
		for (const milestone of TECH_BREAKPOINTS) {
			assert.ok(
				html.includes(
					`<title>${milestone.step} Tech: one Tier ${TIER_ROMAN[milestone.tier]} Focus Card upgrade</title>${milestone.step}`
				)
			);
		}
		assert.match(html, /aria-label="Ada's Tech Dial: 0\/24, Tier I\./);
		assert.match(html, /Next upgrade at 3 Tech: one Tier II Focus Card upgrade in 3 Tech advances/);
		assert.match(html, /data-tech-next="3"/);
	});

	it("tracks actual progress and the exact next upgrade at every position without mutation", () => {
		for (let advances = 0; advances <= 42; advances++) {
			const player = Object.freeze(fixture(advances));
			const before = structuredClone(player);
			const next = getNextTechUpgrade(player);
			const html = renderDial(player);
			assert.match(html, new RegExp(`Tech Dial: ${player.techDial}/24, Tier ${TIER_ROMAN[player.techLevel]}`));
			assert.match(html, new RegExp(`data-tech-actual="${player.techDial}"`));
			assert.match(html, new RegExp(`data-tech-next="${next.step}"`));
			assert.ok(html.includes(`Next upgrade at ${next.step} Tech${next.wrapped ? " (after looping)" : ""}`));
			assert.ok(html.includes(`one Tier ${TIER_ROMAN[next.tier]} Focus Card upgrade in ${next.distance} Tech advance`));
			const projected = { ...player };
			assert.deepEqual(advanceTechDial(projected, next.distance - 1), []);
			assert.deepEqual(advanceTechDial(projected, 1), [next.tier]);
			assert.equal(projected.techDial, next.step);
			assert.deepEqual(player, before);
		}
	});

	it("keeps 0 and 24 at distinct endpoints and explains the real 24 → 15 → 16 loop", () => {
		const zero = renderDial(fixture(0));
		const full = renderDial(fixture(24));
		const zeroPoint = marker(zero, "actual");
		const fullPoint = marker(full, "actual");
		assert.ok(Number(zeroPoint[1]) < 80);
		assert.ok(Number(fullPoint[1]) > 80);
		assert.notDeepEqual(zeroPoint.slice(1), fullPoint.slice(1));
		assert.equal(actualProgress(zero), null);
		assert.ok(actualProgress(full));
		assert.match(full, /Next upgrade at 19 Tech \(after looping\): one Tier IV Focus Card upgrade in 4 Tech advances/);
		assert.match(full, /loops from 24 to 15, then advances to 16 on the same step/);
		const player = fixture(24);
		assert.deepEqual(advanceTechDial(player, 1), []);
		assert.equal(player.techDial, 16);
		assert.match(renderDial(player), /Tech Dial: 16\/24, Tier IV/);
		assert.match(renderDial(player), /one Tier IV Focus Card upgrade in 3 Tech advances/);
	});

	it("adds a distinct Science ghost and label without moving actual progress or next-upgrade text", () => {
		for (const [dial, steps, expected] of [
			[0, 2, 2],
			[0, 6, 6],
			[5, 5, 10],
			[23, 2, 16],
			[24, 1, 16],
			[19, 9, 19],
		]) {
			const player = fixture(dial);
			const before = structuredClone(player);
			const preview = Object.freeze(sciencePreview(player, steps));
			const plain = renderDial(player);
			const html = renderDial(player, preview);
			assert.equal(preview.toDial, expected);
			assert.match(html, new RegExp(`Science preview: ${dial} → ${expected} \\(\\+${steps} Tech\\)`));
			assert.match(html, /Preview only; current progress is unchanged/);
			assert.ok(html.includes(`Preview → ${expected} (+${steps})`));
			assert.deepEqual(marker(html, "actual"), marker(plain, "actual"));
			assert.equal(marker(html, "preview")[0], String(expected));
			assert.equal(actualProgress(html), actualProgress(plain));
			assert.equal(html.match(/data-tech-next="\d+"/)[0], plain.match(/data-tech-next="\d+"/)[0]);
			assert.deepEqual(player, before);
		}
		assert.match(
			renderDial(fixture(0), sciencePreview(fixture(0), 6)),
			/Unlocks one Tier II Focus Card upgrade and one Tier II Focus Card upgrade/
		);
		assert.match(
			renderDial(fixture(23), sciencePreview(fixture(23), 2)),
			/loops from 24 to 15, then advances to 16 on the same step/
		);
	});

	it("is a single native details button, not a way to make a move", () => {
		const html = renderDial();
		assert.equal((html.match(/<button\b/g) ?? []).length, 1);
		assert.match(html, /<button type="button"/);
		assert.match(html, /data-map-tech-dial-button/);
		assert.match(html, /aria-expanded="false"/);
		assert.match(renderDial(fixture(), null, true), /aria-expanded="true"/);
		assert.match(html, /Open Tech Dial details/);
		assert.match(html, /aria-hidden="true"/);
		assert.doesNotMatch(html, /tabindex=|role="slider"|aria-valuenow=/);
		assert.match(source, /onclick=\{onOpen\}/);
		assert.doesNotMatch(source, /submitMove|applyMove|advanceTechDial\(|player\.techDial\s*=/);
	});

	it("sits beside Event Dial, yields to compact header controls and honors reduced motion", () => {
		const css = compile(source, { generate: "server" }).css.code;
		assert.match(css, /display:\s*none/);
		assert.match(css, /@media\s*\(min-width:\s*1200px\)\s*and\s*\(min-height:\s*760px\)/);
		assert.match(css, /right:\s*188px/);
		assert.match(css, /width:\s*160px/);
		assert.match(css, /height:\s*160px/);
		assert.match(css, /pointer-events:\s*none/);
		assert.match(css, /pointer-events:\s*auto/);
		assert.match(css, /focus-visible/);
		assert.match(css, /prefers-reduced-motion:\s*reduce/);
		assert.match(css, /transition:\s*none/);
		assert.match(css, /var\(--cnd-panel-shelf-height/);
		assert.match(css, /stroke-dasharray/);
	});

	it("shares Event Dial's visibility gate, presented player and existing Tech popover", () => {
		const app = readFileSync(new URL("../src/components/App.svelte", import.meta.url), "utf8");
		assert.match(app, /let techPopoverOpen = \$state\(false\)/);
		assert.match(app, /<TopBar[\s\S]*?bind:techPopoverOpen/);
		assert.match(app, /\{#if showMapEventDial\}\s*<MapEventDial[\s\S]*?\/>\s*<MapTechDial[\s\S]*?\/>\s*\{\/if\}/);
		assert.match(
			app,
			/<MapTechDial\s+player=\{viewedPlayer\}\s+preview=\{focusHoverPreview\?\.science \?\? null\}\s+open=\{techPopoverOpen\}\s+onOpen=\{toggleMapTechDial\}/
		);
		assert.match(
			app,
			/async function toggleMapTechDial\(\)[\s\S]*?techPopoverOpen = !techPopoverOpen;[\s\S]*?if \(techPopoverOpen\)[\s\S]*?await tick\(\)/
		);
		assert.ok(app.includes("'[data-tech-popover] button[aria-label=\"Close Tech Dial\"]'"));
	});
});
