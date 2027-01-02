// Run with Node 24 against Vite: node tests/viewer-focus-row-lifecycle.mjs
// Deliberately observe keyed wrapper geometry/styles, not WAAPI or screenshots.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import {
	applyMove,
	captureScenarioReplayBase,
	getStandardFocusCard,
	initGame,
	wrapper,
} from "../packages/engine/dist/index.js";

const origin = process.env.VIEWER_URL ?? "http://localhost:5188";
const duration = 650;
const order = (state, seat = 0) => state.players[seat].focusRow.map((slot) => slot.focusType);

function fixture(reward = false) {
	const state = initGame(3, {}, "focus-row-lifecycle");
	state.players[0].leader = "victoria";
	state.players[0].focusRow = (
		reward
			? ["growth", "industry", "culture", "military", "economy", "science"]
			: ["economy", "growth", "industry", "culture", "military", "science"]
	).map((focusType) => {
		const tier = reward && focusType === "economy" ? 4 : 1;
		return { focusType, tier, cardId: getStandardFocusCard(focusType, tier).id, tradeTokens: 0 };
	});
	// Scenario setup only; every subsequent move/history entry comes from the engine.
	captureScenarioReplayBase(state);
	return state;
}

const base = fixture();
const culture = applyMove(base, { type: "playCulture", targets: [] }, 0);
const opponent = applyMove(culture, { type: "playGrowth" }, 1);
const science = applyMove(base, { type: "playScience" }, 0);
const upgrade = applyMove(science, { type: "upgradeFocusCard", focusType: "culture" }, 0);
const undone = applyMove(science, { type: "undo" }, 0);
const scienceAgain = applyMove(undone, { type: "playScience" }, 0);
const rewardBase = fixture(true);
const economy = applyMove(rewardBase, { type: "playEconomy", caravanActions: [] }, 0);
const rewardMove = { type: "resolveBonusSlotOne", choice: "tokens", tokenTargets: ["economy", "culture"] };
const rewarded = applyMove(economy, rewardMove, 0);
assert.equal(science.pending?.kind, "techUpgrade");
assert.equal(economy.pending?.kind, "bonusSlotOne");
assert.deepEqual(order(opponent), order(culture));
assert.deepEqual(order(upgrade), order(science));
assert.deepEqual(order(rewarded), order(economy));
assert.deepEqual(order(undone), order(base));

const cache = path.join(os.homedir(), ".cache/ms-playwright");
const executablePath = fs
	.readdirSync(cache)
	.filter((name) => name.startsWith("chromium-"))
	.sort()
	.reverse()
	.flatMap((name) => ["chrome-linux64/chrome", "chrome-linux/chrome"].map((binary) => path.join(cache, name, binary)))
	.find(fs.existsSync);
const browser = await chromium.launch({
	executablePath,
	headless: true,
	args: ["--disable-gpu", "--disable-features=LocalNetworkAccessChecks"],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
const publicState = (state) => wrapper.stripSecret(state, 0);

async function launch(state = base, width = 1600) {
	await page.setViewportSize({ width, height: 1000 });
	await page.emulateMedia({ reducedMotion: "no-preference" });
	return page.evaluate(async (state) => {
		const h = window.focusLifecycle;
		window.newDawn.destroy();
		await h.tick();
		h.moves = [];
		h.readyForMedia = false;
		h.flushSync(() => {
			h.emitter = window.newDawn.launch("#app");
			h.emitter.on("move", (move) => h.moves.push(structuredClone(move)));
			h.emitter.emit("preferences", { mapView: "2d", sound: false });
			h.emitter.emit("player", { index: 0 });
			h.emitter.emit("state", state);
		});
		await h.tick();
		await document.fonts.ready;
		await h.frame();
		await h.frame();
		h.nodes = new Map(
			[...document.querySelectorAll("[data-focus-slot]")].map((node) => [node.dataset.focusSlot, node])
		);
		const scroller = document.querySelector(".cnd-focus-scroll");
		// Exercise snap restoration and viewport following on narrow screens too.
		if (innerWidth < 600) {
			scroller.scrollLeft = scroller.scrollWidth;
			await h.frame();
			await h.frame();
		}
		h.baseline = h.read();
		return h.baseline;
	}, publicState(state));
}

function assertLayout(snapshot, expectedOrder, baseline, label) {
	assert.deepEqual(
		snapshot.cards.map((card) => card.focus),
		expectedOrder,
		`${label}: current keyed order`
	);
	for (const [index, card] of snapshot.cards.entries()) {
		assert.equal(card.transform, "", `${label}: ${card.focus} has no stale inline transform`);
		assert.equal(card.computedTransform, "none", `${label}: ${card.focus} has no rendered transform`);
		assert.equal(card.z, "", `${label}: ${card.focus} releases foreground stacking`);
		assert.equal(card.willChange, "", `${label}: ${card.focus} releases compositing hint`);
		assert.ok(card.sameNode, `${label}: ${card.focus} retains its keyed node`);
		assert.ok(
			Math.abs(card.x - baseline.cards[index].x) < 0.75,
			`${label}: ${card.focus} occupies exact slot ${index + 1}`
		);
		assert.ok(Math.abs(card.width - baseline.cards[index].width) < 0.75, `${label}: slot widths do not drift`);
	}
	assert.equal(snapshot.snap, baseline.snap, `${label}: restores inline scroll snap`);
	assert.equal(snapshot.computedSnap, baseline.computedSnap, `${label}: restores effective scroll snap`);
}

function assertTravel(trace, focus, expectedOrder, label) {
	const { baseline, frames, first, after, startedAt } = trace;
	const oldX = baseline.cards.find((card) => card.focus === focus).x;
	const newX = after.cards.find((card) => card.focus === focus).x;
	const moving = frames.filter((frame) => frame.cards.some((card) => card.transform));
	assert.ok(
		first.cards.some((card) => card.transform),
		`${label}: really starts, even before the first RAF`
	);
	assert.ok(moving.length >= 3, `${label}: samples multiple running frames`);
	assert.ok(
		moving.some((frame) => {
			const card = frame.cards.find((candidate) => candidate.focus === focus);
			return card.x > Math.min(oldX, newX) + 2 && card.x < Math.max(oldX, newX) - 2 && card.z === "2";
		}),
		`${label}: played card genuinely travels in front of its neighbours`
	);
	// The real implementation paints inverted positions before starting its RAF
	// clock. Exclude that render latency, not any time spent actually travelling.
	assert.ok(startedAt !== null, `${label}: leaves the inverted starting position`);
	assert.ok(moving.at(-1).time - startedAt <= duration + 50, `${label}: refresh does not reset the slide deadline`);
	assert.ok(
		moving.some((frame) => frame.time - startedAt > 400),
		`${label}: does not snap prematurely`
	);
	const settled = frames.find((frame) => frame.time > startedAt && frame.cards.every((card) => !card.transform));
	assert.ok(settled, `${label}: bounded completion`);
	const largestFrameGap = Math.max(...frames.slice(1).map((frame, i) => frame.time - frames[i].time));
	assert.ok(
		settled.time - startedAt <= duration + largestFrameGap + 50,
		`${label}: settles on the next scheduled frame`
	);
	assertLayout(after, expectedOrder, baseline, label);
	assert.ok(after.firstCardVisible, `${label}: finishes with the first card visible, allowing scroll padding`);
	if (baseline.scroll > 0) {
		assert.ok(
			moving.every((frame) => frame.snap === "none"),
			`${label}: snap disabled only while sliding`
		);
		assert.ok(
			moving.some((frame) => frame.scroll > 1 && frame.scroll < baseline.scroll - 1),
			`${label}: viewport follows continuously`
		);
	}
}

async function observeUpdate(state, update, action = "state") {
	return page.evaluate(
		async ({ state, update, action }) => {
			const h = window.focusLifecycle;
			const baseline = h.read();
			h.emit("state", state);
			await h.tick();
			const first = h.read();
			const frames = [first];
			let startedAt = null;
			let beforeUpdate;
			let afterUpdate;
			let picker;
			do {
				await h.frame();
				const frame = h.read();
				frames.push(frame);
				if (
					startedAt === null &&
					frame.cards.some((card, i) => card.transform && Math.abs(card.x - first.cards[i].x) > 0.5)
				) {
					startedAt = frame.time;
				}
				if (!beforeUpdate && update && startedAt !== null && frame.time - startedAt >= 150) {
					beforeUpdate = frame;
					if (action === "reward") {
						// DOM clicks intentionally avoid Playwright's stability wait: the target
						// must still be sliding when its existing token-picker handler runs.
						h.click('[data-focus-card="economy"]');
						h.click('[data-focus-card="culture"]');
						picker = {
							selected: [...document.querySelectorAll('[data-focus-card][aria-pressed="true"]')].map(
								(node) => node.dataset.focusCard
							),
							movesBeforeConfirm: h.moves.length,
							confirmEnabled: !document.querySelector("[data-token-confirm]").disabled,
							moving: h.read().cards.some((card) => card.transform),
						};
						h.click("[data-token-confirm]");
					}
					h.emit("state", structuredClone(update));
					await h.tick();
					afterUpdate = h.read();
					frames.push(afterUpdate);
				}
			} while (performance.now() - first.time < 4000 && (startedAt === null || performance.now() - startedAt < 900));
			return { baseline, first, startedAt, frames, beforeUpdate, afterUpdate, after: h.read(), picker, moves: h.moves };
		},
		{ state: publicState(state), update: update ? publicState(update) : null, action }
	);
}

function assertContinuity(trace, label) {
	assert.ok(trace.beforeUpdate, `${label}: reached the midflight update`);
	assert.ok(trace.beforeUpdate.time - trace.startedAt >= 150, `${label}: updates after 150ms of real motion`);
	assert.ok(
		trace.beforeUpdate.cards.some((card) => Math.abs(card.tx) > 2),
		`${label}: update is genuinely midflight`
	);
	for (const before of trace.beforeUpdate.cards) {
		const after = trace.afterUpdate.cards.find((card) => card.focus === before.focus);
		assert.equal(
			Boolean(after.transform),
			Boolean(before.transform),
			`${label}: ${before.focus} does not stop at refresh (${Math.round(trace.beforeUpdate.time - trace.first.time)}ms after transform installation; render ${Math.round(trace.afterUpdate.time - trace.beforeUpdate.time)}ms)`
		);
		assert.ok(
			Math.abs(after.x - before.x) < 0.75,
			`${label}: ${before.focus} does not jump during same-order rendering`
		);
		assert.ok(after.sameNode, `${label}: refresh does not replace cards`);
	}
}

async function cancelSlide(action, phase) {
	const pending = page.evaluate(
		async ({ state, undoState, baseState, action, phase }) => {
			const h = window.focusLifecycle;
			const baseline = h.read();
			h.emit("state", state);
			// The public protocol queues state delivery in a microtask. Let that arrive,
			// then flush the real pre-effect/keyed DOM update without draining tick().
			// This exercises the pending-start race, not a fake animation implementation.
			await Promise.resolve();
			h.flushSync();
			const prepared = h.read();
			let first = null;
			let beforeCancel = prepared;
			const running = [];
			if (phase === "midflight" || action === "reduced-motion") {
				await h.tick();
				first = h.read();
				running.push(first);
				let startedAt = null;
				while (
					phase === "midflight" &&
					performance.now() - first.time < 4000 &&
					(startedAt === null || performance.now() - startedAt < 150)
				) {
					await h.frame();
					const frame = h.read();
					running.push(frame);
					if (
						startedAt === null &&
						frame.cards.some((card, i) => card.transform && Math.abs(card.x - first.cards[i].x) > 0.5)
					) {
						startedAt = frame.time;
					}
				}
				beforeCancel = h.read();
			}
			if (action === "replay") {
				h.emit("replay:start");
			} else if (action === "rollback") {
				h.emit("state", baseState);
			} else if (action === "undo") {
				h.emit("state", undoState);
			} else if (action === "seat") {
				h.emit("player", { index: 1 });
			} else if (action === "analysis") {
				h.emit("preferences", { mapView: "2d", sound: false, analysis: true });
			} else if (action === "recap") {
				h.click('[data-drawer-btn="journal"]');
				h.click(".cnd-log-replay-btn");
			} else if (action === "reduced-motion") {
				// Use the browser's real media query change event, never patch matchMedia.
				await new Promise((resolve) => {
					matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", resolve, { once: true });
					h.readyForMedia = true;
				});
			}
			await h.tick();
			const immediate = h.read();
			// The app's reduced-motion stylesheet applies a 0.01ms transition to every
			// element. Inline motion must be gone now; computed geometry settles by the
			// next painted frame even when that tiny CSS transition was just created.
			// Media events can run before RAF callbacks in the current paint cycle.
			await h.frame();
			await h.frame();
			const cancelled = h.read();
			const frames = [cancelled];
			const manualRecap =
				action !== "recap" ||
				Boolean(
					document.querySelector("[data-recap-bar]") &&
					!document.querySelector(".cnd-recap-step").textContent.includes("Live")
				);
			// Watch beyond the abandoned slide's entire lifetime, including later RAFs.
			while (performance.now() - cancelled.time < 750) {
				await h.frame();
				frames.push(h.read());
			}
			return { baseline, prepared, first, running, beforeCancel, immediate, cancelled, frames, manualRecap };
		},
		{ state: publicState(science), undoState: publicState(undone), baseState: publicState(base), action, phase }
	);
	if (action === "reduced-motion") {
		await page.waitForFunction(() => window.focusLifecycle.readyForMedia);
		await page.emulateMedia({ reducedMotion: "reduce" });
	}
	return pending;
}

async function resumeAndPlay(action, baseline) {
	if (action === "reduced-motion") {
		await page.emulateMedia({ reducedMotion: "no-preference" });
		await page.evaluate(async () => {
			await window.focusLifecycle.frame();
			await window.focusLifecycle.frame();
		});
	}
	const resumed = await page.evaluate(async (action) => {
		const h = window.focusLifecycle;
		if (action === "replay") {
			h.emit("replay:end");
		} else if (action === "seat") {
			h.emit("player", { index: 0 });
		} else if (action === "analysis") {
			h.emit("preferences", { mapView: "2d", sound: false, analysis: false });
		} else if (action === "recap") {
			h.click("[data-recap-bar] .cnd-btn-primary");
		}
		await h.tick();
		await h.frame();
		return h.read();
	}, action);
	assertLayout(
		resumed,
		order(action === "rollback" || action === "undo" ? base : science),
		baseline,
		`${action}: resume does not replay a stale slide`
	);
	if (action !== "rollback" && action !== "undo") {
		// A legal same-turn engine undo returns the actor to an actionable baseline;
		// it must snap as well, before the next independently logged Science play.
		const reset = await page.evaluate(async (state) => {
			const h = window.focusLifecycle;
			h.emit("state", state);
			await h.tick();
			return h.read();
		}, publicState(undone));
		assertLayout(reset, order(base), baseline, `${action}: recovery undo`);
	}
	const next = await observeUpdate(action === "rollback" ? science : scienceAgain);
	assertTravel(next, "science", order(science), `${action}: next legitimate move`);
}

try {
	await page.route(`${origin}/focus-row-lifecycle-regression`, (route) =>
		route.fulfill({
			contentType: "text/html",
			body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="app" style="height:100vh"></div><script type="module" src="/src/viewer.ts"></script>',
		})
	);
	await page.goto(`${origin}/focus-row-lifecycle-regression`, { waitUntil: "networkidle" });
	// Moves are already validated by the engine fixtures. Suppress only unrelated
	// map SVG paint, which can monopolize software-rendered Chromium for seconds.
	// Keep all real components, handlers, row styling, layout and RAF timing intact.
	await page.addStyleTag({ content: ".cnd-map-svg { visibility: hidden !important; }" });
	await page.evaluate(async () => {
		// Resolve Vite's actual Svelte runtime so flushSync/tick share the viewer's
		// scheduler. These are public framework APIs; no production internals leak.
		const source = await fetch("/src/viewer.ts").then((response) => response.text());
		const runtimeUrl = source.match(/from ["']([^"']*\/svelte\.js[^"']*)["']/)?.[1];
		if (!runtimeUrl) {
			throw new Error("Cannot resolve the viewer's Vite Svelte runtime");
		}
		const { flushSync, tick } = await import(runtimeUrl);
		const h = (window.focusLifecycle = {
			flushSync,
			tick: async () => {
				await tick();
				await tick();
			},
			frame: () => new Promise(requestAnimationFrame),
			emit: (event, payload) => flushSync(() => h.emitter.emit(event, payload)),
			click: (selector) =>
				flushSync(() => {
					const node = document.querySelector(selector);
					if (!node || node.disabled) {
						throw new Error(`Missing or disabled lifecycle control: ${selector}`);
					}
					node.click();
				}),
			read: () => {
				const grid = document.querySelector(".cnd-focus-grid");
				const scroller = grid.parentElement;
				const origin = grid.getBoundingClientRect().left;
				return {
					time: performance.now(),
					scroll: scroller.scrollLeft,
					snap: scroller.style.scrollSnapType,
					computedSnap: getComputedStyle(scroller).scrollSnapType,
					firstCardVisible:
						grid.firstElementChild.getBoundingClientRect().left >= scroller.getBoundingClientRect().left - 1 &&
						grid.firstElementChild.getBoundingClientRect().right <= scroller.getBoundingClientRect().right + 1,
					cards: [...grid.querySelectorAll("[data-focus-slot]")].map((node) => {
						const rect = node.getBoundingClientRect();
						const computedTransform = getComputedStyle(node).transform;
						return {
							focus: node.dataset.focusSlot,
							x: rect.left - origin,
							width: rect.width,
							transform: node.style.transform,
							computedTransform,
							tx: new DOMMatrixReadOnly(computedTransform === "none" ? undefined : computedTransform).m41,
							z: node.style.zIndex,
							willChange: node.style.willChange,
							sameNode: h.nodes?.get(node.dataset.focusSlot) === node,
						};
					}),
				};
			},
		});
	});

	for (const width of [1600, 390]) {
		await launch(base, width);
		const trace = await observeUpdate(culture, structuredClone(culture));
		const label = `cloned same-order refresh at ${width}px`;
		assertContinuity(trace, label);
		assertTravel(trace, "culture", order(culture), label);
		console.log(`Passed: ${label}`);
	}
	for (const [label, before, played, update, focus, action] of [
		["opponent move during slide", base, culture, opponent, "culture", "state"],
		["real card upgrade during slide", base, science, upgrade, "science", "state"],
		["token picker and reward during slide", rewardBase, economy, rewarded, "economy", "reward"],
	]) {
		await launch(before);
		const trace = await observeUpdate(played, update, action);
		assertContinuity(trace, label);
		assertTravel(trace, focus, order(update), label);
		if (action === "reward") {
			assert.deepEqual(trace.picker.selected.sort(), ["culture", "economy"]);
			assert.equal(trace.picker.movesBeforeConfirm, 0, "Picking moving cards never submits a Focus action");
			assert.equal(trace.picker.confirmEnabled, true);
			assert.equal(trace.picker.moving, true, "Reward clicks occur during actual wrapper motion");
			assert.deepEqual(trace.moves, [rewardMove], "Only reward confirmation emits a move");
		}
		console.log(`Passed: ${label}`);
	}

	const cancellations = ["replay", "rollback", "undo", "seat", "analysis", "recap", "reduced-motion"];
	for (const [width, phases, actions] of [
		[1600, ["immediate", "midflight"], cancellations],
		[390, ["midflight"], ["replay", "reduced-motion"]],
	]) {
		for (const action of actions) {
			for (const phase of phases) {
				await launch(base, width);
				const trace = await cancelSlide(action, phase);
				const label = `${action} ${phase} cancellation at ${width}px`;
				assert.equal(trace.prepared.snap, "none", `${label}: real pre-effect prepared a slide`);
				if (phase === "immediate" && action !== "reduced-motion") {
					assert.ok(
						trace.prepared.cards.every((card) => !card.transform),
						`${label}: cancel before tick installs transforms`
					);
				} else {
					assert.ok(
						trace.first.cards.some((card) => card.transform),
						`${label}: real slide started`
					);
					assert.ok(
						trace.beforeCancel.cards.some((card) => Math.abs(card.tx) > 2),
						`${label}: not already settled`
					);
					if (phase === "midflight") {
						assert.ok(trace.beforeCancel.time - trace.first.time >= 150, `${label}: cancellation after 150ms`);
						const firstX = trace.first.cards.find((card) => card.focus === "science").x;
						const currentX = trace.beforeCancel.cards.find((card) => card.focus === "science").x;
						assert.ok(currentX > 2 && currentX < firstX - 2, `${label}: intermediate rendered position`);
					}
				}
				assert.equal(trace.manualRecap, true, `${label}: historical recap, not live auto playback`);
				assert.ok(
					trace.immediate.cards.every((card) => !card.transform && !card.z && !card.willChange),
					`${label}: clears inline motion immediately`
				);
				const expected =
					action === "seat" ? order(science, 1) : order(action === "undo" || action === "rollback" ? base : science);
				for (const frame of trace.frames) {
					assertLayout(frame, expected, trace.baseline, label);
				}
				await resumeAndPlay(action, trace.baseline);
				console.log(`Passed: ${label}; clean resume and next move`);
			}
		}
	}
	await page.evaluate(() => window.newDawn.destroy());
	assert.deepEqual(errors, [], "No uncaught browser errors");
	console.log(
		"Focus Row lifecycle verified: same-order continuity/deadline, opponent/upgrade/reward updates, moving token-picker clicks, pending-start and midflight cancellation, exact settled layout, mobile snap restoration, and subsequent real moves."
	);
} finally {
	await browser.close();
}
