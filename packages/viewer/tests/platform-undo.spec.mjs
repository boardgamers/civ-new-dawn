import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	canUseHostUndo,
	EMPTY_PLATFORM_UNDO,
	isHostUndoVisible,
	isPlatformUndoHost,
	listenPlatformUndoMessages,
	mergePlatformUndo,
	parsePlatformUndoMessage,
	remainingUndoSeconds,
} from "../src/lib/platform-undo.ts";

const deadline = Date.now() + 15_000;

function fixture(referrer = "https://boardgamers.space/game/newDawn/1") {
	const listeners = new Set();
	const parent = {};
	const view = {
		parent,
		location: { origin: "https://resources.boardgamers.space", pathname: "/game/new-dawn/1/iframe" },
		document: { referrer },
		addEventListener: (type, callback) => {
			if (type === "message") {
				listeners.add(callback);
			}
		},
		removeEventListener: (type, callback) => {
			if (type === "message") {
				listeners.delete(callback);
			}
		},
	};
	return {
		view,
		listeners,
		emit: (data, overrides = {}) => {
			for (const listener of listeners) {
				listener({ data, source: parent, origin: "https://boardgamers.space", ...overrides });
			}
		},
	};
}

describe("BGS host undo", () => {
	it("merges boolean callbacks and timed messages in either order, without refreshing an elapsed window", () => {
		const timed = mergePlatformUndo(EMPTY_PLATFORM_UNDO, true, deadline);
		assert.deepEqual(mergePlatformUndo(timed, true), timed);
		assert.deepEqual(mergePlatformUndo(mergePlatformUndo(EMPTY_PLATFORM_UNDO, true), true, deadline), timed);
		assert.deepEqual(mergePlatformUndo(timed, true, null), { available: true, expiresAt: null });
		assert.deepEqual(mergePlatformUndo(timed, false), EMPTY_PLATFORM_UNDO);
		const expired = mergePlatformUndo(EMPTY_PLATFORM_UNDO, true, Date.now() - 10);
		assert.deepEqual(mergePlatformUndo(expired, true), expired);
		assert.equal(isHostUndoVisible(expired, eligible), false);
	});

	it("parses both host envelopes, preserving solo null and rejecting invalid payloads", () => {
		for (const type of ["undo:available", "undo:state"]) {
			assert.deepEqual(parsePlatformUndoMessage({ type, available: true, expiresAt: deadline }), {
				available: true,
				expiresAt: deadline,
			});
			assert.deepEqual(parsePlatformUndoMessage({ type, available: true, expiresAt: null }), {
				available: true,
				expiresAt: null,
			});
			assert.deepEqual(parsePlatformUndoMessage({ type, available: false, expiresAt: deadline }), {
				available: false,
				expiresAt: null,
			});
			assert.deepEqual(parsePlatformUndoMessage({ type, available: true, expiresAt: "bad" }), { available: true });
		}
		for (const data of [null, "undo:state", { type: "other", available: true }, { type: "undo:state", available: 1 }]) {
			assert.equal(parsePlatformUndoMessage(data), null);
		}
	});

	it("shows countdown then expires; solo undo has no countdown", () => {
		const undo = { available: true, expiresAt: 2500 };
		assert.equal(remainingUndoSeconds(undo, 1000), 2);
		assert.equal(remainingUndoSeconds(undo, 2499), 1);
		assert.equal(remainingUndoSeconds(undo, 2500), 0);
		assert.equal(isHostUndoVisible(undo, eligible, 2500), false);
		assert.equal(remainingUndoSeconds({ available: true, expiresAt: null }), null);
		assert.equal(isHostUndoVisible({ available: true, expiresAt: null }, eligible), true);
	});

	it("gates replay, analysis/spectator, move and engine pending, ended and duplicate requests", () => {
		const undo = { available: true, expiresAt: null };
		assert.equal(canUseHostUndo(undo, { ...eligible, locked: false }), true);
		for (const key of ["hosted", "replay", "analysis", "spectator", "pending", "ended", "movePending"]) {
			const blocked = { ...eligible, [key]: key === "hosted" ? false : true };
			assert.equal(isHostUndoVisible(undo, blocked), false, key);
		}
		assert.equal(canUseHostUndo(undo, { ...eligible, locked: true }), false);
		assert.equal(isHostUndoVisible(undo, eligible), true, "lock keeps button visible but disabled");
	});

	it("only accepts messages from a trusted parent in a frame and cleans up", () => {
		const host = fixture();
		const updates = [];
		const stop = listenPlatformUndoMessages(host.view, (available, expiresAt) => updates.push([available, expiresAt]));
		host.emit({ type: "undo:available", available: true, expiresAt: deadline });
		host.emit({ type: "undo:state", available: false });
		host.emit({ type: "undo:state", available: true }, { source: {} });
		host.emit({ type: "undo:state", available: true }, { origin: "https://evil.example" });
		assert.deepEqual(updates, [
			[true, deadline],
			[false, null],
		]);
		stop();
		assert.equal(host.listeners.size, 0);
		host.emit({ type: "undo:available", available: true });
		assert.equal(updates.length, 2);
		const direct = fixture();
		direct.view.parent = direct.view;
		assert.equal(isPlatformUndoHost(direct.view), true);
		const stopDirect = listenPlatformUndoMessages(direct.view, (available) => updates.push(available));
		direct.emit({ type: "undo:state", available: true }, { source: direct.view, origin: direct.view.location.origin });
		direct.emit({ type: "undo:state", available: true }, { source: {} });
		direct.emit({ type: "undo:state", available: true }, { source: direct.view, origin: "https://evil.example" });
		assert.deepEqual(updates.at(-1), true);
		assert.equal(updates.length, 3);
		stopDirect();
		assert.equal(direct.listeners.size, 0);
		direct.view.location.pathname = "/playtest";
		assert.equal(isPlatformUndoHost(direct.view), false, "standalone DevBackend remains separate");
	});
});

const eligible = {
	hosted: true,
	replay: false,
	analysis: false,
	spectator: false,
	pending: false,
	ended: false,
	movePending: false,
};
