import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { ALL_DISTRICTS, hexKey, initGame } from "civ-new-dawn-engine";
import { computeActionPiecePreviews } from "../src/lib/action-piece-preview.ts";

// Source modules use emitted .js imports. Resolve only viewer source siblings to
// their .ts originals so Node can exercise the actual Three.js builders, no DOM.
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
const { buildActionPiecePreviews3D } = await import("../src/lib/map3d-action-preview.ts");
const { ResourceTracker, createControlPiece3D, createUnitPiece3D } = await import("../src/lib/map3d-scene.ts");
const THREE = await import("three");

function fixture(overrides = {}) {
	const state = initGame(2, {}, "draft-ghosts");
	state.pending = null;
	state.barbarians = [];
	state.units = [];
	const coords = Array.from({ length: 5 }, (_, q) => ({ q, r: 0 }));
	for (const coord of coords) {
		state.map[hexKey(coord)] = { key: hexKey(coord), coord, terrain: "grassland", tileId: "preview-test" };
	}
	const draft = {
		selectedFocus: "culture",
		cultureTargets: [],
		cultureMoveFrom: null,
		cultureMoveTo: null,
		cultureReplaceTarget: null,
		cityTarget: null,
		growthDistricts: [],
		growthReinforce: [],
		caravanActions: [],
		armyActions: [],
		...overrides,
	};
	return { state, draft, coords, preview: () => computeActionPiecePreviews(state, 0, draft) };
}
function freeze(value) {
	if (value && typeof value === "object" && !Object.isFrozen(value)) {
		Object.freeze(value);
		Object.values(value).forEach(freeze);
	}
	return value;
}
function meshes(group) {
	const result = [];
	group.traverse((part) => {
		if (part.isMesh) {
			result.push(part);
		}
	});
	return result;
}

describe("Read-only selected action piece previews", () => {
	it("renders every chained Culture placement without modifying or aliasing draft/state", () => {
		const { state, draft, coords, preview } = fixture();
		draft.cultureTargets = coords.slice(0, 3);
		freeze(state);
		freeze(draft);
		const before = JSON.stringify({ state, draft });
		const pieces = preview();
		assert.deepEqual(
			pieces.map((p) => p.key),
			coords.slice(0, 3).map(hexKey)
		);
		assert.ok(pieces.every((p) => p.kind === "control" && p.owner === 0 && !p.reinforced));
		assert.notEqual(pieces[0].coord, draft.cultureTargets[0]);
		pieces[0].coord.q = 99;
		assert.equal(JSON.stringify({ state, draft }), before);
	});

	it("preserves moved token reinforcement and never claims ownership when only stripping a rival shield", () => {
		const { state, draft, coords, preview } = fixture();
		state.map[hexKey(coords[0])].control = { owner: 0, reinforced: true };
		draft.cultureMoveFrom = coords[0];
		assert.deepEqual(preview(), []);
		draft.cultureMoveTo = coords[1];
		assert.equal(preview()[0].reinforced, true);
		draft.cultureReplaceTarget = coords[2];
		state.map[hexKey(coords[2])].control = { owner: 1, reinforced: true };
		assert.equal(preview().length, 1);
		state.map[hexKey(coords[2])].control.reinforced = false;
		assert.equal(preview().length, 2);
		assert.equal(state.map[hexKey(coords[2])].control.owner, 1);
	});

	it("previews an Industry city and all Growth district types plus reinforcement", () => {
		const { draft, coords, preview } = fixture({ selectedFocus: "industry" });
		draft.cityTarget = coords[0];
		assert.equal(preview()[0].kind, "city");
		draft.selectedFocus = "growth";
		draft.growthDistricts = ALL_DISTRICTS.map((type, i) => ({ type, target: coords[i] }));
		draft.growthReinforce = [coords[0]];
		assert.deepEqual(
			preview()
				.map((p) => p.districtType)
				.filter(Boolean),
			ALL_DISTRICTS
		);
		assert.equal(preview().at(-1).kind, "reinforce");
	});

	it("previews multiple unit destinations and deployment-only orders, not unused sources", () => {
		const { draft, coords, preview } = fixture({ selectedFocus: "economy" });
		assert.deepEqual(preview(), []);
		draft.caravanActions = [
			{ unitId: "one", path: [coords[0], coords[1]] },
			{ deployAt: coords[2], path: [] },
		];
		assert.deepEqual(
			preview().map((p) => p.key),
			[hexKey(coords[1]), hexKey(coords[2])]
		);
		draft.selectedFocus = "military";
		draft.armyActions = [{ deployAt: coords[0], path: [coords[1]] }];
		assert.equal(preview()[0].kind, "army");
	});

	it("marks trade visits as temporary and never modifies a rival city", () => {
		const { state, draft, coords, preview } = fixture({ selectedFocus: "economy" });
		state.map[hexKey(coords[1])].city = { owner: 1, isCapital: false, wonders: [] };
		draft.caravanActions = [{ deployAt: coords[0], path: [coords[1]] }];
		assert.match(preview()[0].label, /returns after trade/);
		assert.equal(state.map[hexKey(coords[1])].city.owner, 1);
	});

	it("never places an army/result piece at unresolved combat or conquest destinations", () => {
		for (const hostile of ["control", "city", "district", "fort", "cityState", "barbarian", "unit"]) {
			const { state, draft, coords, preview } = fixture({ selectedFocus: "military" });
			const target = state.map[hexKey(coords[1])];
			if (hostile === "barbarian") {
				state.barbarians.push({ id: "barb", pos: coords[1] });
			} else if (hostile === "unit") {
				state.units.push({ id: "enemy", kind: "army", owner: 1, pos: coords[1] });
			} else {
				target[hostile] = hostile === "cityState" ? { conqueredBy: null } : { owner: 1 };
			}
			draft.armyActions = [{ unitId: "ours", path: [coords[1]] }];
			assert.deepEqual(preview(), [], hostile);
		}
	});

	it("clears on deselection/reset/focus switch and suppresses pending/ended/nonexistent targets", () => {
		const { state, draft, coords, preview } = fixture();
		draft.cultureTargets = [coords[0], coords[1]];
		assert.equal(preview().length, 2);
		draft.cultureTargets = [coords[0]];
		assert.equal(preview().length, 1);
		draft.selectedFocus = null;
		assert.deepEqual(preview(), []);
		draft.selectedFocus = "science";
		assert.deepEqual(preview(), []);
		draft.selectedFocus = "culture";
		state.pending = { kind: "combat" };
		assert.deepEqual(preview(), []);
		state.pending = null;
		state.ended = true;
		assert.deepEqual(preview(), []);
		state.ended = false;
		draft.cultureTargets = [{ q: 999, r: 999 }];
		assert.deepEqual(preview(), []);
		assert.deepEqual(computeActionPiecePreviews(state, 99, draft), []);
	});
});

describe("Disposable 3D action ghosts", () => {
	it("uses actual piece geometry, independent translucent materials, no shadows/picking, and releases every asset", () => {
		const { state, coords } = fixture();
		const kinds = ["control", "reinforce", "city", "army", "caravan", ...ALL_DISTRICTS];
		const previews = kinds.map((kind, i) => ({
			id: `${kind}:${i}`,
			key: hexKey(coords[i % coords.length]),
			coord: coords[i % coords.length],
			owner: 0,
			kind: ALL_DISTRICTS.includes(kind) ? "district" : kind,
			districtType: kind,
			reinforced: false,
			label: "test intention",
		}));
		const tracker = new ResourceTracker();
		const before = JSON.stringify(state);
		try {
			const group = buildActionPiecePreviews3D(freeze(state), null, previews, tracker);
			assert.equal(group.children.length, kinds.length);
			assert.equal(JSON.stringify(state), before);
			const allMeshes = meshes(group);
			assert.ok(allMeshes.length > 30);
			const geometries = new Set(allMeshes.map((mesh) => mesh.geometry));
			const materials = new Set(allMeshes.map((mesh) => mesh.material));
			for (const mesh of allMeshes) {
				assert.equal(mesh.castShadow, false);
				assert.equal(mesh.material.transparent, true);
				assert.ok(mesh.material.opacity > 0 && mesh.material.opacity < 0.7);
				assert.equal(mesh.material.depthWrite, false);
				assert.equal(mesh.userData.hexKey, undefined);
				const hits = [];
				mesh.raycast(new THREE.Raycaster(), hits);
				assert.deepEqual(hits, []);
			}
			const actualTracker = new ResourceTracker();
			try {
				const solid = actualTracker.mat(new THREE.MeshBasicMaterial({ color: "red" }));
				const actual = [
					createControlPiece3D(false, solid, solid, solid, actualTracker),
					createUnitPiece3D("army", solid, solid, solid, actualTracker),
					createUnitPiece3D("caravan", solid, solid, solid, actualTracker),
				];
				for (const [index, kind] of ["control", "army", "caravan"].entries()) {
					const ghost = group.children.find((part) => part.userData.actionPreview === kind);
					assert.deepEqual(
						meshes(ghost).map((m) => Array.from(m.geometry.attributes.position.array)),
						meshes(actual[index]).map((m) => Array.from(m.geometry.attributes.position.array))
					);
				}
				assert.equal(solid.opacity, 1);
			} finally {
				actualTracker.disposeAll();
			}
			let disposed = 0;
			for (const resource of [...geometries, ...materials]) {
				resource.addEventListener("dispose", () => {
					disposed += 1;
				});
			}
			tracker.disposeAll();
			assert.equal(disposed, geometries.size + materials.size);
			tracker.disposeAll();
			assert.equal(disposed, geometries.size + materials.size);
		} finally {
			tracker.disposeAll();
		}
	});
});
