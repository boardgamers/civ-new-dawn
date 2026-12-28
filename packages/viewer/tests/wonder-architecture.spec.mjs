import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { initGame, WONDER_BY_ID } from "civ-new-dawn-engine";
import * as THREE from "three";
import { createWonderArchitectureFactory, SUPPORTED_WONDER_IDS } from "../src/lib/map3d-wonder-architecture.ts";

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
const { ResourceTracker, buildBoard3D, axialToWorld3D, TERRAIN_HEIGHT_3D } = await import("../src/lib/map3d-scene.ts");

function fixture() {
	const tracker = new ResourceTracker();
	const geometries = new Set();
	const materials = new Set();
	const geo = tracker.geo.bind(tracker);
	const mat = tracker.mat.bind(tracker);
	tracker.geo = (resource) => {
		geometries.add(resource);
		return geo(resource);
	};
	tracker.mat = (resource) => {
		materials.add(resource);
		return mat(resource);
	};
	const ivory = tracker.mat(new THREE.MeshStandardMaterial({ color: 0xf1ead7 }));
	const brass = tracker.mat(new THREE.MeshStandardMaterial({ color: 0xb69b62 }));
	return { tracker, geometries, materials, create: createWonderArchitectureFactory(tracker, ivory, brass) };
}

function signature(group) {
	const hash = createHash("sha256");
	group.traverse((part) => {
		if (!part.isMesh) {
			return;
		}
		const positions = part.geometry.getAttribute("position").array;
		hash.update(Buffer.from(positions.buffer, positions.byteOffset, positions.byteLength));
	});
	return hash.digest("hex");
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

function boardState(wonderId, terrain = "grassland", capital = true) {
	const state = initGame(2, {}, "wonder-miniatures");
	state.pending = null;
	state.units = [];
	state.barbarians = [];
	state.players[0].wonders = wonderId ? [wonderId] : [];
	state.map = {
		"2,-1": {
			key: "2,-1",
			coord: { q: 2, r: -1 },
			terrain,
			tileId: "wonder-test",
			city: { owner: 0, isCapital: capital, wonders: wonderId ? [wonderId] : [] },
		},
	};
	return state;
}

function assertInsideHex(object, origin, topY) {
	object.updateWorldMatrix(true, true);
	object.traverse((part) => {
		if (!part.isMesh) {
			return;
		}
		const vertices = part.geometry.getAttribute("position");
		for (let i = 0; i < vertices.count; i++) {
			const p = new THREE.Vector3().fromBufferAttribute(vertices, i).applyMatrix4(part.matrixWorld);
			const x = Math.abs(p.x - origin.x);
			const z = Math.abs(p.z - origin.z);
			assert.ok(x <= 0.85 && z + x / Math.sqrt(3) <= 0.985, `${object.name}: vertex outside city hex (${x}, ${z})`);
			assert.ok(p.y >= topY - 0.005 && p.y < topY + 1.12, `${object.name}: vertex below terrain or above label`);
		}
	});
}

describe("World Wonder miniatures", () => {
	it("covers every engine wonder with distinct, bounded, material-batched geometry", () => {
		assert.deepEqual([...SUPPORTED_WONDER_IDS].sort(), Object.keys(WONDER_BY_ID).sort());
		const assets = fixture();
		try {
			const signatures = new Set();
			for (const id of SUPPORTED_WONDER_IDS) {
				const model = assets.create(id);
				assert.equal(model.name, `wonder:${id}`);
				assert.equal(model.userData.wonderId, id);
				const bounds = new THREE.Box3().setFromObject(model);
				assert.ok(!bounds.isEmpty(), id);
				assert.ok([...bounds.min.toArray(), ...bounds.max.toArray()].every(Number.isFinite), id);
				assert.ok(bounds.min.y >= -0.001 && bounds.max.y <= 1.401, `${id}: invalid height`);
				assert.ok(
					Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x), Math.abs(bounds.min.z), Math.abs(bounds.max.z)) <=
						0.501,
					`${id}: invalid footprint`
				);
				const meshes = model.children.filter((child) => child.isMesh);
				assert.ok(meshes.length > 0 && meshes.length <= 6, `${id}: excessive draw calls`);
				for (const mesh of meshes) {
					assert.ok(assets.geometries.has(mesh.geometry), `${id}: untracked geometry`);
					assert.ok(assets.materials.has(mesh.material), `${id}: untracked material`);
					assert.ok(mesh.castShadow && mesh.receiveShadow, `${id}: missing shadows`);
				}
				signatures.add(signature(model));
			}
			assert.equal(signatures.size, SUPPORTED_WONDER_IDS.length, "Wonders must not reuse identical models");
		} finally {
			assets.tracker.disposeAll();
		}
	});

	it("caches GPU resources while returning independent instances and disposes resources", () => {
		const assets = fixture();
		try {
			for (const id of [...SUPPORTED_WONDER_IDS, "unknown-future-wonder"]) {
				const first = assets.create(id);
				const count = assets.geometries.size;
				const second = assets.create(id);
				assert.notEqual(first, second);
				assert.equal(assets.geometries.size, count);
				first.children.forEach((mesh, i) => {
					assert.notEqual(mesh, second.children[i]);
					assert.equal(mesh.geometry, second.children[i].geometry);
				});
				second.position.x = 9;
				assert.equal(first.position.x, 0);
			}
			let disposed = 0;
			for (const resource of [...assets.geometries, ...assets.materials]) {
				resource.addEventListener("dispose", () => disposed++);
			}
			assets.tracker.disposeAll();
			assert.equal(disposed, assets.geometries.size + assets.materials.size);
		} finally {
			assets.tracker.disposeAll();
		}
	});

	it("places each built wonder and its city inside the same pickable hex without changing state", (t) => {
		// Only the terrain grain needs a canvas; geometry tests deliberately skip rasterization.
		mockCanvas(t);
		for (const [index, id] of SUPPORTED_WONDER_IDS.entries()) {
			const terrain = ["grassland", "forest", "hills", "desert", "mountain"][index % 5];
			const state = boardState(id, terrain, index % 2 === 0);
			const before = JSON.stringify(state);
			const tracker = new ResourceTracker();
			try {
				const board = buildBoard3D(state, null, index % 2 === 0, null, tracker);
				const city = board.group.getObjectByName("city:2,-1");
				const wonder = board.group.getObjectByName(`wonder:${id}`);
				assert.ok(city && wonder, `${id}: missing city or wonder`);
				assert.equal(wonder.userData.hexKey, "2,-1");
				assert.equal(city.userData.owner, 0);
				assert.ok(city.position.x < wonder.position.x, "City and wonder need separate footprints");
				const origin = axialToWorld3D({ q: 2, r: -1 });
				assertInsideHex(city, origin, TERRAIN_HEIGHT_3D[terrain]);
				assertInsideHex(wonder, origin, TERRAIN_HEIGHT_3D[terrain]);
				assert.equal(board.pickMeshes.length, 1);
				assert.equal(board.pickMeshes[0].userData.hexKey, "2,-1");
				assert.equal(JSON.stringify(state), before);
			} finally {
				tracker.disposeAll();
			}
		}
	});

	it("clears raised terrain beneath both city and wonder foundations", (t) => {
		mockCanvas(t);
		for (const terrain of ["hills", "desert", "forest", "mountain"]) {
			const tracker = new ResourceTracker();
			try {
				const board = buildBoard3D(boardState("stonehenge", terrain), null, true, null, tracker);
				board.group.updateMatrixWorld(true);
				const origin = axialToWorld3D({ q: 2, r: -1 });
				const topY = TERRAIN_HEIGHT_3D[terrain];
				const terrainObjects = board.group.children.filter(
					(child) => !child.userData.wonderId && !child.name.startsWith("city:")
				);
				for (const [x, z] of [
					[0.25, -0.4],
					[-0.5, -0.25],
				]) {
					const ray = new THREE.Raycaster(
						new THREE.Vector3(origin.x + x, topY + 3, origin.z + z),
						new THREE.Vector3(0, -1, 0)
					);
					const hits = ray.intersectObjects(terrainObjects, true).filter((hit) => hit.object.isMesh);
					assert.ok(hits.length > 0);
					assert.ok(hits[0].point.y <= topY + 0.016, `${terrain}: landscape intersects a foundation`);
				}
			} finally {
				tracker.disposeAll();
			}
		}
	});

	it("restores the full-sized centered city when no wonder is present", (t) => {
		mockCanvas(t);
		const tracker = new ResourceTracker();
		try {
			const board = buildBoard3D(boardState(null), null, true, null, tracker);
			const city = board.group.getObjectByName("city:2,-1");
			const origin = axialToWorld3D({ q: 2, r: -1 });
			assert.equal(city.position.x, origin.x);
			assert.equal(city.position.z, origin.z);
			assert.equal(city.scale.x, 1);
			assert.ok(!board.group.children.some((child) => child.userData.wonderId));
		} finally {
			tracker.disposeAll();
		}
	});
});
