import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { EVENT_DIAL_SECTIONS, initGame } from "civ-new-dawn-engine";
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
const { EVENT_ICON_META } = await import("../src/lib/ui-helpers.ts");

function renderDial(index) {
	const state = initGame(2, {}, "event-dial-icons");
	state.eventDial = index;
	const { body } = render(TopBar, {
		props: {
			state,
			viewedPlayer: state.players[0],
			viewerSeat: 0,
			preferences: null,
			activeDrawer: null,
			darkTheme: true,
			hostUndoVisible: false,
			hostUndoLocked: false,
			hostUndoSeconds: null,
			mapView: "3d",
			replayActive: false,
			onHostUndo() {},
			onToggleDrawer() {},
			onToggleTheme() {},
			onSetMapView() {},
		},
	});
	return body.match(/<button\b[^>]*data-drawer-btn="eventDial"[^>]*>[\s\S]*?<\/button>/)[0];
}

describe("Event Dial icon summary", () => {
	it("renders each section's icons in order with full per-icon tooltips and an accessible button name", () => {
		for (const section of EVENT_DIAL_SECTIONS) {
			const html = renderDial(section.index);
			assert.deepEqual(
				[...html.matchAll(/data-event-icon="([^"]+)"/g)].map((match) => match[1]),
				section.icons
			);
			assert.ok(html.includes(`aria-label="Event Dial, section ${section.index + 1} of 6:`));
			for (const icon of section.icons) {
				const meta = EVENT_ICON_META[icon];
				assert.ok(html.includes(`title="${meta.label}: ${meta.description}"`));
				assert.ok(html.includes(`role="img" aria-label="${meta.label}"`));
			}
			const visible = html
				.replace(/<svg[\s\S]*?<\/svg>/g, "")
				.replace(/<[^>]*>/g, "")
				.replace(/\s+/g, " ")
				.trim();
			assert.equal(visible, `${section.index + 1}/6${section.icons.length > 1 ? " +" : ""}`);
			assert.doesNotMatch(html, /cnd-hide-lg/, "Compact icons must not disappear at tablet widths");
		}
	});

	it("distinguishes Barbarian spawning from movement and uses the existing game icons", () => {
		assert.match(renderDial(0), /lucide-plus/);
		assert.match(renderDial(1), /lucide-arrow-right/);
		assert.match(renderDial(1), /data-game-icon="district"/);
		assert.match(renderDial(2), /data-game-icon="wonder"/);
		assert.match(renderDial(3), /data-game-icon="government"/);
	});
});
