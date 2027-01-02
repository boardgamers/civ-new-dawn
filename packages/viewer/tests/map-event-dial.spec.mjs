import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { EVENT_DIAL_SECTIONS } from "civ-new-dawn-engine";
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

const { default: MapEventDial } = await import("../src/components/MapEventDial.svelte");
const { EVENT_ICON_META } = await import("../src/lib/ui-helpers.ts");
const source = readFileSync(new URL("../src/components/MapEventDial.svelte", import.meta.url), "utf8");

function renderDial(section) {
	return render(MapEventDial, { props: { section, onOpen() {} } }).body;
}

describe("desktop map Event Dial", () => {
	it("renders all six actual engine sections and the icons in their rule order", () => {
		const html = renderDial(0);
		assert.deepEqual(
			[...html.matchAll(/data-dial-section="(\d+)"/g)].map((match) => Number(match[1])),
			EVENT_DIAL_SECTIONS.map((section) => section.index)
		);
		assert.deepEqual(
			[...html.matchAll(/data-event-icon="([^"]+)"/g)].map((match) => match[1]),
			EVENT_DIAL_SECTIONS.flatMap((section) => section.icons)
		);
		for (const section of EVENT_DIAL_SECTIONS) {
			for (const icon of section.icons) {
				const meta = EVENT_ICON_META[icon];
				assert.ok(html.includes(`<title>${meta.label}: ${meta.description}</title>`));
			}
		}
		assert.match(html, /lucide-plus/);
		assert.match(html, /lucide-arrow-right/);
		for (const icon of ["district", "government", "wonder"]) {
			assert.match(html, new RegExp(`data-game-icon="${icon}"`));
		}
	});

	it("marks only the presented current section, including the final wraparound section", () => {
		for (const section of EVENT_DIAL_SECTIONS) {
			const html = renderDial(section.index);
			assert.equal((html.match(/data-current="true"/g) ?? []).length, 1);
			assert.match(html, new RegExp(`data-dial-section="${section.index}" data-current="true"`));
			assert.ok(
				html.includes(
					`aria-label="Event Dial, section ${section.index + 1} of 6: ${section.icons.map((icon) => EVENT_ICON_META[icon].label).join(" and ")}. Open event details."`
				)
			);
			assert.ok(html.includes(`transform="rotate(${section.index * 60} 80 80)"`));
		}
	});

	it("offers one native keyboard button, never separate clickable wedges or a game action", () => {
		const html = renderDial(1);
		assert.equal((html.match(/<button\b/g) ?? []).length, 1);
		assert.match(html, /<button type="button"/);
		assert.match(html, /aria-hidden="true"/);
		assert.match(html, /Advances at the end of every round/);
		assert.doesNotMatch(html, /tabindex=|role="slider"|aria-valuenow=/);
		assert.match(source, /onclick=\{onOpen\}/);
		assert.doesNotMatch(source, /submitMove|applyMove|eventDial\s*=/);
	});

	it("keeps small and short viewports on the header control and honors reduced motion", () => {
		const css = compile(source, { generate: "server" }).css.code;
		assert.match(css, /display:\s*none/);
		assert.match(css, /@media\s*\(min-width:\s*1200px\)\s*and\s*\(min-height:\s*760px\)/);
		assert.match(css, /width:\s*160px/);
		assert.match(css, /pointer-events:\s*none/);
		assert.match(css, /pointer-events:\s*auto/);
		assert.match(css, /focus-visible/);
		assert.match(css, /prefers-reduced-motion:\s*reduce/);
		assert.match(css, /transition:\s*none/);
		assert.match(css, /var\(--cnd-panel-shelf-height/);
	});

	it("uses the presented gameState and the existing focus-restoring drawer path", () => {
		const app = readFileSync(new URL("../src/components/App.svelte", import.meta.url), "utf8");
		assert.match(app, /<MapEventDial section=\{gameState\.eventDial\} onOpen=\{\(\) => restoreDrawer\("eventDial"\)\}/);
		assert.match(app, /data-map-event-dial=\{showMapEventDial \? "available" : undefined\}/);
		assert.match(app, /\{#if showMapEventDial\}/);
		assert.match(
			app,
			/const showMapEventDial = \$derived\([\s\S]*?activeDrawer === null[\s\S]*?!barbarianOverlay[\s\S]*?!\(canPlayFocusCard && draft\.selectedFocus !== null\)[\s\S]*?promptMinimized/
		);
	});
});
