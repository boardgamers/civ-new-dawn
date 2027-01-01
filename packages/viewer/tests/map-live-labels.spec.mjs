import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MapLiveLabelQueue, MAP_LABEL_LIFETIME } from "../src/lib/map-live-labels.ts";

function fixture() {
	let now = 1000;
	let serial = 0;
	let labels = [];
	const timers = new Map();
	const queue = new MapLiveLabelQueue((next) => (labels = next), {
		now: () => now,
		setTimeout: (callback, delay) => {
			assert.ok(delay > 0);
			const key = ++serial;
			timers.set(key, { callback, at: now + delay });
			return key;
		},
		clearTimeout: (key) => timers.delete(key),
	});
	return {
		queue,
		timers,
		get labels() {
			return labels;
		},
		advance(to) {
			now = to;
			// Snapshot: callbacks may schedule a new timer while this clock advance runs.
			// oxlint-disable-next-line unicorn/no-useless-spread
			for (const [key, timer] of [...timers]) {
				if (timer.at <= now) {
					timers.delete(key);
					timer.callback();
				}
			}
		},
	};
}
function batch(id = 1, createdAt = 1000, callouts = [callout("trade")]) {
	return { id, createdAt, afterLogLength: id, callouts, movements: [] };
}
function callout(id, coord = { q: 1, r: 2 }) {
	return { id, label: "+1 Trade Token", icon: "trade", seat: 0, tone: "gain", coord };
}

describe("floating live map labels", () => {
	it("stacks simultaneous and successive gains at a location without reusing occupied slots", () => {
		const f = fixture();
		f.queue.add(batch(1, 1000, [callout("one"), callout("two"), callout("other hex", { q: 0, r: 0 })]));
		assert.deepEqual(
			f.labels.map((label) => label.slot),
			[0, 1, 0]
		);
		assert.equal(f.timers.size, 1);
		f.advance(2250);
		f.queue.add(batch(2, 2250));
		assert.deepEqual(
			f.labels.map((label) => label.slot),
			[0, 1, 0, 2]
		);
		assert.equal(f.timers.size, 1);
		f.advance(3400);
		assert.equal(f.labels.length, 1);
		assert.equal(f.labels[0].slot, 2, "surviving labels do not jump when preceding gains expire");
		f.advance(4650);
		assert.deepEqual(f.labels, []);
		assert.equal(f.timers.size, 0);
	});

	it("retains static information without an animation loop and expires by wall clock", () => {
		const f = fixture();
		f.advance(2000);
		f.queue.add(batch()); // A remount shows only the remaining 1400ms.
		assert.equal(f.labels[0].label, "+1 Trade Token");
		assert.equal(f.labels[0].expiresAt, 1000 + MAP_LABEL_LIFETIME);
		assert.equal([...f.timers.values()][0].at, 3400);
		f.advance(3399);
		assert.equal(f.labels.length, 1);
		f.advance(3400);
		assert.equal(f.labels.length, 0);
		f.queue.add(batch());
		assert.equal(f.labels.length, 0, "expired batches never replay on mount");
		assert.equal(f.timers.size, 0);
	});

	it("clears its only timer on null/visibility/unmount cancellation", () => {
		const f = fixture();
		f.queue.add(batch());
		assert.equal(f.timers.size, 1);
		f.queue.clear();
		assert.equal(f.timers.size, 0);
		assert.deepEqual(f.labels, []);
		f.queue.clear();
		f.advance(9999);
		assert.deepEqual(f.labels, []);
	});

	it("deduplicates labels, copies coordinates, ignores global-only callouts and bounds memory", () => {
		const f = fixture();
		const global = callout("global");
		delete global.coord;
		const local = callout("local");
		const feedback = batch(1, 1000, [global, local]);
		f.queue.add(feedback);
		f.queue.add(feedback);
		assert.equal(f.labels.length, 1);
		local.coord.q = 999;
		assert.equal(f.labels[0].coord.q, 1);
		f.queue.add(
			batch(
				2,
				1000,
				Array.from({ length: 100 }, (_, i) => callout(String(i)))
			)
		);
		assert.equal(f.labels.length, 24);
		assert.equal(new Set(f.labels.map((label) => label.slot)).size, 24);
		assert.equal(f.timers.size, 1);
		f.queue.clear();
	});
});
