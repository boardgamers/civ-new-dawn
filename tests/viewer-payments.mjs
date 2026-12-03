// Run against the existing Vite server: node tests/viewer-payments.mjs
// Uses a separate browser/context and an in-memory emitter; no dev backend is modified.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { applyMove, getFocusSlot, getStandardFocusCard, initGame, wrapper } from "../packages/engine/dist/index.js";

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
	.flatMap((name) => ["chrome-linux64/chrome", "chrome-linux/chrome"].map((suffix) => path.join(cache, name, suffix)))
	.find((candidate) => fs.existsSync(candidate));
const browser = await chromium.launch({ headless: true, executablePath });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
let state = initGame(2, {}, "viewer-payment-regression");
state.players[0].leader = "trajan";
state.players[0].wonderDiscountBonus = 0;
state.players[0].diplomacy = [];
state.players[0].government = null;
const industry = getFocusSlot(state.players[0], "industry");
industry.cardId = getStandardFocusCard("industry", 1).id;
industry.tier = 1;
industry.tradeTokens = 2;
state.players[0].focusRow = [...state.players[0].focusRow.filter((slot) => slot !== industry), industry];
state.wonderMarket.cultural = { category: "cultural", wonderId: "stonehenge", discount: 0 };
for (const resource of state.players[0].resources) {
	state.resourceSupply[resource] += 1;
}
state.players[0].resources = ["marble", "marble", "marble", "marble"];
state.resourceSupply.marble -= 4;
const fixture = structuredClone(state);
const submitted = [];

async function pushState(nextState, viewerSeat = 0) {
	state = nextState;
	await page.evaluate(
		({ state, viewerSeat }) => {
			window.__paymentEmitter.emit("player", { index: viewerSeat });
			window.__paymentEmitter.emit("state", state);
		},
		{ state: wrapper.stripSecret(state, viewerSeat), viewerSeat }
	);
}

try {
	await page.route(`${origin}/payment-regression`, (route) =>
		route.fulfill({
			contentType: "text/html; charset=utf-8",
			body: `<!doctype html><html><body><div id="app"></div>${viewerScripts}</body></html>`,
		})
	);
	await page.exposeFunction("__paymentMove", (move) => {
		state = applyMove(state, move, 0);
		submitted.push(move);
		return wrapper.stripSecret(state, 0);
	});
	await page.goto(`${origin}/payment-regression`, { waitUntil: "networkidle" });
	await page.waitForFunction(() => !!window.newDawn);
	await page.evaluate(() => {
		const emitter = window.newDawn.launch("#app");
		window.__paymentEmitter = emitter;
		emitter.on("move", async (move) => {
			const state = await window.__paymentMove(structuredClone(move));
			emitter.emit("move:result", { move, ok: true });
			emitter.emit("state", state);
		});
		emitter.emit("preferences", { mapView: "2d" });
	});
	await pushState(state);
	const marbleStock = page.locator('[data-stock-resource="marble"]');
	assert.equal(await marbleStock.getAttribute("data-count"), "4");

	// All available Production includes every eligible stock token and available Trade
	// Token. The selected default payment must instead preserve all four Resources.
	await page.locator('[data-drawer-btn="wonders"]').click();
	const meter = page.locator('[data-wonder-affordability="cultural"]');
	assert.equal(Number(await meter.getAttribute("data-production")), 15);
	assert.equal(Number(await meter.getAttribute("data-cost")), 7);
	assert.equal(Number(await meter.getAttribute("data-printed-cost")), 7);
	await page.locator('[data-drawer-build-wonder="cultural"]').click();
	const payment = page.locator("[data-wonder-payment]");
	await payment.waitFor();
	assert.equal(Number(await payment.getAttribute("data-resource-count")), 0);
	assert.equal(Number(await payment.getAttribute("data-trade-spend")), 2);
	assert.equal(Number(await payment.getAttribute("data-production")), 7);
	assert.equal(await payment.getByRole("img", { name: "Spend 2 Industry Trade Tokens", exact: true }).count(), 1);
	assert.equal(
		await page.locator('[data-wonder-resource="marble"]').getAttribute("aria-label"),
		"Marble: spend 0 of 4 owned"
	);
	assert.match(await page.locator('[data-wonder-choice="cultural"]').innerText(), /Payment 7\/7/);
	assert.match(await page.locator('[data-wonder-choice="economic"]').innerText(), /Available/);

	// The player may choose a different payment: one consumable and no Trade Tokens.
	await page.locator('[data-wonder-resource="marble"]').click();
	assert.equal(Number(await payment.getAttribute("data-resource-count")), 1);
	const decrease = page.locator('[data-action-tray="industry"] button[aria-label="Spend fewer trade tokens"]');
	await decrease.click();
	await decrease.click();
	assert.equal(Number(await payment.getAttribute("data-trade-spend")), 0);
	assert.equal(Number(await payment.getAttribute("data-production")), 7);
	assert.equal(await marbleStock.getAttribute("data-count"), "4", "Draft payments must not reduce owned stock");
	assert.equal(
		await page.locator('[data-wonder-resource="marble"]').getAttribute("aria-label"),
		"Marble: spend 1 of 4 owned"
	);
	assert.equal(await payment.getByRole("img", { name: "Spend 0 Industry Trade Tokens", exact: true }).count(), 1);
	const supplyBefore = state.resourceSupply.marble;
	await page.locator("[data-confirm-action]").click();
	await page.waitForFunction(() => !document.querySelector("[data-action-tray]"));
	assert.deepEqual(submitted[0].spendResources, ["marble"]);
	assert.equal(state.players[0].resources.length, 3);
	assert.equal(await marbleStock.getAttribute("data-count"), "3", "Header reflects the confirmed payment");
	assert.equal(state.resourceSupply.marble, supplyBefore + 1);
	assert.equal(getFocusSlot(state.players[0], "industry").tradeTokens, 2);

	// Discounted Cost and fixed printed cost are separate from Production, including
	// a zero-cost Wonder. Off-turn meters remain visible but the Build CTA is gated.
	const discounted = structuredClone(fixture);
	discounted.wonderMarket.cultural.discount = 1;
	discounted.players[0].wonderDiscountBonus = 1;
	await pushState(discounted);
	await page.locator('[data-drawer-btn="wonders"]').click();
	assert.equal(Number(await meter.getAttribute("data-production")), 15);
	assert.equal(Number(await meter.getAttribute("data-cost")), 5);
	assert.equal(Number(await meter.getAttribute("data-discount")), 2);
	await page.locator('[data-drawer-build-wonder="cultural"]').click();
	await payment.waitFor();
	assert.equal(Number(await payment.getAttribute("data-resource-count")), 0);
	assert.equal(Number(await payment.getAttribute("data-trade-spend")), 0);
	await page.locator('[data-action-tray="industry"] button[title="Cancel action selection"]').click();
	discounted.wonderMarket.cultural.discount = 20;
	discounted.activePlayer = 1;
	await pushState(discounted);
	await page.locator('[data-drawer-btn="wonders"]').click();
	assert.equal(Number(await meter.getAttribute("data-production")), 15);
	assert.equal(Number(await meter.getAttribute("data-cost")), 0);
	assert.equal(Number(await meter.getAttribute("data-printed-cost")), 7);
	assert.equal(await page.locator("[data-drawer-build-wonder]").count(), 0);

	// Wilhelmina's resource bonus also applies to the matching reusable resource.
	const wilhelmina = structuredClone(fixture);
	wilhelmina.players[0].leader = "wilhelmina";
	const natural = Object.values(wilhelmina.map).find(
		(sp) => !sp.city && !sp.cityState && !sp.fort && !sp.district && !sp.control && !sp.resource && !sp.naturalWonder
	);
	natural.terrain = "naturalWonder";
	natural.naturalWonder = "Pantanal";
	natural.naturalWonderResource = "marble";
	natural.control = { owner: 0, reinforced: false };
	await pushState(wilhelmina);
	assert.equal(await marbleStock.getAttribute("data-count"), "4");
	assert.equal(await page.locator('[data-reusable-resource="marble"]').getAttribute("data-count"), "1");
	assert.match(await page.locator('[data-reusable-resource="marble"]').getAttribute("title"), /\+3 Production/);
	assert.equal(Number(await meter.getAttribute("data-production")), 22);
	await page.locator('[data-drawer-build-wonder="cultural"]').click();
	await payment.waitFor();
	assert.equal(Number(await payment.getAttribute("data-production")), 8);
	assert.equal(Number(await payment.getAttribute("data-resource-count")), 0);
	assert.equal(Number(await payment.getAttribute("data-trade-spend")), 0);
	assert.match(await payment.locator("[data-payment-total]").getAttribute("title"), /3 reusable Natural resources/);
	assert.doesNotMatch(await payment.locator("[data-payment-total]").getAttribute("title"), /other bonuses/);
	assert.equal(await payment.getByRole("img", { name: /Reusable Natural resources: Marble. Not consumed/ }).count(), 1);
	await page.locator('[data-action-tray="industry"] button[title="Cancel action selection"]').click();

	// The selected Wonder's effect gets the space; payment is one compact icon line.
	const compact = structuredClone(fixture);
	compact.players[0].leader = "qin_shi_huang";
	const compactIndustry = getFocusSlot(compact.players[0], "industry");
	compactIndustry.tradeTokens = 0;
	compact.players[0].focusRow = [compactIndustry, ...compact.players[0].focusRow.filter((s) => s !== compactIndustry)];
	compact.wonderMarket.scientific = { category: "scientific", wonderId: "pyramids", discount: 1 };
	await pushState(compact);
	await page.locator('[data-drawer-btn="wonders"]').click();
	await page.locator('[data-drawer-build-wonder="scientific"]').click();
	assert.equal(await payment.getAttribute("data-production"), "9");
	assert.equal(await payment.getAttribute("data-cost"), "8");
	assert.equal(await payment.getAttribute("data-resource-count"), "3");
	assert.match(await page.locator("[data-wonder-effect]").innerText(), /\+2 permanent Production discount/);
	assert.ok((await payment.innerText()).length < 60, "Payment should not repeat paragraphs of arithmetic");
	assert.ok((await payment.boundingBox()).height <= 34, "Desktop payment fits a single short line");
	assert.match(
		await payment.locator("[data-payment-total]").getAttribute("title"),
		/Printed cost 9 − discount 1 = cost 8/
	);
	await page.waitForTimeout(350);
	await page.screenshot({ path: "/tmp/cnd-wonder-payment-compact.png" });
	await page.setViewportSize({ width: 390, height: 710 });
	await payment.scrollIntoViewIfNeeded();
	await page.screenshot({ path: "/tmp/cnd-wonder-payment-compact-mobile.png" });
	assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
	assert.ok((await payment.boundingBox()).width <= 366);
	await page.setViewportSize({ width: 1440, height: 1000 });
	await page.locator('[data-action-tray="industry"] button[title="Cancel action selection"]').click();

	// Test real viewer helpers and tutorial fixtures through Vite's TS/Svelte transform.
	const semantics = await page.evaluate(async (fixture) => {
		const { ActionDraft, canAffordMarketWonder, explainHexBlocker } = await import("/src/lib/action-draft.svelte.ts");
		const { citiesAndWondersLesson } = await import("/src/tutorial/lessons.ts");
		const { computeAgendaProgress } = await import("/src/lib/ui-helpers.ts");
		// Use the engine URL resolved by Vite, without assuming the checkout path.
		const source = await (await fetch("/src/lib/action-draft.svelte.ts")).text();
		const engineUrl = source.match(/from "([^"]*engine\/dist\/index\.js[^"]*)"/)[1];
		const engine = await import(engineUrl);
		const {
			NATURAL_WONDER_RESOURCES,
			getLegalCityTargets,
			getEffectiveSlotValue,
			getFocusSlot,
			chooseWonderPayment,
			getPlayerControlledResources,
			getPlayerNaturalWonderResources,
			getPlayerCapital,
			hexKey,
		} = engine;
		const s = structuredClone(fixture);
		const mapSpace = Object.values(s.map).find((sp) => !sp.city && !sp.cityState && !sp.fort && !sp.district);
		mapSpace.control = { owner: 0, reinforced: false };
		mapSpace.resource = "marble";
		const stockCount = getPlayerControlledResources(s, 0).length;
		const rawMapProduction = canAffordMarketWonder(s, 0, "cultural").production;
		delete mapSpace.resource;
		mapSpace.terrain = "naturalWonder";
		mapSpace.naturalWonder = "Mount Everest";
		mapSpace.naturalWonderResource = NATURAL_WONDER_RESOURCES["Mount Everest"];
		const nonmatchingProduction = canAffordMarketWonder(s, 0, "cultural").production;
		mapSpace.naturalWonder = "Pantanal";
		mapSpace.naturalWonderResource = NATURAL_WONDER_RESOURCES.Pantanal;
		const matchingProduction = canAffordMarketWonder(s, 0, "cultural").production;
		const draft = new ActionDraft();
		draft.activateBuildWonder(s, 0, "cultural");
		const naturalDefault = { resources: [...draft.wonderResources], tokens: draft.spendTokens };
		const typed = getPlayerNaturalWonderResources(s, 0);
		const hoarder = computeAgendaProgress(s, 0, "hoarder");
		const investor = computeAgendaProgress(s, 0, "investor");
		draft.selectFocus(s, 0, "science");
		const scienceResource = draft.scienceBonusResource;
		s.players[0].resources = ["marble", "mercury", "oil", "diamond"];
		draft.reset();
		draft.selectFocus(s, 0, "science");
		const scienceAllOwned = draft.scienceBonusResource;

		// Changing a Wonder order into a city-only action cancels its automatic payment.
		const cityFixture = citiesAndWondersLesson.initialState();
		cityFixture.players[0].leader = "trajan";
		cityFixture.players[0].resources = [];
		cityFixture.players[0].wonderDiscountBonus = 0;
		cityFixture.players[0].government = null;
		cityFixture.players[0].diplomacy = [];
		const cityIndustry = getFocusSlot(cityFixture.players[0], "industry");
		cityIndustry.cardId = engine.getStandardFocusCard("industry", 1).id;
		cityIndustry.tier = 1;
		cityIndustry.tradeTokens = 3;
		cityFixture.players[0].focusRow = cityFixture.players[0].focusRow.filter((slot) => slot !== cityIndustry);
		cityFixture.players[0].focusRow.splice(4, 0, cityIndustry);
		cityFixture.wonderMarket.cultural = { category: "cultural", wonderId: "stonehenge", discount: 0 };
		const cityDraft = new ActionDraft();
		cityDraft.activateBuildWonder(cityFixture, 0, "cultural");
		const autoTokens = cityDraft.spendTokens;
		cityDraft.industryMode = "city";
		const citySite = getLegalCityTargets(cityFixture, 0, getEffectiveSlotValue(cityFixture, 0, "industry"), false)[0];
		if (!citySite || !cityDraft.handleHexClick(cityFixture, 0, citySite)) {
			throw new Error("Expected a legal City site in the City tutorial fixture");
		}
		const cityMove = cityDraft.buildMove(cityFixture, 0);
		const afterCity = engine.applyMove(cityFixture, cityMove, 0);
		const cityOnly = {
			autoTokens,
			spent: cityMove.spendTokens ?? 0,
			tokensLeft: getFocusSlot(afterCity.players[0], "industry").tradeTokens,
			category: cityDraft.wonderCategory,
			resources: [...cityDraft.wonderResources],
		};
		// Robotics deliberately permits a combined City + Wonder action, retaining its payment.
		const robotics = structuredClone(cityFixture);
		const roboticsSlot = getFocusSlot(robotics.players[0], "industry");
		roboticsSlot.cardId = engine.getStandardFocusCard("industry", 4).id;
		roboticsSlot.tier = 4;
		robotics.wonderMarket.cultural.wonderId = "colosseum";
		const combinedDraft = new ActionDraft();
		combinedDraft.activateBuildWonder(robotics, 0, "cultural");
		const combinedTokens = combinedDraft.spendTokens;
		combinedDraft.industryMode = "city";
		combinedDraft.handleHexClick(robotics, 0, citySite);
		const combinedMove = combinedDraft.buildMove(robotics, 0);

		let tutorial = citiesAndWondersLesson.initialState();
		const targets = getLegalCityTargets(tutorial, 0, getEffectiveSlotValue(tutorial, 0, "industry"), false);
		const cityTarget = targets[0];
		const initialStock = [...tutorial.players[0].resources];
		const legalCityWithoutResource = !!cityTarget && !cityTarget.resource;
		const blockedTutorial = structuredClone(tutorial);
		blockedTutorial.map[cityTarget.key].resource = "marble";
		draft.reset();
		draft.selectFocus(blockedTutorial, 0, "industry");
		const cityBlocker = explainHexBlocker(blockedTutorial, 0, draft, cityTarget.coord);
		tutorial = citiesAndWondersLesson.move(tutorial, { type: "playIndustry", buildCityAt: cityTarget.coord });
		const slot = getFocusSlot(tutorial.players[0], "industry");
		const pay = chooseWonderPayment(
			tutorial,
			0,
			"cultural",
			getEffectiveSlotValue(tutorial, 0, "industry"),
			slot.cardId,
			slot.tradeTokens
		);
		const capital = getPlayerCapital(tutorial, 0);
		tutorial = citiesAndWondersLesson.move(tutorial, {
			type: "playIndustry",
			buildWonderCategory: "cultural",
			wonderCityAt: capital.coord,
			...pay,
		});
		return {
			stockCount,
			rawMapProduction,
			nonmatchingProduction,
			matchingProduction,
			naturalDefault,
			typed,
			hoarder,
			investor,
			scienceResource,
			scienceAllOwned,
			cityOnly,
			combinedTokens,
			combinedMove,
			cityBlocker,
			legalCityWithoutResource,
			initialStock,
			tutorialBuilt: citiesAndWondersLesson.steps.find((step) => step.id === "build-wonder").complete(tutorial),
			resourcesSpent: initialStock.length - tutorial.players[0].resources.length,
			cityStillClear: !tutorial.map[hexKey(cityTarget.coord)].resource,
		};
	}, fixture);
	assert.equal(semantics.stockCount, 4, "Uncollected map tokens are not owned stock");
	assert.equal(semantics.rawMapProduction, 15);
	assert.equal(semantics.nonmatchingProduction, 15, "A Natural Wonder is not a wildcard");
	assert.equal(semantics.matchingProduction, 17);
	assert.deepEqual(semantics.naturalDefault, { resources: [], tokens: 0 });
	assert.deepEqual(semantics.typed, ["marble"]);
	assert.deepEqual(semantics.hoarder, { current: 5, target: 5, met: true });
	assert.deepEqual(semantics.investor, { current: 4, target: 4, met: true });
	assert.notEqual(semantics.scienceResource, "marble", "Science cannot suggest a duplicate owned type");
	assert.equal(semantics.scienceAllOwned, "");
	assert.deepEqual(semantics.cityOnly, { autoTokens: 3, spent: 0, tokensLeft: 3, category: null, resources: [] });
	assert.equal(semantics.combinedTokens, 2);
	assert.equal(semantics.combinedMove.spendTokens, 2);
	assert.equal(semantics.combinedMove.buildWonderCategory, "cultural");
	assert.ok(semantics.combinedMove.buildCityAt);
	assert.match(semantics.cityBlocker, /Collect the Resource/);
	assert.equal(semantics.legalCityWithoutResource, true);
	assert.equal(semantics.tutorialBuilt, true);
	assert.ok(semantics.resourcesSpent > 0);
	assert.equal(semantics.cityStillClear, true);
	assert.deepEqual(errors, []);
	console.log("Viewer payment/resource semantics and Cities/Wonders tutorial passed.");
} finally {
	await browser.close();
}
