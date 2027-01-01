import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { initGame } from "civ-new-dawn-engine";
import * as THREE from "three";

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
const { ResourceTracker, buildBoard3D, buildOverlays3D, axialToWorld3D, TERRAIN_HEIGHT_3D } =
	await import("../src/lib/map3d-scene.ts");

const terrains = Object.keys(TERRAIN_HEIGHT_3D);
const keyOf = ({ q, r }) => `${q},${r}`;

function stateFor(pre) {
	const state = initGame(2, {}, "sculpted-exploration");
	state.units = [];
	state.barbarians = [];
	state.pending = null;
	state.map = pre
		? {
				[keyOf(pre.coord)]: {
					key: keyOf(pre.coord),
					coord: { ...pre.coord },
					terrain: pre.terrain,
					tileId: "exploration-test",
					...(pre.resource ? { resource: pre.resource } : {}),
					...(pre.fortSlot ? { fort: { owner: null } } : {}),
				},
			}
		: {};
	return state;
}

function mockCanvas(t) {
	const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
	Object.defineProperty(globalThis, "document", {
		configurable: true,
		value: { createElement: () => ({ getContext: () => null }) },
	});
	t.after(() => {
		if (previous) {
			Object.defineProperty(globalThis, "document", previous);
		} else {
			delete globalThis.document;
		}
	});
}

function overlay(state, preview, tracker, darkTheme = true) {
	return buildOverlays3D(state, new Map(), [], preview, new Set(), "#ffffff", null, null, darkTheme, tracker);
}

function meshes(object) {
	const result = [];
	object.updateWorldMatrix(true, true);
	object.traverse((part) => {
		if (part.isMesh && part.name !== "exploration-footprint") {
			result.push(part);
		}
	});
	return result;
}

// Include world transforms, cap/edge groups, normals and desert vertex colours:
// this catches flattened/scaled copies as well as coordinate/rotation drift.
function shape(mesh) {
	return {
		attributes: Object.fromEntries(
			Object.entries(mesh.geometry.attributes).map(([name, attribute]) => [name, [...attribute.array]])
		),
		index: mesh.geometry.index ? [...mesh.geometry.index.array] : null,
		groups: mesh.geometry.groups,
		matrix: mesh.matrixWorld.toArray(),
		glazes: (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((mat) => ({
			type: mat.type,
			color: mat.color.getHex(),
			roughness: mat.roughness,
			metalness: mat.metalness,
			clearcoat: mat.clearcoat,
		})),
	};
}

function freeze(value) {
	if (value && typeof value === "object" && !Object.isFrozen(value)) {
		Object.freeze(value);
		for (const child of Object.values(value)) {
			freeze(child);
		}
	}
	return value;
}

function tracked() {
	const tracker = new ResourceTracker();
	const assets = new Set();
	const disposals = new Map();
	for (const method of ["geo", "mat", "tex"]) {
		const original = tracker[method].bind(tracker);
		tracker[method] = (asset) => {
			if (!assets.has(asset)) {
				assets.add(asset);
				disposals.set(asset, 0);
				asset.addEventListener("dispose", () => disposals.set(asset, disposals.get(asset) + 1));
			}
			return original(asset);
		};
	}
	return { tracker, assets, disposals };
}

describe("Sculpted exploration tile previews", () => {
	it("matches every placed terrain's geometry, glaze, height and coordinate-seeded orientation in both themes", (t) => {
		mockCanvas(t);
		for (const darkTheme of [false, true]) {
			for (const [index, terrain] of terrains.entries()) {
				const pre = { coord: { q: index - 4, r: 2 - index }, terrain };
				const state = freeze(stateFor(pre));
				const boardTracker = new ResourceTracker();
				const ghostTracker = new ResourceTracker();
				try {
					const board = buildBoard3D(state, null, darkTheme, null, boardTracker);
					const result = overlay(state, freeze([pre]), ghostTracker, darkTheme);
					const ghost = result.group.getObjectByName(`exploration-ghost:${keyOf(pre.coord)}`);
					assert.ok(ghost, terrain);
					// The placed board alone has an opaque underside; everything above it is identical.
					assert.deepEqual(meshes(ghost).map(shape), meshes(board.group).slice(1).map(shape), terrain);
					const { x, z } = axialToWorld3D(pre.coord);
					const topY = TERRAIN_HEIGHT_3D[terrain];
					assert.deepEqual(ghost.getObjectByName("exploration-terrain").position.toArray(), [x, topY / 2, z]);
					const bounds = new THREE.Box3();
					for (const mesh of meshes(ghost)) {
						bounds.union(new THREE.Box3().setFromObject(mesh));
					}
					assert.ok(Math.abs(bounds.min.y) < 0.00001, `${terrain}: slab sits on the table`);
					const minimumRelief = {
						grassland: 0.1,
						hills: 0.3,
						desert: 0.2,
						forest: 0.6,
						mountain: 1.04,
						water: 0.02,
						naturalWonder: 0.96,
					};
					assert.ok(bounds.max.y > topY + minimumRelief[terrain], `${terrain}: missing sculpted silhouette`);
					assert.equal(result.pulsingMeshes.length, 1);
					const rim = result.pulsingMeshes[0];
					assert.equal(rim.name, "exploration-footprint");
					assert.deepEqual(rim.position.toArray(), [x, topY + 0.03, z]);
					assert.equal(board.pickMeshes.length, 1);
					assert.equal(board.group.getObjectByName("exploration-footprint"), undefined);
				} finally {
					boardTracker.disposeAll();
					ghostTracker.disposeAll();
				}
			}
		}
	});

	it("uses the actual neutral fort and supplied resource miniatures with the placed terrain's clearance", (t) => {
		mockCanvas(t);
		const samples = [
			...["hills", "desert", "forest", "grassland"].map((terrain) => ({ terrain, fortSlot: true })),
			...["marble", "diamond", "oil", "mercury"].map((resource) => ({ terrain: "hills", resource })),
			{ terrain: "forest", resource: "diamond" },
		];
		for (const sample of samples) {
			const pre = { coord: { q: -2, r: 4 }, ...sample };
			const state = freeze(stateFor(pre));
			const tracker = new ResourceTracker();
			try {
				const board = buildBoard3D(state, null, true, null, tracker);
				const result = overlay(state, freeze([pre]), tracker);
				assert.deepEqual(
					meshes(result.group).map(shape),
					meshes(board.group).slice(1).map(shape),
					JSON.stringify(sample)
				);
				if (pre.fortSlot) {
					assert.ok(result.group.getObjectByName("fort"));
				}
				if (pre.resource) {
					assert.ok(result.group.getObjectByName(`wonder-resource-${pre.resource}`));
				}
				assert.ok(
					board.pickMeshes[0].material.every((material) => !material.transparent),
					"ghosting must not change board materials"
				);
			} finally {
				tracker.disposeAll();
			}
		}
	});

	it("is translucent, shadow-free and non-pickable, including its features and footprint", () => {
		const preview = terrains.map((terrain, index) => ({ coord: { q: index * 3, r: -2 }, terrain }));
		preview.push({ coord: { q: -3, r: 1 }, terrain: "hills", fortSlot: true, resource: "oil" });
		const tracker = new ResourceTracker();
		try {
			const result = overlay(stateFor(), preview, tracker);
			result.group.updateWorldMatrix(true, true);
			result.group.traverse((part) => {
				if (!part.isMesh) {
					return;
				}
				assert.equal(part.userData.hexKey, undefined);
				assert.equal(part.castShadow, false);
				assert.equal(part.receiveShadow, false);
				for (const material of Array.isArray(part.material) ? part.material : [part.material]) {
					assert.equal(material.transparent, true);
					assert.equal(material.depthWrite, false);
					assert.ok(material.opacity > 0 && material.opacity < 1);
				}
				const hits = [];
				part.raycast(new THREE.Raycaster(), hits);
				assert.deepEqual(hits, []);
			});
			for (const pre of preview) {
				const { x, z } = axialToWorld3D(pre.coord);
				const ray = new THREE.Raycaster(new THREE.Vector3(x, 10, z), new THREE.Vector3(0, -1, 0));
				assert.deepEqual(ray.intersectObject(result.group, true), []);
			}
		} finally {
			tracker.disposeAll();
		}
	});

	it("shares GPU assets across repeated terrain/features and disposes every tracked asset exactly once", () => {
		const preview = terrains.map((terrain, index) => ({ coord: { q: index * 2, r: 0 }, terrain }));
		preview.push({ coord: { q: -3, r: 0 }, terrain: "hills", fortSlot: true, resource: "diamond" });
		const once = tracked();
		const twice = tracked();
		try {
			overlay(stateFor(), preview, once.tracker);
			const result = overlay(
				stateFor(),
				[...preview, ...preview.map((pre) => ({ ...pre, coord: { q: pre.coord.q, r: 5 } }))],
				twice.tracker
			);
			assert.equal(twice.assets.size, once.assets.size, "repeated tiles must not allocate more geometries/materials");
			result.group.traverse((part) => {
				if (!part.isMesh) {
					return;
				}
				assert.ok(twice.assets.has(part.geometry), "untracked geometry");
				for (const material of Array.isArray(part.material) ? part.material : [part.material]) {
					assert.ok(twice.assets.has(material), "untracked material");
				}
			});
			for (const terrain of terrains) {
				const matching = meshes(result.group).filter(
					(mesh) => mesh.name === "exploration-terrain" && mesh.position.y === TERRAIN_HEIGHT_3D[terrain] / 2
				);
				const first = matching[0];
				assert.ok(
					matching.slice(1).some((mesh) => mesh.geometry === first.geometry && mesh.material === first.material)
				);
			}
		} finally {
			once.tracker.disposeAll();
			twice.tracker.disposeAll();
			twice.tracker.disposeAll();
		}
		assert.ok([...once.disposals.values(), ...twice.disposals.values()].every((count) => count === 1));
	});

	it("does not mutate inputs or infer hidden pieces from game state; empty previews add no ghosts", () => {
		const pre = { coord: { q: 1, r: -3 }, terrain: "forest", cityStateSlot: true };
		const state = stateFor({ ...pre, terrain: "mountain", resource: "oil", fortSlot: true });
		const preview = freeze([pre]);
		const before = structuredClone(state);
		freeze(state);
		const tracker = new ResourceTracker();
		try {
			const first = overlay(state, preview, tracker);
			const second = overlay(stateFor(), preview, tracker);
			assert.deepEqual(meshes(first.group).map(shape), meshes(second.group).map(shape));
			assert.equal(first.group.getObjectByName("fort"), undefined);
			assert.equal(first.group.getObjectByName("wonder-resource-oil"), undefined);
			assert.deepEqual(state, before);
			assert.deepEqual(preview, [pre]);
			const empty = overlay(state, [], tracker);
			assert.equal(empty.group.children.length, 0);
			assert.equal(empty.pulsingMeshes.length, 0);
		} finally {
			tracker.disposeAll();
		}
	});
});
