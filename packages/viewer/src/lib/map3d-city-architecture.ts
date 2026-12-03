import type { LeaderId } from "civ-new-dawn-engine";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { ResourceTracker } from "./map3d-scene.js";

/** Deliberately exhaustive: a new engine civilization must choose its own architectural language. */
export const CITY_STYLE_BY_LEADER = {
	teddy_roosevelt: "capitol",
	montezuma: "aztec-temple",
	cleopatra: "pylon-temple",
	catherine_de_medici: "chateau",
	hojo_tokimune: "japanese-castle",
	trajan: "roman-forum",
	tomyris: "steppe-yurts",
	gilgamesh: "ziggurat",
	qin_shi_huang: "chinese-pavilion",
	victoria: "english-castle",
	tamar: "georgian-church",
	pachacuti: "inca-terraces",
	gitarja: "meru-shrine",
	wilhelmina: "dutch-gables",
	amanitore: "nubian-pyramids",
	suleiman: "ottoman-palace",
	jadwiga: "polish-hall",
	shaka: "zulu-kraal",
} as const satisfies Record<LeaderId, string>;

/** Hipped roof with a real ridge; the Chinese variant sweeps its eave corners upward. */
function roofGeometry(upturned: boolean): THREE.BufferGeometry {
	const positions: number[] = [];
	const indices: number[] = [];
	const rim = [
		[-0.5, -0.5],
		[-0.5, 0],
		[-0.5, 0.5],
		[0, 0.5],
		[0.5, 0.5],
		[0.5, 0],
		[0.5, -0.5],
		[0, -0.5],
	];
	for (let ring = 0; ring < 3; ring += 1) {
		for (let i = 0; i < rim.length; i += 1) {
			const [x, z] = rim[i]!;
			const sx = ring === 0 ? 1 : ring === 1 ? 0.72 : 0.48;
			const sz = ring === 0 ? 1 : ring === 1 ? 0.72 : 0.025;
			const y = ring === 0 ? (upturned && i % 2 === 0 ? 0.25 : 0) : ring === 1 ? 0.27 : 1;
			positions.push(x! * sx, y, z! * sz);
		}
	}
	for (let ring = 0; ring < 2; ring += 1) {
		for (let i = 0; i < 8; i += 1) {
			const a = ring * 8 + i;
			const b = ring * 8 + ((i + 1) % 8);
			indices.push(a, b, a + 8, b, b + 8, a + 8);
		}
	}
	for (let i = 1; i < 7; i += 1) {
		indices.push(16, 16 + i, 17 + i);
	}
	// Close the underside: projecting eaves are visible from the low camera presets.
	for (let i = 1; i < 7; i += 1) {
		indices.push(0, i + 1, i);
	}
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
	geometry.setIndex(indices);
	geometry.computeVertexNormals();
	return geometry;
}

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

/**
 * One factory per board layer. Unit primitives and the finished templates are shared,
 * and each miniature is batched by glaze (normally four draws, not dozens of buildings).
 * All retained GPU resources belong to the board's ResourceTracker.
 */
export function createCityArchitectureFactory(
	tracker: ResourceTracker,
	ivory: THREE.Material,
	brass: THREE.Material
): (leader: LeaderId, enamel: THREE.Material, capital: boolean) => THREE.Group {
	const shadow = tracker.mat(new THREE.MeshStandardMaterial({ color: 0x29403e, roughness: 0.7 }));
	const brick = tracker.mat(new THREE.MeshStandardMaterial({ color: 0xb5846e, roughness: 0.84 }));
	const primitives = new Map<string, THREE.BufferGeometry>();
	const templates = new Map<string, THREE.Group>();
	const geometry = (kind: string): THREE.BufferGeometry => {
		let result = primitives.get(kind);
		if (result) {
			return result;
		}
		switch (kind) {
			case "column":
				result = new THREE.CylinderGeometry(0.48, 0.5, 1, 10);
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
			case "pylon":
				result = new THREE.CylinderGeometry(Math.SQRT1_2 * 0.74, Math.SQRT1_2, 1, 4);
				result.rotateY(Math.PI / 4);
				break;
			case "dome":
				result = new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
				break;
			case "ring":
				result = new THREE.TorusGeometry(0.46, 0.04, 6, 20);
				result.rotateX(Math.PI / 2);
				break;
			case "hip":
				result = roofGeometry(false);
				break;
			case "sweep":
				result = roofGeometry(true);
				break;
			case "gable":
				result = gableGeometry();
				break;
			default:
				result = new THREE.BoxGeometry(1, 1, 1);
		}
		primitives.set(kind, tracker.geo(result));
		return result;
	};

	return (leader, enamel, capital) => {
		const key = `${leader}:${capital}:${enamel.uuid}`;
		const cached = templates.get(key);
		if (cached) {
			return cached.clone();
		}
		const parts: THREE.Mesh[] = [];
		const add = (
			kind: string,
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
		const roof = (kind: "hip" | "sweep" | "gable", x: number, y: number, z: number, w: number, h: number, d: number) =>
			add(kind, enamel, x, y, z, w, h, d);
		const column = (x: number, z: number, bottom: number, h: number, diameter = 0.045) => {
			add("column", ivory, x, bottom + h / 2, z, diameter, h);
			box(brass, x, bottom + h, z, diameter * 1.4, 0.022, diameter * 1.4);
		};
		const windows = (x: number, y: number, z: number, span: number, count: number, h = 0.065) => {
			for (let i = 0; i < count; i += 1) {
				box(shadow, x + ((i - (count - 1) / 2) * span) / count, y, z, 0.025, h, 0.009);
			}
		};
		const stairs = (x: number, z: number, width: number, count: number, rise: number, run = 0.036) => {
			for (let i = 0; i < count; i += 1) {
				box(ivory, x, ((i + 1) * rise) / 2, z - i * run, width, (i + 1) * rise, run + 0.006);
			}
		};
		const finial = (x: number, y: number, z: number, height = 0.09) => {
			add("cone", brass, x, y + height / 2, z, 0.034, height);
		};
		const crenels = (x: number, y: number, z: number, width: number) => {
			for (let i = 0; i < 3; i += 1) {
				for (const side of [-1, 1]) {
					box(ivory, x + (i - 1) * width * 0.36, y, z + side * width * 0.42, width * 0.22, 0.065, width * 0.22);
				}
			}
		};
		const tent = (x: number, z: number, r: number, pointed: boolean) => {
			add("column", ivory, x, 0.08, z, r * 2, 0.16);
			add("ring", enamel, x, 0.1, z, r * 2.05, 0.6, r * 2.05);
			if (pointed) {
				add("cone", enamel, x, 0.245, z, r * 2.2, 0.18);
			} else {
				add("dome", ivory, x, 0.15, z, r * 2.08, r * 1.7);
			}
			box(shadow, x, 0.065, z + r, r * 0.5, 0.12, 0.012);
			box(brass, x, 0.135, z + r + 0.01, r * 0.62, 0.025, 0.03);
		};

		switch (CITY_STYLE_BY_LEADER[leader]) {
			case "nubian-pyramids": {
				// The narrow, steep Meroë profile is intentionally unlike Egypt's monumental gate.
				const pyramids = capital
					? [
							[-0.15, -0.08, 0.42, 0.76],
							[0.27, -0.15, 0.26, 0.48],
						]
					: [[0, -0.04, 0.48, 0.76]];
				for (const [x, z, width, height] of pyramids) {
					box(enamel, x!, 0.035, z!, width! + 0.04, 0.07, width! + 0.04);
					add("pyramid", ivory, x!, height! / 2 + 0.07, z!, width!, height!);
					add("pyramid", brass, x!, height! + 0.045, z!, width! * 0.11, height! * 0.11);
					box(ivory, x!, 0.12, z! + width! / 2, 0.13, 0.24, 0.14);
					box(enamel, x!, 0.23, z! + width! / 2, 0.16, 0.025, 0.16);
					box(shadow, x!, 0.08, z! + width! / 2 + 0.075, 0.065, 0.15, 0.012);
				}
				break;
			}
			case "pylon-temple": {
				for (const side of [-1, 1]) {
					add("pylon", ivory, side * 0.215, 0.28, 0.14, 0.31, 0.56, 0.22);
					box(enamel, side * 0.215, 0.53, 0.14, 0.25, 0.055, 0.2);
					box(brass, side * 0.215, 0.3, 0.254, 0.035, 0.27, 0.01);
					if (capital) {
						add("pylon", ivory, side * 0.36, 0.25, 0.32, 0.055, 0.5, 0.055);
						add("pyramid", brass, side * 0.36, 0.535, 0.32, 0.055, 0.07);
					}
					column(side * 0.19, -0.18, 0, 0.28, 0.07);
				}
				box(brass, 0, 0.29, 0.14, 0.17, 0.06, 0.22);
				box(ivory, 0, 0.17, -0.24, 0.42, 0.34, 0.18);
				box(enamel, 0, 0.355, -0.24, 0.46, 0.045, 0.22);
				stairs(0, 0.39, 0.18, 3, 0.025);
				break;
			}
			case "japanese-castle": {
				const levels = capital ? 3 : 2;
				for (let level = 0; level < levels; level += 1) {
					const width = 0.6 - level * 0.15;
					const y = level * 0.225;
					box(ivory, 0, y + 0.12, 0, width * 0.75, 0.23, width * 0.65);
					windows(0, y + 0.14, width * 0.33, width * 0.65, 3);
					roof("hip", 0, y + 0.21, 0, width + 0.08, 0.16, width * 0.9);
					box(brass, 0, y + 0.37, 0, width * 0.5, 0.018, 0.025);
				}
				stairs(0, 0.36, 0.2, 3, 0.035);
				break;
			}
			case "chinese-pavilion": {
				for (const side of [-1, 1]) {
					for (const z of [-0.2, 0.2]) {
						column(side * 0.24, z, 0.035, 0.28, 0.048);
					}
				}
				box(ivory, 0, 0.025, 0, 0.6, 0.05, 0.5);
				box(enamel, 0, 0.14, -0.14, 0.36, 0.24, 0.07);
				roof("sweep", 0, 0.3, 0, 0.78, 0.18, 0.65);
				if (capital) {
					box(ivory, 0, 0.48, 0, 0.27, 0.15, 0.22);
					windows(0, 0.49, 0.115, 0.2, 3, 0.055);
					roof("sweep", 0, 0.55, 0, 0.49, 0.16, 0.41);
				}
				box(brass, 0, capital ? 0.71 : 0.48, 0, capital ? 0.24 : 0.38, 0.025, 0.025);
				finial(0, capital ? 0.72 : 0.49, 0, 0.07);
				stairs(0, 0.4, 0.26, 3, 0.025);
				break;
			}
			case "roman-forum": {
				// Open portico, pediment and a separate triumphal gateway make a forum, not a palace.
				box(ivory, 0, 0.035, -0.08, 0.64, 0.07, 0.5);
				box(ivory, 0, 0.2, -0.21, 0.49, 0.29, 0.19);
				for (let i = 0; i < 5; i += 1) {
					column((i - 2) * 0.12, 0.12, 0.07, 0.31);
				}
				box(brass, 0, 0.395, -0.04, 0.65, 0.035, 0.46);
				roof("gable", 0, 0.413, -0.04, 0.66, 0.17, 0.47);
				if (capital) {
					for (const side of [-1, 1]) {
						box(ivory, side * 0.13, 0.13, 0.35, 0.085, 0.26, 0.12);
					}
					box(ivory, 0, 0.285, 0.35, 0.36, 0.08, 0.13);
					box(brass, 0, 0.335, 0.35, 0.39, 0.025, 0.15);
				}
				break;
			}
			case "ziggurat": {
				for (let level = 0; level < 3; level += 1) {
					const width = 0.72 - level * 0.17;
					box(ivory, 0, 0.07 + level * 0.14, -level * 0.045, width, 0.14, width * 0.78);
					box(brass, 0, 0.14 + level * 0.14, -level * 0.045, width, 0.018, width * 0.78);
				}
				box(enamel, 0, 0.52, -0.1, 0.25, 0.2, 0.2);
				box(ivory, 0, 0.63, -0.1, 0.29, 0.035, 0.24);
				box(shadow, 0, 0.49, 0.006, 0.07, 0.14, 0.012);
				stairs(0, 0.39, 0.14, 9, 0.047, 0.035);
				if (capital) {
					for (const side of [-1, 1]) {
						add("pylon", enamel, side * 0.29, 0.25, -0.19, 0.075, 0.22, 0.075);
					}
				}
				break;
			}
			case "aztec-temple": {
				for (let level = 0; level < 4; level += 1) {
					const width = 0.72 - level * 0.12;
					add("pylon", ivory, 0, 0.055 + level * 0.11, -0.04, width, 0.11, width * 0.84);
					box(enamel, 0, 0.11 + level * 0.11, -0.04, width * 0.84, 0.018, width * 0.7);
				}
				for (const side of capital ? [-1, 1] : [0]) {
					box(ivory, side * 0.105, 0.55, -0.04, 0.15, 0.22, 0.19);
					box(enamel, side * 0.105, 0.68, -0.04, 0.18, 0.055, 0.22);
					box(shadow, side * 0.105, 0.53, 0.06, 0.055, 0.15, 0.012);
					box(brass, side * 0.105, 0.735, -0.05, 0.13, 0.06, 0.04);
				}
				stairs(0, 0.4, 0.18, 10, 0.044, 0.033);
				break;
			}
			case "inca-terraces": {
				for (let level = 0; level < 4; level += 1) {
					const width = 0.78 - level * 0.1;
					box(ivory, 0, level * 0.085 + 0.037, -level * 0.065, width, 0.075, 0.64 - level * 0.11);
					box(enamel, 0, level * 0.085 + 0.078, -level * 0.065, width - 0.035, 0.012, 0.61 - level * 0.11);
				}
				for (const side of capital ? [-1, 1] : [0]) {
					box(ivory, side * 0.13, 0.425, -0.18, 0.2, 0.18, 0.21);
					roof("gable", side * 0.13, 0.515, -0.18, 0.25, 0.16, 0.25);
					box(shadow, side * 0.13, 0.4, -0.069, 0.05, 0.13, 0.012);
				}
				stairs(0.22, 0.32, 0.09, 8, 0.037, 0.044);
				break;
			}
			case "chateau": {
				box(ivory, 0, 0.22, 0, 0.52, 0.44, 0.33);
				roof("gable", 0, 0.44, 0, 0.56, 0.29, 0.39);
				windows(0, 0.27, 0.17, 0.45, 4);
				for (const side of [-1, 1]) {
					add("column", ivory, side * 0.28, 0.27, 0.1, 0.17, 0.54);
					add("cone", enamel, side * 0.28, 0.685, 0.1, 0.22, 0.29);
					finial(side * 0.28, 0.83, 0.1, 0.045);
					if (capital) {
						box(ivory, side * 0.14, 0.56, 0.11, 0.09, 0.13, 0.12);
						roof("gable", side * 0.14, 0.625, 0.11, 0.115, 0.07, 0.14);
						box(shadow, side * 0.14, 0.57, 0.175, 0.035, 0.06, 0.01);
					}
				}
				stairs(0, 0.35, 0.21, 3, 0.03);
				break;
			}
			case "english-castle": {
				box(ivory, 0, 0.23, -0.08, 0.42, 0.46, 0.4);
				box(enamel, 0, 0.465, -0.08, 0.42, 0.035, 0.4);
				crenels(0, 0.515, -0.08, 0.43);
				windows(0, 0.3, 0.125, 0.32, 3, 0.1);
				for (const side of [-1, 1]) {
					add("column", ivory, side * 0.29, 0.16, 0.19, 0.2, 0.32);
					add("column", enamel, side * 0.29, 0.325, 0.19, 0.22, 0.035);
					crenels(side * 0.29, 0.37, 0.19, 0.2);
				}
				box(ivory, 0, 0.1, 0.24, 0.46, 0.2, 0.08);
				box(shadow, 0, 0.075, 0.285, 0.11, 0.15, 0.012);
				if (capital) {
					add("column", brass, 0.1, 0.66, -0.08, 0.018, 0.28);
					box(enamel, 0.17, 0.76, -0.08, 0.14, 0.095, 0.018);
				}
				break;
			}
			case "georgian-church": {
				box(ivory, 0, 0.17, 0, 0.26, 0.34, 0.7);
				box(ivory, 0, 0.16, -0.05, 0.62, 0.32, 0.25);
				roof("gable", 0, 0.34, 0, 0.33, 0.18, 0.75);
				const crossRoof = roof("gable", 0, 0.32, -0.05, 0.3, 0.16, 0.65);
				crossRoof.rotation.y = Math.PI / 2;
				add("octagon", ivory, 0, 0.56, -0.05, 0.23, 0.31);
				add("cone", enamel, 0, 0.85, -0.05, 0.31, 0.29);
				box(brass, 0, 1.02, -0.05, 0.018, 0.1, 0.018);
				box(brass, 0, 1.04, -0.05, 0.07, 0.018, 0.018);
				box(shadow, 0, 0.12, 0.355, 0.075, 0.24, 0.012);
				windows(0, 0.59, 0.071, 0.15, 2, 0.12);
				if (capital) {
					for (const side of [-1, 1]) {
						box(brass, side * 0.1, 0.17, 0.36, 0.022, 0.3, 0.02);
					}
				}
				break;
			}
			case "meru-shrine": {
				box(ivory, 0, 0.1, -0.08, 0.31, 0.2, 0.31);
				const levels = capital ? 5 : 3;
				for (let i = 0; i < levels; i += 1) {
					const width = 0.57 - i * 0.075;
					box(ivory, 0, 0.23 + i * 0.14, -0.08, width * 0.35, 0.14, width * 0.35);
					roof("hip", 0, 0.2 + i * 0.14, -0.08, width, 0.15, width);
					box(brass, 0, 0.198 + i * 0.14, -0.08, width, 0.015, width);
				}
				finial(0, 0.23 + levels * 0.14, -0.08, 0.08);
				for (const side of [-1, 1]) {
					add("pylon", ivory, side * 0.21, 0.14, 0.28, 0.12, 0.28, 0.14);
					add("pyramid", brass, side * 0.21, 0.33, 0.28, 0.12, 0.1);
				}
				break;
			}
			case "dutch-gables": {
				for (let i = 0; i < (capital ? 3 : 2); i += 1) {
					const x = (i - (capital ? 1 : 0.5)) * 0.235;
					const height = i === 1 ? 0.5 : 0.4;
					box(ivory, x, height / 2, 0, 0.2, height, 0.34);
					roof("gable", x, height, 0, 0.21, 0.18, 0.37);
					for (let step = 0; step < 3; step += 1) {
						box(ivory, x, height + 0.027 + step * 0.055, 0.19, 0.21 - step * 0.055, 0.055, 0.035);
					}
					windows(x, height * 0.7, 0.176, 0.15, 2);
					windows(x, height * 0.33, 0.176, 0.15, 2);
					box(enamel, x, 0.035, 0.2, 0.22, 0.07, 0.05);
				}
				break;
			}
			case "ottoman-palace": {
				box(ivory, 0, 0.16, 0, 0.49, 0.32, 0.46);
				add("octagon", ivory, 0, 0.35, 0, 0.4, 0.12);
				add("dome", enamel, 0, 0.41, 0, 0.46, 0.5);
				finial(0, 0.66, 0, 0.095);
				add("dome", enamel, 0, 0.24, 0.22, 0.32, 0.3);
				for (const side of [-1, 1]) {
					for (const z of capital ? [-0.24, 0.24] : [-0.16]) {
						add("column", ivory, side * 0.34, 0.32, z, 0.065, 0.64);
						add("column", brass, side * 0.34, 0.49, z, 0.11, 0.035);
						add("cone", enamel, side * 0.34, 0.745, z, 0.085, 0.21);
					}
				}
				windows(0, 0.14, 0.236, 0.39, 4, 0.1);
				break;
			}
			case "polish-hall": {
				box(brick, 0, 0.19, 0, 0.53, 0.38, 0.31);
				roof("gable", 0, 0.38, 0, 0.58, 0.27, 0.37);
				windows(0, 0.23, 0.161, 0.46, 5, 0.15);
				box(ivory, 0, 0.38, 0.17, 0.57, 0.035, 0.04);
				for (let i = 0; i < 5; i += 1) {
					box(ivory, (i - 2) * 0.11, 0.43, 0.17, 0.045, 0.09, 0.05);
				}
				const tx = capital ? -0.26 : 0;
				box(ivory, tx, 0.35, -0.07, 0.16, 0.7, 0.17);
				add("pyramid", enamel, tx, 0.83, -0.07, 0.23, 0.28);
				finial(tx, 0.97, -0.07, 0.05);
				box(shadow, tx, 0.62, 0.02, 0.055, 0.09, 0.012);
				break;
			}
			case "steppe-yurts": {
				tent(0, -0.12, 0.235, false);
				for (const side of capital ? [-1, 1] : [-1]) {
					tent(side * 0.28, 0.18, 0.14, true);
				}
				add("column", brass, 0.32, 0.29, -0.18, 0.018, 0.58);
				box(enamel, 0.36, 0.51, -0.18, 0.09, 0.15, 0.015);
				add("ring", brass, 0, 0.025, 0, 0.91, 0.3, 0.84);
				break;
			}
			case "zulu-kraal": {
				add("ring", enamel, 0, 0.045, 0.04, 0.53, 1, 0.5);
				const count = capital ? 5 : 3;
				for (let i = 0; i < count; i += 1) {
					const angle = Math.PI * 0.15 + (i / (count - 1)) * Math.PI * 1.7;
					const x = Math.cos(angle) * 0.32;
					const z = Math.sin(angle) * 0.28;
					add("dome", ivory, x, 0, z, 0.27, 0.4);
					add("ring", brass, x, 0.02, z, 0.27, 0.45, 0.27);
					box(shadow, x, 0.055, z + 0.125, 0.05, 0.11, 0.014);
				}
				const shield = add("dome", enamel, 0, 0.19, 0.31, 0.14, 0.05, 0.32);
				shield.rotation.x = Math.PI / 2;
				box(brass, 0, 0.2, 0.344, 0.012, 0.26, 0.014);
				break;
			}
			case "capitol": {
				box(ivory, 0, 0.17, 0, 0.43, 0.34, 0.37);
				for (const side of [-1, 1]) {
					box(ivory, side * 0.28, 0.12, -0.03, 0.22, 0.24, 0.33);
					box(enamel, side * 0.28, 0.255, -0.03, 0.24, 0.03, 0.36);
					windows(side * 0.28, 0.15, 0.14, 0.19, 3);
				}
				for (let i = 0; i < 4; i += 1) {
					column((i - 1.5) * 0.08, 0.24, 0.035, 0.27);
				}
				box(ivory, 0, 0.32, 0.21, 0.4, 0.04, 0.17);
				roof("gable", 0, 0.34, 0.21, 0.43, 0.12, 0.18);
				add("column", ivory, 0, 0.42, -0.04, 0.25, 0.2);
				add("ring", brass, 0, 0.51, -0.04, 0.29, 0.45, 0.29);
				add("dome", enamel, 0, 0.525, -0.04, 0.29, 0.38);
				add("column", ivory, 0, 0.75, -0.04, 0.055, 0.09);
				finial(0, 0.795, -0.04, 0.075);
				if (capital) {
					stairs(0, 0.41, 0.31, 4, 0.026);
				}
				break;
			}
		}

		const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
		for (const part of parts) {
			part.updateMatrix();
			const transformed = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
			// Primitives have different UV layouts; these untextured glazes need only position/normal.
			for (const attribute of Object.keys(transformed.attributes)) {
				if (attribute !== "position" && attribute !== "normal") {
					transformed.deleteAttribute(attribute);
				}
			}
			transformed.applyMatrix4(part.matrix);
			const material = part.material as THREE.Material;
			const list = byMaterial.get(material) ?? [];
			list.push(transformed);
			byMaterial.set(material, list);
		}
		const result = new THREE.Group();
		result.name = `city-${CITY_STYLE_BY_LEADER[leader]}-${capital ? "capital" : "town"}`;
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
		// Towns retain their civilization's silhouette but leave more room for military pieces.
		result.scale.setScalar(capital ? 1 : 0.74);
		// The label anchor is 1.12 above the tile: even church spires stay below 1.0.
		const silhouette = new THREE.Box3().setFromObject(result);
		if (silhouette.max.y > 0.875) {
			result.scale.y *= 0.875 / silhouette.max.y;
		}
		result.position.y = 0.125;
		result.userData = { leader, cityStyle: CITY_STYLE_BY_LEADER[leader], capital };
		templates.set(key, result);
		return result.clone();
	};
}
