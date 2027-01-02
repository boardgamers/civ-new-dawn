// Run against an existing Vite server: node tests/viewer-trade-token-picker.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { captureScenarioReplayBase, hexKey, hexNeighbors, initGame } from "../packages/engine/dist/index.js";

const origin = process.env.VIEWER_URL ?? "http://localhost:5188";
const executablePath = fs
	.readdirSync(path.join(os.homedir(), ".cache/ms-playwright"))
	.filter((name) => name.startsWith("chromium-"))
	.sort()
	.reverse()
	.map((name) => path.join(os.homedir(), ".cache/ms-playwright", name, "chrome-linux64/chrome"))
	.find(fs.existsSync);
const browser = await chromium.launch({
	executablePath,
	headless: true,
	args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-features=LocalNetworkAccessChecks"],
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));

function fixture(kind = "commercialHub", full = false) {
	const state = initGame(2, {}, "trade-token-browser");
	for (const slot of state.players[0].focusRow) {
		slot.tradeTokens = full ? 3 : slot.focusType === "economy" ? 2 : 0;
	}
	const district = Object.values(state.map).find(
		(space) => space.terrain === "grassland" && !space.city && !space.cityState
	);
	district.district = { owner: 0, type: "commercialHub" };
	const neighbour = hexNeighbors(district.coord)
		.map((coord) => state.map[hexKey(coord)])
		.find(Boolean);
	neighbour.terrain = "water";
	state.pending =
		kind === "commercialHub"
			? { kind: "districtActivation", queue: [{ player: 0, districtKey: district.key, districtType: "commercialHub" }] }
			: { kind: "bonusSlotOne", player: 0 };
	captureScenarioReplayBase(state);
	return state;
}

async function launch(state = fixture(), seat = 0, mode = "2d") {
	await page.evaluate(
		({ state, seat, mode }) => {
			window.newDawn.destroy();
			window.tokenEmitter = window.newDawn.launch("#app");
			window.tokenMoves = [];
			window.tokenEmitter.on("move", (move) => window.tokenMoves.push(structuredClone(move)));
			window.tokenEmitter.emit("preferences", { mapView: mode, sound: false });
			window.tokenEmitter.emit("player", { index: seat === null ? undefined : seat });
			window.tokenEmitter.emit("state", state);
		},
		{ state, seat, mode }
	);
	await page.waitForSelector("[data-prompt-modal]");
}
const focusCard = (focus) => page.locator(`[data-focus-card="${focus}"]`);
const confirm = () => page.locator("[data-token-confirm]");
async function noMoves() {
	assert.equal(await page.evaluate(() => window.tokenMoves.length), 0);
}

try {
	await page.route(`${origin}/trade-token-regression`, (route) =>
		route.fulfill({
			contentType: "text/html",
			body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="app" style="height:100vh"></div><script type="module" src="/src/viewer.ts"></script>',
		})
	);
	await page.goto(`${origin}/trade-token-regression`, { waitUntil: "networkidle" });
	for (const width of [390, 820, 1600]) {
		await page.setViewportSize({ width, height: 900 });
		await launch();
		assert.equal(await page.locator("[data-focus-card]").count(), 6);
		assert.equal(await page.locator("[data-prompt-modal] select").count(), 0);
		assert.equal(await confirm().isDisabled(), true);
		await focusCard("economy").focus();
		await page.keyboard.press("Enter");
		await page.waitForFunction(
			() => document.querySelector('[data-focus-card="economy"]').getAttribute("aria-pressed") === "true"
		);
		await noMoves();
		assert.match(await focusCard("economy").innerText(), /2\/3[\s\S]*Chosen[\s\S]*\+1 → 3\/3/);
		assert.equal(await confirm().isDisabled(), true, "The second Hub token needs an explicit recipient");
		assert.doesNotMatch(await focusCard("military").innerText(), /Auto \+1/);
		await focusCard("military").click();
		assert.match(await focusCard("military").innerText(), /Chosen[\s\S]*\+1 → 1\/3/);
		await focusCard("science").hover();
		assert.equal(
			await page.locator("[data-hover-impact], .cnd-focus-card.will-shift, .cnd-focus-card.hovered").count(),
			0
		);
		const panel = page.locator("[data-prompt-modal]");
		const panelBounds = await panel.boundingBox();
		const rowBounds = await page.locator(".cnd-focus-dock").boundingBox();
		assert.ok(panelBounds.y + panelBounds.height <= rowBounds.y + 1, "Reward prompt never covers the existing cards");
		assert.ok(panelBounds.x >= 0 && panelBounds.x + panelBounds.width <= width + 1);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
		await page.locator("[data-prompt-minimize]").click();
		assert.equal(await focusCard("economy").isDisabled(), true);
		await page.locator("[data-restore-prompt]").click();
		assert.equal(await focusCard("economy").getAttribute("aria-pressed"), "true");
		await confirm().focus();
		await page.keyboard.press("Enter");
		await page.waitForFunction(() => window.tokenMoves.length === 1);
		assert.deepEqual(await page.evaluate(() => window.tokenMoves), [
			{ type: "resolveDistrict", targetFocus: "economy", targetFocuses: ["economy", "military"] },
		]);
		assert.equal(await focusCard("economy").isDisabled(), true, "movePending guards the row");
		assert.equal(await confirm().isDisabled(), true, "movePending guards confirmation");
	}

	await launch(fixture("commercialHub", true));
	await focusCard("science").click();
	assert.equal(await confirm().isDisabled(), true);
	await focusCard("science").click();
	assert.match(await confirm().innerText(), /0 gained, 2 lost/);
	assert.equal(await confirm().isDisabled(), false);
	await noMoves();

	// New district and seat/history transitions must not carry a previous choice forward.
	const state = fixture();
	await launch(state);
	await focusCard("culture").click();
	const next = structuredClone(state);
	const other = Object.values(next.map).find(
		(space) => space.key !== next.pending.queue[0].districtKey && space.terrain === "grassland"
	);
	other.district = { owner: 0, type: "commercialHub" };
	next.pending.queue[0].districtKey = other.key;
	await page.evaluate((state) => window.tokenEmitter.emit("state", state), next);
	await page.waitForFunction(() => document.querySelector("[data-token-confirm]").disabled);
	assert.equal(await page.locator('[data-focus-card][aria-pressed="true"]').count(), 0);
	await focusCard("science").click();
	await page.evaluate(() => window.tokenEmitter.emit("player", { index: 1 }));
	await page.waitForFunction(() => !document.querySelector("[data-token-confirm]"));
	await page.evaluate(() => window.tokenEmitter.emit("player", { index: 0 }));
	await page.waitForSelector("[data-token-confirm]");
	assert.equal(await confirm().isDisabled(), true);
	await focusCard("science").click();
	await page.evaluate(() => window.tokenEmitter.emit("replay:start"));
	await page.waitForFunction(() => !document.querySelector("[data-token-confirm]"));
	assert.equal(await focusCard("science").isDisabled(), true);
	await page.evaluate(() => window.tokenEmitter.emit("replay:end"));
	await page.waitForSelector("[data-token-confirm]");
	assert.equal(await confirm().isDisabled(), true);
	await noMoves();

	for (const seat of [1, null]) {
		await launch(state, seat);
		assert.equal(await page.locator("[data-token-confirm]").count(), 0);
		assert.equal(await page.locator("[data-focus-card]:not(:disabled)").count(), 0);
	}

	for (const mode of ["2d", "3d"]) {
		await launch(fixture("bonusSlotOne"), 0, mode);
		assert.equal(await page.locator("[data-prompt-modal] select, .cnd-modal-backdrop").count(), 0);
		assert.match(await page.locator("[data-prompt-modal]").innerText(), /Resolve Slot-1/);
		await focusCard("culture").click();
		assert.equal(await confirm().isDisabled(), true);
		await focusCard("culture").click();
		assert.match(await focusCard("culture").innerText(), /\+2 → 2\/3/);
		await focusCard("science").click();
		assert.match(await page.locator("[data-token-selection]").innerText(), /Culture \+ Science/);
		await page.locator("[data-token-undo]").click();
		assert.equal(await confirm().isDisabled(), true);
		await focusCard("growth").click();
		await page.locator("[data-token-reset]").click();
		assert.equal(await page.locator('[data-focus-card][aria-pressed="true"]').count(), 0);
		await focusCard("science").click();
		await focusCard("growth").click();
		await noMoves();
		await confirm().click();
		await page.waitForFunction(() => window.tokenMoves.length === 1);
		assert.deepEqual(await page.evaluate(() => window.tokenMoves), [
			{ type: "resolveBonusSlotOne", choice: "tokens", tokenTargets: ["science", "growth"] },
		]);
	}
	assert.deepEqual(errors, []);
	console.log(
		"Trade Token picking verified at 390/820/1600px: keyboard selection/confirmation, no action/hover, explicit two-token allocation and cap/loss, no moves before confirm, pending/seat/replay guards, draft resets, and Capitalism undo/reset in 2D and 3D."
	);
} finally {
	await browser.close();
}
