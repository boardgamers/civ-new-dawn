// Existing Vite server only; isolated browser and in-memory protocol state.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import {
	ALL_RESOURCES,
	applyMove,
	captureScenarioReplayBase,
	getEffectiveSlotValue,
	getFocusSlot,
	getLegalCultureTargets,
	getStandardFocusCard,
	initGame,
	wrapper,
} from "../packages/engine/dist/index.js";

const origin = process.env.VIEWER_URL ?? "http://localhost:5188";
const assetBase = process.env.CND_VIEWER_ASSET_BASE?.replace(/\/$/, "");
const viewerScripts = assetBase
	? `<link rel="stylesheet" href="${assetBase}/new-dawn-viewer.css"><script src="${assetBase}/new-dawn-viewer.iife.js"></script>`
	: '<script type="module" src="/src/viewer.ts"></script>';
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
	args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
let state = initGame(2, {}, "topbar-resource-stock");
state.players[0].leader = "trajan";
state.players[1].leader = "cleopatra";
state.players[1].name = "AnExtremelyLongUsernameThatMustNotHideYourResources";
state.players[0].resources = ["marble", "marble", "marble", "oil"];
state.players[1].resources = ["mercury", "diamond", "diamond"];
const culture = getFocusSlot(state.players[0], "culture");
culture.cardId = getStandardFocusCard("culture", 1).id;
culture.tier = 1;
const collect = getLegalCultureTargets(state, 0, getEffectiveSlotValue(state, 0, "culture"), 1)[0];
assert.ok(collect, "Fixture needs a legal collection target");
collect.resource = "marble";
// Include fixture edits in the deterministic replay origin, not only live snapshots.
captureScenarioReplayBase(state);
const baseline = structuredClone(state);

async function push(next, seat = 0) {
	state = next;
	await page.evaluate(
		({ state, seat }) => {
			window.__stockEmitter.emit("player", seat === null ? {} : { index: seat });
			window.__stockEmitter.emit("state", state);
		},
		{ state: wrapper.stripSecret(state, seat ?? undefined), seat }
	);
}
async function counts() {
	return page
		.locator("[data-stock-resource]")
		.evaluateAll((els) => Object.fromEntries(els.map((el) => [el.dataset.stockResource, Number(el.dataset.count)])));
}
try {
	await page.route(`${origin}/resource-stock-regression`, (route) =>
		route.fulfill({
			contentType: "text/html; charset=utf-8",
			body: `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="app"></div>${viewerScripts}`,
		})
	);
	await page.goto(`${origin}/resource-stock-regression`, { waitUntil: "networkidle" });
	await page.evaluate(() => {
		window.__stockEmitter = window.newDawn.launch("#app");
	});
	await push(state);
	assert.deepEqual(await counts(), { marble: 3, mercury: 0, oil: 1, diamond: 0 });
	assert.equal(await page.locator("[data-resource-reusable]").count(), 0);
	assert.ok(
		await page.locator('[data-stock-resource="mercury"]').evaluate((el) => parseFloat(getComputedStyle(el).opacity) < 1)
	);
	assert.match(
		await page.locator("[data-resource-stock-button]").getAttribute("aria-label"),
		/Rome resources.*Marble 3.*Mercury 0/
	);

	// The map token is not owned until collection; a real move updates the header.
	const collected = applyMove(state, { type: "playCulture", targets: [collect.coord] }, 0);
	await push(collected);
	assert.equal((await counts()).marble, 4);
	assert.equal(collected.map[collect.key].resource, undefined);
	await page.evaluate(() => {
		window.__stockEmitter.emit("replay:start");
		window.__stockEmitter.emit("replay:to", 0);
	});
	assert.equal((await counts()).marble, 3, "Replay uses historical stock, not live inventory");
	await page.evaluate(() => window.__stockEmitter.emit("replay:end"));
	assert.equal((await counts()).marble, 4);

	// Display the local player's resources off turn, not the active opponent's.
	const offTurn = structuredClone(baseline);
	offTurn.activePlayer = 1;
	await push(offTurn);
	assert.equal(await page.locator("[data-resource-stock]").getAttribute("data-resource-seat"), "0");
	assert.equal((await counts()).marble, 3);
	await push(offTurn, 1);
	assert.deepEqual(await counts(), { marble: 0, mercury: 1, oil: 0, diamond: 2 });
	await push(offTurn, null);
	assert.equal(await page.locator("[data-resource-stock]").getAttribute("data-resource-seat"), "1");

	// All four reusable types stay separate, including multiple sources of one type.
	const natural = structuredClone(baseline);
	const spaces = Object.values(natural.map).filter(
		(sp) => !sp.city && !sp.cityState && !sp.fort && !sp.district && !sp.control
	);
	for (const [index, type] of [...ALL_RESOURCES, "marble"].entries()) {
		const sp = spaces[index];
		delete sp.resource;
		sp.terrain = "naturalWonder";
		sp.naturalWonder = "Fixture Natural Wonder";
		sp.naturalWonderResource = type;
		sp.control = { owner: 0, reinforced: false };
	}
	await push(natural);
	assert.deepEqual(await counts(), { marble: 3, mercury: 0, oil: 1, diamond: 0 });
	assert.equal(await page.locator('[data-reusable-resource="marble"]').getAttribute("data-count"), "2");
	assert.equal(await page.locator("[data-reusable-resource]").count(), 4);
	const stock = page.locator("[data-resource-stock-button]");
	await stock.click();
	const details = page.locator("[data-resource-details]");
	await details.waitFor();
	assert.match(await details.innerText(), /Owned stock[\s\S]*Marble[\s\S]*Mercury[\s\S]*Oil[\s\S]*Diamond/);
	assert.match(await details.innerText(), /Reusable · Natural Wonders/);
	assert.match(await details.innerText(), /not what you own or must spend/);
	assert.equal(
		await page
			.getByRole("button", { name: "Close resources", exact: true })
			.evaluate((el) => el === document.activeElement),
		true
	);
	await page.keyboard.press("Escape");
	assert.equal(await details.count(), 0);
	assert.equal(await stock.evaluate((el) => el === document.activeElement), true);
	await stock.click();
	await page.locator("[data-tech-pill]:visible, [data-map-tech-dial-button]:visible").click();
	assert.equal(await details.count(), 0);
	await page.locator("[data-tech-popover]").waitFor();
	await stock.click();
	assert.equal(await page.locator("[data-tech-popover]").count(), 0);
	await page.locator(".cnd-wordmark").click();
	assert.equal(await details.count(), 0);

	// Losing control removes reusable resources without changing ordinary inventory.
	delete natural.map[spaces[0].key].control;
	await push(natural);
	assert.equal(await page.locator('[data-reusable-resource="marble"]').getAttribute("data-count"), "1");
	assert.equal((await counts()).marble, 3);
	natural.players[0].leader = "wilhelmina";
	await push(natural);
	await stock.click();
	assert.match(await details.innerText(), /\+3 Production/);
	await page.getByRole("button", { name: "Close resources", exact: true }).click();

	// Maximum stock counts, all reusable types, long active names, both themes.
	natural.players[0].resources = ALL_RESOURCES.flatMap((type) => Array(10).fill(type));
	natural.activePlayer = 1;
	await push(natural);
	for (const dark of [true, false]) {
		await page.evaluate((dark) => window.__stockEmitter.emit("theme", { dark }), dark);
		for (const width of [2000, 1440, 1024, 800, 760, 390, 320]) {
			await page.setViewportSize({ width, height: 710 });
			await page.waitForTimeout(100);
			const geometry = await page.locator("[data-resource-stock]").evaluate((el) => {
				const rect = el.getBoundingClientRect();
				const header = document.querySelector(".cnd-topbar").getBoundingClientRect();
				return {
					left: rect.left,
					right: rect.right,
					top: rect.top,
					bottom: rect.bottom,
					headerHeight: header.height,
					headerBottom: header.bottom,
					docWidth: document.documentElement.scrollWidth,
					focusBottom: document.querySelector(".cnd-focus-dock").getBoundingClientRect().bottom,
				};
			});
			assert.ok(geometry.left >= 0 && geometry.right <= width, JSON.stringify({ width, geometry }));
			assert.ok(geometry.bottom <= geometry.headerBottom, JSON.stringify({ width, geometry }));
			assert.equal(geometry.headerHeight, width <= 760 ? 84 : 56);
			assert.equal(geometry.docWidth, width);
			assert.equal(geometry.focusBottom, 710);
			await stock.click();
			const popup = await details.boundingBox();
			assert.ok(
				popup.x >= 0 && popup.x + popup.width <= width && popup.y + popup.height <= 710,
				JSON.stringify({ width, popup })
			);
			if (width === 1440 || width === 390) {
				await page.screenshot({ path: `/tmp/cnd-resource-stock-${dark ? "dark" : "light"}-${width}.png` });
			}
			await page.getByRole("button", { name: "Close resources", exact: true }).click();
			// Every secondary header action is still reachable by scrolling its own strip.
			await page.locator('[data-drawer-btn="journal"]').click();
			await page.locator('[data-drawer-btn="journal"]').click();
		}
	}

	// The simplified turn label stays clear of stock even during a mandatory prompt.
	const upgrade = structuredClone(baseline);
	const science = getFocusSlot(upgrade.players[0], "science");
	science.cardId = getStandardFocusCard("science", 1).id;
	science.tier = 1;
	upgrade.players[0].focusRow = [science, ...upgrade.players[0].focusRow.filter((s) => s !== science)];
	upgrade.players[0].techDial = 2;
	const pending = applyMove(upgrade, { type: "playScience" }, 0);
	assert.equal(pending.pending.kind, "techUpgrade");
	await push(pending);
	assert.equal(await page.locator(".cnd-pending-tag").count(), 0);
	for (const width of [761, 800, 1024, 390, 320]) {
		await page.setViewportSize({ width, height: 710 });
		const bounds = await page.evaluate(() => {
			const stock = document.querySelector("[data-resource-stock]").getBoundingClientRect();
			const badge = document.querySelector(".cnd-turn-badge").getBoundingClientRect();
			const label = document.querySelector(".cnd-turn-badge strong").getBoundingClientRect();
			return {
				stockLeft: stock.left,
				badgeRight: badge.right,
				labelRight: label.right,
				labelBottom: label.bottom,
				stockTop: stock.top,
				width: innerWidth,
			};
		});
		assert.ok(bounds.labelRight <= bounds.badgeRight, JSON.stringify(bounds));
		if (width > 760) {
			assert.ok(bounds.badgeRight < bounds.stockLeft, JSON.stringify(bounds));
		} else {
			assert.ok(bounds.labelBottom <= bounds.stockTop && bounds.badgeRight <= width, JSON.stringify(bounds));
		}
	}

	// The actual tutorial uses its preloaded collected resources in the same header.
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.evaluate(async () => {
		window.newDawn.destroy();
		await window.newDawn.launchTutorial("#app", { chapter: "cities-and-wonders", onProgress() {} });
	});
	assert.ok(Object.values(await counts()).reduce((a, b) => a + b, 0) >= 3);
	await page.screenshot({ path: "/tmp/cnd-resource-stock-tutorial.png" });
	assert.deepEqual(errors, []);
	console.log(
		"Resource stock: collection, ownership, zero counts, reusable types, help, payments, responsive fit and tutorial verified."
	);
} finally {
	await browser.close();
}
