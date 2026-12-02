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
		args: ["--use-gl=angle", "--use-angle=swiftshader"],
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

		// Initialize a lively 3-player game and step AI moves so the map shows Units, Districts, and Control Tokens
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

		// 1. Verify default 3D Tabletop WebGL view mounts <canvas> cleanly
		await page.waitForSelector('[data-map-3d-canvas="true"]', { timeout: 5000 });
		await page.waitForTimeout(350);
		const canvasBox = await page.locator('[data-map-3d-canvas="true"]').boundingBox();
		assert.ok(
			canvasBox && canvasBox.width > 400 && canvasBox.height > 300,
			`Unexpected 3D canvas box: ${JSON.stringify(canvasBox)}`
		);

		// Verify 6 Focus Cards rendered
		const focusCount = await page.locator(".cnd-focus-card").count();
		assert.equal(focusCount, 6, `Expected 6 Focus Cards, got ${focusCount}`);

		// Verify zero map shift in 3D when clicking a Focus Card (floating ActionTray)
		await page.click('[data-focus-card="culture"]');
		await page.waitForSelector('[data-action-tray="culture"]', { timeout: 3000 });
		const canvasBoxAfterTray = await page.locator('[data-map-3d-canvas="true"]').boundingBox();
		assert.equal(canvasBoxAfterTray.y, canvasBox.y, "3D canvas shifted vertically when opening ActionTray");
		assert.equal(canvasBoxAfterTray.height, canvasBox.height, "3D canvas resized vertically when opening ActionTray");
		await page.click('[data-action-tray="culture"] [title="Cancel action selection"]');
		await page.waitForTimeout(150);

		// Capture clean 3D Dark Navy Tabletop screenshot
		await page.screenshot({ path: "/tmp/civ-new-dawn-3d.png" });

		// 2. Verify Floating Player Roster with unique Civ emblems, hover highlight, and 1-click Player Detail card
		const rosterRows = page.locator("[data-roster-player]");
		const rosterCount = await rosterRows.count();
		assert.equal(rosterCount, 3, `Expected 3 players in Floating Player Roster, got ${rosterCount}`);
		const rosterEmblemCount = await page.locator("[data-player-roster] [data-civ-emblem] svg").count();
		assert.ok(rosterEmblemCount >= 3, `Expected CivEmblem SVGs in PlayerRoster, got ${rosterEmblemCount}`);

		// Hover player 1 and 1-click player 1 to focus their Capital and inspect full Focus Row & Leader ability
		await page.hover('[data-roster-player="1"]');
		await page.waitForTimeout(120);
		await page.click('[data-roster-player="1"]');
		await page.waitForSelector('[data-player-detail="1"]', { timeout: 3000 });
		const detailFocusCount = await page.locator('[data-player-detail="1"] .cnd-mini-focus').count();
		assert.equal(detailFocusCount, 6, `Expected 6 Focus Row cards in Player Detail panel, got ${detailFocusCount}`);
		const detailText = await page.locator('[data-player-detail="1"]').innerText();
		const leader1 = LEADER_BY_ID[gameState.players[1].leader];
		assert.ok(
			detailText.includes(leader1.abilityName),
			`Expected Leader ability "${leader1.abilityName}" in Player Detail card`
		);
		await page.waitForTimeout(420);
		await page.screenshot({ path: "/tmp/civ-new-dawn-roster.png" });

		// Close Player Detail card and re-fit camera to show full sunlit parchment tabletop in light theme
		await page.click('[data-player-detail="1"] [aria-label="Close player card"]');
		await page.click('[aria-label="Fit map to view"]');
		await page.waitForTimeout(350);

		// 3. Switch to Light Parchment Theme in 3D view & capture screenshot
		await page.evaluate(() => {
			window.__cndEmitter.emit("theme", { dark: false });
		});
		await page.waitForSelector('.cnd-root[data-theme="light"]', { timeout: 3000 });
		await page.waitForTimeout(450);
		const light3dOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
		assert.equal(light3dOverflow, false, "Horizontal overflow detected on 1400x900 3D light theme");
		await page.screenshot({ path: "/tmp/civ-new-dawn-3d-light.png" });

		// Switch back to Dark theme for 2D & Drawer tests
		await page.evaluate(() => {
			window.__cndEmitter.emit("theme", { dark: true });
		});
		await page.waitForSelector('.cnd-root[data-theme="dark"]', { timeout: 3000 });

		// 4. Toggle 3D -> 2D Strategy View and verify SVG map, hover territory highlight, legal hex clicking & zero layout shift
		await page.click('[data-map-view="2d"]');
		await page.waitForSelector(".cnd-map-svg", { timeout: 3000 });
		await page.waitForSelector(".cnd-hex-cell", { timeout: 3000 });

		// Verify hover highlighting in 2D map
		await page.hover('[data-roster-player="0"]');
		await page.waitForSelector("[data-player-highlight]", { timeout: 3000 });
		const hlCount2D = await page.locator("[data-player-highlight]").count();
		assert.ok(hlCount2D >= 1, `Expected player territory highlights in 2D map on roster hover, got ${hlCount2D}`);
		await page.mouse.move(700, 450);

		// Verify drawers (Victory Cards, Event Dial, World Wonders, Players, Journal)
		await page.click('[data-drawer-btn="victory"]');
		await page.waitForSelector('[data-drawer="victory"]', { timeout: 3000 });
		const vcText = await page.locator('[data-drawer="victory"]').innerText();
		assert.equal(vcText.includes("STANDARD"), false, "Victory Cards should not show repetitive STANDARD label");
		assert.equal(vcText.includes("None yet"), false, "Victory Cards should not show Markers: None yet");
		assert.ok(vcText.includes("OR"), "Dual-agenda Victory Cards should show clean OR divider");
		assert.ok(vcText.includes("HOLD") || vcText.includes("Hold"), "Fort Victory Cards should show Hold badge");

		await page.click('[data-drawer-btn="wonders"]');
		await page.waitForSelector('[data-drawer="wonders"]', { timeout: 3000 });
		const wonderArtCount = await page.locator('[data-drawer="wonders"] [data-wonder-art] svg').count();
		assert.equal(wonderArtCount, 4, `Expected 4 SVG Wonder illustrations in Wonders drawer, got ${wonderArtCount}`);

		await page.click('[data-drawer-btn="players"]');
		await page.waitForSelector('[data-drawer="players"]', { timeout: 3000 });
		const drawerEmblems = await page.locator('[data-drawer="players"] [data-civ-emblem] svg').count();
		assert.equal(drawerEmblems, 3, `Expected 3 CivEmblems in Players drawer, got ${drawerEmblems}`);

		// Close drawer
		await page.click('[data-drawer-btn="players"]');

		// Verify ZERO map layout shift in 2D when clicking Focus Cards + legal hex clicking
		const mapBoxBefore = await page.locator(".cnd-map-svg").boundingBox();
		assert.ok(mapBoxBefore, "Expected .cnd-map-svg bounding box");

		await page.click('[data-focus-card="culture"]');
		await page.waitForSelector('[data-action-tray="culture"]', { timeout: 3000 });
		const mapBoxAfter = await page.locator(".cnd-map-svg").boundingBox();
		assert.equal(mapBoxAfter.y, mapBoxBefore.y, "2D Map shifted vertically on Focus Card click");
		assert.equal(mapBoxAfter.height, mapBoxBefore.height, "2D Map resized vertically on Focus Card click");

		const glowingHexes = page.locator(".cnd-hex-cell.interactive");
		const glowingCount = await glowingHexes.count();
		if (glowingCount > 0) {
			await glowingHexes.first().click();
		}
		await page.click("[data-confirm-action]");
		await page.waitForTimeout(200);

		// Play Science & resolve Tech Upgrade if prompted
		if ((await page.locator("[data-prompt-modal]").count()) === 0) {
			await page.click('[data-focus-card="science"]');
			await page.waitForSelector('[data-action-tray="science"]', { timeout: 3000 });
			await page.click("[data-confirm-action]");
			await page.waitForTimeout(250);
		}
		if ((await page.locator('[data-prompt-modal="techUpgrade"]').count()) > 0) {
			await page.locator('[data-prompt-modal="techUpgrade"] .cnd-upgrade-opt').first().click();
			await page.waitForTimeout(200);
		}

		// Toggle back 2D -> 3D and verify WebGL re-mounts cleanly with zero errors
		await page.click('[data-map-view="3d"]');
		await page.waitForSelector('[data-map-3d-canvas="true"]', { timeout: 5000 });
		await page.waitForTimeout(250);

		// Verify BGS preferences.mapView works
		await page.evaluate(() => {
			window.__cndEmitter.emit("preferences", { mapView: "2d" });
		});
		await page.waitForSelector(".cnd-map-svg", { timeout: 3000 });
		await page.evaluate(() => {
			window.__cndEmitter.emit("preferences", { mapView: "3d" });
		});
		await page.waitForSelector('[data-map-3d-canvas="true"]', { timeout: 5000 });

		// Test Replay callbacks
		await page.evaluate(() => {
			window.__cndEmitter.emit("replay:start");
			window.__cndEmitter.emit("replay:to", 0);
			window.__cndEmitter.emit("replay:end");
		});
		await page.waitForTimeout(100);

		const desktopOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
		assert.equal(desktopOverflow, false, "Horizontal overflow detected on 1400x900 desktop");

		// 5. Switch to 390x844 Mobile viewport in 3D view and verify collapsible roster pill + zero overflow + zero map shift
		await page.setViewportSize({ width: 390, height: 844 });
		await page.waitForTimeout(350);

		const mobileRosterPillVisible = await page.locator("[data-roster-mobile-toggle]").isVisible();
		assert.equal(mobileRosterPillVisible, true, "Expected collapsible PlayerRoster pill on 390x844 mobile");

		const mobileCanvasBefore = await page.locator('[data-map-3d-canvas="true"]').boundingBox();
		await page.click('[data-focus-card="growth"]');
		await page.waitForSelector('[data-action-tray="growth"]', { timeout: 3000 });
		const mobileCanvasAfter = await page.locator('[data-map-3d-canvas="true"]').boundingBox();
		assert.equal(mobileCanvasAfter.height, mobileCanvasBefore.height, "3D canvas height shifted on 390x844 mobile");
		await page.click('[data-action-tray="growth"] [title="Cancel action selection"]');
		await page.waitForTimeout(200);

		const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
		assert.equal(mobileOverflow, false, "Horizontal overflow detected on 390x844 mobile");
		await page.screenshot({ path: "/tmp/civ-new-dawn-mobile-3d.png" });

		assert.deepEqual(pageErrors, [], `Unexpected pageerror(s): ${pageErrors.join("; ")}`);
		assert.deepEqual(consoleErrors, [], `Unexpected console.error(s): ${consoleErrors.join("; ")}`);

		console.log("✔ Viewer smoke test passed (3D WebGL + 2D + PlayerRoster + Mobile)!");
		console.log("  Diagnostics (core):", JSON.stringify(diag.core));
		console.log("  Diagnostics (replay):", JSON.stringify(diag.replay));
		console.log("  Screenshots saved:");
		console.log("   - /tmp/civ-new-dawn-3d.png");
		console.log("   - /tmp/civ-new-dawn-3d-light.png");
		console.log("   - /tmp/civ-new-dawn-roster.png");
		console.log("   - /tmp/civ-new-dawn-mobile-3d.png");
	} finally {
		await browser.close();
		server.close();
	}
}

run().catch((err) => {
	console.error("Viewer smoke test failed:", err);
	process.exit(1);
});
