// Run against an already-running Vite viewer: node tests/viewer-panels.mjs
// No shared browser, dev-backend state, or server process is modified.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import {
	applyMove,
	getExpectedActor,
	getFocusSlot,
	hexNeighbors,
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
	.flatMap((name) => ["chrome-linux64/chrome", "chrome-linux/chrome"].map((suffix) => path.join(cache, name, suffix)))
	.find((candidate) => fs.existsSync(candidate));
const browser = await chromium.launch({
	headless: true,
	executablePath,
	args: ["--use-gl=angle", "--use-angle=swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.setDefaultTimeout(10000);
let state = initGame(2, {}, "panel-regression");
const science = getFocusSlot(state.players[0], "science");
state.players[0].focusRow = [science, ...state.players[0].focusRow.filter((slot) => slot !== science)];
state.players[0].techDial = 2;
// A long journal lets the regression exercise scroll preservation without a long AI game.
state.log = Array.from({ length: 60 }, () => structuredClone(state.log[0]));
const submitted = [];
const moveErrors = [];

async function pushState(nextState, seat = getExpectedActor(nextState) ?? 0) {
	state = nextState;
	await page.evaluate(
		({ state, seat }) => {
			window.__panelEmitter.emit("player", { index: seat });
			window.__panelEmitter.emit("state", state);
		},
		{ state: wrapper.stripSecret(state, seat), seat }
	);
}

// Wait for ResizeObserver shelf measurements and finite entrance animations, not
// just DOM visibility (a clipped/covered control can still be "visible").
async function settlePanel(panel) {
	await panel.evaluate(async (element) => {
		await Promise.all(
			element
				.getAnimations({ subtree: true })
				.filter((animation) => animation.effect.getTiming().iterations !== Infinity)
				.map((animation) => animation.finished.catch(() => {}))
		);
		await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
	});
}

async function assertReachable(control) {
	await control.scrollIntoViewIfNeeded();
	const result = await control.evaluate((element) => {
		const box = element.getBoundingClientRect();
		const main = document.querySelector(".cnd-main").getBoundingClientRect();
		return {
			label: element.getAttribute("aria-label") || element.textContent.trim(),
			insideMain: box.top >= main.top && box.bottom <= main.bottom && box.left >= main.left && box.right <= main.right,
			hit: [
				[0.5, 0.5],
				[0.25, 0.25],
				[0.75, 0.75],
			].every(([x, y]) => element.contains(document.elementFromPoint(box.x + box.width * x, box.y + box.height * y))),
		};
	});
	assert.equal(result.insideMain, true, `${result.label} must fit inside the clipped main area`);
	assert.equal(result.hit, true, `${result.label} must receive pointer hits, not a restore chip/overlay`);
}

async function assertPanelAboveShelf(panel, headerSelector) {
	await settlePanel(panel);
	const layout = await panel.evaluate((element, headerSelector) => {
		const box = element.getBoundingClientRect();
		const header = element.querySelector(headerSelector).getBoundingClientRect();
		const main = document.querySelector(".cnd-main").getBoundingClientRect();
		const shelf = document.querySelector(".cnd-minimized-panels").getBoundingClientRect();
		return {
			panelInMain: box.top >= main.top && box.bottom <= main.bottom,
			headerInMain: header.top >= main.top && header.bottom <= main.bottom,
			aboveShelf: box.bottom <= shelf.top,
		};
	}, headerSelector);
	assert.deepEqual(
		layout,
		{ panelInMain: true, headerInMain: true, aboveShelf: true },
		"Panel and header must remain on-screen above the measured restore shelf"
	);
}

try {
	await page.route(`${origin}/panel-regression`, (route) =>
		route.fulfill({
			contentType: "text/html",
			body: '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="app"></div><script type="module" src="/src/viewer.ts"></script></body></html>',
		})
	);
	await page.exposeFunction("__panelMove", (move) => {
		try {
			state = applyMove(state, move, getExpectedActor(state));
			submitted.push(move);
			const seat = getExpectedActor(state) ?? 0;
			return { ok: true, state: wrapper.stripSecret(state, seat), seat };
		} catch (error) {
			moveErrors.push(error.message);
			return { ok: false, error: error.message };
		}
	});
	await page.goto(`${origin}/panel-regression`, { waitUntil: "networkidle" });
	await page.waitForFunction(() => !!window.newDawn);
	await page.evaluate(() => {
		const emitter = window.newDawn.launch("#app");
		window.__panelEmitter = emitter;
		emitter.on("move", async (move) => {
			const result = await window.__panelMove(structuredClone(move));
			emitter.emit("move:result", { move, ok: result.ok, error: result.error });
			if (result.ok) {
				emitter.emit("player", { index: result.seat });
				emitter.emit("state", result.state);
			}
		});
		emitter.emit("preferences", { mapView: "2d" });
	});
	await pushState(state);
	await page.locator('[data-map-view-active="2d"]').waitFor();
	await page.locator('[data-focus-card="science"]').click();
	await page.locator("[data-confirm-action]").click();
	const prompt = page.locator('[data-prompt-modal="techUpgrade"]');
	await prompt.waitFor();
	assert.equal(state.pending.kind, "techUpgrade");
	const pendingBefore = structuredClone(state.pending);
	const movesBefore = submitted.length;
	await prompt.locator(".cnd-upgrade-grid").evaluate((element) => {
		element.scrollTop = 90;
		window.__upgradeNode = element;
	});
	const promptScroll = await prompt.locator(".cnd-upgrade-grid").evaluate((element) => element.scrollTop);
	assert.ok(promptScroll > 0);

	// Regression: a newer Journal is hit-testable above the mandatory prompt's blur.
	await page.locator('[data-drawer-btn="journal"]').click();
	const journal = page.locator('[data-drawer="journal"]');
	await journal.getByRole("button", { name: "Moves", exact: true }).click();
	assert.match(
		await journal.getByRole("button", { name: "Moves", exact: true }).getAttribute("class"),
		/cnd-btn-primary/
	);
	assert.equal(
		await journal.evaluate((element) => {
			const box = element.getBoundingClientRect();
			return (
				element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + 100)) &&
				Number(getComputedStyle(element).zIndex) >
					Number(getComputedStyle(document.querySelector("[data-prompt-panel]")).zIndex)
			);
		}),
		true,
		"Journal must be above the backdrop, not behind its blur"
	);
	await page.screenshot({ path: "/tmp/cnd-panels-journal-foreground.png" });
	await journal.getByRole("button", { name: /^All/ }).click();
	await journal.locator(".cnd-drawer-body").evaluate((element) => {
		element.scrollTop = 140;
		window.__journalNode = element;
	});
	const journalScroll = await journal.locator(".cnd-drawer-body").evaluate((element) => element.scrollTop);
	assert.ok(journalScroll > 0);
	await journal.getByRole("button", { name: "Minimize drawer" }).click();
	assert.equal(await journal.isVisible(), false);
	await page.locator('[data-restore-drawer="journal"]').click();
	assert.equal(await journal.locator(".cnd-drawer-body").evaluate((element) => element === window.__journalNode), true);
	assert.equal(await journal.locator(".cnd-drawer-body").evaluate((element) => element.scrollTop), journalScroll);
	await journal.getByRole("button", { name: "Minimize drawer" }).click();

	// Wonder affordability is informational even while the mandatory upgrade
	// locks building. Discounts lower Cost, never increase Production.
	await page.locator('[data-drawer-btn="wonders"]').click();
	const wonders = page.locator('[data-drawer="wonders"]');
	assert.equal(await wonders.locator("[data-wonder-affordability]").count(), 4);
	assert.equal(await wonders.locator("[data-drawer-build-wonder]").count(), 0);
	const scientificMeter = wonders.locator('[data-wonder-affordability="scientific"]');
	const originalProduction = Number(await scientificMeter.getAttribute("data-production"));
	const originalCost = Number(await scientificMeter.getAttribute("data-cost"));
	if (originalProduction < originalCost) {
		assert.ok((await scientificMeter.innerText()).includes(`Need ${originalCost - originalProduction}`));
	}
	assert.match(
		await scientificMeter.getAttribute("title"),
		/current Industry slot\/card.*eligible owned Resource tokens.*matching reusable Natural Wonder resources.*available Industry Trade Tokens/
	);
	assert.match(await scientificMeter.getAttribute("title"), /Not a stored Production balance/);
	const beforeDiscountFixture = structuredClone(state);
	const discountedFixture = structuredClone(state);
	discountedFixture.wonderMarket.scientific.discount += 20;
	await pushState(discountedFixture);
	await page.waitForFunction(
		() => Number(document.querySelector('[data-wonder-affordability="scientific"]').dataset.cost) === 0
	);
	assert.equal(Number(await scientificMeter.getAttribute("data-production")), originalProduction);
	assert.equal(Number(await scientificMeter.getAttribute("data-cost")), 0);
	assert.equal(Number(await scientificMeter.getAttribute("data-printed-cost")), originalCost);
	assert.match(await scientificMeter.innerText(), /Affordable/);
	assert.equal(
		await wonders.locator("[data-drawer-build-wonder]").count(),
		0,
		"Affordable must not unlock building through a pending choice"
	);
	const occupiedFixture = structuredClone(state);
	for (const space of Object.values(occupiedFixture.map)) {
		if (space.city?.owner === 0) {
			space.city.wonders = [occupiedFixture.wonderMarket.cultural.wonderId];
		}
	}
	await pushState(occupiedFixture);
	await scientificMeter.getByText("Needs a free city", { exact: true }).waitFor();
	await pushState(beforeDiscountFixture);
	await page.screenshot({ path: "/tmp/cnd-panels-wonder-meter-pending.png" });
	await wonders.getByRole("button", { name: "Minimize drawer" }).click();

	// Minimize never submits or unlocks normal Focus actions; the exposed board pans.
	await prompt.getByRole("button", { name: "Minimize prompt" }).click();
	assert.equal(await prompt.isVisible(), false);
	assert.equal(await page.locator("[data-restore-prompt]").isVisible(), true);
	assert.equal(await page.locator("[data-focus-card]:not(:disabled)").count(), 0);
	const map = page.locator('[data-map-view-active="2d"]');
	const transform = () => page.locator(".cnd-map-svg > g").first().getAttribute("transform");
	const beforePan = await transform();
	const mapBox = await map.boundingBox();
	await page.mouse.move(mapBox.x + mapBox.width / 2, mapBox.y + mapBox.height / 2);
	await page.mouse.down();
	await page.mouse.move(mapBox.x + mapBox.width / 2 + 110, mapBox.y + mapBox.height / 2 + 45, { steps: 12 });
	await page.mouse.up();
	assert.notEqual(await transform(), beforePan);
	assert.deepEqual(state.pending, pendingBefore);
	assert.equal(submitted.length, movesBefore);
	// Repeated state notifications must not unexpectedly restore a minimized choice.
	await pushState(structuredClone(state));
	assert.equal(await prompt.isVisible(), false);
	await page.screenshot({ path: "/tmp/cnd-panels-minimized-map.png" });
	// The same minimized state also leaves the 3D board's pan controls usable.
	await page.locator('[data-map-view="3d"]').click();
	await page.locator('[data-map-3d-canvas="true"]').waitFor();
	const capitalFlag = page.locator('[data-map-flag="capital"]').first();
	await page.waitForFunction(() =>
		document.querySelector('[data-map-flag="capital"]')?.style.transform.includes("translate3d")
	);
	const before3dPan = await capitalFlag.getAttribute("style");
	await page.mouse.move(mapBox.x + mapBox.width / 2, mapBox.y + mapBox.height / 2);
	await page.mouse.down();
	await page.mouse.move(mapBox.x + mapBox.width / 2 + 100, mapBox.y + mapBox.height / 2 + 40, { steps: 12 });
	await page.mouse.up();
	await page.waitForFunction(
		(before) => document.querySelector('[data-map-flag="capital"]').getAttribute("style") !== before,
		before3dPan
	);
	assert.deepEqual(state.pending, pendingBefore);
	assert.equal(submitted.length, movesBefore);
	await page.locator('[data-map-view="2d"]').click();
	await page.locator("[data-restore-prompt]").click();
	assert.equal(await prompt.locator(".cnd-upgrade-grid").evaluate((element) => element === window.__upgradeNode), true);
	assert.equal(await prompt.locator(".cnd-upgrade-grid").evaluate((element) => element.scrollTop), promptScroll);
	assert.deepEqual(state.pending, pendingBefore);
	await prompt.locator(".cnd-upgrade-opt").first().click();
	await prompt.waitFor({ state: "detached" });
	assert.equal(state.pending, null);
	assert.equal(submitted.at(-1).type, "upgradeFocusCard");

	// Switching auxiliary windows minimizes rather than destroys their contents.
	await page.locator('[data-restore-drawer="journal"]').click();
	await journal.locator(".cnd-drawer-body").evaluate((element) => {
		element.scrollTop = 0;
	});
	await journal.getByRole("button", { name: "Moves", exact: true }).click();
	await page.locator('[data-drawer-btn="wonders"]').click();
	assert.equal(await journal.isVisible(), false);
	await page.locator('[data-restore-drawer="journal"]').click();
	assert.match(
		await journal.getByRole("button", { name: "Moves", exact: true }).getAttribute("class"),
		/cnd-btn-primary/
	);
	assert.equal(await page.locator('[data-restore-drawer="wonders"]').isVisible(), true);
	await journal.getByRole("button", { name: "Close drawer" }).click();

	// A docked mandatory prompt retains its selection; new choices auto-restore.
	const districtState = initGame(2, {}, "panel-district");
	const capital = Object.values(districtState.map).find((space) => space.city?.owner === 0);
	districtState.pending = {
		kind: "districtActivation",
		queue: [{ player: 0, districtKey: capital.key, districtType: "commercialHub" }],
	};
	await pushState(districtState);
	const district = page.locator('[data-prompt-modal="districtActivation"]');
	await district.waitFor();
	await district.locator("select").selectOption("science");
	await district.getByRole("button", { name: "Minimize prompt" }).click();
	await page.locator("[data-restore-prompt]").click();
	assert.equal(await district.locator("select").inputValue(), "science");
	await district.getByRole("button", { name: "Minimize prompt" }).click();
	const nextDistrict = structuredClone(districtState);
	nextDistrict.pending.queue[0].districtType = "theaterSquare";
	await page.locator('[data-restore-drawer="wonders"]').click();
	await pushState(nextDistrict);
	await district.waitFor();
	assert.equal(
		await page
			.locator('[data-drawer="wonders"]')
			.evaluate(
				(element) =>
					Number(getComputedStyle(element).zIndex) <
					Number(getComputedStyle(document.querySelector("[data-prompt-panel]")).zIndex)
			),
		true,
		"A newly changed prompt must come forward over an older drawer"
	);
	// Bring the drawer forward again before minimizing it.
	await page.locator('[data-drawer-btn="wonders"]').click();
	await page.locator('[data-drawer="wonders"]').getByRole("button", { name: "Minimize drawer" }).click();
	const countBeforeInspection = submitted.length;
	await district.getByRole("button", { name: "Minimize prompt" }).click();
	const adjacent = hexNeighbors(capital.coord)
		.map(hexKey)
		.find((key) => nextDistrict.map[key] && nextDistrict.map[key].terrain !== "water");
	await page.locator(`[data-hex-key="${adjacent}"]`).dispatchEvent("click");
	assert.equal(submitted.length, countBeforeInspection, "Minimized district map clicks must inspect, not resolve");
	assert.deepEqual(state.pending, nextDistrict.pending);

	// Compact layouts: both restored prompt controls and the shelf remain reachable.
	await page.setViewportSize({ width: 390, height: 844 });
	await page.locator("[data-restore-prompt]").click();
	await district.getByRole("button", { name: "Minimize prompt" }).click();
	await page.locator('[data-restore-drawer="wonders"]').click();
	await page.locator('[data-drawer="wonders"]').getByRole("button", { name: "Minimize drawer" }).click();
	assert.equal(await page.locator("[data-restore-prompt]").isVisible(), true);
	assert.equal(await page.locator('[data-restore-drawer="wonders"]').isVisible(), true);
	// Several minimized windows wrap into multiple shelf rows. Normal action
	// controls must not sit underneath those high-z-index restore buttons.
	const trayState = initGame(2, {}, "panel-tray-shelf");
	getFocusSlot(trayState.players[0], "science").tradeTokens = 2;
	await pushState(trayState);
	const drawerIds = ["eventDial", "victory", "wonders", "players", "journal"];
	for (const drawerId of drawerIds) {
		await page.locator(`[data-drawer-btn="${drawerId}"]`).click();
		await page.locator(`[data-drawer="${drawerId}"]`).getByRole("button", { name: "Minimize drawer" }).click();
	}
	const shelf = page.getByRole("navigation", { name: "Minimized windows" });
	await settlePanel(shelf);
	assert.equal(await shelf.locator("button").count(), drawerIds.length);
	assert.ok(
		await shelf
			.locator("button")
			.evaluateAll(
				(buttons) => new Set(buttons.map((button) => Math.round(button.getBoundingClientRect().top))).size > 1
			),
		"Fixture must exercise multiple wrapped restore-chip rows"
	);

	await page.locator('[data-focus-card="industry"]').click();
	const tray = page.locator("[data-action-tray]");
	await assertPanelAboveShelf(tray, ".cnd-tray-top");
	const buildWonder = tray.getByRole("button", { name: /^Build Wonder/ });
	await assertReachable(buildWonder);
	await buildWonder.click();
	assert.match(await buildWonder.getAttribute("class"), /active/);
	assert.equal(await tray.locator(".cnd-wonder-mini").count(), 4);
	await page.setViewportSize({ width: 390, height: 640 });
	await assertPanelAboveShelf(tray, ".cnd-tray-top");
	assert.ok(
		await tray.locator(".cnd-tray-body").evaluate((element) => element.scrollHeight > element.clientHeight),
		"Short action tray must keep its body scrollable above the shelf"
	);
	for (const control of await tray.locator("button, select").all()) {
		await assertReachable(control);
	}
	await tray.locator(".cnd-wonder-mini").last().click();
	assert.match(await tray.locator(".cnd-wonder-mini").last().getAttribute("class"), /active/);
	await tray.getByTitle("Cancel action selection", { exact: true }).click();
	await tray.waitFor({ state: "detached" });

	// Exercise the token controls plus Cancel and Confirm, not only panel CSS.
	await page.setViewportSize({ width: 390, height: 844 });
	await page.locator('[data-focus-card="science"]').click();
	await assertPanelAboveShelf(tray, ".cnd-tray-top");
	for (const control of await tray.locator("button, select").all()) {
		await assertReachable(control);
	}
	await tray.getByRole("button", { name: "Spend more trade tokens" }).click();
	assert.equal(await tray.locator(".cnd-tok-val").innerText(), "1/2");
	await tray.getByRole("button", { name: "Spend fewer trade tokens" }).click();
	assert.equal(await tray.locator(".cnd-tok-val").innerText(), "0/2");
	for (const drawerId of drawerIds) {
		const restore = page.locator(`[data-restore-drawer="${drawerId}"]`);
		await assertReachable(restore);
		await restore.click();
		const restored = page.locator(`[data-drawer="${drawerId}"]`);
		assert.equal(await restored.isVisible(), true);
		await restored.getByRole("button", { name: "Minimize drawer" }).click();
	}
	await assertPanelAboveShelf(tray, ".cnd-tray-top");
	const beforeTrayConfirm = submitted.length;
	await assertReachable(tray.locator("[data-confirm-action]"));
	await tray.locator("[data-confirm-action]").click();
	await tray.waitFor({ state: "detached" });
	assert.equal(submitted.length, beforeTrayConfirm + 1);
	assert.equal(submitted.at(-1).type, "playScience");

	// A docked prompt can be taller than the space left above a wrapped shelf on
	// a short phone viewport. Its cap must reserve the same space as its bottom
	// offset; scrolling must expose every choice without clipping the header.
	await page.setViewportSize({ width: 390, height: 600 });
	await pushState(structuredClone(districtState));
	await district.waitFor();
	await assertPanelAboveShelf(district, ".cnd-dock-head");
	assert.ok(
		await district.evaluate((element) => element.scrollHeight > element.clientHeight),
		"Short viewport fixture must exercise the dock's height cap and scrolling"
	);
	for (const control of await district.locator("button, select").all()) {
		await assertReachable(control);
	}
	await district.locator("select").selectOption("industry");
	await assertReachable(district.getByRole("button", { name: "Minimize prompt" }));
	const beforeDockMinimize = submitted.length;
	await district.getByRole("button", { name: "Minimize prompt" }).click();
	assert.equal(await district.isVisible(), false);
	assert.equal(submitted.length, beforeDockMinimize);
	await assertReachable(page.locator("[data-restore-prompt]"));
	await page.locator("[data-restore-prompt]").click();
	await assertPanelAboveShelf(district, ".cnd-dock-head");
	assert.equal(await district.locator("select").inputValue(), "industry");
	const collect = district.getByRole("button", { name: "Collect Trade Tokens" });
	await assertReachable(collect);
	await collect.click();
	await district.waitFor({ state: "detached" });
	assert.equal(submitted.length, beforeDockMinimize + 1);
	assert.equal(submitted.at(-1).type, "resolveDistrict");
	assert.equal(submitted.at(-1).targetFocus, "industry");
	assert.equal(state.pending, null);
	assert.deepEqual(moveErrors, []);
	assert.deepEqual(errors, []);
	console.log(
		"PASS: latest-opened Journal above prompt, prompt/drawer minimize + restore, DOM/scroll/filter/choice preservation, 2D/3D board pan, mandatory action gating, legal upgrade completion, new-choice restore, wrapped mobile chips + hit-tested action controls, short dock/tray scrolling + reachable headers, persistent Wonder affordability + single-counted discounts + free-city requirement"
	);
} finally {
	await browser.close();
}
