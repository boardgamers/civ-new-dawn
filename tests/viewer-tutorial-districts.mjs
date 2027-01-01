// Run against an existing Vite server: node tests/viewer-tutorial-districts.mjs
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
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
const chapter = "exploration-and-districts";
const heading = page.locator(".bgs-tutorial-heading strong");
const districtPrompt = page.locator('[data-prompt-modal="districtActivation"]');
async function mountChapter() {
	await page.evaluate(async (chapter) => {
		window.newDawn.destroy();
		window.tutorialProgress = [];
		await window.newDawn.launchTutorial("#app", {
			chapter,
			onProgress: (progress) => window.tutorialProgress.push(progress),
		});
	}, chapter);
	await page.waitForSelector(".bgs-tutorial-guide");
}
try {
	await page.route(`${origin}/tutorial-district-regression`, (route) =>
		route.fulfill({
			contentType: "text/html",
			body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="app" style="height:100vh"></div><script type="module" src="/src/viewer.ts"></script>',
		})
	);
	await page.goto(`${origin}/tutorial-district-regression`, { waitUntil: "networkidle" });
	await mountChapter();
	await page.locator('[data-map-view="2d"]').click();
	await page.locator('.bgs-tutorial-guide button[aria-label="Continue"]').click();
	await page.locator('[data-focus-card="economy"]').click();
	await page.locator(".cnd-hex-cell.interactive", { hasText: "EXPLORE" }).first().click({ force: true });
	await page.locator("[data-confirm-action]").click();
	await page.locator('[data-explore-action="place"]').click();
	await page.locator('[data-prompt-modal="governmentAdoption"] .cnd-gov-card').first().click();
	await page.locator('[data-focus-card="growth"]').click();
	await page.locator(".cnd-hex-cell.interactive").first().click({ force: true });
	await page.locator("[data-confirm-action]").click();
	await districtPrompt.waitFor();
	assert.notEqual(
		await heading.innerText(),
		"Chapter complete",
		"Building a District must not finish the chapter with its activation still pending"
	);
	assert.equal(await page.evaluate(() => window.tutorialProgress.at(-1).completed), false);

	// A reload while the activation is pending must restore a playable lesson, not freeze it.
	await mountChapter();
	await districtPrompt.waitFor();
	assert.notEqual(await heading.innerText(), "Chapter complete");
	const techLabel = await page.locator("[data-tech-pill]").getAttribute("aria-label");
	const beforeTech = Number(techLabel.match(/Tech Dial (\d+)\/24/)[1]);
	await districtPrompt.getByRole("button", { name: "Activate Campus", exact: true }).click();
	await districtPrompt.waitFor({ state: "detached" });
	await page.waitForFunction(
		() => document.querySelector(".bgs-tutorial-heading strong")?.textContent === "Chapter complete"
	);
	const afterLabel = await page.locator("[data-tech-pill]").getAttribute("aria-label");
	const afterTech = Number(afterLabel.match(/Tech Dial (\d+)\/24/)[1]);
	assert.ok(afterTech > beforeTech, "Activate Campus must advance Tech before completion");
	assert.equal(await page.evaluate(() => window.tutorialProgress.at(-1).completed), true);

	await mountChapter();
	await page.waitForFunction(
		() => document.querySelector(".bgs-tutorial-heading strong")?.textContent === "Chapter complete"
	);
	assert.equal(await districtPrompt.count(), 0, "Completed saves must not restore a stranded activation");
	assert.deepEqual(errors, []);
	console.log(
		"Chapter 5 remains playable through Campus activation, advances Tech, completes without a pending prompt, and restores both pending and completed saves correctly."
	);
} finally {
	await browser.close();
}
