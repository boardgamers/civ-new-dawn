import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { LEADER_BY_ID } from "civ-new-dawn-engine";
import * as THREE from "three";
import { CITY_STYLE_BY_LEADER, createCityArchitectureFactory } from "../src/lib/map3d-city-architecture.ts";

function fixture() {
	const geometries = new Set();
	const materials = new Set();
	let released = false;
	const tracker = {
		geo(geometry) {
			geometries.add(geometry);
			return geometry;
		},
		mat(material) {
			materials.add(material);
			return material;
		},
	};
	const ivory = tracker.mat(new THREE.MeshStandardMaterial({ color: 0xf1ead7 }));
	const brass = tracker.mat(new THREE.MeshStandardMaterial({ color: 0xb69b62 }));
	const enamel = tracker.mat(new THREE.MeshStandardMaterial({ color: 0xb83c64 }));
	return {
		create: createCityArchitectureFactory(tracker, ivory, brass),
		enamel,
		geometries,
		materials,
		dispose() {
			if (released) {
				return;
			}
			released = true;
			for (const geometry of geometries) {
				geometry.dispose();
			}
			for (const material of materials) {
				material.dispose();
			}
		},
	};
}

function geometrySignature(city) {
	const hash = createHash("sha256");
	city.traverse((part) => {
		if (part.isMesh) {
			const positions = part.geometry.getAttribute("position").array;
			hash.update(Buffer.from(positions.buffer, positions.byteOffset, positions.byteLength));
		}
	});
	return hash.digest("hex");
}

describe("Civilization-specific city miniatures", () => {
	it("covers every engine leader with a distinct architectural style", () => {
		assert.deepEqual(Object.keys(CITY_STYLE_BY_LEADER).sort(), Object.keys(LEADER_BY_ID).sort());
		assert.equal(new Set(Object.values(CITY_STYLE_BY_LEADER)).size, 18);
	});

	it("builds distinct capitals and towns that fit beneath map labels and retain player colors", () => {
		const assets = fixture();
		try {
			for (const capital of [true, false]) {
				const signatures = new Set();
				for (const leader of Object.keys(LEADER_BY_ID)) {
					const city = assets.create(leader, assets.enamel, capital);
					const bounds = new THREE.Box3().setFromObject(city);
					assert.equal(city.userData.leader, leader);
					assert.equal(city.userData.capital, capital);
					assert.equal(city.userData.cityStyle, CITY_STYLE_BY_LEADER[leader]);
					assert.ok(!bounds.isEmpty(), `${leader}: missing miniature`);
					for (const component of [...bounds.min.toArray(), ...bounds.max.toArray()]) {
						assert.ok(Number.isFinite(component), `${leader}: non-finite bounds`);
					}
					assert.ok(bounds.max.y <= 1.01, `${leader}: miniature collides with its label`);
					assert.ok(
						Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x), Math.abs(bounds.min.z), Math.abs(bounds.max.z)) <=
							0.8,
						`${leader}: miniature exceeds its hex footprint`
					);
					const meshes = city.children.filter((part) => part.isMesh);
					assert.ok(meshes.length > 0 && meshes.length <= 5, `${leader}: models must be batched by material`);
					assert.ok(
						meshes.some((mesh) => mesh.material === assets.enamel),
						`${leader}: player color is missing`
					);
					assert.ok(
						meshes.every((mesh) => assets.geometries.has(mesh.geometry)),
						`${leader}: untracked geometry`
					);
					signatures.add(geometrySignature(city));
				}
				assert.equal(signatures.size, 18, "Civilizations must not share identical city models");
			}
		} finally {
			assets.dispose();
		}
	});

	it("reuses geometry without sharing mutable instances or leaking player materials", () => {
		const assets = fixture();
		try {
			const first = assets.create("hojo_tokimune", assets.enamel, true);
			const geometryCount = assets.geometries.size;
			const second = assets.create("hojo_tokimune", assets.enamel, true);
			assert.notEqual(first, second);
			assert.equal(assets.geometries.size, geometryCount);
			first.children.forEach((mesh, index) => {
				assert.notEqual(mesh, second.children[index]);
				assert.equal(mesh.geometry, second.children[index].geometry);
			});
			second.position.x = 4;
			assert.equal(first.position.x, 0);
			const rivalEnamel = new THREE.MeshStandardMaterial({ color: 0x327baa });
			assets.materials.add(rivalEnamel);
			const rival = assets.create("hojo_tokimune", rivalEnamel, true);
			assert.ok(rival.children.some((mesh) => mesh.material === rivalEnamel));
			assert.ok(rival.children.every((mesh) => mesh.material !== assets.enamel));
			let disposed = 0;
			for (const resource of [...assets.geometries, ...assets.materials]) {
				resource.addEventListener("dispose", () => {
					disposed += 1;
				});
			}
			assets.dispose();
			assert.equal(disposed, assets.geometries.size + assets.materials.size);
		} finally {
			assets.dispose();
		}
	});
});
