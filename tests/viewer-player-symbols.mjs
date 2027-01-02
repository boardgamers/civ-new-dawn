// Run against Vite: node tests/viewer-player-symbols.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { applyMove, initGame, wrapper } from "../packages/engine/dist/index.js";

const origin = process.env.VIEWER_URL ?? "http://localhost:5188";
const cache = path.join(os.homedir(), ".cache/ms-playwright");
const executablePath = fs
	.readdirSync(cache)
	.filter((n) => n.startsWith("chromium-"))
	.sort()
	.reverse()
	.map((n) => path.join(cache, n, "chrome-linux64/chrome"))
	.find(fs.existsSync);
const browser = await chromium.launch({
	executablePath,
	headless: true,
	args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-features=LocalNetworkAccessChecks"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => {
	if (message.type() === "error") {
		errors.push(message.text());
	}
});
const state = initGame(2, {}, "player-symbol-browser");
state.players[0].name = "ariallito";
state.players[0].leader = "tomyris";
state.round = 8;
state.eventDial = 1;
state.map = Object.fromEntries(
	[
		[0, 0],
		[1, 0],
		[2, 0],
		[3, 0],
		[0, 1],
		[1, 1],
		[2, 1],
		[2, -1],
	].map(([q, r]) => [`${q},${r}`, { key: `${q},${r}`, coord: { q, r }, tileId: "symbols", terrain: "grassland" }])
);
state.map["0,0"].city = { owner: 0, isCapital: true, wonders: [] };
state.map["3,0"].city = { owner: 1, isCapital: true, wonders: [] };
state.map["1,0"].control = { owner: 0, reinforced: false };
state.map["1,1"].control = { owner: 1, reinforced: false };
state.map["2,0"].district = { owner: 1, type: "campus" };
state.map["2,-1"].fort = { owner: 0 };
state.units = [{ id: "symbol-army", kind: "army", owner: 0, pos: { q: 0, r: 1 } }];
state.barbarians = [];
const pending = structuredClone(state);
pending.pending = { kind: "techUpgrade", player: 0, unlockedTier: 3, remainingUpgrades: [] };

async function preferences(mode, id = "circle", colorBlind = true) {
	await page.evaluate(
		({ mode, id, colorBlind }) =>
			window.symbolEmitter.emit("preferences", {
				mapView: mode,
				colorBlind,
				sound: false,
				bgs: {
					players: [{ pro: false }, { pro: false }],
					playerSymbols: [id, "triangle"],
					playerColors: ["#ccb127", "#97dc35"],
				},
			}),
		{ mode, id, colorBlind }
	);
}
async function geometry() {
	return page.evaluate(() =>
		[...document.querySelectorAll("[data-player-symbol] svg, [data-cb-hex-symbol] svg, [data-cb-unit-symbol] svg")].map(
			(svg) => {
				const shape = svg.querySelector("path");
				const bounds = shape.getBBox();
				const parent = svg.parentElement;
				const badge = parent.matches("span")
					? parent.getBoundingClientRect()
					: parent.querySelector("rect").getBoundingClientRect();
				const canvas = svg.getBoundingClientRect();
				const center = new DOMPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2).matrixTransform(
					svg.getScreenCTM()
				);
				return {
					canvas: svg.getAttribute("viewBox"),
					contained: bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= 24 && bounds.y + bounds.height <= 24,
					centered:
						Math.abs(center.x - (badge.x + badge.width / 2)) < 0.2 &&
						Math.abs(center.y - (badge.y + badge.height / 2)) < 0.2,
					padded: canvas.width < badge.width * 0.8 && canvas.height < badge.height * 0.8,
				};
			}
		)
	);
}
try {
	await page.route(`${origin}/player-symbol-regression`, (route) =>
		route.fulfill({
			contentType: "text/html",
			body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="app" style="height:100vh"></div><script type="module" src="/src/viewer.ts"></script>',
		})
	);
	await page.goto(`${origin}/player-symbol-regression`, { waitUntil: "networkidle" });
	await page.evaluate(
		(state) => {
			window.symbolEmitter = window.newDawn.launch("#app");
			window.symbolMoves = [];
			window.symbolEmitter.on("move", (move) => window.symbolMoves.push(move));
			window.symbolEmitter.emit("player", { index: 1 });
			window.symbolEmitter.emit("state", state);
		},
		wrapper.stripSecret(state, 1)
	);
	for (const mode of ["2d", "3d"]) {
		for (const symbol of ["circle", "triangle", "square", "diamond", "plus", "star", "cross", "hexagon"]) {
			await preferences(mode, symbol);
			await page.waitForSelector(mode === "2d" ? "[data-cb-unit-symbol]" : '[data-map-flag="cbOwner"]');
			await page.waitForFunction(
				(id) => document.querySelector(".cnd-turn-badge [data-player-symbol]")?.dataset.playerSymbol === id,
				symbol
			);
			const markers = await geometry();
			assert.ok(markers.length > 4);
			for (const marker of markers) {
				assert.equal(marker.canvas, "0 0 24 24");
				assert.equal(marker.contained, true, `${mode}/${symbol}: complete path`);
				assert.equal(marker.centered, true, `${mode}/${symbol}: centered path`);
				assert.equal(marker.padded, true, `${mode}/${symbol}: clear border spacing`);
			}
		}
		if (mode === "3d") {
			assert.equal(
				await page
					.locator('[data-map-flag="cbOwner"]')
					.first()
					.evaluate((n) => n.getBoundingClientRect().height),
				14
			);
			await page.getByRole("button", { name: "Rotate camera", exact: true }).click();
			await page.getByRole("button", { name: "Zoom in", exact: true }).click();
			assert.ok((await geometry()).every((m) => m.centered && m.padded));
		}
		// The map dial replaces the header pill, but opening details restores the fallback.
		const dial = page.locator("[data-map-event-dial-button]");
		const headerDial = page.locator('[data-drawer-btn="eventDial"]');
		assert.equal(await dial.isVisible(), true);
		assert.equal(await headerDial.isVisible(), false);
		const techDial = page.locator("[data-map-tech-dial-button]");
		const headerTech = page.locator("[data-tech-pill]");
		assert.equal(await techDial.isVisible(), true);
		assert.equal(await headerTech.isVisible(), false);
		const eventBox = await dial.boundingBox();
		const techBox = await techDial.boundingBox();
		assert.ok(techBox.x + techBox.width + 10 <= eventBox.x, "Dials have a clear gap");
		await techDial.focus();
		await page.keyboard.press("Enter");
		await page.waitForSelector("[data-tech-popover]");
		assert.equal(await techDial.getAttribute("aria-expanded"), "true");
		assert.equal(
			await page
				.getByRole("button", { name: "Close Tech Dial", exact: true })
				.evaluate((n) => n === document.activeElement),
			true
		);
		assert.equal(await page.locator("[data-tech-advance-btn]").count(), 0, "Other players cannot activate Science");
		await page.keyboard.press("Escape");
		await page.locator("[data-tech-popover]").waitFor({ state: "detached" });
		assert.equal(await techDial.evaluate((n) => n === document.activeElement), true);
		await techDial.click();
		await page.waitForSelector("[data-tech-popover]");
		await techDial.click();
		assert.equal(await page.locator("[data-tech-popover]").count(), 0, "Second dial click closes instead of reopening");
		await techDial.click();
		await page.getByRole("button", { name: "Close Tech Dial", exact: true }).click();
		assert.equal(await techDial.evaluate((n) => n === document.activeElement), true);
		await techDial.click();
		await page.locator(".cnd-wordmark").click();
		assert.equal(await page.locator("[data-tech-popover]").count(), 0, "Outside click dismisses details");
		for (const section of [0, 1, 2, 3, 4, 5, 0]) {
			await page.evaluate(
				(state) => window.symbolEmitter.emit("state", state),
				wrapper.stripSecret({ ...state, eventDial: section }, 1)
			);
			await page.waitForFunction(
				(section) =>
					document.querySelector('[data-dial-section][data-current="true"]')?.getAttribute("data-dial-section") ===
					String(section),
				section
			);
			assert.equal(await page.locator('[data-dial-section][data-current="true"]').count(), 1);
		}
		await dial.focus();
		await page.keyboard.press("Enter");
		await page.waitForSelector('[data-drawer="eventDial"]');
		assert.equal(await headerDial.isVisible(), true);
		assert.equal(
			await page
				.locator('[data-drawer="eventDial"] [data-drawer-minimize]')
				.evaluate((n) => n === document.activeElement),
			true
		);
		await page.locator('[data-drawer="eventDial"] [data-drawer-minimize]').click();
		await dial.waitFor({ state: "visible" });
		const dialBounds = await dial.boundingBox();
		const shelfBounds = await page.locator('[data-restore-drawer="eventDial"]').boundingBox();
		assert.ok(dialBounds.y + dialBounds.height <= shelfBounds.y + 1, "Dial clears the minimized-panel shelf");
		await dial.focus();
		await page.keyboard.press("Space");
		await page.waitForSelector('[data-drawer="eventDial"]');
		await headerDial.click();
		await dial.waitFor({ state: "visible" });
		for (const viewport of [
			{ width: 1199, height: 1000 },
			{ width: 1440, height: 759 },
			{ width: 390, height: 900 },
		]) {
			await page.setViewportSize(viewport);
			assert.equal(await dial.isVisible(), false);
			assert.equal(await headerDial.isVisible(), true);
			assert.equal(await techDial.isVisible(), false);
			assert.equal(await headerTech.isVisible(), true);
			await headerTech.click();
			await page.waitForSelector("[data-tech-popover]");
			await page.keyboard.press("Escape");
			assert.equal(await headerTech.evaluate((n) => n === document.activeElement), true);
		}
		await page.setViewportSize({ width: 1200, height: 760 });
		assert.equal(await dial.isVisible(), true);
		assert.equal(await headerDial.isVisible(), false);
		await page.setViewportSize({ width: 1440, height: 1000 });
		assert.equal(
			await page.evaluate(() => window.symbolMoves.length),
			0,
			"The dial is a reference, never a game action"
		);
		await preferences(mode, "circle", false);
		await page.waitForFunction(
			() => !document.querySelector("[data-player-symbol], [data-cb-hex-symbol], [data-cb-unit-symbol]")
		);
	}
	await preferences("2d");
	const loop = structuredClone(state);
	loop.players[0].techDial = 24;
	loop.players[0].techLevel = 4;
	await page.evaluate(
		(state) => {
			window.symbolEmitter.emit("player", { index: 0 });
			window.symbolEmitter.emit("state", state);
		},
		wrapper.stripSecret(loop, 0)
	);
	const ownTech = page.locator("[data-map-tech-dial-button]");
	await page.waitForFunction(
		() => document.querySelector("[data-tech-actual]")?.getAttribute("data-tech-actual") === "24"
	);
	assert.match(await ownTech.getAttribute("aria-label"), /ariallito.*24\/24.*19 Tech \(after looping\).*in 4 Tech/);
	const actualPoint = await ownTech
		.locator("[data-tech-actual]")
		.evaluate((n) => [n.getAttribute("cx"), n.getAttribute("cy")]);
	await page.locator('[data-focus-card="science"]').hover();
	await ownTech.locator("[data-tech-preview]").waitFor();
	assert.match(await ownTech.getAttribute("aria-label"), /Preview only; current progress is unchanged/);
	assert.deepEqual(
		await ownTech.locator("[data-tech-actual]").evaluate((n) => [n.getAttribute("cx"), n.getAttribute("cy")]),
		actualPoint
	);
	await ownTech.click();
	await page.locator("[data-tech-advance-btn]").click();
	await page.locator('[data-action-tray="science"]').waitFor();
	assert.equal(await page.locator("[data-tech-popover]").count(), 0);
	assert.equal(await page.locator("[data-map-tech-dial-button]").count(), 0);
	assert.equal(await page.locator("[data-tech-pill]").isVisible(), true);
	assert.equal(
		await page.evaluate(() => window.symbolMoves.length),
		0,
		"Science shortcut selects the action, not an unconfirmed move"
	);
	await page.locator('[title="Cancel action selection"]').click();
	await page.evaluate(
		(state) => {
			window.symbolEmitter.emit("player", { index: 1 });
			window.symbolEmitter.emit("state", state);
		},
		wrapper.stripSecret(pending, 1)
	);
	await page.waitForSelector('[data-prompt-modal="techUpgrade"]');
	assert.equal(await page.locator("[data-map-event-dial-button]").count(), 0);
	assert.equal(await page.locator('[data-drawer-btn="eventDial"]').isVisible(), true);
	for (const width of [1440, 820, 390]) {
		await page.setViewportSize({ width, height: 1000 });
		assert.equal((await page.locator(".cnd-turn-badge").innerText()).trim(), "ariallito");
		assert.equal(await page.locator(".cnd-pending-tag").count(), 0);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
	}
	await page.evaluate(() => window.symbolEmitter.emit("player", { index: 0 }));
	assert.equal((await page.locator(".cnd-turn-badge").innerText()).trim(), "Your Turn");
	await page.locator(".cnd-upgrade-opt:not(.unique)").first().click();
	await page.waitForFunction(() => window.symbolMoves.length === 1);
	const move = await page.evaluate(() => window.symbolMoves[0]);
	assert.equal(move.type, "upgradeFocusCard");
	assert.equal(applyMove(pending, move, 0).players[0].focusRow.find((s) => s.focusType === move.focusType).tier, 3);
	await page.evaluate(() => window.newDawn.destroy());
	assert.deepEqual(errors, []);
	console.log(
		"All eight ownership symbols, simplified header, desktop Event/Tech Dials, responsive fallbacks, keyboard focus, loop/Science previews and functional upgrade prompt verified in 2D/3D."
	);
} catch (error) {
	console.error(
		"Viewer errors:",
		errors,
		await page.evaluate(() => ({
			map2d: !!document.querySelector(".cnd-map-svg"),
			map3d: !!document.querySelector("canvas"),
			colorBlind: document.querySelector(".cnd-root")?.getAttribute("data-color-blind"),
			markers: document.querySelectorAll("[data-player-symbol]").length,
			units: document.querySelectorAll("[data-unit-id]").length,
			unitSymbols: document.querySelectorAll("[data-cb-unit-symbol]").length,
			text: document.body.innerText.slice(0, 200),
		}))
	);
	throw error;
} finally {
	await browser.close();
}
