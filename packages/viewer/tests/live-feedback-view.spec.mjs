import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { afterEach, describe, it } from "node:test";
import { applyMove, initGame } from "civ-new-dawn-engine";
import { compile, compileModule } from "svelte/compiler";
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
		if (url.endsWith("viewer-state.svelte.ts")) {
			return {
				format: "module",
				shortCircuit: true,
				source: compileModule(stripTypeScriptTypes(readFileSync(new URL(url), "utf8")), {
					filename: url,
					generate: "client",
				}).js.code,
			};
		}
		return nextLoad(url, context);
	},
});
const { default: LiveFeedback } = await import("../src/components/LiveFeedback.svelte");
const { ViewerStore } = await import("../src/lib/viewer-state.svelte.ts");
const stores = [];
afterEach(() => {
	for (const store of stores.splice(0)) {
		store.destroy();
	}
});

function renderFeedback(callouts = null) {
	const state = initGame(2, {}, "live-feedback-view");
	state.players[0].name = "England";
	return render(LiveFeedback, {
		props: {
			feedback: callouts === null ? null : { id: 1, createdAt: Date.now(), afterLogLength: 2, movements: [], callouts },
			players: state.players,
			preferences: null,
		},
	}).body;
}
function startLiveRecap() {
	const store = new ViewerStore();
	stores.push(store);
	store.setPlayer(0);
	let state = initGame(2, {}, "live-feedback-recap");
	store.setState(structuredClone(state));
	state = applyMove(state, { type: "playGrowth" }, 0);
	store.setState(structuredClone(state));
	state = applyMove(state, { type: "playGrowth" }, 1);
	store.setState(structuredClone(state));
	assert.equal(store.recapLiveAuto, true);
	assert.equal(store.recapPlaying, true);
	return store;
}

describe("live feedback presentation", () => {
	it("keeps a polite region without announcing a reward on first load", () => {
		const body = renderFeedback();
		assert.match(body, /role="status"/);
		assert.match(body, /aria-live="polite"/);
		assert.doesNotMatch(body, /data-live-feedback=/);
	});
	it("announces the actual owner and reward as escaped text", () => {
		const body = renderFeedback([{ id: "tech", label: "+2 Tech <example>", icon: "tech", seat: 0, tone: "gain" }]);
		assert.match(body, /England/);
		assert.match(body, /\+2 Tech &lt;example(?:>|&gt;)/);
		assert.doesNotMatch(body, /<example>/);
		assert.match(body, /data-live-callout="tech"/);
	});
	it("bounds visible rows but preserves other updates for assistive technology", () => {
		const body = renderFeedback(
			Array.from({ length: 8 }, (_, i) => ({ id: `c${i}`, label: `Reward ${i}`, icon: "trade", seat: 0, tone: "gain" }))
		);
		assert.equal((body.match(/data-live-callout=/g) ?? []).length, 5);
		assert.match(body, /\+3 more updates/);
		assert.match(body, /Reward 7/);
	});
	it("never intercepts board clicks and retains static information under reduced motion", () => {
		const source = readFileSync(new URL("../src/components/LiveFeedback.svelte", import.meta.url), "utf8");
		const css = compile(source, { generate: "server" }).css.code;
		assert.match(css, /pointer-events:\s*none/);
		assert.match(css, /prefers-reduced-motion:\s*reduce/);
		assert.match(css, /animation:\s*none/);
	});
	it("treats a manual recap step as history and stops the live clock", () => {
		const store = startLiveRecap();
		store.stepRecap(-1);
		assert.equal(store.recapLiveAuto, false);
		assert.equal(store.recapPlaying, false);
		assert.equal(store.recapActive, true);
	});
	it("does not reclassify paused/resumed manual playback as fresh gains", () => {
		const store = startLiveRecap();
		store.toggleRecapPlay();
		assert.equal(store.recapLiveAuto, false);
		assert.equal(store.recapPlaying, false);
		store.toggleRecapPlay();
		assert.equal(store.recapLiveAuto, false);
		assert.equal(store.recapPlaying, true);
		store.endRecap();
		assert.equal(store.recapActive, false);
	});
});
