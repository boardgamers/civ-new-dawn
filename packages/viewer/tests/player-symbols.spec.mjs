import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { PLAYER_SYMBOL_IDS, PLAYER_SYMBOLS, playerSymbolSvg } from "@boardgamers/protocol/player-symbols";
import { initGame } from "civ-new-dawn-engine";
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
				source: compile(readFileSync(new URL(url), "utf8"), {
					filename: new URL(url).pathname,
					generate: "server",
				}).js.code,
			};
		}
		return nextLoad(url, context);
	},
});
const { default: Badge } = await import("../src/components/PlayerSymbolBadge.svelte");
const { default: TopBar } = await import("../src/components/TopBar.svelte");
const { default: HexMap } = await import("../src/components/HexMap.svelte");

function stateFixture() {
	const state = initGame(2, {}, "player-symbols");
	state.players[0].name = "ariallito";
	state.players[0].leader = "tomyris";
	state.pending = { kind: "techUpgrade", player: 0, unlockedTier: 3, remainingUpgrades: [] };
	const space = Object.values(state.map).find((s) => !s.city && !s.cityState && !s.fort);
	space.control = { owner: 0, reinforced: false };
	state.units = [{ id: "symbol-army", kind: "army", owner: 0, pos: space.coord }];
	return state;
}

function header(state, viewerSeat = 1, replayActive = false) {
	return render(TopBar, {
		props: {
			state,
			viewedPlayer: state.players[viewerSeat ?? 0],
			viewerSeat,
			preferences: { colorBlind: true },
			activeDrawer: null,
			darkTheme: true,
			hostUndoVisible: false,
			hostUndoLocked: false,
			hostUndoSeconds: null,
			onHostUndo() {},
			mapView: "3d",
			replayActive,
			onToggleDrawer() {},
			onToggleTheme() {},
			onSetMapView() {},
		},
	}).body;
}

describe("compact player symbols", () => {
	for (const id of PLAYER_SYMBOL_IDS) {
		it(`renders the complete protocol ${id} in its original canvas with inner padding`, () => {
			const body = render(Badge, { props: { seat: 0, size: 14, preferences: { bgs: { playerSymbols: [id] } } } }).body;
			const canvas = playerSymbolSvg(id).match(/viewBox="([^"]+)"/)[1];
			assert.ok(body.includes(`viewBox="${canvas}"`));
			assert.ok(body.includes(`d="${PLAYER_SYMBOLS[id].path}"`));
			assert.match(body, /width="10" height="10"/);
			assert.match(body, /width:14px;height:14px/);
			assert.ok(body.includes(`data-player-symbol="${id}"`));
		});
	}
	it("uses the same canvas for both 2D structure and unit markers", () => {
		const body = render(HexMap, {
			props: { state: stateFixture(), preferences: { colorBlind: true }, highlights: new Map(), onHexClick() {} },
		}).body;
		const symbols = [...body.matchAll(/data-cb-(hex|unit)-symbol="[^"]+"[\s\S]*?<svg([^>]+)>/g)];
		assert.ok(symbols.some((s) => s[1] === "hex"));
		assert.ok(symbols.some((s) => s[1] === "unit"));
		for (const symbol of symbols) {
			assert.match(symbol[2], /viewBox="0 0 24 24"/);
		}
	});
});

describe("simplified turn header", () => {
	it("keeps the player name and removes the parenthesized leader and pending chip", () => {
		const body = header(stateFixture());
		assert.match(body, /<strong\b[^>]*>ariallito<\/strong>/);
		assert.doesNotMatch(body, /\(Tomyris\)|cnd-pending-tag|Tech Upgrade III/);
		assert.match(body, /data-tech-pill/);
	});
	it("retains own-turn, ended, cancelled, and replay status", () => {
		const state = stateFixture();
		assert.match(header(state, 0), /Your Turn/);
		assert.match(header(state, 1, true), /REPLAY/);
		state.ended = true;
		assert.match(header(state), /Game Ended/);
		state.cancelled = true;
		assert.match(header(state), /Game Cancelled/);
	});
});
