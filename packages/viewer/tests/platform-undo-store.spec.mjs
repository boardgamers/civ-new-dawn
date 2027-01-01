import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { afterEach, describe, it } from "node:test";
import { applyMove, initGame } from "civ-new-dawn-engine";
import { compileModule } from "svelte/compiler";

// Compile the actual rune-backed store in memory; no mock of its lock lifecycle.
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

const stores = [];
afterEach(() => {
	for (const store of stores.splice(0)) {
		store.destroy();
	}
});

function fixture(sendResult = true) {
	const store = new ViewerStore();
	stores.push(store);
	let calls = 0;
	store.platformUndoHosted = true;
	store.configure({
		sendMove: () => true,
		hostUndo: () => {
			calls++;
			return sendResult;
		},
	});
	store.setState(applyMove(initGame(2, {}, "undo-store"), { type: "playGrowth" }, 0));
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

	it("keeps the lock for identical, unrelated and newer refreshes until the requested rollback lands", () => {
		const { store, calls } = fixture();
		const requested = store.rawState;
		store.requestHostUndo();
		for (const state of [
			requested,
			{ ...requested, messages: ["Unrelated refresh"] },
			applyMove(requested, { type: "playGrowth" }, 1),
			requested, // Shorter than the last refresh, but not shorter than the request.
		]) {
			store.setState(state);
			assert.equal(store.platformUndoLocked, true);
			store.requestHostUndo();
			assert.equal(calls(), 1);
		}
		store.setState(initGame(2, {}, "undo-store"));
		assert.equal(store.platformUndoLocked, false);
		store.requestHostUndo();
		assert.equal(calls(), 2);
		store.setPlatformUndo(false);
		assert.equal(store.platformUndoLocked, false);
		assert.equal(store.showHostUndo(), false);
	});

	it("releases on timeout or error, and cancels the timeout after an acknowledgment", (t) => {
		t.mock.timers.enable({ apis: ["setTimeout"] });
		const { store } = fixture();
		store.requestHostUndo();
		t.mock.timers.tick(9999);
		assert.equal(store.platformUndoLocked, true);
		t.mock.timers.tick(1);
		assert.equal(store.platformUndoLocked, false);
		assert.match(store.lastError, /timed out/);
		store.clearError();
		store.requestHostUndo();
		store.handleMoveResult({ ok: false, error: "Undo rejected" });
		assert.equal(store.platformUndoLocked, false);
		store.clearError();
		store.requestHostUndo();
		store.setState(initGame(2, {}, "undo-store"));
		t.mock.timers.tick(10000);
		assert.equal(store.platformUndoLocked, false);
		assert.equal(store.lastError, null);
	});

	it("releases and reports a synchronous transport error", () => {
		const { store } = fixture();
		store.configure({
			sendMove: () => true,
			hostUndo: () => {
				throw new Error("offline");
			},
		});
		store.requestHostUndo();
		assert.equal(store.platformUndoLocked, false);
		assert.match(store.lastError, /Could not send/);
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
