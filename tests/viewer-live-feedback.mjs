// Run against the Vite harness: node tests/viewer-live-feedback.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import {
	applyMove,
	captureScenarioReplayBase,
	hexDistance,
	hexKey,
	initGame,
	wrapper,
} from "../packages/engine/dist/index.js";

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
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));

function fixture() {
	const state = initGame(2, {}, "live-feedback-browser");
	state.players[0].name = "England";
	state.players[0].leader = "victoria";
	state.players[0].resources = [];
	state.players[0].techDial = 0;
	state.players[0].techLoopCount = 0;
	for (const slot of state.players[0].focusRow) {
		slot.tradeTokens = 0;
	}
	state.map = {};
	for (let q = -3; q <= 3; q++) {
		for (let r = -3; r <= 3; r++) {
			if (hexDistance({ q, r }, { q: 0, r: 0 }) > 3) {
				continue;
			}
			const key = hexKey({ q, r });
			state.map[key] = { key, coord: { q, r }, terrain: "grassland", tileId: "feedback-fixture" };
		}
	}
	state.map["0,0"].city = { owner: 0, isCapital: true, wonders: [] };
	state.map["3,0"].city = { owner: 1, isCapital: true, wonders: [] };
	state.map["1,0"].resource = "marble";
	state.units = [{ id: "live-army", owner: 0, kind: "army", pos: { q: 0, r: 0 } }];
	state.barbarians = [];
	state.pending = null;
	state.pendingEventIcons = [];
	state.placedTiles = [];
	state.log = [];
	captureScenarioReplayBase(state);
	return state;
}
const before = fixture();
const gained = applyMove(before, { type: "playCulture", targets: [{ q: 1, r: 0 }] }, 0);
const moved = applyMove(
	before,
	{
		type: "playMilitary",
		armyActions: [
			{
				armyId: "live-army",
				path: [
					{ q: 1, r: 0 },
					{ q: 1, r: 1 },
				],
			},
		],
	},
	0
);
const campus = fixture();
campus.map["1,0"].district = { owner: 0, type: "campus" };
delete campus.map["1,0"].resource;
campus.map["2,0"].terrain = "mountain";
campus.pending = { kind: "districtActivation", queue: [{ player: 0, districtKey: "1,0", districtType: "campus" }] };
captureScenarioReplayBase(campus);
const activated = applyMove(campus, { type: "resolveDistrict" }, 0);
const campusUpgrade = structuredClone(campus);
campusUpgrade.players[0].techDial = 2;
captureScenarioReplayBase(campusUpgrade);
const upgradedCampus = applyMove(campusUpgrade, { type: "resolveDistrict" }, 0);
assert.equal(upgradedCampus.pending.kind, "techUpgrade");
const publicState = (state) => wrapper.stripSecret(state, 0);

async function launch(state = before, mode = "2d") {
	await page.evaluate(
		({ state, mode }) => {
			window.newDawn.destroy();
			window.feedbackEmitter = window.newDawn.launch("#app");
			window.feedbackEmitter.emit("preferences", { mapView: mode, sound: false });
			window.feedbackEmitter.emit("player", { index: 0 });
			window.feedbackEmitter.emit("state", state);
		},
		{ state: publicState(state), mode }
	);
	await page.waitForSelector('[data-focus-card="science"]');
	assert.equal(await page.locator("[data-live-feedback]").count(), 0, "Initial load is silent");
}
async function emit(state) {
	await page.evaluate((state) => window.feedbackEmitter.emit("state", state), publicState(state));
}
async function clearNotice() {
	await page.waitForFunction(() => !document.querySelector("[data-live-feedback]"));
}

try {
	await page.route(`${origin}/live-feedback-regression`, (route) =>
		route.fulfill({
			contentType: "text/html",
			body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="app" style="height:100vh"></div><script type="module" src="/src/viewer.ts"></script>',
		})
	);
	await page.goto(`${origin}/live-feedback-regression`, { waitUntil: "networkidle" });

	for (const mode of ["2d", "3d"]) {
		await launch(before, mode);
		await emit(gained);
		await page.waitForSelector("[data-live-feedback]");
		assert.match(await page.locator("[data-live-feedback]").innerText(), /marble/i);
		assert.match(await page.locator("[data-live-feedback]").innerText(), /England/);

		assert.equal(await page.locator(".cnd-live-feedback").evaluate((el) => getComputedStyle(el).pointerEvents), "none");
		const id = await page.locator("[data-live-feedback]").getAttribute("data-live-feedback");
		await emit(structuredClone(gained));
		assert.equal(
			await page.locator("[data-live-feedback]").getAttribute("data-live-feedback"),
			id,
			"Refresh does not duplicate gains"
		);
		await emit(before);
		await clearNotice();
		await emit(gained);
		await page.waitForSelector("[data-live-feedback]");
		await page.evaluate(() => window.feedbackEmitter.emit("replay:start"));
		await clearNotice();
		await page.evaluate(() => window.feedbackEmitter.emit("replay:to", 1));
		await page.evaluate(() => window.feedbackEmitter.emit("replay:end"));
		await clearNotice();
		await launch(campus, mode);
		await emit(activated);
		await page.waitForSelector("[data-live-feedback]");
		assert.match(await page.locator("[data-live-feedback]").innerText(), /\+2.*Tech/i);
		await page.evaluate(() => window.feedbackEmitter.emit("player", { index: 1 }));
		await clearNotice();
	}
	// Prompt-driven idle animation pausing must not hide a real Campus reward.
	await launch(campusUpgrade, "3d");
	await emit(upgradedCampus);
	await page.waitForSelector('[data-prompt-modal="techUpgrade"]');
	await page.waitForSelector('[data-live-callout-hex="1,0"]');
	assert.match(await page.locator("[data-live-feedback]").innerText(), /\+2.*Tech/i);
	// Reduced motion preserves gain information rather than disabling the feature.
	await page.emulateMedia({ reducedMotion: "reduce" });
	await launch(campus, "3d");
	await emit(activated);
	await page.waitForSelector("[data-live-feedback]");
	assert.match(await page.locator("[data-live-feedback]").innerText(), /\+2.*Tech/i);
	assert.equal(await page.locator(".cnd-live-notice").evaluate((el) => getComputedStyle(el).animationName), "none");
	await page.emulateMedia({ reducedMotion: "no-preference" });

	// Actual rendered pieces travel and settle in both map implementations.
	for (const mode of ["2d", "3d"]) {
		await launch(before, mode);
		await page.waitForTimeout(250);
		await emit(moved);
		await page.waitForSelector('[data-live-animation-count]:not([data-live-animation-count="0"])');
		if (mode === "2d") {
			const piece = page.locator('[data-live-entity="unit:live-army"]');
			const first = await piece.getAttribute("transform");
			await page.waitForFunction(
				(initial) =>
					document.querySelector('[data-live-entity="unit:live-army"]')?.getAttribute("transform") !== initial,
				first,
				{ timeout: 2000 }
			);
		}
		await page.waitForSelector('[data-live-animation-count="0"]');
		await page.evaluate(
			(mapView) => window.feedbackEmitter.emit("preferences", { mapView, sound: false }),
			mode === "2d" ? "3d" : "2d"
		);
		await page.waitForTimeout(100);
		assert.equal(
			await page.locator("[data-live-animation-count]").getAttribute("data-live-animation-count"),
			"0",
			"Switching map view does not replay a completed movement"
		);
	}
	await page.emulateMedia({ reducedMotion: "reduce" });
	await launch(before, "3d");
	await emit(moved);
	await page.waitForTimeout(100);
	assert.equal(await page.locator("[data-live-animation-count]").getAttribute("data-live-animation-count"), "0");
	await page.emulateMedia({ reducedMotion: "no-preference" });
	// Responsive, zoom-independent notifications.
	for (const width of [390, 820, 1600]) {
		await page.setViewportSize({ width, height: 1000 });
		await launch(campus, "2d");
		await emit(activated);
		await page.waitForSelector("[data-live-feedback]");
		const bounds = await page.locator("[data-live-feedback]").boundingBox();
		assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width, "Callout fits viewport");
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
	}
	await page.waitForTimeout(4500);
	await clearNotice();
	await page.evaluate(() => window.newDawn.destroy());
	await page.waitForTimeout(100);
	assert.deepEqual(errors, []);
	console.log(
		"Live feedback browser checks passed: real rewards, duplicate/rewind/replay/seat guards, reduced motion, responsive layout, expiry and cleanup."
	);
} finally {
	await browser.close();
}
