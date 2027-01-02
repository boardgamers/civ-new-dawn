// Run against Vite: node tests/viewer-focus-row-motion.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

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
	args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-features=LocalNetworkAccessChecks"],
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));

async function launchChapter(reduced = false) {
	await page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
	await page.evaluate(async () => {
		window.newDawn.destroy();
		localStorage.removeItem("bgs:tutorial:new-dawn:focus-row-and-slots");
		await window.newDawn.launchTutorial("#app", { chapter: "focus-row-and-slots", onProgress() {} });
	});
	await page.waitForSelector('[data-focus-card="culture"]');
	await page.locator('[data-map-view="2d"]').click();
	await page.locator('.bgs-tutorial-guide button[aria-label="Continue"]').click();
	await page.locator('[data-focus-card="culture"]').click();
	await page.locator(".cnd-hex-cell.interactive").first().click({ force: true });
}

async function observeSlide(action) {
	return page.evaluate(async (action) => {
		const cards = [...document.querySelectorAll("[data-focus-card]")];
		const read = () =>
			[...document.querySelectorAll("[data-focus-slot]")].map((node) => ({
				focus: node.dataset.focusSlot,
				x: node.getBoundingClientRect().x,
				localX: node.getBoundingClientRect().x - node.parentElement.getBoundingClientRect().x,
				z: getComputedStyle(node).zIndex,
				moving: node.style.transform !== "",
				scroll: document.querySelector(".cnd-focus-scroll").scrollLeft,
			}));
		const before = read();
		if (action === "confirm") {
			document.querySelector("[data-confirm-action]").click();
		} else if (action === "restart") {
			document.querySelector('.bgs-tutorial-guide button[aria-label="Back to start"]').click();
		}
		const frames = [];
		await new Promise((resolve) => {
			const started = performance.now();
			function sample() {
				frames.push(read());
				if (
					performance.now() - started < 1000 ||
					(frames.at(-1).some((c) => c.moving) && performance.now() - started < 2500)
				) {
					requestAnimationFrame(sample);
				} else {
					resolve();
				}
			}
			requestAnimationFrame(sample);
		});
		return {
			before,
			frames,
			after: read(),
			scrollLeft: document.querySelector(".cnd-focus-scroll").scrollLeft,
			sameNodes: cards.every(
				(card) => document.querySelector(`[data-focus-card="${card.dataset.focusCard}"]`) === card
			),
		};
	}, action);
}

try {
	await page.route(`${origin}/focus-row-motion-regression`, (route) =>
		route.fulfill({
			contentType: "text/html",
			body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="app" style="height:100vh"></div><script type="module" src="/src/viewer.ts"></script>',
		})
	);
	await page.goto(`${origin}/focus-row-motion-regression`, { waitUntil: "networkidle" });
	for (const width of [1600, 820, 390]) {
		await page.setViewportSize({ width, height: 1000 });
		await launchChapter();
		const slide = await observeSlide("confirm");
		assert.equal(slide.sameNodes, true, "Real cards move; they are not replaced with clones");
		assert.deepEqual(
			slide.after.map((c) => c.focus),
			["culture", "economy", "growth", "industry", "military", "science"]
		);
		assert.ok(
			slide.frames.some((frame) => frame.some((c) => c.moving)),
			`Slide runs at ${width}px`
		);
		const start = slide.before.find((c) => c.focus === "culture").localX;
		const end = slide.after[0].localX;
		assert.ok(
			slide.frames.some((frame) => {
				const card = frame.find((c) => c.focus === "culture");
				return (
					card.moving &&
					card.localX > Math.min(start, end) + 2 &&
					card.localX < Math.max(start, end) - 2 &&
					Number(card.z) >= 2
				);
			}),
			`Played card visibly travels above its neighbours at ${width}px: ${JSON.stringify({ start, end, frames: slide.frames.map((f) => f.find((c) => c.focus === "culture")) })}`
		);
		if (width === 1600) {
			const oldEconomy = slide.before.find((c) => c.focus === "economy").x;
			const newEconomy = slide.after.find((c) => c.focus === "economy").x;
			assert.ok(
				slide.frames.some((f) => f.some((c) => c.focus === "economy" && c.x > oldEconomy + 2 && c.x < newEconomy - 2)),
				"Earlier cards shift right continuously"
			);
		}
		assert.ok(
			slide.after.every((c) => !c.moving),
			`Animation settles: ${JSON.stringify(slide.after)}`
		);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
		// Play the far-right card too: mobile snap must not teleport it to slot 1.
		for (let i = 0; i < 3 && !(await page.locator('[data-focus-card="science"]').isEnabled()); i++) {
			await page.locator('.bgs-tutorial-guide button[aria-label="Continue"]').click();
		}
		await page.locator('[data-focus-card="science"]').click();
		const science = await observeSlide("confirm");
		assert.equal(science.after[0].focus, "science");
		const scienceStart = science.before.find((c) => c.focus === "science");
		assert.ok(
			science.frames.some((f) =>
				f.some(
					(c) =>
						c.focus === "science" && c.moving && c.localX > 2 && c.localX < scienceStart.localX - 2 && Number(c.z) === 2
				)
			),
			"Far-right Science visibly returns above the row"
		);
		assert.ok(science.after.every((c) => !c.moving));
		if (width < 1000) {
			assert.ok(scienceStart.scroll > 100, "Science starts in a scrolled row");
			assert.ok(
				science.frames.some((f) => f[0].scroll > 2 && f[0].scroll < scienceStart.scroll - 2),
				"Viewport follows smoothly, without a scroll-snap jump"
			);
			assert.ok(science.scrollLeft <= 16, "Slot 1 is visible after the reset (allowing the tutorial's scroll padding)");
			assert.ok(science.after[0].x >= 0 && science.after[0].x < width - 200);
		}
		const reset = await observeSlide("restart");
		assert.ok(
			reset.frames.every((f) => f.every((c) => !c.moving)),
			"Tutorial restart is navigation, not a played card"
		);
	}
	await page.setViewportSize({ width: 1600, height: 1000 });
	await launchChapter(true);
	const reduced = await observeSlide("confirm");
	assert.equal(reduced.after[0].focus, "culture");
	assert.ok(
		reduced.frames.every((f) => f.every((c) => !c.moving)),
		"Reduced motion preserves the correct order without travel"
	);
	await page.evaluate(() => window.newDawn.destroy());
	assert.deepEqual(errors, []);
	console.log(
		"Focus Row slide verified in the real tutorial at 1600/820/390px: card identity, intermediate travel, foreground stacking, right shifts, final order, restart and reduced motion."
	);
} finally {
	await browser.close();
}
