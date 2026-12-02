import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import {
	applyMove,
	getExpectedActor,
	initGame,
	LEADER_BY_ID,
	moveAICore,
	wrapper,
} from "../packages/engine/dist/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "packages/viewer/dist");
const bundleJsPath = path.join(distDir, "civ-new-dawn-viewer.iife.js");
const bundleCssPath = path.join(distDir, "civ-new-dawn-viewer.css");

function findCachedChromium() {
	const cacheRoot = path.join(os.homedir(), ".cache/ms-playwright");
	if (!fs.existsSync(cacheRoot)) {
		return undefined;
	}
	const dirs = fs
		.readdirSync(cacheRoot)
		.filter((name) => name.startsWith("chromium-"))
		.sort()
		.reverse();
	for (const dir of dirs) {
		const candidates = [
			path.join(cacheRoot, dir, "chrome-linux64", "chrome"),
			path.join(cacheRoot, dir, "chrome-linux", "chrome"),
		];
		for (const candidate of candidates) {
			if (fs.existsSync(candidate)) {
				return candidate;
			}
		}
	}
	return undefined;
}

function startStaticServer() {
	const html = `<!doctype html>
<html lang="en">
<head>
	<meta charset="utf-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1" />
	<title>Civ New Dawn Bundle Smoke Test</title>
	<link rel="stylesheet" href="/civ-new-dawn-viewer.css" />
	<style>
		html, body, #app { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; }
	</style>
</head>
<body>
	<div id="app"></div>
	<script src="/civ-new-dawn-viewer.iife.js"></script>
</body>
</html>`;

	const js = fs.readFileSync(bundleJsPath, "utf8");
	const css = fs.readFileSync(bundleCssPath, "utf8");

	const server = http.createServer((req, res) => {
		if (req.url === "/civ-new-dawn-viewer.iife.js") {
			res.writeHead(200, { "content-type": "application/javascript; charset=utf-8" });
			res.end(js);
			return;
		}
		if (req.url === "/civ-new-dawn-viewer.css") {
			res.writeHead(200, { "content-type": "text/css; charset=utf-8" });
			res.end(css);
			return;
		}
		res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
		res.end(html);
	});

	return new Promise((resolve) => {
		server.listen(0, "127.0.0.1", () => {
			const addr = server.address();
			resolve({ server, url: `http://127.0.0.1:${addr.port}` });
		});
	});
}

async function run() {
	assert.ok(fs.existsSync(bundleJsPath), `Missing built IIFE bundle at ${bundleJsPath}`);
	assert.ok(fs.existsSync(bundleCssPath), `Missing built CSS bundle at ${bundleCssPath}`);

	const { server, url } = await startStaticServer();
	const executablePath = findCachedChromium();
	const browser = await chromium.launch({
		headless: true,
		...(executablePath ? { executablePath } : {}),
	});

	try {
		const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
		const page = await context.newPage();

		const pageErrors = [];
		const consoleErrors = [];
		page.on("pageerror", (err) => pageErrors.push(err.message));
		page.on("console", (msg) => {
			if (msg.type() === "error") {
				consoleErrors.push(msg.text());
			}
		});

		// Initialize a lively 3-player game and step a few AI moves so the map shows Units, Districts, and Control Tokens
		let gameState = initGame(3, {}, "smoke-terra-2026");
		for (const p of gameState.players) {
			p.name = LEADER_BY_ID[p.leader].civilization;
		}
		for (let i = 0; i < 6; i += 1) {
			const actor = getExpectedActor(gameState);
			if (actor === undefined || gameState.ended) {
				break;
			}
			gameState = moveAICore(gameState, actor);
		}
		// Ensure we stop on a clean main-turn state (no pending prompt) for interactive Focus Card testing
		let guard = 0;
		while (gameState.pending !== null && !gameState.ended && guard < 10) {
			const actor = getExpectedActor(gameState);
			if (actor === undefined) {
				break;
			}
			gameState = moveAICore(gameState, actor);
			guard += 1;
		}

		await page.exposeFunction("__engineMove", (move) => {
			const actor = getExpectedActor(gameState);
			try {
				gameState = applyMove(gameState, move, actor);
				const nextSeat = getExpectedActor(gameState) ?? 0;
				return {
					ok: true,
					seat: nextSeat,
					state: wrapper.stripSecret(gameState, nextSeat),
				};
			} catch (err) {
				return { ok: false, error: err instanceof Error ? err.message : String(err) };
			}
		});

		await page.goto(url, { waitUntil: "networkidle" });

		const initialSeat = getExpectedActor(gameState) ?? 0;
		const initialStripped = wrapper.stripSecret(gameState, initialSeat);

		const diag = await page.evaluate(
			({ st, seat }) => {
				const api = window["civ-new-dawn"];
				if (!api) {
					throw new Error('window["civ-new-dawn"] is not defined');
				}
				const emitter = api.launch("#app");
				window.__cndEmitter = emitter;

				emitter.on("move", async (mv) => {
					const res = await window.__engineMove(mv);
					emitter.emit("move:result", { move: mv, ok: res.ok, ...(res.error ? { error: res.error } : {}) });
					if (res.ok) {
						emitter.emit("player", { index: res.seat });
						emitter.emit("state", res.state);
					}
				});

				emitter.emit("theme", { dark: true });
				emitter.emit("player", { index: seat });
				emitter.emit("state", st);

				return {
					core: api.diagnostics(),
					replay: api.diagnostics(["replay"]),
				};
			},
			{ st: initialStripped, seat: initialSeat }
		);

		assert.equal(diag.core.compatible, true, `Core diagnostics not compatible: ${JSON.stringify(diag.core)}`);
		assert.equal(diag.replay.compatible, true, `Replay diagnostics not compatible: ${JSON.stringify(diag.replay)}`);

		await page.waitForSelector(".cnd-focus-card", { timeout: 5000 });
		await page.waitForSelector(".cnd-hex-cell", { timeout: 5000 });

		// Verify 6 Focus Cards rendered
		const focusCount = await page.locator(".cnd-focus-card").count();
		assert.equal(focusCount, 6, `Expected 6 Focus Cards, got ${focusCount}`);

		// 1. Open and inspect drawers (Victory Cards, Event Dial, World Wonders, Players, Journal)
		await page.click('[data-drawer-btn="victory"]');
		await page.waitForSelector('[data-drawer="victory"]', { timeout: 3000 });
		const vcText = await page.locator('[data-drawer="victory"]').innerText();
		assert.equal(vcText.includes("STANDARD"), false, "Victory Cards should not show repetitive STANDARD label");
		assert.equal(vcText.includes("None yet"), false, "Victory Cards should not show Markers: None yet");
		assert.ok(vcText.includes("OR"), "Dual-agenda Victory Cards should show clean OR divider");
		assert.ok(vcText.includes("HOLD") || vcText.includes("Hold"), "Fort Victory Cards should show Hold badge");

		await page.click('[data-drawer-btn="eventDial"]');
		await page.waitForSelector('[data-drawer="eventDial"]', { timeout: 3000 });

		await page.click('[data-drawer-btn="wonders"]');
		await page.waitForSelector('[data-drawer="wonders"]', { timeout: 3000 });
		const wonderArtCount = await page.locator('[data-drawer="wonders"] [data-wonder-art] svg').count();
		assert.equal(wonderArtCount, 4, `Expected 4 SVG Wonder illustrations in Wonders drawer, got ${wonderArtCount}`);
		const deckBadgeCount = await page.locator('[data-drawer="wonders"] [data-wonder-deck-count]').count();
		assert.equal(deckBadgeCount, 4, `Expected 4 compact deck count badges, got ${deckBadgeCount}`);
		const wondersText = await page.locator('[data-drawer="wonders"]').innerText();
		assert.equal(
			wondersText.toLowerCase().includes("left in deck"),
			false,
			'Wonders drawer must not repeat "left in deck" prose'
		);
		await page.screenshot({ path: "/tmp/civ-new-dawn-wonders.png" });

		await page.click('[data-drawer-btn="players"]');
		await page.waitForSelector('[data-drawer="players"]', { timeout: 3000 });
		const statPillCount = await page.locator('[data-drawer="players"] .cnd-stat-pill').count();
		assert.ok(statPillCount >= 18, `Expected icon stat pills across 3 players (>=18), got ${statPillCount}`);
		await page.screenshot({ path: "/tmp/civ-new-dawn-players.png" });

		await page.click('[data-drawer-btn="journal"]');
		await page.waitForSelector('[data-drawer="journal"]', { timeout: 3000 });
		// Close journal drawer
		await page.click('[data-drawer-btn="journal"]');

		// 2. Verify ZERO map layout shift when clicking Focus Cards (floating ActionTray overlay)
		const mapBoxBefore = await page.locator(".cnd-map-svg").boundingBox();
		assert.ok(mapBoxBefore, "Expected .cnd-map-svg bounding box");

		await page.click('[data-focus-card="culture"]');
		await page.waitForSelector('[data-action-tray="culture"]', { timeout: 3000 });
		const mapBoxAfter = await page.locator(".cnd-map-svg").boundingBox();
		assert.ok(mapBoxAfter, "Expected .cnd-map-svg bounding box after opening ActionTray");
		assert.equal(
			mapBoxAfter.y,
			mapBoxBefore.y,
			`Map shifted vertically on Focus Card click (${mapBoxBefore.y} -> ${mapBoxAfter.y})`
		);
		assert.equal(
			mapBoxAfter.height,
			mapBoxBefore.height,
			`Map resized vertically on Focus Card click (${mapBoxBefore.height} -> ${mapBoxAfter.height})`
		);

		const glowingHexes = page.locator(".cnd-hex-cell.interactive");
		const glowingCount = await glowingHexes.count();
		if (glowingCount > 0) {
			await glowingHexes.first().click();
		}
		await page.click("[data-confirm-action]");
		await page.waitForTimeout(200);

		// 3. Play Science (may trigger Tech Upgrade prompt; resolve it if it appears!)
		const hasPendingAfterCulture = await page.locator("[data-prompt-modal]").count();
		if (hasPendingAfterCulture === 0) {
			await page.click('[data-focus-card="science"]');
			await page.waitForSelector('[data-action-tray="science"]', { timeout: 3000 });
			await page.click("[data-confirm-action]");
			await page.waitForTimeout(250);
		}
		// If a Tech Upgrade prompt popped up, resolve it interactively!
		if ((await page.locator('[data-prompt-modal="techUpgrade"]').count()) > 0) {
			await page.locator('[data-prompt-modal="techUpgrade"] .cnd-upgrade-opt').first().click();
			await page.waitForTimeout(200);
		}

		// Open Industry -> Build Wonder so desktop screenshot showcases floating ActionTray with WonderArt thumbnails + map!
		if ((await page.locator("[data-prompt-modal]").count()) === 0) {
			await page.click('[data-focus-card="industry"]');
			await page.waitForSelector('[data-action-tray="industry"]', { timeout: 3000 });
			await page.getByRole("button", { name: /Build Wonder/i }).click();
			await page.waitForSelector('[data-action-tray="industry"] [data-wonder-art] svg', { timeout: 3000 });
			const trayWonderArtCount = await page.locator('[data-action-tray="industry"] [data-wonder-art] svg').count();
			assert.equal(trayWonderArtCount, 4, `Expected 4 SVG Wonder thumbnails in ActionTray, got ${trayWonderArtCount}`);
		}

		// Assert zero horizontal overflow on 1400x900 desktop
		const desktopOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
		assert.equal(desktopOverflow, false, "Horizontal overflow detected on 1400x900 desktop");

		await page.screenshot({ path: "/tmp/civ-new-dawn-desktop.png" });

		// 4. Switch to Sunlit Cartographic Parchment Light Mode via protocol `theme` event + open Victory Cards & Wonders
		await page.evaluate(() => {
			window.__cndEmitter.emit("theme", { dark: false });
		});
		await page.waitForSelector('.cnd-root[data-theme="light"]', { timeout: 3000 });
		await page.click('[data-drawer-btn="victory"]');
		await page.waitForSelector('[data-drawer="victory"]', { timeout: 3000 });
		await page.waitForTimeout(150);

		const lightOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
		assert.equal(lightOverflow, false, "Horizontal overflow detected on 1400x900 light theme");
		await page.screenshot({ path: "/tmp/civ-new-dawn-light.png" });

		await page.click('[data-drawer-btn="wonders"]');
		await page.waitForSelector('[data-drawer="wonders"]', { timeout: 3000 });
		await page.waitForTimeout(150);
		await page.screenshot({ path: "/tmp/civ-new-dawn-wonders-light.png" });

		// Close drawer & test Replay callbacks
		await page.click('[data-drawer-btn="wonders"]');
		await page.evaluate(() => {
			window.__cndEmitter.emit("replay:start");
			window.__cndEmitter.emit("replay:to", 0);
			window.__cndEmitter.emit("replay:end");
		});
		await page.waitForTimeout(100);

		// 5. Switch to 390x844 Mobile viewport (Dark theme) and verify zero horizontal overflow + no map shift
		await page.evaluate(() => {
			window.__cndEmitter.emit("theme", { dark: true });
		});
		await page.setViewportSize({ width: 390, height: 844 });
		await page.waitForTimeout(250);

		const mobileMapBefore = await page.locator(".cnd-map-svg").boundingBox();
		await page.click('[data-focus-card="growth"]');
		await page.waitForSelector('[data-action-tray="growth"]', { timeout: 3000 });
		const mobileMapAfter = await page.locator(".cnd-map-svg").boundingBox();
		assert.equal(mobileMapAfter.height, mobileMapBefore.height, "Map height shifted on 390x844 mobile");

		const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
		assert.equal(mobileOverflow, false, "Horizontal overflow detected on 390x844 mobile");
		await page.screenshot({ path: "/tmp/civ-new-dawn-mobile.png" });

		assert.deepEqual(pageErrors, [], `Unexpected pageerror(s): ${pageErrors.join("; ")}`);
		assert.deepEqual(consoleErrors, [], `Unexpected console.error(s): ${consoleErrors.join("; ")}`);

		console.log("✔ Viewer smoke test passed!");
		console.log("  Diagnostics (core):", JSON.stringify(diag.core));
		console.log("  Diagnostics (replay):", JSON.stringify(diag.replay));
		console.log("  Screenshots saved:");
		console.log("   - /tmp/civ-new-dawn-desktop.png");
		console.log("   - /tmp/civ-new-dawn-wonders.png");
		console.log("   - /tmp/civ-new-dawn-wonders-light.png");
		console.log("   - /tmp/civ-new-dawn-players.png");
		console.log("   - /tmp/civ-new-dawn-light.png");
		console.log("   - /tmp/civ-new-dawn-mobile.png");
	} finally {
		await browser.close();
		server.close();
	}
}

run().catch((err) => {
	console.error("Viewer smoke test failed:", err);
	process.exit(1);
});
