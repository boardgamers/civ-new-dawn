import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { describe, it } from "node:test";
import { initGame } from "civ-new-dawn-engine";
import { compileModule } from "svelte/compiler";

// Compile the actual rune-backed store in memory; no mock of its lock lifecycle.
registerHooks({
	resolve(specifier, context, nextResolve) {
		if (specifier === "./platform-undo.js" && context.parentURL?.endsWith("viewer-state.svelte.ts")) {
			return nextResolve(new URL("./platform-undo.ts", context.parentURL).href, context);
		}
		return nextResolve(specifier, context);
	},
	load(url, context, nextLoad) {
		if (url.endsWith("/lib/viewer-state.svelte.ts")) {
			const source = stripTypeScriptTypes(readFileSync(new URL(url), "utf8"));
			return {
				format: "module",
				shortCircuit: true,
				source: compileModule(source, { filename: url, generate: "client" }).js.code,
			};
		}
		return nextLoad(url, context);
	},
});
const { ViewerStore } = await import("../src/lib/viewer-state.svelte.ts");

function fixture(sendResult = true) {
	const store = new ViewerStore();
	let calls = 0;
	store.platformUndoHosted = true;
	store.configure({
		sendMove: () => true,
		hostUndo: () => {
			calls++;
			return sendResult;
		},
	});
	store.setState(initGame(2, {}, "undo-store"));
	store.setPlayer(0);
	store.setPlatformUndo(true, Date.now() + 60000);
	return { store, calls: () => calls };
}

describe("host undo store lifecycle", () => {
	it("locks exactly once across both boolean events and deadline refreshes", () => {
		const { store, calls } = fixture();
		store.requestHostUndo();
		assert.equal(calls(), 1);
		assert.equal(store.platformUndoLocked, true);
		store.setPlatformUndo(true);
		store.setPlatformUndo(true, Date.now() + 55000);
		store.requestHostUndo();
		assert.equal(calls(), 1);
		assert.equal(store.platformUndoLocked, true);
		assert.equal(store.showHostUndo(), true);
		assert.equal(store.canHostUndo(), false);
	});

	it("unlocks on an authoritative state or revocation, never on a deadline alone", () => {
		const { store, calls } = fixture();
		store.requestHostUndo();
		store.setState(store.rawState);
		assert.equal(store.platformUndoLocked, false);
		store.requestHostUndo();
		assert.equal(calls(), 2);
		store.setPlatformUndo(false);
		assert.equal(store.platformUndoLocked, false);
		assert.equal(store.showHostUndo(), false);
	});

	it("releases a command that the emitter could not dispatch", () => {
		const { store, calls } = fixture(false);
		store.requestHostUndo();
		assert.equal(calls(), 1);
		assert.equal(store.platformUndoLocked, false);
	});

	it("guards direct calls during expiry, pending, replay, analysis, spectator and sandbox use", () => {
		for (const disable of [
			(store) => store.setPlatformUndo(true, Date.now() - 1),
			(store) => {
				store.movePending = true;
			},
			(store) => {
				store.replayActive = true;
			},
			(store) => store.setPreferences({ analysis: true }),
			(store) => store.setPlayer(undefined),
			(store) => {
				store.platformUndoHosted = false;
			},
			(store) => store.setState({ ...store.rawState, ended: true }),
			(store) => store.setState({ ...store.rawState, pending: { kind: "governmentAdoption", queue: [1] } }),
		]) {
			const { store, calls } = fixture();
			disable(store);
			store.requestHostUndo();
			assert.equal(calls(), 0);
			assert.equal(store.showHostUndo(), false);
		}
	});
});
