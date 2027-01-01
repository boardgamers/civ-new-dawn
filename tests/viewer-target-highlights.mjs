// Run against an existing Vite server: node tests/viewer-target-highlights.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { initGame } from "../packages/engine/dist/index.js";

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
	// The synthetic test document must be able to open Vite's loopback HMR socket.
	args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-features=LocalNetworkAccessChecks"],
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => {
	if (message.type() === "error") {
		errors.push(message.text());
	}
});
try {
	await page.route(`${origin}/target-highlight-regression`, (route) =>
		route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" })
	);
	await page.goto(`${origin}/target-highlight-regression`);
	const results = await page.evaluate(
		async (state) => {
			const T = await import("/node_modules/three/build/three.module.js");
			const { buildBoard3D, buildOverlays3D, ResourceTracker } = await import("/src/lib/map3d-scene.ts");
			const { animateTargetHighlights } = await import("/src/lib/map3d-target-highlight.ts");
			const renderer = new T.WebGLRenderer({ antialias: true });
			renderer.setSize(384, 320);
			renderer.setClearColor(0x143438);
			renderer.toneMapping = T.ACESFilmicToneMapping;
			const target = new T.WebGLRenderTarget(384, 320);
			renderer.setRenderTarget(target);
			const camera = new T.PerspectiveCamera(36, 384 / 320, 0.1, 100);
			camera.position.set(1.7, 3.2, 4.5);
			camera.lookAt(0, 0.45, 0);
			const render = (scene) => {
				renderer.render(scene, camera);
				const pixels = new Uint8Array(384 * 320 * 4);
				renderer.readRenderTargetPixels(target, 0, 0, 384, 320, pixels);
				return pixels;
			};
			const differences = (a, b, threshold = 12) => {
				let count = 0;
				for (let i = 0; i < a.length; i += 4) {
					if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > threshold) {
						count++;
					}
				}
				return count;
			};
			state.units = [];
			state.barbarians = [];
			state.players[0].leader = "cleopatra";

			const results = [];
			try {
				for (const dark of [true, false]) {
					for (const terrain of ["hills", "desert", "forest", "mountain"]) {
						state.map = {
							"0,0": {
								key: "0,0",
								coord: { q: 0, r: 0 },
								terrain,
								tileId: "highlight-test",
								control: { owner: 0, reinforced: false },
							},
						};
						const tracker = new ResourceTracker();
						try {
							const scene = new T.Scene();
							scene.add(new T.HemisphereLight(0xfff6df, 0x354c4e, 2));
							const sun = new T.DirectionalLight(0xffebcc, 3);
							sun.position.set(-3, 6, 5);
							scene.add(sun);
							scene.add(buildBoard3D(state, null, dark, null, tracker).group);
							const plain = render(scene);
							const overlays = buildOverlays3D(
								state,
								new Map([["0,0", { kind: "trade" }]]),
								[],
								[],
								new Set(),
								"#d9b928",
								null,
								null,
								dark,
								tracker
							);
							scene.add(overlays.group);
							animateTargetHighlights(overlays.targetMaterials, 785, false);
							const first = render(scene);
							animateTargetHighlights(overlays.targetMaterials, 2356, false);
							const moved = render(scene);
							animateTargetHighlights(overlays.targetMaterials, 0, true);
							const reduced = render(scene);
							animateTargetHighlights(overlays.targetMaterials, 1300, true);
							const reducedLater = render(scene);
							results.push({
								terrain,
								dark,
								visiblePixels: differences(plain, first),
								animatedPixels: differences(first, moved, 2),
								reducedMotionChanges: differences(reduced, reducedLater),
							});
						} finally {
							tracker.disposeAll();
						}
					}
				}
			} finally {
				target.dispose();
				renderer.dispose();
			}
			return results;
		},
		initGame(2, {}, "highlight-regression")
	);
	for (const result of results) {
		assert.ok(result.visiblePixels > 500, `${JSON.stringify(result)}: outline must remain visible over terrain`);
		assert.ok(result.animatedPixels > 100, `${JSON.stringify(result)}: the soft halo should visibly breathe`);
		assert.equal(result.reducedMotionChanges, 0, `${JSON.stringify(result)}: reduced-motion frames must be identical`);
	}
	// Exercise App -> FocusRow wiring, not just the pure range formatter.
	const state = initGame(2, {}, "live-movement-range");
	state.pending = null;
	const player = state.players[0];
	player.leader = "cleopatra";
	player.government = null;
	player.wonders = [];
	player.diplomacy = [];
	const slot = player.focusRow.find((card) => card.focusType === "economy");
	player.focusRow.splice(player.focusRow.indexOf(slot), 1);
	player.focusRow.splice(4, 0, slot);
	slot.cardId = "economy_1";
	slot.tier = 1;
	slot.tradeTokens = 3;
	await page.evaluate(async (state) => {
		await import("/src/viewer.ts");
		document.body.innerHTML = '<div id="app" style="height:100vh"></div>';
		window.__rangeEmitter = window.newDawn.launch("#app");
		window.__rangeEmitter.emit("preferences", { mapView: "2d" });
		window.__rangeEmitter.emit("player", { index: 0 });
		window.__rangeEmitter.emit("state", state);
	}, state);
	const checkRange = async (range, terrain) => {
		await page.waitForFunction(
			({ range, terrain }) => {
				const text = document.querySelector('[data-focus-card="economy"] .cnd-card-desc')?.textContent;
				return text?.includes(`up to ${range}`) && text.includes(`≤ ${terrain}`);
			},
			{ range, terrain }
		);
	};
	await checkRange(5, 4);
	await page.locator('[data-focus-card="economy"]').click();
	await page.getByRole("button", { name: "Spend more trade tokens" }).click();
	await checkRange(6, 5);
	await page.getByRole("button", { name: "Spend fewer trade tokens" }).click();
	await checkRange(5, 4);
	await page.getByRole("button", { name: "Cancel", exact: true }).click();
	player.wonders = ["great_lighthouse"];
	await page.evaluate((state) => window.__rangeEmitter.emit("state", state), state);
	await checkRange(6, 4);
	assert.deepEqual(errors, [], "No browser or shader compilation errors");
	console.log(
		"✔ Restrained target halos render across terrains/themes; reduced-motion pixels are stable; live movement text follows bonuses and token spending."
	);
} finally {
	await browser.close();
}
