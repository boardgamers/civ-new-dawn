import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isPlatformHosted, listenForTutorialTheme } from "../src/lib/platform-theme.ts";

function fixture(
	pathname = "/game/new-dawn/1/tutorial/focus-row-and-slots",
	referrer = "https://boardgamers.space/learn"
) {
	const listeners = new Set();
	const view = {
		parent: {},
		location: { pathname, origin: "https://resources.boardgamers.space" },
		addEventListener: (_type, callback) => listeners.add(callback),
		removeEventListener: (_type, callback) => listeners.delete(callback),
	};
	const target = { ownerDocument: { defaultView: view, referrer } };
	return {
		view,
		target,
		listeners,
		emit: (data, overrides = {}) => {
			for (const callback of listeners) {
				callback({ source: view.parent, origin: "https://boardgamers.space", data, ...overrides });
			}
		},
	};
}

describe("Platform-controlled theme", () => {
	it("recognizes BGS game/tutorial wrappers, not standalone or unrelated embedded playtests", () => {
		for (const pathname of ["/game/new-dawn/1/iframe", "/resources/game/new-dawn/1/tutorial/chapter"]) {
			assert.equal(isPlatformHosted(fixture(pathname).view), true);
		}
		assert.equal(isPlatformHosted(fixture("/playtest").view), false);
		const { view } = fixture();
		view.parent = view;
		assert.equal(isPlatformHosted(view), false);
	});

	it("applies initial/live parent themes and ignores spoofed sources, origins and invalid payloads", () => {
		const { target, emit, listeners } = fixture();
		const applied = [];
		const cleanup = listenForTutorialTheme(target, (dark) => applied.push(dark));
		emit({ type: "theme", dark: false });
		emit({ type: "theme", dark: true });
		emit({ type: "theme", dark: false }, { source: {} });
		emit({ type: "theme", dark: false }, { origin: "https://unrelated.example" });
		for (const data of [null, "theme", { type: "theme", dark: "false" }, { type: "other", dark: false }]) {
			emit(data);
		}
		assert.deepEqual(applied, [false, true]);
		cleanup();
		emit({ type: "theme", dark: false });
		assert.equal(listeners.size, 0);
		assert.deepEqual(applied, [false, true]);
	});

	it("supports local BGS hosts and missing referrers without accepting arbitrary origins", () => {
		const local = fixture("/resources/game/new-dawn/1/tutorial/chapter", "http://localhost:3000/learn");
		const applied = [];
		const cleanup = listenForTutorialTheme(local.target, (dark) => applied.push(dark));
		local.emit({ type: "theme", dark: false }, { origin: "http://localhost:3000" });
		assert.deepEqual(applied, [false]);
		cleanup();
		for (const referrer of ["", "not a URL"]) {
			const missing = fixture(undefined, referrer);
			const stop = listenForTutorialTheme(missing.target, (dark) => applied.push(dark));
			missing.emit({ type: "theme", dark: true });
			missing.emit({ type: "theme", dark: false }, { origin: "https://unrelated.example" });
			stop();
		}
		assert.deepEqual(applied, [false, true, true]);
	});
});
