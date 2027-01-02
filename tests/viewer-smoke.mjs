import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import {
	ALL_WONDER_CATEGORIES,
	applyMove,
	CITY_STATE_BY_ID,
	getEffectiveSlotValue,
	getExpectedActor,
	getFocusCard,
	getFocusSlot,
	getLegalCultureTargets,
	hexKey,
	initGame,
	LEADER_BY_ID,
	moveAICore,
	WONDER_BY_ID,
	wrapper,
} from "../packages/engine/dist/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "packages/viewer/dist");
const bundleJsPath = path.join(distDir, "new-dawn-viewer.iife.js");
const bundleCssPath = path.join(distDir, "new-dawn-viewer.css");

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
	// Mirror the real BGS iframe HTML (no host layout CSS on html/body/#app)
	const html = `<!doctype html>
<html lang="en">
<head>
	<meta charset="utf-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1" />
	<title>Civ New Dawn Bundle Smoke Test</title>
	<link rel="stylesheet" href="/new-dawn-viewer.css" />
</head>
<body>
	<div id="app"></div>
	<p id="tutorial-error" role="alert" hidden></p>
	<script src="/new-dawn-viewer.iife.js"></script>
</body>
</html>`;

	const js = fs.readFileSync(bundleJsPath, "utf8");
	const css = fs.readFileSync(bundleCssPath, "utf8");

	const server = http.createServer((req, res) => {
		if (req.url === "/new-dawn-viewer.iife.js") {
			res.writeHead(200, { "content-type": "application/javascript; charset=utf-8" });
			res.end(js);
			return;
		}
		if (req.url === "/new-dawn-viewer.css") {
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
				const api = window.newDawn;
				if (!api) {
					throw new Error("window.newDawn is not defined");
				}
				const emitter = api.launch("#app");
				window.__cndEmitter = emitter;
				window.__submittedMoves = [];
				window.__moveErrors = [];

				emitter.on("replay:info", (info) => {
					try {
						structuredClone(info);
					} catch (err) {
						window.__moveErrors.push(
							`replay:info structuredClone failed: ${err instanceof Error ? err.message : String(err)}`
						);
					}
				});

				emitter.on("move", async (mv) => {
					let cloned;
					try {
						// Enforce BGS host postMessage / structuredClone safety on EVERY move
						cloned = structuredClone(mv);
					} catch (err) {
						const msg = err instanceof Error ? err.message : String(err);
						window.__moveErrors.push(`move structuredClone failed: ${msg}`);
						emitter.emit("move:result", { move: mv, ok: false, error: msg });
						return;
					}
					const res = await window.__engineMove(cloned);
					if (!res.ok) {
						window.__moveErrors.push(`engine rejected ${cloned.type}: ${res.error}`);
					} else {
						window.__submittedMoves.push(cloned);
					}
					emitter.emit("move:result", { move: cloned, ok: res.ok, ...(res.error ? { error: res.error } : {}) });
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
		await page.evaluate(() => document.fonts.ready);
		const bundledFonts = await page.evaluate(() =>
			[...document.fonts].map((font) => ({ family: font.family, status: font.status }))
		);
		for (const family of ["Marcellus", "DM Sans"]) {
			assert.ok(
				bundledFonts.some((font) => font.family === family && font.status === "loaded"),
				`Expected bundled ${family} font to load`
			);
		}

		// 1. Verify default 3D Tabletop WebGL view mounts <canvas> cleanly
		await page.waitForSelector('[data-map-3d-canvas="true"]', { timeout: 5000 });
		await page.waitForTimeout(350);
		const canvasBox = await page.locator('[data-map-3d-canvas="true"]').boundingBox();
		assert.ok(
			canvasBox && canvasBox.width > 400 && canvasBox.height > 300,
			`Unexpected 3D canvas box: ${JSON.stringify(canvasBox)}`
		);

		// Keep the game surface free of decorative headings and orientation-independent compass art.
		assert.equal((await page.locator(".cnd-brand-title").textContent()).trim(), "A New Dawn");
		assert.equal((await page.locator(".cnd-brand-sub").textContent()).trim(), "Terra Incognita");
		assert.equal(
			await page.locator(".cnd-world-caption, .cnd-table-compass, .cnd-roster-heading, .cnd-focus-status").count(),
			0
		);
		assert.equal((await page.locator(".cnd-root").innerText()).includes("Choose your next chapter"), false);

		// Verify 6 Focus Cards + 6 bespoke FocusCardArt SVG illustrations
		const focusCount = await page.locator(".cnd-focus-card").count();
		assert.equal(focusCount, 6, `Expected 6 Focus Cards, got ${focusCount}`);
		const focusArtCount = await page.locator("[data-focus-art] svg").count();
		assert.equal(focusArtCount, 6, `Expected 6 FocusCardArt SVGs, got ${focusArtCount}`);

		// Verify the collector's table palette and comfortable game typography.
		const styleCheck = await page.evaluate(() => {
			const root = document.querySelector(".cnd-root");
			const cardTitle = document.querySelector(".cnd-card-name");
			const pill = document.querySelector(".cnd-pill");
			const csRoot = root ? getComputedStyle(root) : null;
			const csTitle = cardTitle ? getComputedStyle(cardTitle) : null;
			const csPill = pill ? getComputedStyle(pill) : null;
			return {
				canvasBg: csRoot ? csRoot.getPropertyValue("--cnd-bg-canvas").trim() : "",
				focusCulture: csRoot ? csRoot.getPropertyValue("--cnd-focus-culture").trim() : "",
				focusScience: csRoot ? csRoot.getPropertyValue("--cnd-focus-science").trim() : "",
				rootFontSize: csRoot ? Number.parseFloat(csRoot.fontSize) : 0,
				cardTitleFontSize: csTitle ? Number.parseFloat(csTitle.fontSize) : 0,
				pillFontSize: csPill ? Number.parseFloat(csPill.fontSize) : 0,
			};
		});
		assert.equal(styleCheck.canvasBg, "#0b1c22", `Expected midnight-teal canvas #0b1c22, got ${styleCheck.canvasBg}`);
		assert.equal(
			styleCheck.focusCulture,
			"#a07d9d",
			`Expected mineral-plum Culture #a07d9d, got ${styleCheck.focusCulture}`
		);
		assert.equal(
			styleCheck.focusScience,
			"#729db4",
			`Expected mineral-blue Science #729db4, got ${styleCheck.focusScience}`
		);
		assert.ok(styleCheck.rootFontSize >= 13.5, `Expected root font >= 13.5px, got ${styleCheck.rootFontSize}`);
		assert.ok(
			styleCheck.cardTitleFontSize >= 15,
			`Expected Focus Card title >= 15px, got ${styleCheck.cardTitleFontSize}`
		);
		assert.ok(styleCheck.pillFontSize >= 12.5, `Expected TopBar pill font >= 12.5px, got ${styleCheck.pillFontSize}`);

		// Verify "Choose a Focus Card" onboarding cue appears on your turn before selecting a card
		const turnCue = page.locator("[data-turn-cue]");
		assert.equal(await turnCue.isVisible(), true, "Expected Choose a Focus Card onboarding cue to be visible");
		const cueText = await turnCue.innerText();
		assert.ok(
			cueText.includes("Choose a Focus Card"),
			`Expected onboarding cue to include "Choose a Focus Card", got: "${cueText}"`
		);

		// Capture clean 3D Candlelit Study Dark Atlas screenshot
		await page.screenshot({ path: "/tmp/civ-new-dawn-atlas-dark.png" });

		// Verify screen-space projected HTML map flags (constant crisp pixel size on Capitals & City-States!)
		const capitalFlagCount = await page.locator('[data-map-flag="capital"]').count();
		assert.equal(capitalFlagCount, 3, `Expected 3 screen-space Capital flags, got ${capitalFlagCount}`);
		const csFlagCount = await page.locator('[data-map-flag="cityState"]').count();
		assert.ok(csFlagCount >= 1, `Expected screen-space City-State flags, got ${csFlagCount}`);

		// Verify bold solid GameIcon consistency (Cities use "city" icon, NEVER "wonder" icon!)
		const rosterCityIcons = await page.locator('[data-player-roster] [data-game-icon="city"]').count();
		assert.equal(rosterCityIcons, 3, `Expected 3 City GameIcons in PlayerRoster, got ${rosterCityIcons}`);
		const rosterWonderIcons = await page.locator('[data-player-roster] [data-game-icon="wonder"]').count();
		assert.equal(rosterWonderIcons, 0, `PlayerRoster must not use Wonder icon for Cities, got ${rosterWonderIcons}`);

		// Verify Difficulty icon renders across Focus Row slot headers and dynamic card text resolves slot values!
		const focusDifficultyIcons = await page
			.locator('[data-tutorial="focus-row"] .cnd-slot-badge [data-game-icon="difficulty"]')
			.count();
		assert.equal(
			focusDifficultyIcons,
			6,
			`Expected 6 Difficulty GameIcons in Focus Row slot headers, got ${focusDifficultyIcons}`
		);
		const focusCardDescs = await page.locator('[data-tutorial="focus-row"] .cnd-card-desc').allInnerTexts();
		for (const desc of focusCardDescs) {
			assert.ok(!/<= slot|\(slot \+/i.test(desc), `Expected dynamic slot numbers in Focus Card text, got: "${desc}"`);
		}

		// 2. Verify Live Hover Impact Preview on 3D Board + ZERO 3D Board Rebuild + ZERO TopBar Height Delta!
		const topBarHeightBase = await page.evaluate(
			() => document.querySelector(".cnd-topbar").getBoundingClientRect().height
		);
		const boardRebuildsBeforeHover = Number(
			await page.locator('[data-map-view-active="3d"]').getAttribute("data-board-rebuild-count")
		);

		// Hover Economy, Military, Culture, Growth, Industry and verify live 3D board preview highlights + compact hover badge
		let hoveredCardWithBoardImpact = null;
		let bestPreviewCount = 0;
		for (const candidate of ["economy", "military", "culture", "growth", "industry"]) {
			await page.hover(`[data-focus-card="${candidate}"]`);
			await page.waitForTimeout(140);
			const previewCount = Number(
				await page.locator('[data-map-view-active="3d"]').getAttribute("data-preview-highlight-count")
			);
			const badgeVisible = await page.locator(`[data-hover-impact="${candidate}"]`).isVisible();
			assert.equal(badgeVisible, true, `Expected compact hover impact badge on ${candidate} card`);
			if (candidate === "industry") {
				const topBarHeightInd = await page.evaluate(
					() => document.querySelector(".cnd-topbar").getBoundingClientRect().height
				);
				assert.equal(
					topBarHeightInd,
					topBarHeightBase,
					`TopBar height shifted on Industry hover (${topBarHeightBase} -> ${topBarHeightInd})`
				);
			}
			if (previewCount > bestPreviewCount) {
				bestPreviewCount = previewCount;
				hoveredCardWithBoardImpact = candidate;
			}
		}
		if (hoveredCardWithBoardImpact) {
			await page.hover(`[data-focus-card="${hoveredCardWithBoardImpact}"]`);
		}
		assert.ok(
			hoveredCardWithBoardImpact !== null,
			"Expected at least one Focus Card hover to light up board preview hexes"
		);
		// Capture Live Hover Impact Preview screenshot in 3D view!
		await page.waitForTimeout(180);
		await page.screenshot({ path: "/tmp/civ-new-dawn-hover.png" });

		// Hover Science and verify TopBar Tech Dial live projection + 0px TopBar height delta!
		await page.hover('[data-focus-card="science"]');
		await page.waitForSelector("[data-tech-preview]", { timeout: 3000 });
		const techPreviewText = await page.locator("[data-tech-preview]").innerText();
		assert.ok(
			/^\d+\s*→\s*\d+$/.test(techPreviewText.trim()),
			`Expected live Tech Dial projection on Science hover, got: "${techPreviewText}"`
		);
		const topBarHeightSci = await page.evaluate(
			() => document.querySelector(".cnd-topbar").getBoundingClientRect().height
		);
		assert.equal(
			topBarHeightSci,
			topBarHeightBase,
			`TopBar height shifted on Science hover (${topBarHeightBase} -> ${topBarHeightSci})`
		);

		// Verify 3D boardGroup NEVER rebuilt during Focus Card hover sweeps (zero flicker!)
		const boardRebuildsAfterHover = Number(
			await page.locator('[data-map-view-active="3d"]').getAttribute("data-board-rebuild-count")
		);
		assert.equal(
			boardRebuildsAfterHover,
			boardRebuildsBeforeHover,
			`3D boardGroup rebuilt during Focus Card hover (${boardRebuildsBeforeHover} -> ${boardRebuildsAfterHover})`
		);

		// Move mouse away and verify hover preview clears cleanly!
		await page.mouse.move(700, 420);
		await page.waitForTimeout(160);
		const clearedCount3D = Number(
			await page.locator('[data-map-view-active="3d"]').getAttribute("data-preview-highlight-count")
		);
		assert.equal(clearedCount3D, 0, `Expected 0 preview highlights after mouseleave, got ${clearedCount3D}`);
		assert.equal(
			await page.locator("[data-tech-preview]").count(),
			0,
			"Expected Tech Dial preview to clear on mouseleave"
		);

		// Verify zero map shift in 3D when clicking a Focus Card (and onboarding cue disappears!)
		await page.click('[data-focus-card="culture"]');
		await page.waitForSelector('[data-action-tray="culture"]', { timeout: 3000 });
		const trayDifficultyIcons = await page
			.locator('[data-action-tray="culture"] [data-game-icon="difficulty"]')
			.count();
		assert.ok(
			trayDifficultyIcons >= 2,
			`Expected Difficulty GameIcons in ActionTray slot & hint, got ${trayDifficultyIcons}`
		);
		assert.equal(
			await page.locator("[data-turn-cue]").count(),
			0,
			"Expected onboarding cue to hide when a Focus Card is selected"
		);
		const canvasBoxAfterTray = await page.locator('[data-map-3d-canvas="true"]').boundingBox();
		assert.equal(canvasBoxAfterTray.y, canvasBox.y, "3D canvas shifted vertically when opening ActionTray");
		assert.equal(canvasBoxAfterTray.height, canvasBox.height, "3D canvas resized vertically when opening ActionTray");
		await page.click('[data-action-tray="culture"] [title="Cancel action selection"]');
		await page.waitForTimeout(150);
		assert.equal(
			await page.locator("[data-turn-cue]").isVisible(),
			true,
			"Expected onboarding cue to return after cancelling"
		);

		// 3. Verify Floating Player Roster with unique Civ emblems, hover highlight, and 1-click Player Detail card
		const rosterRows = page.locator("[data-roster-player]");
		const rosterCount = await rosterRows.count();
		assert.equal(rosterCount, 3, `Expected 3 players in Floating Player Roster, got ${rosterCount}`);
		const rosterEmblemCount = await page.locator("[data-player-roster] [data-civ-emblem] svg").count();
		assert.ok(rosterEmblemCount >= 3, `Expected CivEmblem SVGs in PlayerRoster, got ${rosterEmblemCount}`);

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

		// Close Player Detail card and re-fit camera
		await page.click('[data-player-detail="1"] [aria-label="Close player card"]');
		await page.click('[aria-label="Fit map to view"]');
		await page.waitForTimeout(350);

		// 4. Switch to Sunlit Cartographic Vellum Light Theme in 3D view & capture screenshot
		await page.evaluate(() => {
			window.__cndEmitter.emit("theme", { dark: false });
		});
		await page.waitForSelector('.cnd-root[data-theme="light"]', { timeout: 3000 });
		await page.waitForTimeout(450);
		const light3dOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
		assert.equal(light3dOverflow, false, "Horizontal overflow detected on 1400x900 3D light theme");
		await page.screenshot({ path: "/tmp/civ-new-dawn-atlas-light.png" });

		// Switch back to Dark theme for 2D & Drawer tests
		await page.evaluate(() => {
			window.__cndEmitter.emit("theme", { dark: true });
		});
		await page.waitForSelector('.cnd-root[data-theme="dark"]', { timeout: 3000 });

		// 5. Toggle 3D -> 2D Strategy View and verify SVG map, live hover preview rings, roster hover, drawers & zero layout shift
		await page.click('[data-map-view="2d"]');
		await page.waitForSelector(".cnd-map-svg", { timeout: 3000 });
		await page.waitForSelector(".cnd-hex-cell", { timeout: 3000 });

		// Resource pieces must remain visible and use the same recognizable symbols as the Wonder market.
		const resourceCount = Object.values(gameState.map).filter((space) => space.resource).length;
		assert.ok(resourceCount > 0, "Fixture should contain World Wonder resources");
		assert.equal(await page.locator("[data-map-resource]").count(), resourceCount);
		assert.equal(await page.locator("[data-map-resource] svg").count(), resourceCount);
		const resourceRadius = Number(await page.locator("[data-map-resource] circle").first().getAttribute("r"));
		assert.ok(resourceRadius >= 12, "Resource markers should not regress to tiny text-only tokens");

		// Verify live Focus Card hover highlights on 2D SVG map too!
		await page.hover(`[data-focus-card="${hoveredCardWithBoardImpact}"]`);
		await page.waitForSelector("[data-preview-highlight]", { timeout: 3000 });
		const previewCount2D = await page.locator("[data-preview-highlight]").count();
		assert.ok(previewCount2D >= 1, `Expected 2D SVG preview highlights on card hover, got ${previewCount2D}`);
		await page.mouse.move(700, 420);
		await page.waitForTimeout(140);
		assert.equal(
			await page.locator("[data-preview-highlight]").count(),
			0,
			"Expected 2D preview highlights to clear on mouseleave"
		);

		// Verify roster hover highlighting in 2D map
		await page.hover('[data-roster-player="0"]');
		await page.waitForSelector("[data-player-highlight]", { timeout: 3000 });
		const hlCount2D = await page.locator("[data-player-highlight]").count();
		assert.ok(hlCount2D >= 1, `Expected player territory highlights in 2D map on roster hover, got ${hlCount2D}`);
		await page.mouse.move(700, 450);

		// Verify drawers (Victory Cards, World Wonders, Players)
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

		async function resolvePendingPrompts() {
			for (let step = 0; step < 15; step += 1) {
				await page.waitForTimeout(200);
				if ((await page.locator('[data-prompt-modal="combat"]').count()) > 0) {
					await page.locator('[data-prompt-modal="combat"] .cnd-btn-primary').first().click();
					continue;
				}
				if ((await page.locator('[data-prompt-modal="exploreTile"]').count()) > 0) {
					const placeBtn = page.locator('[data-explore-action="place"], [data-explore-action="skip"]');
					await placeBtn.first().click();
					continue;
				}
				if ((await page.locator('[data-prompt-modal="techUpgrade"]').count()) > 0) {
					await page.locator('[data-prompt-modal="techUpgrade"] .cnd-upgrade-opt').first().click();
					continue;
				}
				if ((await page.locator('[data-prompt-modal="districtActivation"]').count()) > 0) {
					const distPrimary = page.locator('[data-prompt-modal="districtActivation"] .cnd-btn-primary');
					if ((await distPrimary.count()) > 0) {
						await distPrimary.first().click();
					} else {
						await page.locator('[data-prompt-modal="districtActivation"] .cnd-dock-controls button').first().click();
					}
					continue;
				}
				if ((await page.locator('[data-prompt-modal="governmentAdoption"]').count()) > 0) {
					await page.locator('[data-prompt-modal="governmentAdoption"] .cnd-modal-foot button').first().click();
					continue;
				}
				if ((await page.locator('[data-prompt-modal="bonusSlotOne"]').count()) > 0) {
					await page.locator('[data-prompt-modal="bonusSlotOne"] button').first().click();
					continue;
				}
				break;
			}
		}

		// Verify ZERO map layout shift in 2D when clicking Focus Cards + legal hex clicking
		const mapBoxBefore = await page.locator(".cnd-map-svg").boundingBox();
		assert.ok(mapBoxBefore, "Expected .cnd-map-svg bounding box");

		// 5.1 Verify Water hex note & ZERO empty dividers on Water and plain land hexes
		const allSpaces = Object.values(gameState.map);
		const waterSp = allSpaces.find((sp) => sp.terrain === "water");
		assert.ok(waterSp, "Expected at least one Water hex on the map");
		await page.locator(`.cnd-hex-cell[data-hex-key="${waterSp.key}"]`).click({ force: true });
		await page.waitForSelector(`[data-hex-inspector="${waterSp.key}"][data-hex-inspector-pinned="true"]`, {
			timeout: 3000,
		});
		const waterNoteText = await page.locator("[data-water-note]").innerText();
		assert.ok(
			waterNoteText.includes("Impassable until Tier III–IV cards"),
			`Expected helpful Water note, got: "${waterNoteText}"`
		);
		const waterBodyTextLen = await page.evaluate(() => {
			const body = document.querySelector(".cnd-inspector-body");
			return body ? body.textContent.trim().length : 0;
		});
		assert.ok(waterBodyTextLen > 10, "Water hex inspector body should have real text under divider");
		await page.keyboard.press("Escape");
		await page.waitForTimeout(120);
		assert.equal(
			await page.locator('[data-hex-inspector-pinned="true"]').count(),
			0,
			"Expected Escape to dismiss pinned HexInspector"
		);

		// Hover a plain land hex with no features and verify ZERO empty horizontal divider!
		const plainSp = allSpaces.find(
			(sp) =>
				sp.terrain !== "water" &&
				!sp.naturalWonder &&
				!sp.resource &&
				!sp.city &&
				!sp.district &&
				!sp.control &&
				!sp.fort &&
				!sp.cityState &&
				!gameState.barbarians.some((b) => hexKey(b.pos) === sp.key) &&
				!gameState.units.some((u) => hexKey(u.pos) === sp.key)
		);
		if (plainSp) {
			await page.locator(`.cnd-hex-cell[data-hex-key="${plainSp.key}"]`).dispatchEvent("mouseenter");
			await page.waitForSelector(`[data-hex-inspector="${plainSp.key}"]`, { timeout: 3000 });
			const plainDividerCheck = await page.evaluate(() => {
				const head = document.querySelector(".cnd-inspector-head");
				const body = document.querySelector(".cnd-inspector-body");
				return {
					hasBodyClass: head ? head.classList.contains("has-body") : false,
					hasBodyEl: body !== null,
				};
			});
			assert.equal(plainDividerCheck.hasBodyClass, false, "Plain empty hex should not render divider class");
			assert.equal(plainDividerCheck.hasBodyEl, false, "Plain empty hex should not render empty body");
			await page.locator(`.cnd-hex-cell[data-hex-key="${plainSp.key}"]`).dispatchEvent("mouseleave");
		}

		// 5.1b Verify Difficulty icon in HexInspector & Build City blocker explanations (e.g. "Adjacent to a Fort")!
		await page.click('[data-focus-card="industry"]');
		await page.waitForSelector('[data-action-tray="industry"]', { timeout: 3000 });
		// Ensure Build City mode is selected
		await page.locator('[data-action-tray="industry"] button', { hasText: "Build City" }).click();
		const industryHintText = (await page.locator('[data-action-tray="industry"]').innerText()).replace(/\s+/g, " ");
		assert.ok(
			industryHintText.includes("Cities, City-States & Forts"),
			`Expected accurate Build City hint mentioning Forts, got: "${industryHintText}"`
		);
		const fortSp = allSpaces.find((sp) => sp.fort !== undefined);
		assert.ok(fortSp, "Expected at least one Fort on the map to verify Adjacent to a Fort blocker");
		const adjToFortLand = allSpaces.find(
			(sp) =>
				sp.terrain !== "water" &&
				sp.terrain !== "naturalWonder" &&
				!sp.city &&
				!sp.cityState &&
				!sp.district &&
				!sp.fort &&
				!(sp.control && sp.control.owner !== getExpectedActor(gameState)) &&
				!gameState.barbarians.some((b) => hexKey(b.pos) === sp.key) &&
				Math.max(
					Math.abs(sp.coord.q - fortSp.coord.q),
					Math.abs(sp.coord.r - fortSp.coord.r),
					Math.abs(-sp.coord.q - sp.coord.r - (-fortSp.coord.q - fortSp.coord.r))
				) === 1
		);
		assert.ok(adjToFortLand, "Expected an unoccupied land hex adjacent to a Fort");
		await page.locator(`.cnd-hex-cell[data-hex-key="${adjToFortLand.key}"]`).dispatchEvent("mouseenter");
		await page.waitForSelector("[data-hex-blocker]", { timeout: 3000 });
		const fortBlockerText = await page.locator("[data-hex-blocker]").innerText();
		assert.equal(
			fortBlockerText.trim(),
			"Adjacent to a Fort",
			`Expected "Adjacent to a Fort" blocker reason, got: "${fortBlockerText}"`
		);
		const inspDifficultyIcons = await page.locator('[data-hex-inspector] [data-game-icon="difficulty"]').count();
		assert.ok(inspDifficultyIcons >= 1, `Expected Difficulty GameIcon in HexInspector, got ${inspDifficultyIcons}`);
		const inspHeadText = await page.locator(".cnd-inspector-head").innerText();
		assert.ok(inspHeadText.includes("Difficulty "), `Expected "Difficulty N" in HexInspector, got: "${inspHeadText}"`);
		await page.locator(`.cnd-hex-cell[data-hex-key="${adjToFortLand.key}"]`).dispatchEvent("mouseleave");
		await page.click('[data-action-tray="industry"] [title="Cancel action selection"]');
		await page.waitForTimeout(120);

		// 5.2 Click a Resource hex -> verify matching face-up World Wonders (with category & cost) + save screenshot!
		const faceUpResources = new Set();
		for (const cat of ALL_WONDER_CATEGORIES) {
			const wId = gameState.wonderMarket[cat].wonderId;
			if (wId && WONDER_BY_ID[wId]) {
				for (const r of WONDER_BY_ID[wId].resources) {
					faceUpResources.add(r);
				}
			}
		}
		const resourceSp =
			allSpaces.find((sp) => sp.resource && faceUpResources.has(sp.resource)) ?? allSpaces.find((sp) => sp.resource);
		assert.ok(resourceSp, "Expected at least one Resource hex on the map");
		await page.locator(`.cnd-hex-cell[data-hex-key="${resourceSp.key}"]`).click({ force: true });
		await page.waitForSelector(`[data-matching-wonders="${resourceSp.resource}"]`, { timeout: 3000 });
		const matchingWonderCount = await page.locator("[data-matching-wonder]").count();
		assert.ok(
			matchingWonderCount >= 1,
			`Expected at least 1 matching face-up Wonder for ${resourceSp.resource}, got ${matchingWonderCount}`
		);
		await page.waitForTimeout(150);
		await page.screenshot({ path: "/tmp/civ-new-dawn-hex-resource.png" });

		// 5.3 Click a City-State hex -> verify Diplomacy Card ability + Trade/Conquer guide + save screenshot!
		const csSp = allSpaces.find((sp) => sp.cityState);
		assert.ok(csSp, "Expected at least one City-State hex on the map");
		const csDef = CITY_STATE_BY_ID[csSp.cityState.id];
		await page.locator(`.cnd-hex-cell[data-hex-key="${csSp.key}"]`).click({ force: true });
		await page.waitForSelector(`[data-city-state-detail="${csDef.id}"]`, { timeout: 3000 });
		const csDetailText = await page.locator(`[data-city-state-detail="${csDef.id}"]`).innerText();
		assert.ok(csDetailText.includes("City-State"), `Expected City-State header, got: "${csDetailText}"`);
		assert.ok(
			csDetailText.includes(csDef.diplomacyBonus),
			`Expected Diplomacy bonus "${csDef.diplomacyBonus}" in City-State detail`
		);
		assert.ok(
			csDetailText.includes("Trade (Economy)") && csDetailText.includes("Conquer (Military)"),
			`Expected Trade & Conquer beginner guide in City-State detail, got: "${csDetailText}"`
		);
		await page.waitForTimeout(150);
		await page.screenshot({ path: "/tmp/civ-new-dawn-hex-citystate.png" });

		// 5.4 Map-First Contextual Actions ("Actions Here"): click an actionable hex on your turn -> screenshot -> 1-click activate & confirm!
		const actorNow = getExpectedActor(gameState);
		const actorPlayer = gameState.players[actorNow];
		const cultSlotVal = getEffectiveSlotValue(gameState, actorNow, "culture");
		const cultCard = getFocusCard(getFocusSlot(actorPlayer, "culture").cardId);
		const legalCultTargets = getLegalCultureTargets(gameState, actorNow, cultSlotVal, cultCard.tier >= 3 ? 2 : 1);
		assert.ok(legalCultTargets.length > 0, "Expected at least one legal Culture target hex for contextual action test");
		const actionableHex = legalCultTargets[0];

		await page.locator(`.cnd-hex-cell[data-hex-key="${actionableHex.key}"]`).click({ force: true });
		await page.waitForSelector("[data-hex-actions]", { timeout: 3000 });
		const placeCtrlBtn = page.locator('[data-hex-action="culture-place"]');
		assert.equal(await placeCtrlBtn.isVisible(), true, "Expected Place Control Token contextual action button");
		await page.waitForTimeout(150);
		await page.screenshot({ path: "/tmp/civ-new-dawn-hex-actions.png" });

		// Click contextual action -> verify ActionTray opens with hex pre-selected & 0 map shift -> 1-click Confirm!
		await placeCtrlBtn.click();
		await page.waitForSelector('[data-action-tray="culture"]', { timeout: 3000 });
		assert.equal(
			await page.locator('[data-hex-inspector-pinned="true"]').count(),
			0,
			"Expected pinned hex panel to close when activating a contextual action"
		);
		const mapBoxAfter = await page.locator(".cnd-map-svg").boundingBox();
		assert.equal(mapBoxAfter.y, mapBoxBefore.y, "2D Map shifted vertically on contextual ActionTray open");
		assert.equal(mapBoxAfter.height, mapBoxBefore.height, "2D Map resized vertically on contextual ActionTray open");
		await page.click("[data-confirm-action]");
		await resolvePendingPrompts();

		// 5b. End-to-end Military move (deploy an Army + click reachable hex + Confirm)
		await page.click('[data-focus-card="military"]');
		await page.waitForSelector('[data-action-tray="military"]', { timeout: 3000 });
		const deployArmyBtn = page.locator('[data-action-tray="military"] button', { hasText: "Deploy @" }).first();
		assert.ok(
			(await deployArmyBtn.count()) > 0,
			"Expected Deploy @ button in Military ActionTray to test deploying a fresh Army"
		);
		await deployArmyBtn.click();
		const armyHexes = page.locator(".cnd-hex-cell.interactive");
		assert.ok((await armyHexes.count()) > 0, "Expected reachable glowing hexes for deployed Army");
		await armyHexes.first().click();
		await page.click("[data-confirm-action]");
		await resolvePendingPrompts();

		// 5c. End-to-end Economy move (move/deploy Caravan + click reachable hex + Confirm)
		await page.click('[data-focus-card="economy"]');
		await page.waitForSelector('[data-action-tray="economy"]', { timeout: 3000 });
		const caravanHexes = page.locator(".cnd-hex-cell.interactive");
		assert.ok((await caravanHexes.count()) > 0, "Expected reachable glowing hexes for Economy Caravan");
		await caravanHexes.first().click();
		await page.click("[data-confirm-action]");
		await resolvePendingPrompts();

		// 5d. Verify either responsive Tech Dial control opens the same Science shortcut.
		if ((await page.locator("[data-prompt-modal]").count()) === 0) {
			await page.click("[data-tech-pill]:visible, [data-map-tech-dial-button]:visible");
			await page.waitForSelector("[data-tech-popover]", { timeout: 3000 });
			const advanceBtn = page.locator("[data-tech-advance-btn]");
			assert.equal(await advanceBtn.isVisible(), true, "Expected Advance Tech shortcut button in Tech Dial popover");
			const advText = await advanceBtn.innerText();
			assert.ok(
				advText.includes("Advance Tech") && advText.includes("Science"),
				`Expected Advance Tech · Science label, got: "${advText}"`
			);
			await advanceBtn.click();
			await page.waitForSelector('[data-action-tray="science"]', { timeout: 3000 });
			assert.equal(
				await page.locator("[data-tech-popover]").count(),
				0,
				"Expected Tech Dial popover to close after clicking Advance Tech"
			);
			await page.click("[data-confirm-action]");
			await resolvePendingPrompts();
		}

		// Verify all moves passed structuredClone + engine validation cleanly
		const { submittedMoves, moveErrors } = await page.evaluate(() => ({
			submittedMoves: window.__submittedMoves,
			moveErrors: window.__moveErrors,
		}));
		assert.deepEqual(moveErrors, [], `Move / structuredClone error(s): ${moveErrors.join("; ")}`);
		const cultureMv = submittedMoves.find((m) => m.type === "playCulture");
		assert.ok(
			cultureMv && cultureMv.targets.length > 0,
			`Expected playCulture move with targets, got: ${JSON.stringify(submittedMoves)}`
		);
		const milMv = submittedMoves.find((m) => m.type === "playMilitary");
		assert.ok(
			milMv && milMv.armyActions.length > 0 && milMv.armyActions[0].deployAt && milMv.armyActions[0].path.length > 0,
			`Expected playMilitary move with deployAt + path, got: ${JSON.stringify(milMv)}`
		);
		const econMv = submittedMoves.find((m) => m.type === "playEconomy");
		assert.ok(
			econMv && econMv.caravanActions.length > 0 && econMv.caravanActions[0].path.length > 0,
			`Expected playEconomy move with caravan path, got: ${JSON.stringify(econMv)}`
		);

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

		// 6. Switch to 390x844 Mobile viewport in 3D view and verify collapsible roster pill + zero overflow + zero map shift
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
		await page.screenshot({ path: "/tmp/civ-new-dawn-mobile-atlas.png" });

		const finalMoveErrors = await page.evaluate(() => window.__moveErrors);
		assert.deepEqual(finalMoveErrors, [], `Unexpected move/clone error(s): ${finalMoveErrors.join("; ")}`);
		assert.equal(await page.locator(".cnd-toast").count(), 0, "Unexpected error toast visible in viewer");

		// 7. All chapters default to 3D; play chapters 1 and 6 in 3D, with explicit 2D targeting coverage for the rest.
		await page.setViewportSize({ width: 1400, height: 900 });
		const allChapters = [
			"focus-row-and-slots",
			"cities-and-wonders",
			"caravans-and-diplomacy",
			"armies-forts-and-combat",
			"exploration-and-districts",
			"victory-and-event-dial",
		];

		// Clear any persisted tutorial progress before testing
		await page.evaluate(() => {
			try {
				localStorage.clear();
			} catch {
				/* ignore */
			}
		});

		async function launchChapter(chapterId, { use2dTargets = false } = {}) {
			await page.evaluate(async (ch) => {
				localStorage.clear();
				window.__tutorialProgress = [];
				window.newDawn.destroy();
				await window.newDawn.launchTutorial("#app", {
					chapter: ch,
					onProgress: (p) => {
						window.__tutorialProgress.push(p);
					},
				});
			}, chapterId);
			await page.waitForSelector(".bgs-tutorial-guide", { timeout: 5000 });
			await page.waitForSelector(".cnd-focus-card", { timeout: 5000 });
			const titleText = await page.locator(".bgs-tutorial-heading strong").innerText();
			assert.ok(titleText.includes("1/"), `Expected chapter ${chapterId} to start at step 1, got: "${titleText}"`);
			await page.waitForSelector('[data-map-3d-canvas="true"]', { timeout: 5000 });
			assert.equal(
				await page.locator('[data-map-view="3d"]').getAttribute("aria-pressed"),
				"true",
				`${chapterId} should default to 3D`
			);
			assert.equal(await page.locator(".cnd-map-svg").count(), 0);
			if (use2dTargets) {
				// These chapters intentionally exercise the optional strategy view's SVG target labels.
				await page.click('[data-map-view="2d"]');
				await page.waitForSelector(".cnd-map-svg");
			}
		}

		async function click3dTutorialTarget() {
			// Use the public hover state to find a raycastable legal target, without exposing renderer internals.
			const point = await page.evaluate(async () => {
				const stage = document.querySelector('[data-map-view-active="3d"]');
				const canvas = stage.querySelector("canvas");
				const rect = canvas.getBoundingClientRect();
				const candidates = [];
				for (let y = rect.top + 16; y < rect.bottom - 16; y += 20) {
					for (let x = rect.left + 16; x < rect.right - 16; x += 20) {
						candidates.push({ x, y });
					}
				}
				// Culture targets are beside our capital, not necessarily near the map center.
				// Searching there first avoids hundreds of software-rendered frames on large boards.
				const capital = stage.querySelector(".cnd-flag-capital.active")?.getBoundingClientRect();
				const centerX = capital ? capital.left + capital.width / 2 : rect.left + rect.width * 0.6;
				const centerY = capital ? capital.bottom + 40 : rect.top + rect.height * 0.45;
				const distance = ({ x, y }) => (x - centerX) ** 2 + (y - centerY) ** 2;
				candidates.sort((a, b) => distance(a) - distance(b));
				const deadline = performance.now() + 30000;
				for (const { x, y } of candidates) {
					if (performance.now() > deadline) {
						break;
					}
					if (document.elementFromPoint(x, y) !== canvas) {
						continue;
					}
					canvas.dispatchEvent(
						new PointerEvent("pointermove", { bubbles: true, clientX: x, clientY: y, pointerType: "mouse" })
					);
					await new Promise(requestAnimationFrame);
					if (stage.classList.contains("interactive-hover")) {
						return { x, y };
					}
				}
				return null;
			});
			assert.ok(point, "Expected an unobstructed legal tutorial target on the 3D board");
			await page.mouse.click(point.x, point.y);
			assert.equal(await page.locator("[data-confirm-action]").isEnabled(), true);
		}

		async function assertChapterCompleted(chapterId) {
			await page.waitForTimeout(200);
			const heading = await page.locator(".bgs-tutorial-heading strong").innerText();
			assert.equal(heading, "Chapter complete", `Expected ${chapterId} completion, got: "${heading}"`);
			const progress = await page.evaluate(() => window.__tutorialProgress);
			const done = progress.find((p) => p.id === chapterId && p.completed === true);
			assert.ok(
				done && done.version === 1 && done.step === done.total,
				`Expected onProgress completion for ${chapterId} v1, got: ${JSON.stringify(progress)}`
			);
		}

		// Chapter 1: focus-row-and-slots (end-to-end)
		await launchChapter(allChapters[0]);
		const tutorialLayout = await page.evaluate(() => {
			const appRect = document.querySelector("#app")?.getBoundingClientRect();
			const sessionRect = document.querySelector(".cnd-tutorial-session")?.getBoundingClientRect();
			const mapRect = document.querySelector(".cnd-main")?.getBoundingClientRect();
			const focusRect = document.querySelector(".cnd-focus-dock")?.getBoundingClientRect();
			const guide = document.querySelector(".cnd-tutorial-guide-host");
			return {
				vh: window.innerHeight,
				appH: appRect?.height ?? 0,
				sessionH: sessionRect?.height ?? 0,
				mapH: mapRect?.height ?? 0,
				mapTop: (mapRect?.top ?? 0) - (appRect?.top ?? 0),
				guideWidth: guide.getBoundingClientRect().width,
				guidePosition: getComputedStyle(guide).position,
				focusBottom: focusRect?.bottom ?? 0,
			};
		});
		assert.ok(
			tutorialLayout.appH >= tutorialLayout.vh - 2,
			`Expected #app to fill viewport height in tutorial, got ${JSON.stringify(tutorialLayout)}`
		);
		assert.ok(
			tutorialLayout.sessionH >= tutorialLayout.vh - 2,
			`Expected .cnd-tutorial-session to fill viewport height, got ${JSON.stringify(tutorialLayout)}`
		);
		assert.ok(
			tutorialLayout.mapH >= 350,
			`Expected tutorial map (.cnd-main) to fill available height (not collapse to 150px), got ${JSON.stringify(tutorialLayout)}`
		);
		assert.ok(
			Math.abs(tutorialLayout.focusBottom - tutorialLayout.vh) <= 2,
			`Expected Focus Row docked flush to bottom of viewport, got ${JSON.stringify(tutorialLayout)}`
		);
		assert.equal(tutorialLayout.guidePosition, "absolute", "Lesson instructions should float over the board");
		assert.ok(tutorialLayout.guideWidth <= 340, "Lesson instructions must not become another full-width bar");
		assert.ok(tutorialLayout.mapTop <= 57, "Only the compact game header should consume height above the board");

		async function assertGuideCollapsesWithoutMapShift() {
			const canvas = page.locator('[data-map-3d-canvas="true"]');
			const before = await canvas.boundingBox();
			const guideBefore = await page.locator(".cnd-tutorial-guide-host").boundingBox();
			await page.locator(".bgs-tutorial-heading button").click();
			assert.equal(await page.locator(".bgs-tutorial-body").isVisible(), false);
			assert.deepEqual(await canvas.boundingBox(), before, "Collapsing the lesson must not resize or shift the map");
			assert.ok((await page.locator(".cnd-tutorial-guide-host").boundingBox()).height < guideBefore.height);
			await page.locator(".bgs-tutorial-heading button").click();
			assert.equal(await page.locator(".bgs-tutorial-body").isVisible(), true);
			assert.deepEqual(await canvas.boundingBox(), before, "Expanding the lesson must not resize or shift the map");
		}

		await assertGuideCollapsesWithoutMapShift();
		await page.screenshot({ path: "/tmp/cnd-tutorial-floating-desktop.png" });
		await page.setViewportSize({ width: 390, height: 710 });
		await page.waitForTimeout(350);
		await assertGuideCollapsesWithoutMapShift();
		const mobileGuide = await page.locator(".cnd-tutorial-guide-host").boundingBox();
		const mobileFocus = await page.locator(".cnd-focus-dock").boundingBox();
		assert.ok(mobileGuide.y + mobileGuide.height < mobileFocus.y, "Floating lesson must not cover the focus cards");
		assert.ok(mobileGuide.x + mobileGuide.width <= 342, "Leave the camera controls accessible on mobile");
		assert.ok((await page.locator(".cnd-topbar").boundingBox()).height <= 84);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
		// On short phones the body scrolls, while the collapse control remains accessible.
		await page.getByRole("button", { name: "Hint", exact: true }).click();
		await page.getByRole("button", { name: "Hint", exact: true }).click();
		await page.screenshot({ path: "/tmp/cnd-tutorial-floating-mobile.png" });
		await page.setViewportSize({ width: 1400, height: 900 });
		await page.waitForTimeout(350);

		const guideIconCheck = await page.evaluate(() => {
			const guide = document.querySelector(".bgs-tutorial-guide");
			const text = guide?.textContent ?? "";
			const diffIcons = guide?.querySelectorAll('[data-game-icon="difficulty"]').length ?? 0;
			return { text, diffIcons };
		});
		assert.ok(
			guideIconCheck.diffIcons >= 2,
			`Expected inline difficulty GameIcons rendered inside tutorial step 1, got ${guideIconCheck.diffIcons}`
		);
		assert.ok(
			!guideIconCheck.text.includes("{icon:"),
			`Found unhydrated {icon:...} token in tutorial text: "${guideIconCheck.text}"`
		);
		assert.ok(!guideIconCheck.text.includes("—"), `Unexpected em dash in tutorial text: "${guideIconCheck.text}"`);
		await page.click('.bgs-tutorial-guide button[aria-label="Continue"]');
		await page.waitForTimeout(120);
		await page.click('[data-focus-card="culture"]');
		await page.waitForSelector('[data-action-tray="culture"]', { timeout: 3000 });
		await click3dTutorialTarget();
		await page.click("[data-confirm-action]");
		await page.waitForTimeout(180);
		await page.click('.bgs-tutorial-guide button[aria-label="Continue"]');
		await page.waitForTimeout(120);
		await page.click('[data-focus-card="science"]');
		await page.waitForSelector('[data-action-tray="science"]', { timeout: 3000 });
		await page.click("[data-confirm-action]");
		await page.waitForSelector('[data-prompt-modal="techUpgrade"]', { timeout: 3000 });
		await page.locator('[data-prompt-modal="techUpgrade"] .cnd-upgrade-opt').first().click();
		await assertChapterCompleted("focus-row-and-slots");

		// Chapter 2: cities-and-wonders (end-to-end)
		await launchChapter(allChapters[1], { use2dTargets: true });
		await page.click('.bgs-tutorial-guide button[aria-label="Continue"]');
		await page.waitForTimeout(120);
		await page.click('[data-focus-card="industry"]');
		await page.waitForSelector('[data-action-tray="industry"]', { timeout: 3000 });
		await page.locator(".cnd-hex-cell.interactive").first().click({ force: true });
		await page.click("[data-confirm-action]");
		await page.waitForTimeout(180);
		await page.click('.bgs-tutorial-guide button[aria-label="Continue"]');
		await page.waitForTimeout(120);
		await page.click('[data-focus-card="industry"]');
		await page.waitForSelector('[data-action-tray="industry"]', { timeout: 3000 });
		await page.locator('[data-action-tray="industry"] button', { hasText: "Build Wonder" }).click();
		await page.locator('[data-action-tray="industry"] [data-wonder-choice="cultural"].affordable').click();
		const tutorialPayment = page.locator("[data-wonder-payment]");
		assert.equal(await tutorialPayment.getByRole("img", { name: /Spend \d+ Industry Trade Tokens/ }).count(), 1);
		assert.ok((await page.locator("[data-wonder-effect]").innerText()).length > 0);
		assert.ok(
			Number(await tutorialPayment.getAttribute("data-production")) >=
				Number(await tutorialPayment.getAttribute("data-cost"))
		);
		assert.match(await tutorialPayment.locator("[data-payment-total]").getAttribute("title"), /Printed cost.*discount/);
		await page.click("[data-confirm-action]");
		await assertChapterCompleted("cities-and-wonders");

		// Chapter 3: caravans-and-diplomacy (end-to-end)
		await launchChapter(allChapters[2], { use2dTargets: true });
		await page.click('.bgs-tutorial-guide button[aria-label="Continue"]');
		await page.waitForTimeout(120);
		await page.click('[data-focus-card="economy"]');
		await page.waitForSelector('[data-action-tray="economy"]', { timeout: 3000 });
		await page.locator(".cnd-hex-cell.interactive", { hasText: "TRADE" }).first().click({ force: true });
		await page.click("[data-confirm-action]");
		await page.waitForTimeout(180);
		await page.click('.bgs-tutorial-guide button[aria-label="Continue"]');
		await page.waitForTimeout(120);
		await page.click('[data-focus-card="culture"]');
		await page.waitForSelector('[data-action-tray="culture"]', { timeout: 3000 });
		await page.click('[data-action-tray="culture"] button[aria-label="Spend more trade tokens"]');
		await page.click("[data-confirm-action]");
		await assertChapterCompleted("caravans-and-diplomacy");

		// Chapter 4: armies-forts-and-combat (end-to-end)
		await launchChapter(allChapters[3], { use2dTargets: true });
		await page.click('.bgs-tutorial-guide button[aria-label="Continue"]');
		await page.waitForTimeout(120);
		await page.click('[data-focus-card="military"]');
		await page.waitForSelector('[data-action-tray="military"]', { timeout: 3000 });
		await page.locator(".cnd-hex-cell.interactive", { hasText: "ATTACK" }).first().click({ force: true });
		await page.click("[data-confirm-action]");
		await page.waitForSelector('[data-prompt-modal="combat"]', { timeout: 3000 });
		await page.locator('[data-prompt-modal="combat"] button', { hasText: "+1 Combat" }).click();
		await page.waitForTimeout(150);
		if ((await page.locator('[data-prompt-modal="combat"]').count()) > 0) {
			await page.locator('[data-prompt-modal="combat"] button', { hasText: "+1 Combat" }).click();
		}
		await assertChapterCompleted("armies-forts-and-combat");

		// Chapter 5: exploration-and-districts (end-to-end)
		await launchChapter(allChapters[4], { use2dTargets: true });
		await page.click('.bgs-tutorial-guide button[aria-label="Continue"]');
		await page.waitForTimeout(120);
		await page.click('[data-focus-card="economy"]');
		await page.waitForSelector('[data-action-tray="economy"]', { timeout: 3000 });
		await page.locator(".cnd-hex-cell.interactive", { hasText: "EXPLORE" }).first().click({ force: true });
		await page.click("[data-confirm-action]");
		await page.waitForSelector('[data-prompt-modal="exploreTile"]', { timeout: 3000 });
		await page.locator('[data-explore-action="place"]').click();
		await page.waitForSelector('[data-prompt-modal="governmentAdoption"]', { timeout: 3000 });
		await page.locator('[data-prompt-modal="governmentAdoption"] .cnd-gov-card').first().click();
		await page.waitForTimeout(180);
		await page.click('[data-focus-card="growth"]');
		await page.waitForSelector('[data-action-tray="growth"]', { timeout: 3000 });
		await page.locator(".cnd-hex-cell.interactive").first().click({ force: true });
		await page.click("[data-confirm-action]");
		await page.waitForSelector('[data-prompt-modal="districtActivation"]', { timeout: 3000 });
		assert.notEqual(await page.locator(".bgs-tutorial-heading strong").innerText(), "Chapter complete");
		await page.locator('[data-prompt-modal="districtActivation"] button', { hasText: "Activate Campus" }).click();
		await assertChapterCompleted("exploration-and-districts");

		// Chapter 6: victory-and-event-dial (end-to-end)
		await launchChapter(allChapters[5]);
		await page.click('.bgs-tutorial-guide button[aria-label="Continue"]');
		await page.waitForTimeout(120);
		await page.click('.bgs-tutorial-guide button[aria-label="Continue"]');
		await page.waitForTimeout(120);
		await page.click('[data-focus-card="science"]');
		await page.waitForSelector('[data-action-tray="science"]', { timeout: 3000 });
		await page.click("[data-confirm-action]");
		await page.waitForSelector('[data-prompt-modal="techUpgrade"]', { timeout: 3000 });
		await page.locator('[data-prompt-modal="techUpgrade"] .cnd-upgrade-opt').first().click();
		await assertChapterCompleted("victory-and-event-dial");

		assert.deepEqual(pageErrors, [], `Unexpected pageerror(s): ${pageErrors.join("; ")}`);
		assert.deepEqual(consoleErrors, [], `Unexpected console.error(s): ${consoleErrors.join("; ")}`);

		console.log(
			`✔ Viewer smoke test passed (window.newDawn + Difficulty icon + Build City blockers + 3D/2D + Mobile + all 6 BGS tutorials played end-to-end through onProgress; ${submittedMoves.length} moves verified)!`
		);
		console.log("  Diagnostics (core):", JSON.stringify(diag.core));
		console.log("  Diagnostics (replay):", JSON.stringify(diag.replay));
		console.log("  Screenshots saved:");
		console.log("   - /tmp/civ-new-dawn-atlas-dark.png");
		console.log("   - /tmp/civ-new-dawn-atlas-light.png");
		console.log("   - /tmp/civ-new-dawn-hover.png");
		console.log("   - /tmp/civ-new-dawn-hex-resource.png");
		console.log("   - /tmp/civ-new-dawn-hex-citystate.png");
		console.log("   - /tmp/civ-new-dawn-hex-actions.png");
		console.log("   - /tmp/civ-new-dawn-mobile-atlas.png");
	} finally {
		await browser.close();
		server.close();
	}
}

run().catch((err) => {
	console.error("Viewer smoke test failed:", err);
	process.exit(1);
});
