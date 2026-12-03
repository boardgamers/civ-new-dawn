import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { initGame, LEADER_BY_ID, wrapper } from "../packages/engine/dist/index.js";

const assetBase = process.env.CND_VIEWER_ASSET_BASE ?? "";
const scriptUrl = `${assetBase}/new-dawn-viewer.iife.js`;
const styleUrl = `${assetBase}/new-dawn-viewer.css`;
const names = ["AtlasFox", "RiverLark", "MoonlitCartographerWithAVeryLongUsername", "SageOwl", "You"];
let state = initGame(5, {}, "player-identities");
for (const [seat, name] of names.entries()) {
	state = wrapper.setPlayerMetaData(state, seat, { name });
}
const svg =
	'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" rx="8" fill="#518f83"/><path d="M7 23V10l5 4 4-7 4 7 5-4v13z" fill="#f2d794"/></svg>';
const server = http.createServer((req, res) => {
	const url = new URL(req.url, "http://localhost");
	if (url.pathname.endsWith(".svg")) {
		res.writeHead(200, { "content-type": "image/svg+xml" });
		res.end(svg);
		return;
	}
	if (url.pathname.endsWith(".css") || url.pathname.endsWith(".js")) {
		res.writeHead(200, {
			"content-type": url.pathname.endsWith(".css") ? "text/css; charset=utf-8" : "text/javascript; charset=utf-8",
		});
		res.end(fs.readFileSync(new URL(`../packages/viewer/dist${url.pathname}`, import.meta.url)));
		return;
	}
	res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
	if (url.pathname === "/host") {
		const framePath = url.searchParams.has("tutorial")
			? "/game/new-dawn/1/tutorial/focus-row-and-slots"
			: "/game/new-dawn/1/iframe";
		res.end(
			`<!doctype html><style>body{margin:0}iframe{width:100vw;height:100vh;border:0}</style><script>addEventListener('message',e=>{if(e.origin===location.origin && e.data?.type==='tutorial:ready')e.source.postMessage({type:'theme',dark:false},e.origin)})</script><iframe src="${framePath}"></iframe>`
		);
		return;
	}
	const tutorial = url.pathname.includes("/tutorial/");
	res.end(
		`<!doctype html><link rel="stylesheet" href="${styleUrl}"><div id="app"></div><script src="${scriptUrl}"></script>${tutorial ? `<script>window.newDawn.launchTutorial('#app',{chapter:'focus-row-and-slots',onProgress:()=>{}}).then(()=>parent.postMessage({type:'tutorial:ready'},location.origin))</script>` : ""}`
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
	.map((entry) => path.join(cache, entry, "chrome-linux64/chrome"))
	.find((file) => fs.existsSync(file));
const browser = await chromium.launch({
	executablePath,
	headless: true,
	args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const preferences = {
	bgs: {
		players: [
			{
				pro: true,
				badges: [
					{ id: "pro", label: "BGS Pro", url: `${base}/pro.svg` },
					{
						id: "champion",
						label: "New Dawn champion",
						description: "Host-selected achievement",
						url: `${base}/rank.svg`,
						boardgameIconUrl: `${base}/game.svg`,
					},
				],
			},
			{ pro: true, badges: [] },
			{ pro: true },
			{ pro: false },
			{ pro: false },
		],
		supporterBadge: { url: `${base}/supporter.svg`, label: "BGS supporter" },
		playerColors: ["#267caa", "#e2af3c", "#925f9b", "#47866a", "#b44b40"],
	},
};
async function mountGame(frame) {
	await frame.evaluate(
		({ state, preferences, base }) => {
			const emitter = window.newDawn.launch("#app");
			window.__emitter = emitter;
			window.__profiles = [];
			window.__hover = [];
			emitter.on("player:clicked", (payload) => window.__profiles.push(payload));
			emitter.on("player:hovered", (payload) => window.__hover.push(payload));
			// Real wrappers deliver appearance/avatars independently of engine state.
			emitter.emit("preferences", preferences);
			emitter.emit(
				"avatars",
				state.players.map((p) => `${base}/avatar-${p.seat}.svg`)
			);
			emitter.emit("player", { index: 0 });
			emitter.emit("state", state);
			addEventListener("message", (event) => {
				if (event.source === parent && event.origin === location.origin && event.data?.type === "theme") {
					emitter.emit("theme", { dark: event.data.dark });
				}
			});
		},
		{ state: wrapper.stripSecret(state, 0), preferences, base }
	);
	await frame.waitForSelector("[data-roster-player]");
}
try {
	const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
	const errors = [];
	page.on("pageerror", (error) => errors.push(error.message));
	await page.goto(base);
	await mountGame(page);
	await page.evaluate(() => document.fonts.ready);
	for (const p of state.players) {
		const row = page.locator(`[data-roster-player="${p.seat}"]`);
		assert.equal(await row.locator(".cnd-roster-civ").textContent(), LEADER_BY_ID[p.leader].civilization);
		assert.equal(await row.locator(".cnd-player-username").textContent(), names[p.seat]);
		assert.equal(await row.locator("[data-player-avatar]").count(), 1);
		assert.equal(await row.locator(".cnd-you-tag").count(), p.seat === 0 ? 1 : 0);
	}
	assert.equal(await page.locator('[data-roster-player="0"] [data-player-badge]').count(), 2);
	assert.equal(await page.locator('[data-roster-player="0"] .cnd-badge-marker').count(), 1);
	assert.equal(await page.locator('[data-roster-player="1"] [data-player-badge]').count(), 0);
	assert.equal(await page.locator('[data-roster-player="2"] [data-player-badge="supporter"]').count(), 1);
	for (const space of Object.values(state.map).filter((space) => space.city?.isCapital)) {
		assert.equal(
			await page.locator(`[data-map-flag-hex="${space.key}"] .cnd-flag-name`).textContent(),
			LEADER_BY_ID[state.players[space.city.owner].leader].civilization
		);
	}
	await page.locator('[data-roster-player="1"] .cnd-roster-civ').hover();
	assert.deepEqual(await page.evaluate(() => window.__hover), []);
	await page.locator('[data-roster-player="1"] .cnd-player-username').hover();
	const hover = await page.evaluate(() => window.__hover.at(-1));
	assert.equal(hover.index, 1);
	assert.ok(hover.anchor.width > 0 && hover.anchor.height > 0);
	await page.locator(".cnd-brand-title").hover();
	assert.equal(await page.evaluate(() => window.__hover.at(-1)), null);
	await page.locator('[data-roster-player="1"]').click();
	const details = page.locator('[data-player-detail="1"]');
	assert.equal(await details.locator("h3").textContent(), LEADER_BY_ID[state.players[1].leader].civilization);
	assert.ok((await details.textContent()).includes(LEADER_BY_ID[state.players[1].leader].name));
	await details.getByRole("button", { name: `Open ${names[1]}'s BGS profile` }).click();
	assert.deepEqual(await page.evaluate(() => window.__profiles), [{ index: 1 }]);
	await details.getByRole("button", { name: "Close player card" }).click();
	await page.locator('[data-drawer-btn="players"]').click();
	assert.equal(
		await page.locator('[data-player-card="0"] .cnd-p-names > strong').textContent(),
		LEADER_BY_ID[state.players[0].leader].civilization
	);
	assert.equal(await page.locator('[data-player-card="0"] [data-player-avatar]').count(), 1);
	await page.getByRole("button", { name: "Close drawer", exact: true }).click();
	await page.getByRole("button", { name: "Fit map to view", exact: true }).click();
	await page.waitForFunction(() =>
		[...document.querySelectorAll("[data-player-avatar], [data-player-badge] img")].every(
			(image) => image.complete && image.naturalWidth > 0
		)
	);
	await page.waitForTimeout(500); // Let the fit-camera animation settle for the visual capture.
	await page.screenshot({ path: "/tmp/cnd-player-identities.png" });
	await page.evaluate(
		({ base }) => {
			window.__emitter.emit("avatars", [`${base}/replacement.svg`, "", "", "", ""]);
			window.__emitter.emit("preferences", {});
			window.__emitter.emit("player", {});
		},
		{ base }
	);
	assert.equal(await page.locator("[data-player-badge]").count(), 0);
	assert.equal(await page.locator("[data-player-avatar]").count(), 1);
	assert.equal(await page.locator(".cnd-you-tag").count(), 0);
	assert.ok((await page.locator("[data-player-avatar]").getAttribute("src")).endsWith("replacement.svg"));
	await page.setViewportSize({ width: 390, height: 710 });
	await page.locator("[data-roster-mobile-toggle]").click();
	assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
	const nameBox = await page
		.locator('[data-roster-player="2"] .cnd-player-username')
		.evaluate((el) => ({ width: el.clientWidth, full: el.scrollWidth, ellipsis: getComputedStyle(el).textOverflow }));
	assert.ok(nameBox.width > 0 && nameBox.full > nameBox.width);
	assert.equal(nameBox.ellipsis, "ellipsis");
	assert.equal(await page.locator("[data-theme-toggle]").count(), 1);
	await page.setViewportSize({ width: 1400, height: 900 });
	await page.evaluate(async () => {
		window.newDawn.destroy();
		await window.newDawn.launchTutorial("#app", { chapter: "focus-row-and-slots", onProgress: () => {} });
	});
	assert.equal(await page.locator('[data-roster-player="0"] .cnd-roster-civ').textContent(), "America");
	assert.equal(
		await page.locator("[data-player-identity]").count(),
		0,
		"Tutorial placeholders must not masquerade as BGS accounts"
	);
	assert.equal(await page.locator("[data-theme-toggle]").count(), 1);
	await page.goto(`${base}/host`);
	let frame = page.frames().find((frame) => frame.url().endsWith("/iframe"));
	await mountGame(frame);
	assert.equal(await frame.locator("[data-theme-toggle]").count(), 0);
	for (const dark of [false, true]) {
		await page.evaluate(
			(dark) => document.querySelector("iframe").contentWindow.postMessage({ type: "theme", dark }, location.origin),
			dark
		);
		await frame.waitForSelector(`.cnd-root[data-theme="${dark ? "dark" : "light"}"]`);
	}
	await page.goto(`${base}/host?tutorial`);
	frame = page.frames().find((frame) => frame.url().includes("/tutorial/"));
	await frame.waitForSelector('.cnd-root[data-theme="light"]');
	assert.equal(await frame.locator("[data-theme-toggle]").count(), 0);
	const heading = await frame.locator(".bgs-tutorial-heading strong").textContent();
	await page.evaluate(() =>
		document.querySelector("iframe").contentWindow.postMessage({ type: "theme", dark: true }, location.origin)
	);
	await frame.waitForSelector('.cnd-root[data-theme="dark"]');
	assert.equal(await frame.locator(".bgs-tutorial-heading strong").textContent(), heading);
	assert.deepEqual(errors, []);
	console.log(
		"✔ Civ names, usernames, avatars, selected/legacy badges, profiles, mobile truncation, tutorial placeholders and hosted game/tutorial themes verified."
	);
} finally {
	await browser.close();
	await new Promise((resolve) => server.close(resolve));
}
