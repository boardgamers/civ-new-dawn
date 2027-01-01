import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { initGame } from "civ-new-dawn-engine";
import * as THREE from "three";
import { animateTargetHighlights, createTargetRibbonGeometry } from "../src/lib/map3d-target-highlight.ts";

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
const { buildOverlays3D, buildBoard3D, createControlPiece3D, createHexRingGeometry, ResourceTracker } =
	await import("../src/lib/map3d-scene.ts");

function fixture(kinds = ["trade", "trade", "previewTrade"]) {
	const state = initGame(2, {}, "target-highlights");
	state.map = {};
	const highlights = new Map();
	kinds.forEach((kind, q) => {
		const key = `${q},0`;
		state.map[key] = { key, coord: { q, r: 0 }, terrain: q % 2 ? "hills" : "desert", tileId: "targets" };
		highlights.set(key, { kind });
	});
	const tracker = new ResourceTracker();
	const built = buildOverlays3D(state, highlights, [], [], new Set(), "#d9b928", null, null, true, tracker);
	return { tracker, built, state, highlights };
}

describe("Restrained 3D action target outlines", () => {
	it("keeps control, fort, mature-city, and natural-wonder status off hex perimeters", (t) => {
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
		const { tracker, state } = fixture(["target", "target", "target", "target"]);
		try {
			state.units = [];
			state.barbarians = [];
			state.map["0,0"].control = { owner: 0, reinforced: true };
			state.map["1,0"].fort = { owner: 0 };
			state.map["2,0"].city = { owner: 0, isCapital: true, wonders: [] };
			state.map["3,0"].terrain = "naturalWonder";
			state.map["1,0"].tileId = "adjacent-map-tile";
			const oldPerimeters = [
				[0.68, 0.84],
				[0.82, 0.87],
			].map(([inner, outer]) => {
				const geometry = tracker.geo(createHexRingGeometry(inner, outer));
				return Array.from(geometry.getAttribute("position").array).join(",");
			});
			const board = buildBoard3D(state, null, true, null, tracker);
			assert.equal(board.pickMeshes.length, 4, "Physical hexes remain intact and pickable");
			board.group.traverse((part) => {
				assert.notEqual(part.isLine, true, "No raised lines along outer edges or between map tiles");
				if (part.isMesh) {
					assert.ok(
						!oldPerimeters.includes(Array.from(part.geometry.getAttribute("position").array).join(",")),
						"Static status must not draw an action-like hex border"
					);
				}
			});
			const material = tracker.mat(new THREE.MeshBasicMaterial({ color: "gold" }));
			for (const reinforced of [false, true]) {
				const token = createControlPiece3D(reinforced, material, material, material, tracker);
				const bounds = new THREE.Box3().setFromObject(token);
				assert.ok(bounds.max.x < 0.55 && bounds.max.z < 0.55, "Ownership stays on the compact token");
			}
		} finally {
			tracker.disposeAll();
		}
	});
	it("closes the hex ribbon without a UV jump across the last edge", () => {
		const geometry = createTargetRibbonGeometry();
		try {
			const pos = geometry.getAttribute("position");
			const uv = geometry.getAttribute("uv");
			assert.equal(pos.count, 14);
			assert.equal(geometry.index.count, 36);
			for (let i = 0; i < 2; i++) {
				assert.ok(
					new THREE.Vector3()
						.fromBufferAttribute(pos, i)
						.distanceTo(new THREE.Vector3().fromBufferAttribute(pos, i + 12)) < 1e-6
				);
				assert.equal(uv.getX(i), 0);
				assert.equal(uv.getX(i + 12), 1);
			}
			for (let i = 0; i < 6; i++) {
				assert.ok(Math.abs(uv.getX((i + 1) * 2) - uv.getX(i * 2) - 1 / 6) < 1e-6);
			}
		} finally {
			geometry.dispose();
		}
	});

	it("shares animated materials and geometry, never hides behind terrain, and never intercepts picking", () => {
		const { tracker, built } = fixture();
		try {
			const targets = built.group.children.filter((child) => child.name.startsWith("action-target:"));
			assert.equal(targets.length, 3);
			assert.equal(built.targetMaterials.length, 2);
			assert.equal(targets[0].material, targets[1].material);
			assert.equal(targets[0].geometry, targets[2].geometry);
			for (const target of targets) {
				assert.equal(target.material.depthTest, false);
				assert.equal(target.material.depthWrite, false);
				assert.equal(target.material.toneMapped, false);
				assert.equal(target.renderOrder, 40);
				assert.ok(!built.pulsingMeshes.includes(target));
				const hits = [];
				target.raycast(new THREE.Raycaster(), hits);
				assert.deepEqual(hits, []);
			}
			const resources = new Set([...targets.map((mesh) => mesh.geometry), ...built.targetMaterials]);
			let disposed = 0;
			for (const resource of resources) {
				resource.addEventListener("dispose", () => disposed++);
			}
			tracker.disposeAll();
			assert.equal(disposed, resources.size);
		} finally {
			tracker.disposeAll();
		}
	});

	it("pulses the halo using absolute time and freezes it for reduced motion", () => {
		const { tracker, built } = fixture();
		try {
			for (const [time, reduced, expectedTime, motion] of [
				[1000, false, 1, 1],
				[2500, false, 2.5, 1],
				[3000, true, 0, 0],
				[4000, true, 0, 0],
				[4500, false, 4.5, 1],
			]) {
				animateTargetHighlights(built.targetMaterials, time, reduced);
				for (const material of built.targetMaterials) {
					assert.equal(material.uniforms.uTime.value, expectedTime);
					assert.equal(material.uniforms.uMotion.value, motion);
					assert.ok(material.uniforms.uOpacity.value >= 0.88, "Static outlines must remain visible");
				}
			}
		} finally {
			tracker.disposeAll();
		}
	});

	it("reserves outlined perimeters for action targets, not ownership or inspection", () => {
		const kinds = [
			"target",
			"selected",
			"move",
			"attack",
			"trade",
			"explore",
			"replace",
			"nuke",
			"preview",
			"previewAttack",
			"previewTrade",
			"previewExplore",
		];
		const { tracker, built, state } = fixture(kinds);
		try {
			assert.deepEqual(
				built.group.children
					.filter((child) => child.userData.highlightKind)
					.map((child) => child.userData.highlightKind),
				kinds
			);
			const owned = buildOverlays3D(state, new Map(), [], [], new Set(["0,0"]), "#d9b928", null, null, true, tracker);
			assert.equal(owned.targetMaterials.length, 0);
			assert.equal(owned.pulsingMeshes.length, 0);
			assert.equal(owned.group.children.length, 1);
			assert.equal(owned.group.children[0].geometry.type, "CircleGeometry");
			assert.equal(owned.group.children[0].name, "inspection-wash:0,0");
			const inspected = buildOverlays3D(state, new Map(), [], [], new Set(), "#d9b928", "0,0", null, true, tracker);
			assert.equal(inspected.targetMaterials.length, 0);
			assert.equal(inspected.group.children[0].geometry.type, "CircleGeometry");
		} finally {
			tracker.disposeAll();
		}
	});
});
