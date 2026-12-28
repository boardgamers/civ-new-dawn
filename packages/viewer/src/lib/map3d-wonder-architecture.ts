import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { ResourceTracker } from "./map3d-scene.js";

/** The base game and Terra Incognita's 36 individually sculpted miniatures. */
export const SUPPORTED_WONDER_IDS = [
	"stonehenge",
	"hanging_gardens",
	"colosseum",
	"chichen_itza",
	"forbidden_city",
	"taj_mahal",
	"cristo_redentor",
	"eiffel_tower",
	"sydney_opera_house",
	"colossus",
	"great_lighthouse",
	"apadana",
	"great_zimbabwe",
	"kilwa_kisiwani",
	"machu_picchu",
	"big_ben",
	"estadio_do_maracana",
	"orszaghaz",
	"petra",
	"terracotta_army",
	"jebel_barkal",
	"alhambra",
	"huey_teocalli",
	"venetian_arsenal",
	"ruhr_valley",
	"pentagon",
	"statue_of_liberty",
	"oracle",
	"great_library",
	"pyramids",
	"porcelain_tower",
	"potala_palace",
	"university_of_sankore",
	"kremlin",
	"oxford_university",
	"amundsen_scott",
] as const;

type Primitive =
	| "box"
	| "column"
	| "octagon"
	| "cone"
	| "pyramid"
	| "taper"
	| "sphere"
	| "dome"
	| "onion"
	| "gable"
	| "eave"
	| "ring"
	| "arch"
	| "sail";
type Point = readonly [number, number, number];

function gableGeometry(): THREE.BufferGeometry {
	const shape = new THREE.Shape();
	shape.moveTo(-0.5, 0);
	shape.lineTo(0.5, 0);
	shape.lineTo(0, 1);
	shape.closePath();
	const geometry = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, steps: 1 });
	geometry.translate(0, 0, -0.5);
	return geometry;
}

/** A swept four-sided roof, not a cone: lifted eaves are visible from the board camera. */
function eaveGeometry(): THREE.BufferGeometry {
	const vertices = [
		-0.5, 0.18, -0.5, 0.5, 0.18, -0.5, 0.5, 0.18, 0.5, -0.5, 0.18, 0.5, -0.28, 0.32, -0.28, 0.28, 0.32, -0.28, 0.28,
		0.32, 0.28, -0.28, 0.32, 0.28, -0.2, 1, 0, 0.2, 1, 0,
	];
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
	geometry.setIndex([
		0, 4, 1, 1, 4, 5, 1, 5, 2, 2, 5, 6, 2, 6, 3, 3, 6, 7, 3, 7, 0, 0, 7, 4, 4, 8, 5, 5, 8, 9, 5, 9, 6, 6, 9, 7, 7, 9, 8,
		7, 8, 4, 0, 1, 2, 0, 2, 3,
	]);
	geometry.computeVertexNormals();
	return geometry;
}

/** Closed, faceted sail vault. Its curved triangular section gives the opera house real shells. */
function sailGeometry(): THREE.BufferGeometry {
	const shape = new THREE.Shape();
	shape.moveTo(-0.5, 0);
	shape.quadraticCurveTo(-0.48, 0.8, 0.25, 1);
	shape.quadraticCurveTo(0.15, 0.3, 0.5, 0);
	shape.closePath();
	const geometry = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, steps: 1, curveSegments: 5 });
	geometry.translate(0, 0, -0.5);
	return geometry;
}

/**
 * One factory per board layer; returns independently transformable clones sharing GPU resources.
 * Local bounds are centered in X/Z, within [-0.49, 0.49], with the bottom at Y=0 and
 * the top at or below 1.35. Normalization is baked into geometry, so root transforms
 * remain identity. +Z is the principal facade; callers own placement and scale.
 * Ivory/brass are borrowed caller-owned materials. All newly retained geometries and
 * accent materials are registered with tracker; merge intermediates are disposed immediately.
 */
export function createWonderArchitectureFactory(
	tracker: ResourceTracker,
	ivory: THREE.Material,
	brass: THREE.Material
): (wonderId: string) => THREE.Group {
	const foliage = tracker.mat(new THREE.MeshStandardMaterial({ color: 0x4e8066, roughness: 0.78 }));
	const brick = tracker.mat(new THREE.MeshStandardMaterial({ color: 0xad7054, roughness: 0.86 }));
	const shadow = tracker.mat(new THREE.MeshStandardMaterial({ color: 0x293f43, roughness: 0.72 }));
	const water = tracker.mat(new THREE.MeshStandardMaterial({ color: 0x578f9c, roughness: 0.4, metalness: 0.15 }));
	const primitives = new Map<Primitive, THREE.BufferGeometry>();
	const templates = new Map<string, THREE.Group>();
	const supported = new Set<string>(SUPPORTED_WONDER_IDS);

	const geometry = (kind: Primitive): THREE.BufferGeometry => {
		const cached = primitives.get(kind);
		if (cached) {
			return cached;
		}
		let result: THREE.BufferGeometry;
		switch (kind) {
			case "column":
				result = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
				break;
			case "octagon":
				result = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
				break;
			case "cone":
				result = new THREE.ConeGeometry(0.5, 1, 12);
				break;
			case "pyramid":
				result = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4);
				result.rotateY(Math.PI / 4);
				break;
			case "taper":
				result = new THREE.CylinderGeometry(Math.SQRT1_2 * 0.65, Math.SQRT1_2, 1, 4);
				result.rotateY(Math.PI / 4);
				break;
			case "sphere":
				result = new THREE.SphereGeometry(0.5, 10, 6);
				break;
			case "dome":
				result = new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
				break;
			case "onion":
				result = new THREE.LatheGeometry(
					[
						new THREE.Vector2(0, 0),
						new THREE.Vector2(0.32, 0),
						new THREE.Vector2(0.5, 0.3),
						new THREE.Vector2(0.46, 0.58),
						new THREE.Vector2(0.22, 0.85),
						new THREE.Vector2(0, 1),
					],
					12
				);
				break;
			case "ring":
				result = new THREE.LatheGeometry(
					[
						new THREE.Vector2(0.38, -0.5),
						new THREE.Vector2(0.5, -0.5),
						new THREE.Vector2(0.5, 0.5),
						new THREE.Vector2(0.38, 0.5),
						new THREE.Vector2(0.38, -0.5),
					],
					32
				);
				break;
			case "arch":
				result = new THREE.TorusGeometry(0.43, 0.07, 6, 12, Math.PI);
				break;
			case "gable":
				result = gableGeometry();
				break;
			case "eave":
				result = eaveGeometry();
				break;
			case "sail":
				result = sailGeometry();
				break;
			default:
				result = new THREE.BoxGeometry(1, 1, 1);
		}
		primitives.set(kind, tracker.geo(result));
		return result;
	};

	return (wonderId) => {
		// Unknown IDs share a modest monument rather than growing an unbounded template cache.
		const key = supported.has(wonderId) ? wonderId : "__fallback__";
		const cached = templates.get(key);
		if (cached) {
			const clone = cached.clone();
			clone.name = `wonder:${wonderId}`;
			clone.userData.wonderId = wonderId;
			return clone;
		}
		const parts: THREE.Mesh[] = [];
		const add = (
			kind: Primitive,
			material: THREE.Material,
			x: number,
			y: number,
			z: number,
			w: number,
			h: number,
			d = w,
			rotation = 0
		): THREE.Mesh => {
			const mesh = new THREE.Mesh(geometry(kind), material);
			mesh.position.set(x, y, z);
			mesh.scale.set(w, h, d);
			mesh.rotation.y = rotation;
			parts.push(mesh);
			return mesh;
		};
		const box = (m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) =>
			add("box", m, x, y, z, w, h, d);
		const beam = (m: THREE.Material, a: Point, b: Point, width: number) => {
			const from = new THREE.Vector3(...a);
			const to = new THREE.Vector3(...b);
			const direction = to.clone().sub(from);
			const middle = from.add(to).multiplyScalar(0.5);
			const mesh = add("column", m, middle.x, middle.y, middle.z, width, direction.length());
			mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
			return mesh;
		};
		const column = (x: number, z: number, bottom: number, height: number, diameter = 0.045, m = ivory) => {
			add("column", m, x, bottom + height / 2, z, diameter, height);
			box(brass, x, bottom + height, z, diameter * 1.5, 0.025, diameter * 1.5);
		};
		const spire = (x: number, bottom: number, z: number, height = 0.13, width = 0.045, m = brass) =>
			add("cone", m, x, bottom + height / 2, z, width, height);
		const windows = (x: number, y: number, z: number, span: number, count: number, height = 0.07) => {
			for (let i = 0; i < count; i++) {
				box(shadow, x + ((i - (count - 1) / 2) * span) / count, y, z, (span / count) * 0.36, height, 0.012);
			}
		};
		const stairs = (x: number, z: number, width: number, count: number, rise: number, run = 0.035, bottom = 0.04) => {
			for (let i = 0; i < count; i++) {
				box(ivory, x, bottom + ((i + 1) * rise) / 2, z - i * run, width, (i + 1) * rise, run + 0.01);
			}
		};
		const crenels = (x: number, y: number, z: number, width: number, m = ivory) => {
			for (let i = -1; i <= 1; i++) {
				for (const side of [-1, 1]) {
					box(m, x + i * width * 0.35, y, z + side * width * 0.4, width * 0.22, 0.055, width * 0.22);
				}
			}
		};
		const pavilion = (x: number, z: number, y: number, width: number, height: number) => {
			box(brick, x, y + height / 2, z, width * 0.75, height, width * 0.55);
			for (const side of [-1, 1]) {
				column(x + side * width * 0.33, z + width * 0.3, y, height, 0.035);
			}
			add("eave", brass, x, y + height, z, width, height * 0.6, width * 0.8);
		};
		const steppedPyramid = (levels: number, width: number, rise: number, z = 0) => {
			for (let i = 0; i < levels; i++) {
				const w = width - i * width * 0.12;
				add("taper", ivory, 0, 0.04 + (i + 0.5) * rise, z, w, rise, w);
				box(brass, 0, 0.04 + (i + 1) * rise, z, w * 0.86, 0.014, w * 0.86);
			}
		};
		// The common shallow plinth makes the objects read as collectible board-game sculptures.
		box(ivory, 0, 0.02, 0, 0.92, 0.04, 0.82);

		switch (wonderId) {
			case "stonehenge": {
				add("column", foliage, 0, 0.045, 0, 0.8, 0.015, 0.72);
				for (let i = 0; i < 7; i++) {
					const a = (i * Math.PI * 2) / 7;
					const x = Math.sin(a) * 0.28,
						z = Math.cos(a) * 0.28;
					for (const side of [-1, 1]) {
						add(
							"box",
							ivory,
							x + Math.cos(a) * side * 0.067,
							0.22,
							z - Math.sin(a) * side * 0.067,
							0.065,
							0.34,
							0.085,
							a
						);
					}
					add("box", ivory, x, 0.405, z, 0.225, 0.065, 0.1, a);
				}
				for (const side of [-1, 1]) {
					box(ivory, side * 0.08, 0.28, -0.025, 0.07, 0.46, 0.095);
				}
				box(ivory, 0, 0.525, -0.025, 0.25, 0.07, 0.11);
				break;
			}
			case "hanging_gardens": {
				for (let level = 0; level < 3; level++) {
					const w = 0.8 - level * 0.2,
						y = 0.04 + level * 0.21;
					for (const side of [-1, 1]) {
						for (const x of [-0.32, 0, 0.32]) {
							column(x * w, side * w * 0.35, y, 0.18, 0.06);
						}
					}
					box(ivory, 0, y + 0.2, 0, w, 0.055, w * 0.8);
					box(foliage, 0, y + 0.235, 0, w * 0.94, 0.02, w * 0.74);
					for (const side of [-1, 1]) {
						for (const x of [-0.3, 0.3]) {
							add("sphere", foliage, x * w, y + 0.23, side * w * 0.35, 0.12, 0.2, 0.11);
						}
					}
				}
				pavilion(0, 0, 0.69, 0.25, 0.14);
				stairs(0, 0.39, 0.16, 5, 0.043);
				break;
			}
			case "colosseum": {
				// Three genuinely open arcades surround the sunken oval arena.
				add("column", brick, 0, 0.065, 0, 0.68, 0.03, 0.48);
				for (let level = 0; level < 3; level++) {
					const y = 0.07 + level * 0.16;
					add("ring", ivory, 0, y, 0, 0.9, 0.035, 0.68);
					for (let i = 0; i < 18; i++) {
						const a = (i * Math.PI * 2) / 18;
						add("box", ivory, Math.sin(a) * 0.414, y + 0.07, Math.cos(a) * 0.305, 0.035, 0.13, 0.055, a);
						const b = a + Math.PI / 18;
						add("arch", ivory, Math.sin(b) * 0.414, y + 0.095, Math.cos(b) * 0.305, 0.115, 0.1, 0.4, b);
					}
				}
				add("ring", brass, 0, 0.53, 0, 0.91, 0.04, 0.69);
				break;
			}
			case "chichen_itza": {
				steppedPyramid(6, 0.78, 0.09);
				box(ivory, 0, 0.68, 0, 0.24, 0.2, 0.23);
				box(brass, 0, 0.79, 0, 0.29, 0.035, 0.28);
				box(shadow, 0, 0.66, 0.122, 0.085, 0.14, 0.015);
				stairs(0, 0.4, 0.13, 12, 0.045, 0.027);
				// The second, perpendicular processional staircase is visible from oblique cameras.
				for (let i = 0; i < 10; i++) {
					box(ivory, 0.38 - i * 0.028, 0.04 + (i + 1) * 0.025, 0, 0.035, (i + 1) * 0.05, 0.12);
				}
				break;
			}
			case "forbidden_city": {
				box(brick, 0, 0.13, -0.32, 0.86, 0.18, 0.07);
				for (const side of [-1, 1]) {
					box(brick, side * 0.39, 0.13, 0, 0.07, 0.18, 0.65);
					pavilion(side * 0.32, 0.26, 0.04, 0.22, 0.21);
				}
				pavilion(0, -0.14, 0.12, 0.62, 0.28);
				pavilion(0, -0.14, 0.48, 0.4, 0.13);
				pavilion(0, 0.24, 0.04, 0.38, 0.18);
				stairs(0, 0.1, 0.24, 4, 0.025);
				break;
			}
			case "taj_mahal": {
				box(ivory, 0, 0.095, 0, 0.81, 0.11, 0.69);
				box(ivory, 0, 0.32, -0.035, 0.45, 0.35, 0.36);
				add("octagon", ivory, 0, 0.51, -0.035, 0.28, 0.09);
				add("onion", ivory, 0, 0.55, -0.035, 0.38, 0.32);
				spire(0, 0.87, -0.035, 0.09);
				box(shadow, 0, 0.29, 0.152, 0.1, 0.22, 0.012);
				add("arch", brass, 0, 0.37, 0.165, 0.14, 0.16, 0.12);
				for (const x of [-0.34, 0.34]) {
					for (const z of [-0.27, 0.27]) {
						column(x, z, 0.15, 0.5, 0.055);
						add("column", brass, x, 0.43, z, 0.08, 0.025);
						add("onion", ivory, x, 0.66, z, 0.085, 0.095);
						spire(x, 0.755, z, 0.045, 0.022);
					}
				}
				for (const x of [-0.18, 0.18]) {
					for (const z of [-0.16, 0.12]) {
						add("onion", ivory, x, 0.495, z, 0.115, 0.12);
					}
				}
				break;
			}
			case "cristo_redentor": {
				add("taper", shadow, 0, 0.13, 0, 0.42, 0.18, 0.34);
				box(ivory, 0, 0.265, 0, 0.25, 0.09, 0.22);
				add("taper", ivory, 0, 0.6, 0, 0.22, 0.59, 0.15);
				add("sphere", ivory, 0, 0.99, 0, 0.125, 0.17, 0.13);
				beam(ivory, [-0.08, 0.84, 0], [-0.38, 0.84, 0], 0.095);
				beam(ivory, [0.08, 0.84, 0], [0.38, 0.84, 0], 0.095);
				for (const side of [-1, 1]) {
					box(ivory, side * 0.41, 0.84, 0, 0.08, 0.045, 0.055);
				}
				for (const x of [-0.055, 0, 0.055]) {
					beam(brass, [x, 0.32, 0.079], [x * 0.7, 0.75, 0.055], 0.012);
				}
				break;
			}
			case "eiffel_tower": {
				// Open tapered legs and crossed struts on all four faces, never a solid cone.
				const levels = [
					[0.04, 0.34],
					[0.42, 0.19],
					[0.73, 0.1],
					[1.12, 0.025],
				] as const;
				for (let level = 0; level < levels.length - 1; level++) {
					const [y0, r0] = levels[level]!;
					const [y1, r1] = levels[level + 1]!;
					for (const sx of [-1, 1]) {
						for (const sz of [-1, 1]) {
							beam(brass, [sx * r0, y0, sz * r0], [sx * r1, y1, sz * r1], level === 0 ? 0.055 : 0.032);
						}
					}
					for (const side of [-1, 1]) {
						beam(brass, [-r0, y0, side * r0], [r1, y1, side * r1], 0.017);
						beam(brass, [r0, y0, side * r0], [-r1, y1, side * r1], 0.017);
						beam(brass, [side * r0, y0, -r0], [side * r1, y1, r1], 0.017);
						beam(brass, [side * r0, y0, r0], [side * r1, y1, -r1], 0.017);
					}
				}
				box(brass, 0, 0.42, 0, 0.46, 0.045, 0.46);
				box(brass, 0, 0.73, 0, 0.27, 0.035, 0.27);
				box(brass, 0, 1.12, 0, 0.095, 0.03, 0.095);
				spire(0, 1.135, 0, 0.2, 0.032);
				break;
			}
			case "sydney_opera_house": {
				box(water, 0, 0.045, 0, 0.9, 0.015, 0.8);
				box(brick, 0, 0.09, 0, 0.8, 0.09, 0.64);
				for (const z of [-0.17, 0.17]) {
					for (let i = 0; i < 3; i++) {
						const x = -0.23 + i * 0.22;
						box(shadow, x, 0.19, z, 0.22, 0.14, 0.23);
						add("sail", ivory, x, 0.23, z, 0.36, 0.47 - i * 0.105, 0.26, Math.PI);
					}
				}
				stairs(0.24, 0.34, 0.27, 3, 0.03);
				break;
			}
			case "colossus": {
				box(water, 0, 0.05, 0, 0.88, 0.02, 0.76);
				for (const side of [-1, 1]) {
					box(ivory, side * 0.17, 0.15, 0, 0.22, 0.18, 0.28);
					box(brass, side * 0.17, 0.26, 0.04, 0.11, 0.055, 0.18);
					beam(brass, [side * 0.17, 0.28, 0], [side * 0.085, 0.62, 0], 0.095);
				}
				add("taper", brass, 0, 0.67, 0, 0.25, 0.15, 0.17);
				add("sphere", brass, 0, 0.82, 0, 0.25, 0.3, 0.16);
				column(0, 0, 0.95, 0.045, 0.055, brass);
				add("sphere", brass, 0, 1.055, 0, 0.14, 0.17, 0.14);
				beam(brass, [-0.095, 0.9, 0], [-0.23, 1.05, 0], 0.075);
				beam(brass, [-0.23, 1.05, 0], [-0.24, 1.22, 0], 0.06);
				beam(brass, [0.095, 0.9, 0], [0.24, 0.72, 0.02], 0.075);
				beam(brass, [0.24, 0.72, 0.02], [0.17, 0.64, 0.08], 0.06);
				add("dome", brass, -0.24, 1.21, 0, 0.13, 0.09);
				spire(-0.24, 1.25, 0, 0.09, 0.065, brick);
				// Helios' radiating crown distinguishes the bronze athlete from Liberty's robe.
				for (let i = 0; i < 5; i++) {
					const a = (i - 2) * 0.52;
					beam(
						brass,
						[Math.sin(a) * 0.055, 1.08 + Math.cos(a) * 0.05, 0],
						[Math.sin(a) * 0.105, 1.08 + Math.cos(a) * 0.105, 0],
						0.017
					);
				}
				break;
			}
			case "great_lighthouse": {
				box(water, 0, 0.05, 0, 0.88, 0.02, 0.76);
				box(ivory, 0, 0.12, 0, 0.56, 0.12, 0.47);
				add("taper", ivory, 0, 0.41, 0, 0.38, 0.5, 0.34);
				box(brass, 0, 0.68, 0, 0.36, 0.045, 0.32);
				add("octagon", ivory, 0, 0.83, 0, 0.23, 0.27);
				add("column", brass, 0, 0.98, 0, 0.26, 0.035);
				for (const x of [-0.065, 0.065]) {
					for (const z of [-0.065, 0.065]) {
						column(x, z, 1, 0.14, 0.028);
					}
				}
				add("sphere", brass, 0, 1.07, 0, 0.085, 0.11);
				add("dome", ivory, 0, 1.15, 0, 0.24, 0.2);
				spire(0, 1.25, 0, 0.07);
				windows(0, 0.49, 0.15, 0.2, 2, 0.11);
				break;
			}
			case "apadana": {
				box(ivory, 0, 0.1, -0.04, 0.8, 0.12, 0.62);
				// Persepolis' forest of slender columns with transverse bull capitals.
				for (const x of [-0.29, -0.1, 0.1, 0.29]) {
					for (const z of [-0.24, -0.04, 0.16]) {
						column(x, z, 0.16, 0.43, 0.045);
						box(brass, x, 0.62, z, 0.11, 0.035, 0.04);
						for (const side of [-1, 1]) {
							add("sphere", brass, x + side * 0.045, 0.65, z, 0.04, 0.055, 0.035);
						}
					}
				}
				for (const side of [-1, 1]) {
					box(ivory, side * 0.35, 0.3, -0.3, 0.1, 0.28, 0.1);
				}
				stairs(0, 0.38, 0.52, 4, 0.03, 0.04);
				break;
			}
			case "great_zimbabwe": {
				add("ring", ivory, 0, 0.24, 0, 0.87, 0.38, 0.7);
				add("ring", brass, 0, 0.41, 0, 0.88, 0.035, 0.71);
				add("cone", brick, -0.1, 0.36, -0.025, 0.26, 0.62);
				add("ring", ivory, 0.15, 0.15, 0.06, 0.29, 0.17, 0.25);
				box(shadow, 0.07, 0.17, 0.35, 0.085, 0.25, 0.015);
				break;
			}
			case "kilwa_kisiwani": {
				box(water, 0, 0.045, 0, 0.88, 0.015, 0.78);
				box(ivory, -0.08, 0.19, -0.04, 0.62, 0.29, 0.5);
				for (const x of [-0.27, -0.08, 0.11]) {
					for (const z of [-0.18, 0.08]) {
						add("dome", ivory, x, 0.34, z, 0.19, 0.23);
					}
				}
				for (const x of [-0.28, -0.08, 0.12]) {
					box(shadow, x, 0.18, 0.217, 0.095, 0.19, 0.012);
					add("arch", brass, x, 0.25, 0.225, 0.12, 0.11, 0.15);
				}
				add("octagon", ivory, 0.32, 0.33, -0.2, 0.14, 0.56);
				add("dome", brass, 0.32, 0.62, -0.2, 0.17, 0.18);
				box(ivory, 0.3, 0.13, 0.2, 0.2, 0.16, 0.18);
				crenels(0.3, 0.24, 0.2, 0.2);
				break;
			}
			case "machu_picchu": {
				for (let i = 0; i < 4; i++) {
					const width = 0.84 - i * 0.12;
					box(ivory, 0, 0.08 + i * 0.075, -i * 0.04, width, 0.075, 0.68 - i * 0.12);
					box(foliage, 0, 0.12 + i * 0.075, -i * 0.04, width * 0.97, 0.015, 0.65 - i * 0.12);
				}
				add("cone", foliage, 0.18, 0.49, -0.23, 0.34, 0.8, 0.27);
				for (const x of [-0.24, -0.04, 0.16]) {
					box(ivory, x, 0.41, 0.01, 0.15, 0.17, 0.17);
					add("gable", brick, x, 0.495, 0.01, 0.17, 0.12, 0.19);
					box(shadow, x, 0.39, 0.1, 0.045, 0.12, 0.014);
				}
				stairs(-0.28, 0.34, 0.09, 8, 0.037, 0.037);
				break;
			}
			case "big_ben": {
				box(ivory, -0.1, 0.22, -0.06, 0.64, 0.36, 0.33);
				add("gable", shadow, -0.1, 0.4, -0.06, 0.68, 0.16, 0.36);
				windows(-0.16, 0.25, 0.112, 0.48, 6, 0.17);
				box(ivory, 0.23, 0.52, 0.1, 0.23, 0.96, 0.23);
				for (const y of [0.28, 0.5, 0.72, 1]) {
					box(brass, 0.23, y, 0.1, 0.26, 0.025, 0.26);
				}
				for (let face = 0; face < 4; face++) {
					const a = (face * Math.PI) / 2;
					const cx = 0.23 + Math.sin(a) * 0.123,
						cz = 0.1 + Math.cos(a) * 0.123;
					const clock = add("column", ivory, cx, 0.87, cz, 0.16, 0.016);
					clock.rotation.set(Math.PI / 2, 0, -a);
					const hx = cx + Math.sin(a) * 0.012,
						hz = cz + Math.cos(a) * 0.012;
					beam(shadow, [hx, 0.87, hz], [hx, 0.925, hz], 0.012);
					beam(shadow, [hx, 0.87, hz], [hx + Math.cos(a) * 0.04, 0.85, hz - Math.sin(a) * 0.04], 0.012);
				}
				add("pyramid", shadow, 0.23, 1.14, 0.1, 0.29, 0.27);
				spire(0.23, 1.275, 0.1, 0.065);
				break;
			}
			case "estadio_do_maracana": {
				add("column", foliage, 0, 0.075, 0, 0.75, 0.05, 0.55);
				for (let i = 0; i < 3; i++) {
					add("ring", i === 2 ? ivory : brass, 0, 0.11 + i * 0.065, 0, 0.77 + i * 0.055, 0.065, 0.55 + i * 0.055);
				}
				add("ring", ivory, 0, 0.32, 0, 0.92, 0.045, 0.72);
				for (let i = 0; i < 24; i++) {
					const a = (i * Math.PI) / 12;
					column(Math.sin(a) * 0.43, Math.cos(a) * 0.33, 0.04, 0.26, 0.02);
				}
				for (const side of [-1, 1]) {
					box(ivory, 0, 0.108, side * 0.19, 0.3, 0.008, 0.012);
					box(ivory, side * 0.15, 0.108, 0, 0.012, 0.008, 0.38);
					box(ivory, 0, 0.145, side * 0.19, 0.11, 0.012, 0.025);
				}
				box(ivory, 0, 0.11, 0, 0.3, 0.009, 0.012);
				add("ring", ivory, 0, 0.11, 0, 0.085, 0.009);
				break;
			}
			case "orszaghaz": {
				box(ivory, 0, 0.24, 0, 0.85, 0.39, 0.34);
				add("gable", brick, 0, 0.435, 0, 0.88, 0.18, 0.36);
				add("octagon", ivory, 0, 0.53, 0, 0.27, 0.27);
				add("dome", brick, 0, 0.665, 0, 0.31, 0.42);
				spire(0, 0.875, 0, 0.13);
				for (const x of [-0.37, -0.24, 0.24, 0.37]) {
					box(ivory, x, 0.34, 0.16, 0.07, 0.6, 0.09);
					spire(x, 0.64, 0.16, 0.19, 0.1);
				}
				windows(0, 0.26, 0.178, 0.79, 11, 0.18);
				stairs(0, 0.36, 0.24, 4, 0.03);
				break;
			}
			case "petra": {
				// Treasury facade inset into a rose sandstone cliff, with the upper central tholos.
				add("taper", brick, 0, 0.43, -0.16, 0.84, 0.78, 0.39);
				box(shadow, 0, 0.35, 0.045, 0.44, 0.52, 0.018);
				for (const x of [-0.26, -0.16, 0.16, 0.26]) {
					column(x, 0.13, 0.08, 0.27, 0.045);
					column(x, 0.13, 0.43, 0.2, 0.04);
				}
				box(ivory, 0, 0.38, 0.13, 0.62, 0.055, 0.13);
				add("gable", ivory, 0, 0.408, 0.13, 0.58, 0.12, 0.15);
				column(0, 0.16, 0.49, 0.21, 0.105);
				add("cone", brass, 0, 0.75, 0.16, 0.19, 0.12);
				spire(0, 0.81, 0.16, 0.075);
				for (const side of [-1, 1]) {
					add("gable", ivory, side * 0.23, 0.66, 0.13, 0.18, 0.1, 0.15);
				}
				stairs(0, 0.32, 0.61, 3, 0.025);
				break;
			}
			case "terracotta_army": {
				box(brick, 0, 0.065, 0, 0.83, 0.05, 0.72);
				for (const x of [-0.3, -0.1, 0.1, 0.3]) {
					for (const z of [-0.23, 0, 0.23]) {
						for (const side of [-1, 1]) {
							box(brick, x + side * 0.027, 0.16, z, 0.035, 0.14, 0.045);
						}
						add("taper", brick, x, 0.295, z, 0.115, 0.17, 0.085);
						add("sphere", brick, x, 0.425, z, 0.085, 0.1, 0.08);
						add("sphere", shadow, x, 0.48, z - 0.01, 0.037, 0.04);
						beam(brick, [x - 0.045, 0.34, z], [x - 0.08, 0.28, z + 0.04], 0.035);
						beam(brass, [x - 0.085, 0.1, z + 0.05], [x - 0.085, 0.53, z + 0.05], 0.012);
					}
				}
				break;
			}
			case "jebel_barkal": {
				add("taper", brick, 0, 0.43, -0.16, 0.67, 0.78, 0.39);
				box(brick, 0, 0.82, -0.16, 0.45, 0.05, 0.27);
				// The detached needle beside the flat-topped sacred mountain.
				add("taper", brick, 0.34, 0.39, -0.04, 0.105, 0.69, 0.12);
				for (const x of [-0.28, -0.05, 0.18]) {
					add("pyramid", ivory, x, 0.23, 0.24, 0.19, 0.38);
					add("pyramid", brass, x, 0.405, 0.24, 0.03, 0.06);
				}
				break;
			}
			case "alhambra": {
				box(foliage, 0, 0.05, 0, 0.76, 0.02, 0.64);
				box(water, 0, 0.065, 0.05, 0.12, 0.015, 0.37);
				for (const side of [-1, 1]) {
					box(brick, side * 0.29, 0.22, 0, 0.18, 0.35, 0.62);
					add("gable", brass, side * 0.29, 0.4, 0, 0.21, 0.13, 0.65);
					for (const z of [-0.25, 0.25]) {
						box(brick, side * 0.31, 0.3, z, 0.19, 0.52, 0.19);
						crenels(side * 0.31, 0.585, z, 0.2, brick);
					}
				}
				box(brick, 0, 0.22, -0.27, 0.52, 0.35, 0.14);
				for (let i = 0; i < 5; i++) {
					column((i - 2) * 0.08, 0.25, 0.07, 0.2, 0.03);
				}
				box(ivory, 0, 0.29, 0.25, 0.43, 0.045, 0.09);
				break;
			}
			case "huey_teocalli": {
				steppedPyramid(4, 0.78, 0.12, -0.04);
				for (const side of [-1, 1]) {
					box(ivory, side * 0.13, 0.65, -0.04, 0.2, 0.26, 0.24);
					box(side < 0 ? water : brick, side * 0.13, 0.79, -0.04, 0.24, 0.045, 0.28);
					box(brass, side * 0.13, 0.85, -0.08, 0.19, 0.09, 0.06);
					box(shadow, side * 0.13, 0.62, 0.085, 0.07, 0.16, 0.012);
					stairs(side * 0.13, 0.39, 0.14, 10, 0.048, 0.033);
				}
				break;
			}
			case "venetian_arsenal": {
				box(water, 0, 0.05, 0.1, 0.85, 0.02, 0.59);
				for (const side of [-1, 1]) {
					box(brick, side * 0.31, 0.24, -0.03, 0.19, 0.39, 0.51);
					add("gable", brass, side * 0.31, 0.435, -0.03, 0.22, 0.14, 0.54);
					box(brick, side * 0.17, 0.32, 0.23, 0.14, 0.55, 0.15);
					crenels(side * 0.17, 0.62, 0.23, 0.15, brick);
				}
				box(ivory, 0, 0.42, 0.23, 0.23, 0.07, 0.12);
				add("arch", ivory, 0, 0.3, 0.23, 0.22, 0.23, 0.65);
				box(brick, 0, 0.22, -0.28, 0.5, 0.35, 0.16);
				add("gable", brass, 0, 0.4, -0.28, 0.52, 0.19, 0.18);
				// A tiny ship in the dock explains the otherwise castle-like complex.
				add("sphere", shadow, 0, 0.1, 0.05, 0.12, 0.07, 0.31);
				beam(brass, [0, 0.11, 0.04], [0, 0.37, 0.04], 0.015);
				break;
			}
			case "ruhr_valley": {
				for (const x of [-0.26, 0, 0.26]) {
					box(brick, x, 0.2, 0.1, 0.23, 0.3, 0.45);
					add("gable", shadow, x, 0.35, 0.1, 0.25, 0.14, 0.47);
					windows(x, 0.23, 0.332, 0.19, 3, 0.11);
				}
				for (let i = 0; i < 3; i++) {
					const x = -0.28 + i * 0.24,
						h = 0.83 - i * 0.13;
					add("column", brick, x, 0.04 + h / 2, -0.23, 0.085, h);
					add("ring", brass, x, h + 0.03, -0.23, 0.105, 0.04);
				}
				beam(brass, [-0.37, 0.52, -0.14], [0.35, 0.52, -0.14], 0.05);
				break;
			}
			case "pentagon": {
				// Five wings and a genuinely empty pentagonal courtyard, rather than a solid prism.
				for (let i = 0; i < 5; i++) {
					const a = (i * Math.PI * 2) / 5;
					const x = Math.sin(a) * 0.285,
						z = Math.cos(a) * 0.285;
					add("box", ivory, x, 0.17, z, 0.46, 0.25, 0.16, a);
					add("box", shadow, x, 0.305, z, 0.47, 0.025, 0.175, a);
					for (let j = -2; j <= 2; j++) {
						for (const y of [0.125, 0.22]) {
							add(
								"box",
								shadow,
								x + Math.cos(a) * j * 0.075 + Math.sin(a) * 0.083,
								y,
								z - Math.sin(a) * j * 0.075 + Math.cos(a) * 0.083,
								0.035,
								0.045,
								0.012,
								a
							);
						}
					}
				}
				add("column", foliage, 0, 0.05, 0, 0.28, 0.015);
				break;
			}
			case "statue_of_liberty": {
				box(water, 0, 0.05, 0, 0.88, 0.02, 0.76);
				add("taper", ivory, 0, 0.17, 0, 0.39, 0.22, 0.35);
				box(ivory, 0, 0.335, 0, 0.24, 0.13, 0.22);
				box(brass, 0, 0.41, 0, 0.29, 0.035, 0.26);
				add("taper", foliage, 0, 0.68, 0, 0.25, 0.5, 0.18);
				add("sphere", foliage, 0, 1, 0, 0.13, 0.16, 0.13);
				beam(foliage, [-0.08, 0.88, 0], [-0.19, 1.05, 0], 0.075);
				beam(foliage, [-0.19, 1.05, 0], [-0.22, 1.19, 0], 0.055);
				column(-0.22, 0, 1.18, 0.09, 0.035, brass);
				add("onion", brass, -0.22, 1.265, 0, 0.075, 0.085);
				beam(foliage, [0.07, 0.87, 0], [0.16, 0.73, 0.07], 0.075);
				const tablet = box(foliage, 0.14, 0.78, 0.105, 0.1, 0.18, 0.04);
				tablet.rotation.z = -0.25;
				for (let i = -3; i <= 3; i++) {
					const a = i * 0.4;
					beam(
						foliage,
						[Math.sin(a) * 0.05, 1.03 + Math.cos(a) * 0.04, 0],
						[Math.sin(a) * 0.13, 1.03 + Math.cos(a) * 0.13, 0],
						0.017
					);
				}
				break;
			}
			case "oracle": {
				add("column", ivory, 0, 0.09, 0, 0.64, 0.1);
				add("column", ivory, 0, 0.16, 0, 0.54, 0.04);
				for (let i = 0; i < 10; i++) {
					const a = (i * Math.PI) / 5;
					column(Math.sin(a) * 0.215, Math.cos(a) * 0.215, 0.18, 0.36, 0.045);
				}
				add("ring", brass, 0, 0.565, 0, 0.57, 0.06);
				add("cone", ivory, 0, 0.72, 0, 0.65, 0.26);
				spire(0, 0.85, 0, 0.1);
				stairs(0, 0.37, 0.23, 3, 0.04);
				break;
			}
			case "great_library": {
				box(ivory, 0, 0.105, 0, 0.8, 0.13, 0.62);
				box(ivory, 0, 0.35, -0.12, 0.67, 0.36, 0.34);
				for (const x of [-0.29, -0.175, -0.06, 0.06, 0.175, 0.29]) {
					column(x, 0.22, 0.17, 0.35, 0.045);
				}
				box(brass, 0, 0.55, 0, 0.77, 0.06, 0.59);
				add("gable", ivory, 0, 0.58, 0, 0.8, 0.21, 0.63);
				// Side archive wings, unlike the Oracle's circular open sanctuary.
				for (const side of [-1, 1]) {
					box(ivory, side * 0.35, 0.28, -0.11, 0.15, 0.27, 0.41);
					windows(side * 0.35, 0.31, 0.102, 0.12, 2, 0.1);
				}
				stairs(0, 0.4, 0.43, 4, 0.032);
				break;
			}
			case "pyramids": {
				for (const [x, z, w, h] of [
					[-0.16, -0.1, 0.52, 0.58],
					[0.25, 0.13, 0.34, 0.38],
					[-0.26, 0.27, 0.19, 0.21],
				]) {
					add("pyramid", ivory, x!, 0.04 + h! / 2, z!, w!, h!);
					add("pyramid", brass, x!, 0.04 + h! * 0.945, z!, w! * 0.11, h! * 0.11);
				}
				break;
			}
			case "porcelain_tower": {
				add("octagon", ivory, 0, 0.08, 0, 0.54, 0.08);
				for (let i = 0; i < 7; i++) {
					const width = 0.43 - i * 0.035,
						y = 0.12 + i * 0.15;
					add("octagon", ivory, 0, y + 0.065, 0, width * 0.62, 0.13);
					add("eave", brass, 0, y + 0.115, 0, width, 0.075, width);
					windows(0, y + 0.065, width * 0.3, width * 0.4, 2, 0.055);
				}
				spire(0, 1.21, 0, 0.13, 0.055);
				break;
			}
			case "potala_palace": {
				add("taper", shadow, 0, 0.14, 0, 0.86, 0.2, 0.67);
				for (const side of [-1, 1]) {
					add("taper", ivory, side * 0.27, 0.35, 0, 0.28, 0.42, 0.49);
					box(brass, side * 0.27, 0.57, 0, 0.23, 0.03, 0.37);
					for (const y of [0.27, 0.38, 0.49]) {
						windows(side * 0.27, y, 0.238 - (y - 0.2) * 0.15, 0.18, 3, 0.055);
					}
				}
				add("taper", brick, 0, 0.49, -0.05, 0.4, 0.65, 0.46);
				for (const y of [0.38, 0.5, 0.62, 0.73]) {
					windows(0, y, 0.16 - (y - 0.3) * 0.1, 0.27, 4, 0.06);
				}
				for (const x of [-0.11, 0.11]) {
					pavilion(x, -0.05, 0.815, 0.2, 0.07);
				}
				stairs(0.31, 0.36, 0.1, 9, 0.025, 0.031);
				break;
			}
			case "university_of_sankore": {
				box(brick, 0, 0.19, 0, 0.78, 0.3, 0.58);
				add("taper", brick, 0, 0.47, -0.08, 0.3, 0.85, 0.3);
				spire(0, 0.895, -0.08, 0.075, 0.065, ivory);
				for (const x of [-0.32, -0.16, 0.16, 0.32]) {
					add("taper", brick, x, 0.25, 0.26, 0.095, 0.43, 0.16);
					spire(x, 0.465, 0.26, 0.06, 0.04, ivory);
				}
				// Projecting timber toron, the defining Sudano-Sahelian construction detail.
				for (const y of [0.39, 0.5, 0.61, 0.72, 0.83]) {
					for (const x of [-0.065, 0.065]) {
						box(shadow, x, y, 0.05, 0.022, 0.025, 0.14);
					}
				}
				box(shadow, 0, 0.16, 0.301, 0.105, 0.23, 0.015);
				break;
			}
			case "kremlin": {
				for (const side of [-1, 1]) {
					box(brick, side * 0.32, 0.2, 0, 0.09, 0.31, 0.62);
					for (const z of [-0.26, 0.26]) {
						box(brick, side * 0.32, 0.33, z, 0.16, 0.58, 0.16);
						add("pyramid", foliage, side * 0.32, 0.75, z, 0.2, 0.26);
						spire(side * 0.32, 0.88, z, 0.06);
					}
				}
				box(brick, 0, 0.18, 0.28, 0.59, 0.27, 0.08);
				for (let i = -3; i <= 3; i++) {
					box(brick, i * 0.085, 0.35, 0.28, 0.04, 0.07, 0.09);
				}
				box(ivory, 0, 0.27, -0.08, 0.36, 0.45, 0.34);
				for (const [x, z, y, w] of [
					[0, -0.08, 0.65, 0.17],
					[-0.12, 0.02, 0.52, 0.12],
					[0.12, 0.02, 0.52, 0.12],
				]) {
					column(x!, z!, 0.49, y! - 0.49, w! * 0.7);
					add("onion", brass, x!, y!, z!, w!, w! * 1.15);
				}
				break;
			}
			case "oxford_university": {
				// A Gothic quadrangle, gate tower and corner pinnacles; the lawn stays open.
				box(foliage, 0, 0.05, 0, 0.48, 0.015, 0.43);
				for (const side of [-1, 1]) {
					box(ivory, side * 0.32, 0.23, 0, 0.17, 0.37, 0.67);
					add("gable", shadow, side * 0.32, 0.415, 0, 0.2, 0.14, 0.7);
					box(ivory, 0, 0.23, side * 0.28, 0.61, 0.37, 0.15);
					const roof = add("gable", shadow, 0, 0.415, side * 0.28, 0.18, 0.14, 0.65);
					roof.rotation.y = Math.PI / 2;
				}
				box(ivory, 0, 0.4, 0.28, 0.22, 0.71, 0.2);
				crenels(0, 0.78, 0.28, 0.23);
				for (const x of [-0.09, 0.09]) {
					for (const z of [0.2, 0.36]) {
						spire(x, 0.79, z, 0.12, 0.045);
					}
				}
				box(shadow, 0, 0.16, 0.386, 0.09, 0.23, 0.012);
				windows(0, 0.57, 0.386, 0.15, 2, 0.14);
				windows(0, 0.26, 0.362, 0.75, 9, 0.13);
				break;
			}
			case "amundsen_scott": {
				// Elevated polar research modules, geodesic radome and a communications mast.
				for (const x of [-0.3, 0.05]) {
					for (const z of [-0.21, 0.21]) {
						beam(brass, [x - 0.06, 0.04, z], [x - 0.06, 0.2, z], 0.03);
						beam(brass, [x + 0.06, 0.04, z], [x + 0.06, 0.2, z], 0.03);
					}
					box(shadow, x, 0.3, 0, 0.24, 0.22, 0.57);
					box(ivory, x, 0.42, 0, 0.27, 0.035, 0.61);
					windows(x, 0.32, 0.291, 0.21, 3, 0.06);
				}
				box(ivory, -0.125, 0.27, 0, 0.2, 0.1, 0.1);
				add("dome", ivory, 0.3, 0.04, -0.16, 0.24, 0.3);
				beam(brass, [0.29, 0.04, 0.2], [0.29, 0.78, 0.2], 0.022);
				beam(brass, [0.17, 0.65, 0.2], [0.4, 0.65, 0.2], 0.015);
				for (const side of [-1, 1]) {
					beam(brass, [0.29, 0.6, 0.2], [0.29 + side * 0.13, 0.04, 0.29], 0.009);
				}
				break;
			}
			default: {
				box(ivory, 0, 0.1, 0, 0.38, 0.12, 0.34);
				add("taper", ivory, 0, 0.35, 0, 0.16, 0.38, 0.16);
				add("pyramid", brass, 0, 0.59, 0, 0.11, 0.1);
			}
		}

		const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
		for (const part of parts) {
			part.updateMatrix();
			const transformed = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
			for (const attribute of Object.keys(transformed.attributes)) {
				if (attribute !== "position" && attribute !== "normal") {
					transformed.deleteAttribute(attribute);
				}
			}
			transformed.applyMatrix4(part.matrix);
			const material = part.material as THREE.Material;
			const batch = byMaterial.get(material) ?? [];
			batch.push(transformed);
			byMaterial.set(material, batch);
		}
		const result = new THREE.Group();
		result.name = `wonder:${wonderId}`;
		result.userData.wonderId = wonderId;
		for (const [material, geometries] of byMaterial) {
			const merged = mergeGeometries(geometries);
			for (const temporary of geometries) {
				temporary.dispose();
			}
			if (merged) {
				const mesh = new THREE.Mesh(tracker.geo(merged), material);
				mesh.castShadow = true;
				mesh.receiveShadow = true;
				result.add(mesh);
			}
		}
		// Bake one uniform fitting transform into every batch; do not distort statues or domes.
		const bounds = new THREE.Box3().setFromObject(result);
		const size = bounds.getSize(new THREE.Vector3());
		const center = bounds.getCenter(new THREE.Vector3());
		const fit = Math.min(1, 0.98 / size.x, 0.98 / size.z, 1.35 / size.y);
		for (const child of result.children) {
			const mesh = child as THREE.Mesh<THREE.BufferGeometry>;
			mesh.geometry.translate(-center.x, -bounds.min.y, -center.z);
			mesh.geometry.scale(fit, fit, fit);
			mesh.geometry.computeBoundingBox();
			mesh.geometry.computeBoundingSphere();
		}
		templates.set(key, result);
		return result.clone();
	};
}
