import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { hexKey, initGame } from "civ-new-dawn-engine";

registerHooks({
	resolve(specifier, context, nextResolve) {
		if (specifier.endsWith(".js") && specifier.startsWith(".") && context.parentURL?.includes("/viewer/src/")) {
			const source = new URL(specifier.replace(/\.js$/, ".ts"), context.parentURL);
			if (existsSync(source)) {
				return nextResolve(source.href, context);
			}
		}
		return nextResolve(specifier, context);
	},
});
const {
	LivePieceAnimator,
	MapFeedbackGate,
	interpolateMapRoute,
	movementDuration,
	livePieceKey,
	map2dPiecePlacements,
	snapshotPiecePlacements,
} = await import("../src/lib/map-live-motion.ts");
const { map3dPieceTargets } = await import("../src/lib/map3d-live-motion.ts");
const { ResourceTracker, buildBoard3D, axialToWorld3D, TERRAIN_HEIGHT_3D } = await import("../src/lib/map3d-scene.ts");
const { hexToPixel } = await import("../src/lib/ui-helpers.ts");

const coords = [
	{ q: 0, r: 0 },
	{ q: 1, r: 0 },
	{ q: 1, r: 1 },
];
const project = ({ q, r }) => ({ x: q * 10, y: r * 2, z: r * 10 });
function batch(movements, overrides = {}) {
	return { id: 1, createdAt: 1000, afterLogLength: 4, callouts: [], movements, ...overrides };
}
function move(overrides = {}) {
	return { id: "army", kind: "army", owner: 0, path: coords, spawn: false, ...overrides };
}
const options = { reducedMotion: false, popOffset: { x: 0, y: -0.14, z: 0 } };
function target(coord = coords[2], position = project(coord)) {
	const frames = [];
	return { coord, position, frames, apply: (point, scale) => frames.push({ position: { ...point }, scale }) };
}
function freeze(value) {
	if (value && typeof value === "object" && !Object.isFrozen(value)) {
		Object.freeze(value);
		Object.values(value).forEach(freeze);
	}
	return value;
}

function boardFixture() {
	const state = initGame(2, {}, "live-pieces");
	state.map = Object.fromEntries(
		coords.map((coord, index) => [
			hexKey(coord),
			{
				coord,
				key: hexKey(coord),
				terrain: ["grassland", "water", "hills"][index],
				tileId: "live-test",
			},
		])
	);
	state.map[hexKey(coords[2])].city = { owner: 0, isCapital: false, wonders: [] };
	state.units = [
		{ id: "army", owner: 0, kind: "army", pos: coords[2] },
		{ id: "caravan", owner: 0, kind: "caravan", pos: coords[2] },
	];
	state.barbarians = [{ id: "barb", pos: coords[1] }];
	return state;
}

function withCanvas(run) {
	const original = Object.getOwnPropertyDescriptor(globalThis, "document");
	Object.defineProperty(globalThis, "document", {
		configurable: true,
		value: { createElement: () => ({ getContext: () => null }) },
	});
	try {
		return run();
	} finally {
		if (original) {
			Object.defineProperty(globalThis, "document", original);
		} else {
			delete globalThis.document;
		}
	}
}

describe("live map movement", () => {
	it("interpolates along every supplied waypoint, by distance, with exact endpoints", () => {
		const path = [
			{ x: 0, y: 0, z: 0 },
			{ x: 10, y: 0, z: 0 },
			{ x: 10, y: 0, z: 20 },
		];
		assert.deepEqual(interpolateMapRoute(path, -1), path[0]);
		assert.deepEqual(interpolateMapRoute(path, 1 / 3), path[1]);
		assert.deepEqual(interpolateMapRoute(path, 2 / 3), { x: 10, y: 0, z: 10 });
		assert.deepEqual(interpolateMapRoute(path, 2), path[2]);
		assert.deepEqual(interpolateMapRoute([path[0], path[0]], 0.5), path[0]);
		assert.deepEqual(interpolateMapRoute([path[1]], 0.5), path[1]);
		assert.throws(() => interpolateMapRoute([], 0.5));
	});

	it("moves the actual target from its old stack offset to the rebuilt final position without mutating state/batches", () => {
		const animator = new LivePieceAnimator();
		const resting = { x: 10.48, y: 0.46, z: 10.38 };
		const piece = target(coords[2], resting);
		const source = { coord: coords[0], position: { x: -0.32, y: 0.37, z: 0 } };
		const feedback = freeze(batch([move()]));
		const serialized = JSON.stringify(feedback);
		animator.start(feedback, new Map([["unit:army", piece]]), new Map([["unit:army", source]]), project, 1000, options);
		assert.equal(animator.count, 1);
		assert.deepEqual(piece.frames.at(-1), { position: source.position, scale: 1 });
		animator.update(1000 + movementDuration(3) / 2);
		assert.notDeepEqual(piece.frames.at(-1).position, source.position);
		assert.notDeepEqual(piece.frames.at(-1).position, resting);
		assert.equal(animator.update(1000 + movementDuration(3)), true);
		assert.deepEqual(piece.frames.at(-1), { position: resting, scale: 1 });
		assert.equal(animator.active, false);
		assert.equal(animator.update(9999), false);
		assert.equal(JSON.stringify(feedback), serialized);
	});

	it("starts same-hex trade return routes at the actual stack offset even without a board rebuild", () => {
		const animator = new LivePieceAnimator();
		const resting = { x: 10.48, y: 0.46, z: 10.38 };
		const piece = target(coords[2], resting);
		animator.start(
			batch([move({ kind: "caravan", path: [coords[2], coords[1], coords[2]] })]),
			new Map([["unit:army", piece]]),
			new Map(),
			project,
			1000,
			options
		);
		assert.deepEqual(piece.frames[0].position, resting);
		animator.update(1200);
		assert.notDeepEqual(piece.frames.at(-1).position, resting);
		animator.update(2000);
		assert.deepEqual(piece.frames.at(-1).position, resting);
	});

	it("pops newly deployed pieces, but never invents unknown routes", () => {
		for (const path of [[], [coords[2]]]) {
			const animator = new LivePieceAnimator();
			const piece = target();
			const targets = new Map([["unit:army", piece]]);
			animator.start(batch([move({ path })]), targets, new Map(), project, 1000, options);
			assert.equal(animator.active, false);
			assert.equal(piece.frames.length, 0);
			animator.start(batch([move({ path, spawn: true })]), targets, new Map(), project, 1000, options);
			assert.equal(animator.active, true);
			assert.ok(Math.abs(piece.frames[0].scale - 0.82) < 1e-12);
			assert.equal(piece.frames[0].position.x, piece.position.x);
			assert.equal(piece.frames[0].position.z, piece.position.z);
			assert.ok(piece.frames[0].position.y < piece.position.y);
			animator.settle();
			assert.deepEqual(piece.frames.at(-1), { position: piece.position, scale: 1 });
		}
	});

	it("snaps for missing terrain, mismatched destinations and removed pieces", () => {
		const animator = new LivePieceAnimator();
		const piece = target();
		const targets = new Map([["unit:army", piece]]);
		animator.start(batch([move()]), targets, new Map(), () => null, 1000, options);
		assert.equal(animator.active, false);
		animator.start(batch([move({ path: coords.slice(0, 2) })]), targets, new Map(), project, 1000, options);
		assert.equal(animator.active, false);
		animator.start(batch([move({ id: "removed" })]), targets, new Map(), project, 1000, options);
		assert.equal(animator.active, false);
		assert.equal(piece.frames.length, 0);
	});

	it("settles interruptions, resets scale, and releases old scene handles", () => {
		const animator = new LivePieceAnimator();
		const old = target();
		animator.start(batch([move({ spawn: true })]), new Map([["unit:army", old]]), new Map(), project, 1000, options);
		const next = target();
		animator.start(
			batch([move()], { id: 2, createdAt: 1100 }),
			new Map([["unit:army", next]]),
			new Map(),
			project,
			1100,
			options
		);
		assert.deepEqual(old.frames.at(-1), { position: old.position, scale: 1 });
		const oldCount = old.frames.length;
		animator.update(1300);
		assert.equal(old.frames.length, oldCount);
		animator.settle();
		assert.deepEqual(next.frames.at(-1), { position: next.position, scale: 1 });
		const nextCount = next.frames.length;
		animator.update(2000);
		animator.settle();
		assert.equal(next.frames.length, nextCount);
	});

	it("suppresses spatial animation for reduced motion, including a mid-flight preference change", () => {
		const animator = new LivePieceAnimator();
		const piece = target();
		const targets = new Map([["unit:army", piece]]);
		animator.start(batch([move({ spawn: true })]), targets, new Map(), project, 1000, {
			...options,
			reducedMotion: true,
		});
		assert.equal(animator.active, false);
		assert.equal(piece.frames.length, 0);
		animator.start(batch([move()]), targets, new Map(), project, 1000, options);
		animator.start(batch([move()], { id: 2 }), targets, new Map(), project, 1100, { ...options, reducedMotion: true });
		assert.equal(animator.active, false);
		assert.deepEqual(piece.frames.at(-1), { position: piece.position, scale: 1 });
	});

	it("uses wall-clock age on a view remount and never restarts expired movement", () => {
		assert.equal(movementDuration(0), 450);
		assert.equal(movementDuration(999), 1100);
		const animator = new LivePieceAnimator();
		const piece = target();
		animator.start(batch([move()]), new Map([["unit:army", piece]]), new Map(), project, 1200, options);
		assert.notDeepEqual(piece.frames[0].position, project(coords[0]));
		assert.equal(animator.active, true);
		animator.update(1000 + movementDuration(coords.length));
		assert.equal(animator.active, false);
		const mountedLater = target();
		animator.start(batch([move()]), new Map([["unit:army", mountedLater]]), new Map(), project, 2500, options);
		assert.equal(animator.active, false);
		assert.deepEqual(mountedLater.frames, []);
	});

	it("consumes a batch once across selection/theme rebuilds and checks the displayed log", () => {
		const gate = new MapFeedbackGate();
		const feedback = batch([move()]);
		assert.equal(gate.claim(feedback, 3), false);
		assert.equal(gate.claim(feedback, 4), true);
		assert.equal(gate.claim({ ...feedback }, 4), false);
		assert.equal(gate.claim(null, 4), false);
		assert.equal(gate.claim(feedback, 4), false);
		assert.equal(gate.claim({ ...feedback, id: 2, afterLogLength: 5 }, 5), true);
	});

	it("uses stable IDs and exact SVG stack offsets for armies, caravans and barbarians", () => {
		const state = freeze(boardFixture());
		const placements = map2dPiecePlacements(state);
		const center = hexToPixel(coords[2]);
		assert.deepEqual(placements.get("unit:army").position, { x: center.x + 15, y: center.y + 12, z: 0 });
		assert.deepEqual(placements.get("unit:caravan").position, { x: center.x - 15, y: center.y + 12, z: 0 });
		assert.deepEqual(placements.get("barbarian:barb").position, { ...hexToPixel(coords[1]), z: 0 });
		assert.notEqual(livePieceKey({ id: "shared", kind: "army" }), livePieceKey({ id: "shared", kind: "barbarian" }));
		const snapshot = snapshotPiecePlacements(placements);
		snapshot.get("unit:army").position.x = 999;
		assert.notEqual(placements.get("unit:army").position.x, 999);
	});

	it("animates real Three groups, preserves stack heights, and disposes shared resources exactly once", () =>
		withCanvas(() => {
			const state = freeze(boardFixture());
			const before = JSON.stringify(state);
			const tracker = new ResourceTracker();
			try {
				const built = buildBoard3D(state, null, true, "army", tracker);
				assert.equal(built.pieces.size, 3);
				const targets = map3dPieceTargets(state, built.pieces);
				const center = axialToWorld3D(coords[2]);
				assert.deepEqual(targets.get("unit:army").position, {
					x: center.x + 0.48,
					y: TERRAIN_HEIGHT_3D.hills,
					z: center.z + 0.38,
				});
				assert.deepEqual(targets.get("unit:caravan").position, {
					x: center.x - 0.48,
					y: TERRAIN_HEIGHT_3D.hills,
					z: center.z + 0.38,
				});
				const army = built.pieces.get("unit:army");
				assert.ok(built.group.children.includes(army));
				assert.equal(army.userData.livePieceKey, "unit:army");
				const animator = new LivePieceAnimator();
				const meshesBefore = built.group.children.length;
				const terrainProject = (coord) => ({
					...axialToWorld3D(coord),
					y: TERRAIN_HEIGHT_3D[state.map[hexKey(coord)].terrain],
				});
				animator.start(batch([move()]), targets, new Map(), terrainProject, 1000, options);
				assert.deepEqual({ ...army.position }, { ...terrainProject(coords[0]) });
				assert.equal(built.group.children.length, meshesBefore, "no ghost models were added");
				animator.update(1000 + movementDuration(3));
				assert.deepEqual({ ...army.position }, targets.get("unit:army").position);
				assert.deepEqual(army.scale.toArray(), [1, 1, 1]);
				animator.settle();
				assert.equal(JSON.stringify(state), before);
				const resources = new Set();
				built.group.traverse((object) => {
					if (!object.isMesh) {
						return;
					}
					resources.add(object.geometry);
					for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
						resources.add(material);
						if (material.map) {
							resources.add(material.map);
						}
					}
				});
				let disposed = 0;
				for (const resource of resources) {
					resource.addEventListener("dispose", () => (disposed += 1));
				}
				tracker.disposeAll();
				assert.equal(disposed, resources.size);
				tracker.disposeAll();
				assert.equal(disposed, resources.size);
			} finally {
				tracker.disposeAll();
			}
		}));
});
