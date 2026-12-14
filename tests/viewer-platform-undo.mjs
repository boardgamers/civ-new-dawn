import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { initGame, applyMove, wrapper } from "../packages/engine/dist/index.js";

// Exercise the built hosted viewer in a real iframe, not the DevBackend sandbox.
const state = wrapper.stripSecret(applyMove(initGame(2, {}, "host-undo-browser"), { type: "playGrowth" }, 0), 0);
const screenshot = process.env.CND_UNDO_SCREENSHOT ?? "/tmp/moon-1a4392bb-civ-undo.png";
const assetBase = process.env.CND_VIEWER_ASSET_BASE ?? "";
const server = http.createServer((req, res) => {
	const url = new URL(req.url, "http://localhost");
	if (url.pathname.endsWith(".css") || url.pathname.endsWith(".js")) {
		res.writeHead(200, { "content-type": url.pathname.endsWith(".css") ? "text/css" : "text/javascript" });
		res.end(fs.readFileSync(new URL(`../packages/viewer/dist${url.pathname}`, import.meta.url)));
		return;
	}
	res.writeHead(200, { "content-type": "text/html" });
	res.end(
		url.pathname === "/host"
			? '<!doctype html><style>body{margin:0}iframe{width:100vw;height:100vh;border:0}</style><iframe src="/game/new-dawn/1/iframe"></iframe>'
			: `<!doctype html><link rel="stylesheet" href="${assetBase}/new-dawn-viewer.css"><div id="app"></div><script src="${assetBase}/new-dawn-viewer.iife.js"></script>`
	);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const cache = path.join(os.homedir(), ".cache/ms-playwright");
const executablePath = fs
	.readdirSync(cache)
	.filter((entry) => entry.startsWith("chromium-"))
	.sort()
	.reverse()
	.flatMap((entry) => ["chrome-linux64/chrome", "chrome-linux/chrome"].map((binary) => path.join(cache, entry, binary)))
	.find((file) => fs.existsSync(file));
const browser = await chromium.launch({
	executablePath,
	headless: true,
	args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
	const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
	const errors = [];
	page.on("pageerror", (error) => errors.push(error.message));
	await page.goto(`${base}/host`);
	const frame = page.frames().find((candidate) => candidate !== page.mainFrame());
	await frame.waitForFunction(() => window.newDawn);
	await frame.evaluate((state) => {
		const emitter = window.newDawn.launch("#app");
		window.__emitter = emitter;
		window.__undoCount = 0;
		emitter.on("undo", () => {
			window.__undoCount += 1;
		});
		emitter.emit("preferences", { mapView: "2d" });
		emitter.emit("player", { index: 0 });
		emitter.emit("state", state);
	}, state);
	const button = frame.locator("[data-platform-undo]");
	const emit = (event, payload) =>
		frame.evaluate(({ event, payload }) => window.__emitter.emit(event, payload), { event, payload });
	const host = (data) => page.evaluate((data) => window.frames[0].postMessage(data, location.origin), data);
	const visible = () => button.waitFor({ state: "visible" });
	const hidden = () => button.waitFor({ state: "hidden" });

	await hidden();
	// Foreign/self frame messages must not enable an undo window.
	await frame.evaluate(() =>
		window.postMessage({ type: "undo:state", available: true, expiresAt: null }, location.origin)
	);
	await page.waitForTimeout(100);
	assert.equal(await button.count(), 0);

	// Detailed state before the compatibility boolean must keep its deadline.
	await host({ type: "undo:state", available: true, expiresAt: Date.now() + 60000 });
	await emit("undo:available", true);
	await visible();
	assert.match(await button.innerText(), /\d+s/);
	const firstLabel = await button.innerText();
	await frame.waitForFunction(
		(label) => document.querySelector("[data-platform-undo]")?.innerText !== label,
		firstLabel,
		{ timeout: 5000 }
	);
	assert.notEqual(await button.innerText(), firstLabel, "countdown must tick without host refreshes");
	await page.screenshot({ path: screenshot, fullPage: true });

	// Exactly one command while pending, even if a fresh deadline arrives.
	await button.click();
	assert.equal(await frame.evaluate(() => window.__undoCount), 1);
	assert.equal(await button.isDisabled(), true);
	await host({ type: "undo:available", available: true, expiresAt: Date.now() + 55000 });
	await emit("undo:available", true);
	await button.evaluate((element) => {
		element.click();
		element.click();
	});
	assert.equal(await frame.evaluate(() => window.__undoCount), 1);
	assert.equal(await button.isDisabled(), true);

	// Refreshes are not acknowledgments: even a newer opponent move must stay locked.
	for (const refresh of [
		state,
		{ ...state, messages: ["Unrelated refresh"] },
		{
			...state,
			log: [...state.log, { type: "event", round: state.round, summary: "Unrelated update" }],
		},
		state,
	]) {
		await emit("state", refresh);
		assert.equal(await button.isDisabled(), true);
		await button.evaluate((element) => element.click());
		assert.equal(await frame.evaluate(() => window.__undoCount), 1);
	}
	// Only the shorter-log rollback acknowledges the undo command.
	await emit("state", wrapper.stripSecret(initGame(2, {}, "host-undo-browser"), 0));
	assert.equal(await button.isDisabled(), false);
	// Boolean-first also merges correctly.
	await emit("state", state);
	await emit("undo:available", false);
	await emit("undo:available", true);
	await host({ type: "undo:available", available: true, expiresAt: Date.now() + 700 });
	await visible();
	await hidden();
	await emit("undo:available", true);
	await hidden();

	// An explicit null grants untimed solo undo, not a stale countdown.
	await host({ type: "undo:state", available: true, expiresAt: null });
	await visible();
	assert.doesNotMatch(await button.innerText(), /\d+s/);
	assert.equal(await button.isDisabled(), false);

	await emit("replay:start");
	await hidden();
	await emit("replay:end");
	await visible();
	await emit("player", { index: undefined });
	await hidden();
	await emit("player", { index: 0 });
	await visible();
	await emit("preferences", { mapView: "2d", analysis: true });
	await hidden();
	await emit("preferences", { mapView: "2d", analysis: false });
	await visible();
	await emit("state", { ...state, pending: { kind: "governmentAdoption", queue: [1] } });
	await hidden();
	await emit("state", { ...state, ended: true, winners: [1] });
	await hidden();
	await emit("state", state);
	await visible();
	await host({ type: "undo:state", available: false, expiresAt: null });
	await hidden();
	assert.deepEqual(errors, [], "no browser errors");
	console.log(`Hosted undo browser verification passed. Screenshot: ${screenshot}`);
} finally {
	await browser.close();
	await new Promise((resolve) => server.close(resolve));
}
