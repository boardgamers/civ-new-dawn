// Run against an existing Vite server: node tests/viewer-exploration-controls.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import {
	applyMove,
	getLegalExplorePlacements,
	initGame,
	MAP_TILE_BY_ID,
	transformTileCoords,
} from "../packages/engine/dist/index.js";
import { getExplorationControls } from "../packages/viewer/src/lib/exploration-controls.ts";

const origin = process.env.VIEWER_URL ?? "http://localhost:5188";
const cache = path.join(os.homedir(), ".cache/ms-playwright");
const executablePath = fs
	.readdirSync(cache)
	.filter((name) => name.startsWith("chromium-"))
	.sort()
	.reverse()
	.map((name) => path.join(cache, name, "chrome-linux64/chrome"))
	.find(fs.existsSync);
const browser = await chromium.launch({
	executablePath,
	headless: true,
	args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-features=LocalNetworkAccessChecks"],
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));

function fixture() {
	const state = initGame(2, {}, "exploration-controls-preview");
	for (const space of Object.values(state.map)) {
		state.pending = {
			kind: "exploreTile",
			player: 0,
			unitId: "preview-caravan",
			unitKind: "caravan",
			edgeCoord: space.coord,
			drawnTileId: "exp_2",
			remainingMoves: 0,
			focusSlotValue: 4,
			cardId: "economy_1",
		};
		const fits = getLegalExplorePlacements(state);
		const controls = getExplorationControls(fits, 0, "A");
		if (controls.rotateLeft && controls.move) {
			return state;
		}
	}
	throw new Error("Fixture must have multiple spots and orientations");
}
const state = fixture();
const fits = getLegalExplorePlacements(state);
const tile = MAP_TILE_BY_ID[state.pending.drawnTileId];

async function launch(viewerSeat = 0, mode = "2d") {
	await page.evaluate(
		async ({ state, viewerSeat, mode }) => {
			window.newDawn.destroy();
			window.testEmitter = window.newDawn.launch("#app");
			window.testState = state;
			window.testMoves = [];
			window.testEmitter.on("move", (move) => {
				window.testMoves.push(structuredClone(move));
				window.testEmitter.emit("move:result", { move, ok: true });
			});
			window.testEmitter.emit("preferences", { mapView: mode });
			window.testEmitter.emit("player", { index: viewerSeat });
			window.testEmitter.emit("state", state);
			window.testUI = await import("/src/lib/ui-helpers.ts");
		},
		{ state, viewerSeat, mode }
	);
	await page.waitForSelector('[data-prompt-modal="exploreTile"]');
}
async function assertPreview(chosen) {
	const coords = transformTileCoords(tile, chosen.side, chosen.anchor, chosen.rotation).map((hex) => ({
		coord: hex.coord,
		terrain: tile.sides[chosen.side][hex.index].terrain,
	}));
	const expected = await page.evaluate(
		(coords) =>
			coords
				.map(({ coord, terrain }) => {
					const { x, y } = window.testUI.hexToPixel(coord);
					return {
						points: window.testUI.hexPolygonPoints(x, y, window.testUI.HEX_SIZE - 1.5),
						label: window.testUI.TERRAIN_LABELS[terrain].slice(0, 6),
					};
				})
				.sort((a, b) => a.points.localeCompare(b.points)),
		coords
	);
	await page.waitForFunction((expected) => {
		const actual = [...document.querySelectorAll('polygon.cnd-hex-pulse[fill-opacity="0.74"]')]
			.map((p) => ({ points: p.getAttribute("points"), label: p.nextElementSibling.textContent.trim() }))
			.sort((a, b) => a.points.localeCompare(b.points));
		return JSON.stringify(actual) === JSON.stringify(expected);
	}, expected);
}

try {
	await page.route(`${origin}/exploration-controls-regression`, (route) =>
		route.fulfill({
			contentType: "text/html",
			body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="app" style="height:100vh"></div><script type="module" src="/src/viewer.ts"></script>',
		})
	);
	await page.goto(`${origin}/exploration-controls-regression`, { waitUntil: "networkidle" });
	for (const width of [390, 820, 1600]) {
		await page.setViewportSize({ width, height: 1000 });
		await launch();
		let selection = { index: 0, side: "A" };
		let controls = getExplorationControls(fits, selection.index, selection.side);
		await assertPreview(controls.chosen);
		const panel = page.locator('[data-prompt-modal="exploreTile"]');
		assert.doesNotMatch(await panel.innerText(), /exp_2|Rot \d|contacts|Previewing placement|Side [AB]|Prev|Next/);
		for (const [action, field] of [
			["flip", "flip"],
			["rotate-right", "rotateRight"],
			["rotate-left", "rotateLeft"],
			["move", "move"],
			["flip", "flip"],
		]) {
			selection = controls[field];
			assert.ok(selection, `${action} must be available in this fixture`);
			const button = page.locator(`[data-explore-action="${action}"]`);
			assert.ok(await button.getAttribute("title"));
			assert.ok((await button.boundingBox()).height >= 44);
			await button.click();
			controls = getExplorationControls(fits, selection.index, selection.side);
			await assertPreview(controls.chosen);
			assert.equal(await page.evaluate(() => window.testMoves.length), 0, "Navigation is only a local preview");
		}
		// Minimize/reopen must preserve the chosen spot, face and orientation.
		await page.locator('[data-prompt-modal="exploreTile"] [data-prompt-minimize]').click();
		await page.locator("[data-restore-prompt]").click();
		await assertPreview(controls.chosen);
		assert.deepEqual(await page.evaluate(() => window.testState), state);
		const panelBounds = await panel.boundingBox();
		assert.ok(panelBounds.x >= 0 && panelBounds.x + panelBounds.width <= width + 1);
		assert.equal(await panel.evaluate((el) => el.scrollWidth > el.clientWidth), false);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
		await page.locator('[data-explore-action="place"]').focus();
		await page.keyboard.press("Enter");
		await page.waitForFunction(() => window.testMoves.length === 1);
		const [move] = await page.evaluate(() => window.testMoves);
		assert.deepEqual(move, {
			type: "placeExploredTile",
			anchor: controls.chosen.anchor,
			rotation: controls.chosen.rotation,
			side: controls.chosen.side,
		});
		const placed = applyMove(structuredClone(state), move, 0);
		for (const hex of transformTileCoords(tile, move.side, move.anchor, move.rotation)) {
			assert.equal(placed.map[hex.key].terrain, tile.sides[move.side][hex.index].terrain);
		}
	}
	await launch(1);
	assert.equal(
		await page.locator("[data-explore-action]").count(),
		0,
		"Other players may observe, not manipulate or confirm"
	);
	// The same controls must work in the 3D view without issuing a game move.
	await launch(0, "3d");
	await page.locator('[data-explore-action="flip"]').click();
	await page.locator('[data-explore-action="rotate-right"]').click();
	assert.equal(await page.evaluate(() => window.testMoves.length), 0);
	assert.deepEqual(errors, []);
	console.log(
		"Exploration flip/rotate/move previews and submitted terrain agree at 390/820/1600px; tooltips, touch targets, keyboard confirmation, spectator guard and 3D controls verified."
	);
} finally {
	await browser.close();
}
