import type { ViewerPreferences } from "@boardgamers/protocol/contracts";
import {
	CITY_STATE_BY_ID,
	hexKey,
	type DistrictType,
	type FocusType,
	type GameState,
	type HexCoord,
	type HexKey,
	type ResourceType,
	type Terrain,
} from "civ-new-dawn-engine";
import * as THREE from "three";
import { livePieceKey } from "./map-live-motion.js";
import type { ExplorePreviewHex } from "../components/HexMap.svelte";
import { createCityArchitectureFactory } from "./map3d-city-architecture.js";
import { createWonderArchitectureFactory } from "./map3d-wonder-architecture.js";
import { createTargetHighlightMaterial, createTargetRibbonGeometry } from "./map3d-target-highlight.js";
import { DISTRICT_META, getPlayerColor, type HexHighlight } from "./ui-helpers.js";

export const HEX_R_3D = 1.0;
export const HEX_VISUAL_R_3D = 0.976;
const SQRT3 = Math.sqrt(3);

export function axialToWorld3D(coord: HexCoord): { x: number; z: number } {
	return {
		x: HEX_R_3D * SQRT3 * (coord.q + coord.r / 2),
		z: HEX_R_3D * 1.5 * coord.r,
	};
}

function hexHash(q: number, r: number, salt: number): number {
	const n = Math.sin(q * 127.1 + r * 311.7 + salt * 74.7) * 43758.5453123;
	return n - Math.floor(n);
}

export const TERRAIN_HEIGHT_3D: Record<Terrain, number> = {
	water: 0.22,
	grassland: 0.37,
	desert: 0.38,
	forest: 0.4,
	hills: 0.46,
	mountain: 0.4,
	naturalWonder: 0.45,
};

const TERRAIN_COLORS_DARK: Record<Terrain, number> = {
	grassland: 0x799a70,
	hills: 0x94a077,
	forest: 0x477960,
	desert: 0xd5b78b,
	mountain: 0x87908a,
	water: 0x286d7d,
	naturalWonder: 0x60988b,
};

const TERRAIN_COLORS_LIGHT: Record<Terrain, number> = {
	grassland: 0x89a779,
	hills: 0xa2ac81,
	forest: 0x56886a,
	desert: 0xe0c49d,
	mountain: 0x979e95,
	water: 0x3c8491,
	naturalWonder: 0x75aa98,
};

const FOCUS_HEX_COLORS: Record<FocusType, number> = {
	culture: 0x9b5472,
	economy: 0xc9933b,
	growth: 0x5c8d5a,
	industry: 0xbe6b3d,
	military: 0xb84a42,
	science: 0x4f7da0,
};

export function highlightHexColor3D(kind: HexHighlight["kind"]): number {
	switch (kind) {
		case "selected":
			return 0xf2cf7d;
		case "attack":
		case "nuke":
		case "previewAttack":
			return 0xc9554a;
		case "trade":
		case "previewTrade":
			return 0xe3ac45;
		case "explore":
		case "previewExplore":
			return 0x6ea68e;
		case "replace":
			return 0xb46888;
		case "move":
			return 0xd9bb7a;
		case "preview":
			return 0xe5be6c;
		case "target":
		default:
			return 0xdfb156;
	}
}

/** Tracks disposable Three.js objects created within a scene layer for leak-free cleanup. */
export class ResourceTracker {
	private geometries = new Set<THREE.BufferGeometry>();
	private materials = new Set<THREE.Material>();
	private textures = new Set<THREE.Texture>();

	geo<T extends THREE.BufferGeometry>(g: T): T {
		this.geometries.add(g);
		return g;
	}

	mat<T extends THREE.Material>(m: T): T {
		this.materials.add(m);
		return m;
	}

	tex<T extends THREE.Texture>(t: T): T {
		this.textures.add(t);
		return t;
	}

	disposeAll(): void {
		for (const g of this.geometries) {
			g.dispose();
		}
		for (const m of this.materials) {
			m.dispose();
		}
		for (const t of this.textures) {
			t.dispose();
		}
		this.geometries.clear();
		this.materials.clear();
		this.textures.clear();
	}
}

/** Create a flat hexagonal ring BufferGeometry in the XZ plane for overlays & halos. */
export function createHexRingGeometry(innerR: number, outerR: number): THREE.BufferGeometry {
	const positions: number[] = [];
	const indices: number[] = [];

	for (let i = 0; i < 6; i += 1) {
		const a = ((60 * i - 30) * Math.PI) / 180;
		const cos = Math.cos(a);
		const sin = Math.sin(a);
		positions.push(innerR * cos, 0, innerR * sin);
		positions.push(outerR * cos, 0, outerR * sin);
	}

	for (let i = 0; i < 6; i += 1) {
		const n = (i + 1) % 6;
		const i0 = i * 2;
		const i1 = i * 2 + 1;
		const n0 = n * 2;
		const n1 = n * 2 + 1;
		indices.push(i0, n0, i1, i1, n0, n1);
	}

	const geom = new THREE.BufferGeometry();
	geom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
	geom.setIndex(indices);
	geom.computeVertexNormals();
	return geom;
}

/** Seamless woven baize: deterministic fibres, rather than a flat gradient or oversized chart rings. */
function createFeltTexture(darkTheme: boolean, tracker: ResourceTracker): THREE.CanvasTexture {
	const size = 256;
	const canvas = document.createElement("canvas");
	canvas.width = size;
	canvas.height = size;
	const ctx = canvas.getContext("2d");
	if (ctx) {
		// Mid-tone sage keeps the light table distinct from ivory cards under the scene lighting.
		ctx.fillStyle = darkTheme ? "#102e32" : "#6b8a80";
		ctx.fillRect(0, 0, size, size);
		for (let y = 0; y < size; y += 1) {
			for (let x = 0; x < size; x += 1) {
				const n = hexHash(x, y, 81);
				ctx.fillStyle = n > 0.5 ? `rgba(218,233,218,${n * 0.036})` : `rgba(0,12,18,${(1 - n) * 0.08})`;
				ctx.fillRect(x, y, 1, 1);
			}
		}
		for (let i = 0; i < size; i += 4) {
			ctx.fillStyle = "rgba(224,235,222,0.022)";
			ctx.fillRect(i, 0, 1, size);
			ctx.fillStyle = "rgba(0,13,16,0.035)";
			ctx.fillRect(0, i, size, 1);
		}
	}
	const tex = tracker.tex(new THREE.CanvasTexture(canvas));
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
	tex.repeat.set(28, 28);
	tex.anisotropy = 4;
	return tex;
}

/** A fine ceramic grain shared by the miniature landscape. */
function createTerrainGrain(tracker: ResourceTracker): THREE.CanvasTexture {
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 128;
	const ctx = canvas.getContext("2d");
	if (ctx) {
		const image = ctx.createImageData(128, 128);
		for (let i = 0; i < image.data.length; i += 4) {
			const shade = 224 + Math.floor(hexHash(i % 128, Math.floor(i / 128), 13) * 31);
			image.data[i] = image.data[i + 1] = image.data[i + 2] = shade;
			image.data[i + 3] = 255;
		}
		ctx.putImageData(image, 0, 0);
	}
	const tex = tracker.tex(new THREE.CanvasTexture(canvas));
	tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
	tex.repeat.set(1.6, 1.6);
	return tex;
}

/** Bevelled, solid die-cut pieces. Cap and edge groups can use different ceramic glazes. */
export function createBeveledHex(radius: number, height: number): THREE.ExtrudeGeometry {
	const shape = new THREE.Shape();
	const bevel = Math.min(0.035, height / 4);
	for (let i = 0; i < 6; i += 1) {
		const a = ((60 * i - 30) * Math.PI) / 180;
		const x = (radius - bevel) * Math.cos(a);
		const y = (radius - bevel) * Math.sin(a);
		if (i === 0) {
			shape.moveTo(x, y);
		} else {
			shape.lineTo(x, y);
		}
	}
	shape.closePath();
	const geo = new THREE.ExtrudeGeometry(shape, {
		depth: height - bevel * 2,
		bevelEnabled: true,
		bevelSize: bevel,
		bevelThickness: bevel,
		bevelSegments: 2,
		steps: 1,
	});
	geo.rotateX(-Math.PI / 2);
	geo.translate(0, bevel - height / 2, 0);
	return geo;
}

/** Small softened architectural blocks, cast in porcelain instead of sharp toy cubes. */
function createBeveledBlock(w: number, h: number, d: number, bevel = 0.012): THREE.ExtrudeGeometry {
	const b = Math.min(bevel, w / 4, h / 4, d / 4);
	const shape = new THREE.Shape();
	shape.moveTo(-w / 2 + b, -h / 2 + b);
	shape.lineTo(w / 2 - b, -h / 2 + b);
	shape.lineTo(w / 2 - b, h / 2 - b);
	shape.lineTo(-w / 2 + b, h / 2 - b);
	shape.closePath();
	const geo = new THREE.ExtrudeGeometry(shape, {
		depth: d - 2 * b,
		bevelEnabled: true,
		bevelSize: b,
		bevelThickness: b,
		bevelSegments: 2,
		steps: 1,
	});
	geo.translate(0, 0, -d / 2 + b);
	return geo;
}

/** Irregular stepped ridgelines with a continuous snow line, not stacked perfect cones. */
function createMountainGeometry(radius: number, height: number): THREE.BufferGeometry {
	const positions: number[] = [];
	const rock: number[] = [];
	const snow: number[] = [];
	const sides = 7;
	for (let layer = 0; layer < 3; layer += 1) {
		for (let i = 0; i < sides; i += 1) {
			const a = (i / sides) * Math.PI * 2;
			const r = radius * (1 - layer * 0.32) * (0.82 + hexHash(i, 2, 8) * 0.25);
			const y = layer === 0 ? 0 : height * (layer * 0.33 + hexHash(i, layer, 3) * 0.06);
			positions.push(Math.cos(a) * r + layer * 0.025, y, Math.sin(a) * r - layer * 0.018);
		}
	}
	positions.push(0.08, height, -0.06);
	for (let layer = 0; layer < 2; layer += 1) {
		for (let i = 0; i < sides; i += 1) {
			const a = layer * sides + i;
			const b = layer * sides + ((i + 1) % sides);
			rock.push(a, a + sides, b, b, a + sides, b + sides);
		}
	}
	for (let i = 0; i < sides; i += 1) {
		snow.push(2 * sides + i, 3 * sides, 2 * sides + ((i + 1) % sides));
	}
	const geo = new THREE.BufferGeometry();
	geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
	geo.setIndex([...rock, ...snow]);
	geo.addGroup(0, rock.length, 0);
	geo.addGroup(rock.length, snow.length, 1);
	geo.computeVertexNormals();
	return geo;
}

/**
 * A continuous height field, not a pile of scaled spheres. The perimeter meets the
 * ceramic cap, rolling hills share a ridgeline, and dunes have a shallow windward
 * slope and a steep slip face. Occupied variants leave the centre and token rim flat.
 */
function createLandscapeRelief(
	terrain: "hills" | "desert",
	clearance: "none" | "center" | "resource"
): THREE.BufferGeometry {
	const positions: number[] = [0, 0.003, 0];
	const indices: number[] = [];
	const rings = 9;
	const segments = 48;
	const smooth = (n: number) => {
		const t = THREE.MathUtils.clamp(n, 0, 1);
		return t * t * (3 - 2 * t);
	};
	const heightAt = (x: number, z: number, radial: number): number => {
		const edge = 1 - smooth((radial - 0.71) / 0.29);
		let height: number;
		if (terrain === "hills") {
			const crest = -0.15 + Math.sin(x * 4.2) * 0.15;
			const ridge = Math.exp(-(((z - crest) / 0.32) ** 2));
			const shoulder = Math.exp(-(((z - 0.36 + x * 0.25) / 0.26) ** 2));
			height = ridge * (0.25 + 0.09 * Math.cos(x * 4)) + shoulder * 0.13;
		} else {
			height = 0;
			for (const crest of [-0.31, 0.3]) {
				const across = z - crest - Math.sin(x * 3.5 + crest) * 0.11;
				const width = across < 0 ? 0.3 : 0.09;
				height += 0.24 * Math.exp(-((across / width) ** 2));
			}
		}
		if (clearance === "center") {
			// A low rear ridge, not an annular crater: leave the disc and the coloured hex rim visible.
			const radius = Math.hypot(x, z);
			const ridge = Math.exp(-(((z + 0.43 - Math.cos(x * 6) * 0.045) / 0.115) ** 2));
			height =
				ridge *
				0.085 *
				smooth((radius - 0.33) / 0.075) *
				(1 - smooth((radius - 0.57) / 0.09)) *
				(1 - smooth((Math.abs(x) - 0.34) / 0.2));
		} else if (clearance === "resource") {
			// Keep the full terrain on resource-only spaces, with a precise flat display-mount footprint.
			height *= smooth((Math.hypot(x + 0.61, z - 0.2) - 0.25) / 0.15);
		}
		return 0.003 + height * edge;
	};
	positions[1] = heightAt(0, 0, 0);
	for (let ring = 1; ring <= rings; ring += 1) {
		const radial = ring / rings;
		for (let i = 0; i < segments; i += 1) {
			const edge = Math.floor(i / 8);
			const t = (i % 8) / 8;
			const a = ((edge * 60 - 30) * Math.PI) / 180;
			const b = (((edge + 1) * 60 - 30) * Math.PI) / 180;
			const x = ((1 - t) * Math.cos(a) + t * Math.cos(b)) * 0.92 * radial;
			const z = ((1 - t) * Math.sin(a) + t * Math.sin(b)) * 0.92 * radial;
			positions.push(x, heightAt(x, z, radial), z);
			if (ring === 1) {
				indices.push(0, 1 + ((i + 1) % segments), 1 + i);
			} else {
				const inner = 1 + (ring - 2) * segments;
				const outer = inner + segments;
				const next = (i + 1) % segments;
				indices.push(inner + i, outer + next, outer + i, inner + i, inner + next, outer + next);
			}
		}
	}
	const geo = new THREE.BufferGeometry();
	geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
	geo.setIndex(indices);
	geo.computeVertexNormals();
	if (terrain === "desert") {
		const normals = geo.getAttribute("normal");
		const colors: number[] = [];
		for (let i = 0; i < normals.count; i += 1) {
			// A restrained warmer slip face makes the wind-sculpted crests legible from high cameras.
			const shade = 1 - Math.max(0, normals.getZ(i)) * 0.16;
			colors.push(shade, shade, shade);
		}
		geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
	}
	return geo;
}

/** A few thin blades at the edge of a meadow; no flat oval patches or scattered stones. */
function createEdgeGrass(): THREE.BufferGeometry {
	const positions: number[] = [];
	for (const [x, z] of [
		[-0.64, -0.29],
		[0.58, -0.37],
		[0.45, 0.49],
	]) {
		for (let blade = 0; blade < 5; blade += 1) {
			const angle = blade * 2.4;
			const bx = x! + Math.cos(angle) * 0.035;
			const bz = z! + Math.sin(angle) * 0.025;
			const h = 0.07 + (blade % 3) * 0.024;
			positions.push(bx - 0.009, 0, bz, bx + 0.009, 0, bz, bx + Math.cos(angle) * 0.035, h, bz - 0.01);
		}
	}
	const geo = new THREE.BufferGeometry();
	geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
	geo.computeVertexNormals();
	return geo;
}

/** Midnight-teal collector's table with a barely embossed survey grid. */
export function buildTabletopGround(darkTheme: boolean, tracker: ResourceTracker): THREE.Group {
	const group = new THREE.Group();
	const felt = createFeltTexture(darkTheme, tracker);
	const groundGeo = tracker.geo(new THREE.PlaneGeometry(140, 140));
	groundGeo.rotateX(-Math.PI / 2);
	const groundMat = tracker.mat(
		new THREE.MeshStandardMaterial({
			map: felt,
			bumpMap: felt,
			bumpScale: 0.018,
			roughness: 1,
			metalness: 0,
		})
	);
	const ground = new THREE.Mesh(groundGeo, groundMat);
	ground.position.y = -0.035;
	ground.receiveShadow = true;
	group.add(ground);

	const marks: number[] = [];
	for (let i = -54; i <= 54; i += 6) {
		marks.push(i, -0.025, -60, i, -0.025, 60, -60, -0.025, i, 60, -0.025, i);
		for (let j = -54; j <= 54; j += 6) {
			marks.push(i - 0.13, -0.023, j, i + 0.13, -0.023, j, i, -0.023, j - 0.13, i, -0.023, j + 0.13);
		}
	}
	const gridGeo = tracker.geo(new THREE.BufferGeometry());
	gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(marks, 3));
	const gridMat = tracker.mat(
		new THREE.LineBasicMaterial({
			color: darkTheme ? 0x8ca99a : 0x435f55,
			transparent: true,
			opacity: darkTheme ? 0.055 : 0.065,
		})
	);
	group.add(new THREE.LineSegments(gridGeo, gridMat));
	return group;
}

/** The same miniature landscapes serve placed tiles and unplaced exploration ghosts.
 * Assets are shared for the lifetime of a layer, never rebuilt per hex.
 */
function createTerrainAssets3D(
	tracker: ResourceTracker,
	darkTheme: boolean,
	marbleMat: THREE.Material,
	goldMat: THREE.Material,
	textured = true
) {
	// Shared ceramic caps and darker glazed edges make every tile a tangible object.
	const palette = darkTheme ? TERRAIN_COLORS_DARK : TERRAIN_COLORS_LIGHT;
	const grain = textured ? createTerrainGrain(tracker) : null;
	const hexGeos = {} as Record<Terrain, THREE.ExtrudeGeometry>;
	const terrainMats = {} as Record<Terrain, THREE.Material[]>;
	for (const terrain of Object.keys(palette) as Terrain[]) {
		hexGeos[terrain] = tracker.geo(createBeveledHex(HEX_VISUAL_R_3D, TERRAIN_HEIGHT_3D[terrain]));
		const water = terrain === "water";
		const cap = tracker.mat(
			new THREE.MeshPhysicalMaterial({
				color: palette[terrain],
				map: water ? null : grain,
				bumpMap: water ? null : grain,
				bumpScale: 0.015,
				roughness: water ? 0.24 : 0.78,
				metalness: water ? 0.18 : 0,
				clearcoat: water ? 0.6 : 0.08,
				clearcoatRoughness: water ? 0.22 : 0.7,
			})
		);
		const side = tracker.mat(
			new THREE.MeshStandardMaterial({
				color: new THREE.Color(palette[terrain]).lerp(new THREE.Color(0x203a33), 0.3),
				roughness: 0.75,
				metalness: 0.04,
			})
		);
		terrainMats[terrain] = [cap, side];
	}
	const woodMat = tracker.mat(new THREE.MeshStandardMaterial({ color: 0x705543, roughness: 0.9 }));
	const pineDarkMat = tracker.mat(
		new THREE.MeshStandardMaterial({ color: darkTheme ? 0x245b43 : 0x326c4b, roughness: 0.82 })
	);
	const pineLightMat = tracker.mat(
		new THREE.MeshStandardMaterial({ color: darkTheme ? 0x65976b : 0x75a57a, roughness: 0.8 })
	);
	const hillMoundMat = tracker.mat(
		new THREE.MeshStandardMaterial({ color: palette.hills, roughness: 0.88, flatShading: true })
	);
	const duneMat = tracker.mat(
		new THREE.MeshStandardMaterial({ color: palette.desert, roughness: 0.9, vertexColors: true })
	);
	const rockMat = tracker.mat(
		new THREE.MeshStandardMaterial({ color: darkTheme ? 0x667879 : 0x7d8b87, roughness: 0.9, flatShading: true })
	);
	const snowMat = tracker.mat(new THREE.MeshStandardMaterial({ color: 0xf5f0e4, roughness: 0.68, flatShading: true }));
	const crystalTealMat = tracker.mat(
		new THREE.MeshStandardMaterial({
			color: 0x5d9d8e,
			emissive: 0x2a665b,
			emissiveIntensity: 0.32,
			roughness: 0.28,
			metalness: 0.18,
			flatShading: true,
		})
	);
	const crystalGoldMat = tracker.mat(
		new THREE.MeshStandardMaterial({
			color: 0xe6be68,
			emissive: 0xb07f24,
			emissiveIntensity: 0.34,
			roughness: 0.3,
			metalness: 0.28,
			flatShading: true,
		})
	);
	const waveMat = tracker.mat(new THREE.MeshBasicMaterial({ color: 0xb4d8d0, transparent: true, opacity: 0.32 }));
	const trunkGeo = tracker.geo(new THREE.CylinderGeometry(0.032, 0.045, 0.16, 5));
	const pineBotGeo = tracker.geo(new THREE.ConeGeometry(0.18, 0.34, 8));
	const pineTopGeo = tracker.geo(new THREE.ConeGeometry(0.13, 0.28, 8));
	const hillGeos = [
		tracker.geo(createLandscapeRelief("hills", "none")),
		tracker.geo(createLandscapeRelief("hills", "center")),
		tracker.geo(createLandscapeRelief("hills", "resource")),
	];
	const duneGeos = [
		tracker.geo(createLandscapeRelief("desert", "none")),
		tracker.geo(createLandscapeRelief("desert", "center")),
		tracker.geo(createLandscapeRelief("desert", "resource")),
	];
	const mtnMainGeo = tracker.geo(createMountainGeometry(0.48, 1.05));
	const mtnSideGeo = tracker.geo(createMountainGeometry(0.32, 0.65));
	const crystalTallGeo = tracker.geo(new THREE.ConeGeometry(0.18, 0.82, 6));
	const crystalSmallGeo = tracker.geo(new THREE.ConeGeometry(0.13, 0.55, 6));
	const wonderBaseGeo = tracker.geo(new THREE.CylinderGeometry(0.52, 0.58, 0.075, 6));
	const wonderTerraceGeo = tracker.geo(new THREE.CylinderGeometry(0.45, 0.51, 0.07, 6));
	const crownGeo = tracker.geo(new THREE.IcosahedronGeometry(0.19, 1));
	const grassMat = tracker.mat(
		new THREE.MeshStandardMaterial({ color: darkTheme ? 0x537b45 : 0x597e46, roughness: 0.95, side: THREE.DoubleSide })
	);
	const grassGeo = tracker.geo(createEdgeGrass());
	const waveCurve = new THREE.QuadraticBezierCurve3(
		new THREE.Vector3(-0.2, 0, 0),
		new THREE.Vector3(0, 0, 0.045),
		new THREE.Vector3(0.2, 0, 0)
	);
	const waveGeo = tracker.geo(new THREE.TubeGeometry(waveCurve, 10, 0.009, 4, false));

	function addLandscape(
		group: THREE.Group,
		coord: HexCoord,
		terrain: Terrain,
		{ hasCenterPiece = false, resource = false, hasUnits = false, hasBuiltWonder = false } = {}
	): void {
		const { x, z } = axialToWorld3D(coord);
		const topY = TERRAIN_HEIGHT_3D[terrain];
		// Landscapes remain legible as landforms; occupied hexes keep a flat playing area.
		const landscapeOccupied = hasCenterPiece || !!resource || hasUnits;
		if (terrain === "grassland") {
			const grass = new THREE.Mesh(grassGeo, grassMat);
			grass.position.set(x, topY + 0.003, z);
			grass.rotation.y = (Math.floor(hexHash(coord.q, coord.r, 36) * 6) * Math.PI) / 3;
			group.add(grass);
		}

		// Wonder-bearing cities use the full hex as a flat plaza: side ridges,
		// trees, and peaks would otherwise intersect the two offset foundations.
		if ((terrain === "hills" || terrain === "desert") && !hasBuiltWonder) {
			const relief = new THREE.Mesh(
				(terrain === "hills" ? hillGeos : duneGeos)[hasCenterPiece || hasUnits ? 1 : resource ? 2 : 0],
				terrain === "hills" ? hillMoundMat : duneMat
			);
			relief.position.set(x, topY, z);
			if (!landscapeOccupied) {
				relief.rotation.y = (Math.floor(hexHash(coord.q, coord.r, 5) * 6) * Math.PI) / 3;
			}
			relief.receiveShadow = true;
			relief.castShadow = true;
			group.add(relief);
		} else if (terrain === "forest" && !hasBuiltWonder) {
			const treeOffsets = landscapeOccupied
				? [
						{ ox: -0.52, oz: -0.34, sc: 0.85 },
						{ ox: 0.5, oz: -0.36, sc: 0.82 },
						{ ox: 0.52, oz: 0.32, sc: 0.86 },
					]
				: [
						{ ox: -0.34, oz: -0.26, sc: 1.05 },
						{ ox: 0.3, oz: -0.28, sc: 0.92 },
						{ ox: -0.22, oz: 0.3, sc: 0.96 },
						{ ox: 0.34, oz: 0.24, sc: 0.86 },
						{ ox: 0.02, oz: -0.02, sc: 1.16 },
						{ ox: -0.52, oz: 0.04, sc: 0.7 },
					];
			for (let i = 0; i < treeOffsets.length; i += 1) {
				const off = treeOffsets[i]!;
				if (resource && Math.hypot(off.ox + 0.61, off.oz - 0.2) < 0.38) {
					continue;
				}
				const jitterX = (hexHash(coord.q, coord.r, i * 17 + 1) - 0.5) * 0.1;
				const jitterZ = (hexHash(coord.q, coord.r, i * 19 + 2) - 0.5) * 0.1;
				const tx = x + off.ox + jitterX;
				const tz = z + off.oz + jitterZ;
				const tree = new THREE.Group();
				const trunk = new THREE.Mesh(trunkGeo, woodMat);
				trunk.position.y = 0.08;
				tree.add(trunk);
				const broadleaf = i % 3 === 1;
				const bot = new THREE.Mesh(broadleaf ? crownGeo : pineBotGeo, pineDarkMat);
				bot.position.y = 0.26;
				if (broadleaf) {
					bot.scale.set(1.22, 1.12, 1.05);
				}
				bot.castShadow = true;
				bot.receiveShadow = true;
				tree.add(bot);
				const top = new THREE.Mesh(broadleaf ? crownGeo : pineTopGeo, pineLightMat);
				top.position.set(broadleaf ? 0.045 : 0, broadleaf ? 0.4 : 0.44, 0);
				if (broadleaf) {
					top.scale.set(0.82, 0.95, 0.86);
				}
				top.castShadow = true;
				top.receiveShadow = true;
				tree.add(top);
				tree.scale.setScalar(off.sc);
				tree.position.set(tx, topY, tz);
				group.add(tree);
			}
		} else if (terrain === "mountain" && !hasBuiltWonder) {
			const rot = hexHash(coord.q, coord.r, 9) * Math.PI * 2;
			const p1 = new THREE.Mesh(mtnMainGeo, [rockMat, snowMat]);
			p1.position.set(x - 0.12, topY, z - 0.09);
			p1.rotation.y = rot;
			p1.castShadow = true;
			p1.receiveShadow = true;
			group.add(p1);

			const p2 = new THREE.Mesh(mtnSideGeo, [rockMat, snowMat]);
			p2.position.set(x + 0.29, topY, z + 0.22);
			p2.rotation.y = rot + 1.1;
			p2.castShadow = true;
			p2.receiveShadow = true;
			group.add(p2);
		} else if (terrain === "water") {
			for (let i = 0; i < 3; i += 1) {
				const wave = new THREE.Mesh(waveGeo, waveMat);
				wave.position.set(x + (i % 2 ? 0.16 : -0.12), topY + 0.013, z - 0.28 + i * 0.25);
				wave.scale.x = 0.7 + hexHash(coord.q, coord.r, i + 17) * 0.55;
				group.add(wave);
			}
		} else if (terrain === "naturalWonder") {
			const wonderBase = new THREE.Mesh(wonderBaseGeo, goldMat);
			wonderBase.position.set(x, topY + 0.0375, z);
			wonderBase.receiveShadow = true;
			group.add(wonderBase);
			const ped = new THREE.Mesh(wonderTerraceGeo, marbleMat);
			ped.position.set(x, topY + 0.11, z);
			ped.receiveShadow = true;
			group.add(ped);

			const c1 = new THREE.Mesh(crystalTallGeo, crystalGoldMat);
			c1.position.set(x, topY + 0.555, z);
			c1.castShadow = true;
			group.add(c1);

			const c2 = new THREE.Mesh(crystalSmallGeo, crystalTealMat);
			c2.position.set(x - 0.23, topY + 0.4, z + 0.16);
			c2.rotation.z = 0.22;
			c2.castShadow = true;
			group.add(c2);

			const c3 = new THREE.Mesh(crystalSmallGeo, crystalTealMat);
			c3.position.set(x + 0.23, topY + 0.385, z - 0.16);
			c3.rotation.z = -0.2;
			c3.castShadow = true;
			group.add(c3);
		}
	}
	return { hexGeos, terrainMats, addLandscape, woodMat };
}

/** Shared neutral/owned bastion geometry; no owner is inferred for exploration slots. */
function createFortFactory3D(tracker: ResourceTracker, stoneWallMat: THREE.Material, marbleMat: THREE.Material) {
	let template: THREE.Group | undefined;
	return (capMat: THREE.Material): THREE.Group => {
		if (template) {
			const fort = template.clone();
			(fort.children[2] as THREE.Mesh).material = capMat;
			return fort;
		}
		const baseGeo = tracker.geo(new THREE.CylinderGeometry(0.42, 0.46, 0.24, 8));
		const keepGeo = tracker.geo(new THREE.CylinderGeometry(0.24, 0.27, 0.44, 8));
		const capGeo = tracker.geo(new THREE.CylinderGeometry(0.28, 0.28, 0.08, 8));
		const merlonGeo = tracker.geo(createBeveledBlock(0.09, 0.095, 0.08));
		const fortGroup = new THREE.Group();
		const baseWall = new THREE.Mesh(baseGeo, stoneWallMat);
		baseWall.position.y = 0.12;
		baseWall.castShadow = true;
		baseWall.receiveShadow = true;
		fortGroup.add(baseWall);

		const keep = new THREE.Mesh(keepGeo, stoneWallMat);
		keep.position.y = 0.22;
		keep.castShadow = true;
		fortGroup.add(keep);

		const cap = new THREE.Mesh(capGeo, capMat);
		cap.position.y = 0.46;
		fortGroup.add(cap);
		for (let i = 0; i < 8; i += 1) {
			const angle = (i * Math.PI) / 4;
			const merlon = new THREE.Mesh(merlonGeo, marbleMat);
			merlon.position.set(Math.cos(angle) * 0.23, 0.53, Math.sin(angle) * 0.23);
			merlon.rotation.y = -angle;
			merlon.castShadow = true;
			fortGroup.add(merlon);
		}

		fortGroup.name = "fort";
		template = fortGroup;
		return fortGroup.clone();
	};
}

export interface BoardBuildResult {
	group: THREE.Group;
	/** Actual board models indexed independently of their current hex/stack position. */
	pieces: Map<string, THREE.Group>;
	pickMeshes: THREE.Mesh[];
	bounds: { cx: number; cz: number; radius: number; fitPoints: THREE.Vector3[] };
}

/** Build the 3D tabletop board: sculpted terrain, features, cities, districts, and units, without overlay borders. */
export function buildBoard3D(
	gameState: GameState,
	preferences: ViewerPreferences | null,
	darkTheme: boolean,
	selectedUnitId: string | null,
	tracker: ResourceTracker
): BoardBuildResult {
	const group = new THREE.Group();
	const pieces = new Map<string, THREE.Group>();
	const pickMeshes: THREE.Mesh[] = [];
	const spaces = Object.values(gameState.map);

	const underlayGeo = tracker.geo(createBeveledHex(HEX_VISUAL_R_3D + 0.006, 0.075));
	const underlayMat = tracker.mat(new THREE.MeshStandardMaterial({ color: 0x243b35, roughness: 0.7 }));

	// Shared decorative materials
	const marbleMat = tracker.mat(new THREE.MeshStandardMaterial({ color: 0xf3eddd, roughness: 0.34, metalness: 0.02 }));
	const stoneWallMat = tracker.mat(new THREE.MeshStandardMaterial({ color: 0xb4b6a8, roughness: 0.8 }));
	const goldMat = tracker.mat(
		new THREE.MeshStandardMaterial({
			color: 0xc4a570,
			roughness: 0.42,
			metalness: 0.66,
		})
	);

	const barbBodyMat = tracker.mat(new THREE.MeshStandardMaterial({ color: 0x3b1b18, roughness: 0.72 }));
	const barbAccentMat = tracker.mat(
		new THREE.MeshStandardMaterial({ color: 0xb84a42, emissive: 0x5c1d18, emissiveIntensity: 0.28, roughness: 0.48 })
	);
	const diamondMat = tracker.mat(
		new THREE.MeshStandardMaterial({
			color: 0xc3eeff,
			emissive: 0x3e9db5,
			emissiveIntensity: 0.26,
			roughness: 0.15,
			metalness: 0.32,
			flatShading: true,
		})
	);
	const oilMat = tracker.mat(new THREE.MeshStandardMaterial({ color: 0x26211c, roughness: 0.2, metalness: 0.32 }));
	const mercuryMat = tracker.mat(
		new THREE.MeshStandardMaterial({
			color: 0xe9f0f3,
			roughness: 0.2,
			metalness: 0.56,
			emissive: 0x7d9196,
			emissiveIntensity: 0.16,
		})
	);
	const selUnitRingMat = tracker.mat(new THREE.MeshBasicMaterial({ color: 0xefc974, side: THREE.DoubleSide }));

	const terrainAssets = createTerrainAssets3D(tracker, darkTheme, marbleMat, goldMat);
	const createFort = createFortFactory3D(tracker, stoneWallMat, marbleMat);
	const createCityArchitecture = createCityArchitectureFactory(tracker, marbleMat, goldMat);
	const createWonderArchitecture = createWonderArchitectureFactory(tracker, marbleMat, goldMat);
	const resourceTemplates = new Map<ResourceType, THREE.Group>();

	const cityStateRingGeo = tracker.geo(new THREE.TorusGeometry(0.5, 0.055, 8, 24));
	cityStateRingGeo.rotateX(Math.PI / 2);

	// Player material cache
	const playerColorHex = (seat: number): string => {
		const p = gameState.players[seat];
		return p ? getPlayerColor(p, preferences) : "#8899aa";
	};
	const playerMats = new Map<number, THREE.MeshStandardMaterial>();
	const getPlayerMat = (seat: number): THREE.MeshStandardMaterial => {
		let m = playerMats.get(seat);
		if (!m) {
			m = tracker.mat(
				new THREE.MeshStandardMaterial({
					color: new THREE.Color(playerColorHex(seat)),
					roughness: 0.3,
					metalness: 0.18,
				})
			);
			playerMats.set(seat, m);
		}
		return m;
	};

	const focusMats = new Map<FocusType, THREE.MeshStandardMaterial>();
	const getFocusMat = (ft: FocusType): THREE.MeshStandardMaterial => {
		let m = focusMats.get(ft);
		if (!m) {
			m = tracker.mat(
				new THREE.MeshStandardMaterial({
					color: FOCUS_HEX_COLORS[ft],
					emissive: FOCUS_HEX_COLORS[ft],
					emissiveIntensity: 0.25,
					roughness: 0.35,
				})
			);
			focusMats.set(ft, m);
		}
		return m;
	};

	const districtAccentMats = new Map<DistrictType, THREE.MeshStandardMaterial>();
	const getDistrictAccentMat = (dt: DistrictType): THREE.MeshStandardMaterial => {
		let m = districtAccentMats.get(dt);
		if (!m) {
			m = tracker.mat(
				new THREE.MeshStandardMaterial({
					color: new THREE.Color(DISTRICT_META[dt].color),
					roughness: 0.36,
					metalness: 0.25,
				})
			);
			districtAccentMats.set(dt, m);
		}
		return m;
	};

	// Index units & barbarians by hex
	const unitsByKey = new Map<HexKey, typeof gameState.units>();
	for (const u of gameState.units) {
		const k = hexKey(u.pos);
		const list = unitsByKey.get(k);
		if (list) {
			list.push(u);
		} else {
			unitsByKey.set(k, [u]);
		}
	}
	const barbsByKey = new Map<HexKey, typeof gameState.barbarians>();
	for (const barbarian of gameState.barbarians) {
		const key = hexKey(barbarian.pos);
		const list = barbsByKey.get(key) ?? [];
		list.push(barbarian);
		barbsByKey.set(key, list);
	}

	const fitPoints: THREE.Vector3[] = [];
	let minX = Infinity;
	let maxX = -Infinity;
	let minZ = Infinity;
	let maxZ = -Infinity;

	// Build each hex + sculpted terrain + structures + units
	for (const sp of spaces) {
		const { x, z } = axialToWorld3D(sp.coord);
		if (x < minX) {
			minX = x;
		}
		if (x > maxX) {
			maxX = x;
		}
		if (z < minZ) {
			minZ = z;
		}
		if (z > maxZ) {
			maxZ = z;
		}

		const topY = TERRAIN_HEIGHT_3D[sp.terrain];
		const hasBuiltWonder = (sp.city?.wonders.length ?? 0) > 0;
		// Use actual silhouettes for camera fit instead of a loose diagonal bounding sphere.
		for (let edge = 0; edge < 6; edge += 1) {
			const a = ((edge * 60 - 30) * Math.PI) / 180;
			fitPoints.push(new THREE.Vector3(x + Math.cos(a), topY, z + Math.sin(a)));
		}
		if (sp.city || sp.cityState || sp.terrain === "mountain" || sp.terrain === "naturalWonder") {
			fitPoints.push(new THREE.Vector3(x, topY + 1.25, z));
		}
		const underlay = new THREE.Mesh(underlayGeo, underlayMat);
		underlay.position.set(x, 0.025, z);
		underlay.receiveShadow = true;
		group.add(underlay);
		const slab = new THREE.Mesh(terrainAssets.hexGeos[sp.terrain], terrainAssets.terrainMats[sp.terrain]);
		slab.position.set(x, topY / 2, z);
		slab.receiveShadow = true;
		slab.castShadow = sp.terrain !== "water";
		slab.userData = { hexKey: sp.key };
		group.add(slab);
		pickMeshes.push(slab);

		const hasCenterPiece =
			sp.city !== undefined ||
			sp.district !== undefined ||
			sp.fort !== undefined ||
			sp.cityState !== undefined ||
			sp.control !== undefined;

		terrainAssets.addLandscape(group, sp.coord, sp.terrain, {
			hasCenterPiece,
			resource: !!sp.resource,
			hasUnits: unitsByKey.has(sp.key) || barbsByKey.has(sp.key),
			hasBuiltWonder,
		});
		// Sculpted Resources
		if (sp.resource) {
			const rearResource = (unitsByKey.get(sp.key)?.length ?? 0) > 1;
			addResourcePiece3D(group, sp.resource, x + (rearResource ? 0 : -0.61), topY, z + (rearResource ? -0.66 : 0.2), {
				marbleMat,
				diamondMat,
				oilMat,
				mercuryMat,
				goldMat,
				tracker,
				templates: resourceTemplates,
			});
		}

		// Control Token (the draft preview uses the same miniature geometry)
		if (sp.control) {
			const control = createControlPiece3D(
				sp.control.reinforced,
				getPlayerMat(sp.control.owner),
				marbleMat,
				goldMat,
				tracker
			);
			control.position.set(x, topY, z);
			group.add(control);
		}

		// Fort (stone octagonal bastion tower)
		if (sp.fort) {
			const fortGroup = createFort(sp.fort.owner !== null ? getPlayerMat(sp.fort.owner) : goldMat);
			fortGroup.position.set(x, topY, z);
			group.add(fortGroup);
		}

		// City-State (white-marble walled citadel + category-colored ring + label)
		if (sp.cityState) {
			const csDef = CITY_STATE_BY_ID[sp.cityState.id];
			const csGroup = new THREE.Group();
			const accentMat = getFocusMat(csDef.focusType);

			const wall = new THREE.Mesh(tracker.geo(new THREE.CylinderGeometry(0.42, 0.46, 0.22, 12)), marbleMat);
			wall.position.y = 0.11;
			wall.castShadow = true;
			csGroup.add(wall);

			const dome = new THREE.Mesh(
				tracker.geo(new THREE.SphereGeometry(0.22, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)),
				sp.cityState.conqueredBy !== null ? getPlayerMat(sp.cityState.conqueredBy) : accentMat
			);
			dome.position.y = 0.22;
			dome.castShadow = true;
			csGroup.add(dome);

			const columnGeo = tracker.geo(new THREE.CylinderGeometry(0.026, 0.032, 0.25, 10));
			for (let i = 0; i < 8; i += 1) {
				const angle = (i * Math.PI) / 4;
				const column = new THREE.Mesh(columnGeo, marbleMat);
				column.position.set(Math.cos(angle) * 0.31, 0.25, Math.sin(angle) * 0.31);
				column.castShadow = true;
				csGroup.add(column);
			}
			const entablature = new THREE.Mesh(tracker.geo(new THREE.TorusGeometry(0.31, 0.035, 6, 32)), marbleMat);
			entablature.rotation.x = Math.PI / 2;
			entablature.position.y = 0.38;
			csGroup.add(entablature);

			const ring = new THREE.Mesh(cityStateRingGeo, accentMat);
			ring.position.y = 0.05;
			csGroup.add(ring);

			csGroup.position.set(x, topY, z);
			group.add(csGroup);
		}

		// 5 Distinct Districts (player-colored miniature landmarks)
		if (sp.district) {
			addDistrictPiece3D(
				group,
				sp.district.type,
				getPlayerMat(sp.district.owner),
				getDistrictAccentMat(sp.district.type),
				{ marbleMat, goldMat, stoneWallMat, tracker },
				x,
				topY,
				z
			);
		}

		// City & Capital City
		if (sp.city) {
			const pMat = getPlayerMat(sp.city.owner);
			// Ownership stays on the miniature; maturity is reported by the inspector.
			const cityGroup = new THREE.Group();

			// Layered porcelain foundation with a narrow enamel ownership band.
			const baseRing = new THREE.Mesh(tracker.geo(createBeveledHex(0.61, 0.075)), pMat);
			baseRing.position.y = 0.0375;
			baseRing.receiveShadow = true;
			cityGroup.add(baseRing);
			const terrace = new THREE.Mesh(tracker.geo(createBeveledHex(0.53, 0.065)), marbleMat);
			terrace.position.y = 0.09;
			terrace.receiveShadow = true;
			cityGroup.add(terrace);

			const leader = gameState.players[sp.city.owner]?.leader ?? "trajan";
			cityGroup.add(createCityArchitecture(leader, pMat, sp.city.isCapital));

			cityGroup.name = `city:${sp.key}`;
			cityGroup.userData = { hexKey: sp.key, owner: sp.city.owner };
			cityGroup.position.set(x, topY, z);
			if (hasBuiltWonder) {
				// Share the hex, not the city roof: keep the civilization silhouette and
				// ownership plinth on the left, with a larger landmark on the right.
				cityGroup.scale.setScalar(0.6);
				cityGroup.position.x -= 0.34;
				cityGroup.position.z -= 0.14;
				const count = sp.city.wonders.length;
				for (const [index, wonderId] of sp.city.wonders.entries()) {
					const wonder = createWonderArchitecture(wonderId);
					wonder.scale.setScalar(Math.min(0.72, 0.8 / count));
					wonder.position.set(x + 0.36, topY + 0.015, z - 0.14 + (index - (count - 1) / 2) * (0.8 / count));
					wonder.userData.hexKey = sp.key;
					group.add(wonder);
				}
			}
			group.add(cityGroup);
		}

		// Barbarian pawns keep individual identities even when sharing a hex.
		for (const barbarian of barbsByKey.get(sp.key) ?? []) {
			const bGroup = new THREE.Group();
			const base = new THREE.Mesh(tracker.geo(new THREE.CylinderGeometry(0.28, 0.34, 0.12, 8)), barbBodyMat);
			base.position.y = 0.06;
			bGroup.add(base);
			const tent = new THREE.Mesh(tracker.geo(new THREE.ConeGeometry(0.26, 0.44, 6)), barbAccentMat);
			tent.position.y = 0.32;
			tent.castShadow = true;
			bGroup.add(tent);
			const hornL = new THREE.Mesh(tracker.geo(new THREE.ConeGeometry(0.05, 0.24, 5)), marbleMat);
			hornL.position.set(-0.16, 0.44, 0);
			hornL.rotation.z = 0.55;
			bGroup.add(hornL);
			const hornR = new THREE.Mesh(tracker.geo(new THREE.ConeGeometry(0.05, 0.24, 5)), marbleMat);
			hornR.position.set(0.16, 0.44, 0);
			hornR.rotation.z = -0.55;
			bGroup.add(hornR);
			bGroup.position.set(x, topY, z);
			bGroup.userData.livePieceKey = livePieceKey({ id: barbarian.id, kind: "barbarian" });
			pieces.set(bGroup.userData.livePieceKey, bGroup);
			group.add(bGroup);
		}

		// Armies & Caravans
		const hexUnits = unitsByKey.get(sp.key);
		if (hexUnits && hexUnits.length > 0) {
			const hasMajor =
				sp.city !== undefined || sp.district !== undefined || sp.fort !== undefined || sp.cityState !== undefined;
			for (let uIdx = 0; uIdx < hexUnits.length; uIdx += 1) {
				const unit = hexUnits[uIdx]!;
				const ox = hasMajor ? (uIdx % 2 === 0 ? 0.48 : -0.48) : hexUnits.length > 1 ? (uIdx === 0 ? -0.32 : 0.32) : 0;
				const oz = hasMajor ? (uIdx < 2 ? 0.38 : -0.38) : 0;
				const uGroup = new THREE.Group();
				const pMat = getPlayerMat(unit.owner);

				if (selectedUnitId === unit.id) {
					const selRing = new THREE.Mesh(tracker.geo(new THREE.RingGeometry(0.26, 0.34, 24)), selUnitRingMat);
					selRing.rotation.x = -Math.PI / 2;
					selRing.position.y = 0.03;
					uGroup.add(selRing);
				}

				uGroup.add(createUnitPiece3D(unit.kind, pMat, goldMat, terrainAssets.woodMat, tracker));

				uGroup.position.set(x + ox, topY, z + oz);
				uGroup.userData.livePieceKey = livePieceKey(unit);
				pieces.set(uGroup.userData.livePieceKey, uGroup);
				group.add(uGroup);
			}
		}
	}

	// Physical tile bevels already separate the board spaces. No raised seam
	// lines: full-hex outlines belong exclusively to the action overlay layer.

	if (!Number.isFinite(minX)) {
		return { group, pieces, pickMeshes, bounds: { cx: 0, cz: 0, radius: 6, fitPoints } };
	}

	const cx = (minX + maxX) / 2;
	const cz = (minZ + maxZ) / 2;
	const spanX = maxX - minX + 2.5;
	const spanZ = maxZ - minZ + 2.5;
	const radius = Math.max(4.5, Math.hypot(spanX, spanZ) * 0.5);

	return { group, pieces, pickMeshes, bounds: { cx, cz, radius, fitPoints } };
}

function addResourcePiece3D(
	parent: THREE.Group,
	resource: ResourceType,
	x: number,
	topY: number,
	z: number,
	ctx: {
		marbleMat: THREE.Material;
		diamondMat: THREE.Material;
		oilMat: THREE.Material;
		mercuryMat: THREE.Material;
		goldMat: THREE.Material;
		tracker: ResourceTracker;
		templates: Map<ResourceType, THREE.Group>;
	}
): void {
	let template = ctx.templates.get(resource);
	if (!template) {
		template = new THREE.Group();
		template.name = `wonder-resource-${resource}`;
		const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
			const mesh = new THREE.Mesh(ctx.tracker.geo(geometry), material);
			mesh.position.set(x, y, z);
			mesh.castShadow = true;
			mesh.receiveShadow = true;
			template!.add(mesh);
			return mesh;
		};
		// A common ivory/brass display mount separates resources from their terrain.
		add(new THREE.CylinderGeometry(0.225, 0.25, 0.05, 12), ctx.goldMat, 0, 0.025);
		add(new THREE.CylinderGeometry(0.22, 0.225, 0.055, 12), ctx.marbleMat, 0, 0.07);
		add(new THREE.CylinderGeometry(0.185, 0.185, 0.012, 12), ctx.oilMat, 0, 0.104);

		if (resource === "marble") {
			// Quarry-white columns, capitals and lintel have a readable silhouette at board scale.
			for (const cx of [-0.105, 0.105]) {
				add(createBeveledBlock(0.11, 0.035, 0.12), ctx.marbleMat, cx, 0.13);
				add(new THREE.CylinderGeometry(0.038, 0.045, 0.265, 10), ctx.marbleMat, cx, 0.28);
				add(createBeveledBlock(0.105, 0.04, 0.12), ctx.marbleMat, cx, 0.42);
			}
			add(createBeveledBlock(0.35, 0.055, 0.15), ctx.marbleMat, 0, 0.465);
			add(createBeveledBlock(0.37, 0.018, 0.17), ctx.goldMat, 0, 0.5);
		} else if (resource === "diamond") {
			const pavilion = add(new THREE.ConeGeometry(0.175, 0.21, 8), ctx.diamondMat, -0.025, 0.235);
			pavilion.rotation.z = Math.PI;
			add(new THREE.CylinderGeometry(0.105, 0.175, 0.11, 8), ctx.diamondMat, -0.025, 0.395);
			const side = add(new THREE.OctahedronGeometry(0.085), ctx.diamondMat, 0.135, 0.19, 0.085);
			side.rotation.z = -0.3;
		} else if (resource === "oil") {
			// Open derrick: four tapered legs and cross braces, not an ambiguous solid cone.
			const beam = (a: THREE.Vector3, b: THREE.Vector3, radius: number) => {
				const direction = b.clone().sub(a);
				const mesh = add(new THREE.CylinderGeometry(radius, radius, direction.length(), 5), ctx.goldMat);
				mesh.position.copy(a).add(b).multiplyScalar(0.5);
				mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
			};
			for (const sx of [-1, 1]) {
				for (const sz of [-1, 1]) {
					beam(new THREE.Vector3(sx * 0.13, 0.11, sz * 0.11), new THREE.Vector3(sx * 0.035, 0.55, sz * 0.035), 0.016);
				}
				beam(new THREE.Vector3(-0.1, 0.22, sx * 0.085), new THREE.Vector3(0.06, 0.42, sx * 0.05), 0.012);
				beam(new THREE.Vector3(0.1, 0.22, sx * 0.085), new THREE.Vector3(-0.06, 0.42, sx * 0.05), 0.012);
			}
			add(createBeveledBlock(0.13, 0.035, 0.11), ctx.oilMat, 0, 0.55);
			add(new THREE.CylinderGeometry(0.069, 0.069, 0.16, 12), ctx.oilMat, 0.14, 0.19, 0.08);
			add(new THREE.CylinderGeometry(0.074, 0.074, 0.018, 12), ctx.goldMat, 0.14, 0.26, 0.08);
		} else {
			// Mercury is a polished liquid drop in a dark alchemical dish, visibly unlike diamond facets.
			add(new THREE.CylinderGeometry(0.19, 0.15, 0.055, 16), ctx.goldMat, 0, 0.13);
			add(new THREE.CylinderGeometry(0.165, 0.165, 0.012, 16), ctx.oilMat, 0, 0.162);
			const dropProfile = [
				[0, 0],
				[0.07, 0.015],
				[0.105, 0.07],
				[0.1, 0.125],
				[0.065, 0.18],
				[0.025, 0.24],
				[0, 0.285],
			];
			add(
				new THREE.LatheGeometry(
					dropProfile.map(([r, y]) => new THREE.Vector2(r, y)),
					16
				),
				ctx.mercuryMat,
				-0.025,
				0.165
			);
			add(new THREE.SphereGeometry(0.053, 12, 8), ctx.mercuryMat, 0.1, 0.207, 0.055);
		}
		ctx.templates.set(resource, template);
	}
	const instance = template.clone();
	instance.position.set(x, topY + 0.008, z);
	parent.add(instance);
}

/** Shared token miniature for the real board and its disposable draft layer. */
export function createControlPiece3D(
	reinforced: boolean,
	pMat: THREE.Material,
	marbleMat: THREE.Material,
	goldMat: THREE.Material,
	tracker: ResourceTracker,
	reinforcementOnly = false
): THREE.Group {
	const g = new THREE.Group();
	if (!reinforcementOnly) {
		const disc = new THREE.Mesh(
			tracker.geo(new THREE.CylinderGeometry(0.28, 0.32, reinforced ? 0.14 : 0.08, 12)),
			pMat
		);
		disc.position.set(0, reinforced ? 0.07 : 0.04, 0);
		disc.castShadow = true;
		g.add(disc);

		const seal = new THREE.Mesh(tracker.geo(new THREE.CylinderGeometry(0.14, 0.14, 0.03, 12)), marbleMat);
		seal.position.set(0, reinforced ? 0.15 : 0.085, 0);
		g.add(seal);
	}

	if (reinforced) {
		// Elevated crenellated golden shield ring
		const shieldTorus = new THREE.Mesh(tracker.geo(new THREE.TorusGeometry(0.42, 0.045, 8, 18)), goldMat);
		shieldTorus.rotation.x = Math.PI / 2;
		shieldTorus.position.set(0, 0.14, 0);
		g.add(shieldTorus);

		for (let b = 0; b < 6; b += 1) {
			const a = (b * Math.PI) / 3;
			const merlon = new THREE.Mesh(tracker.geo(createBeveledBlock(0.12, 0.14, 0.07)), goldMat);
			merlon.position.set(Math.cos(a) * 0.42, 0.19, Math.sin(a) * 0.42);
			merlon.rotation.y = -a + Math.PI / 2;
			merlon.castShadow = true;
			g.add(merlon);
		}
	}
	return g;
}

/** Shared destination pawn; no selection rings or board ownership changes. */
export function createUnitPiece3D(
	kind: "army" | "caravan",
	pMat: THREE.Material,
	goldMat: THREE.Material,
	woodMat: THREE.Material,
	tracker: ResourceTracker
): THREE.Group {
	const uGroup = new THREE.Group();
	if (kind === "army") {
		// Tactical Army pawn: pedestal + shield + raised battle banner
		const base = new THREE.Mesh(tracker.geo(new THREE.CylinderGeometry(0.2, 0.24, 0.1, 10)), goldMat);
		base.position.y = 0.05;
		uGroup.add(base);

		const shield = new THREE.Mesh(tracker.geo(createBeveledBlock(0.24, 0.34, 0.1)), pMat);
		shield.position.y = 0.26;
		shield.castShadow = true;
		uGroup.add(shield);

		const pole = new THREE.Mesh(tracker.geo(new THREE.CylinderGeometry(0.02, 0.02, 0.62, 6)), goldMat);
		pole.position.set(0.11, 0.36, 0);
		uGroup.add(pole);

		const banner = new THREE.Mesh(tracker.geo(createBeveledBlock(0.24, 0.16, 0.03)), pMat);
		banner.position.set(0.22, 0.56, 0);
		banner.castShadow = true;
		uGroup.add(banner);
	} else {
		// Caravan Wagon pawn: chassis + wheels + curved canopy
		const chassis = new THREE.Mesh(tracker.geo(createBeveledBlock(0.38, 0.1, 0.22)), woodMat);
		chassis.position.y = 0.11;
		chassis.castShadow = true;
		uGroup.add(chassis);

		const canopy = new THREE.Mesh(
			tracker.geo(new THREE.CylinderGeometry(0.13, 0.13, 0.34, 10, 1, false, 0, Math.PI)),
			pMat
		);
		canopy.rotation.z = Math.PI / 2;
		canopy.rotation.x = -Math.PI / 2;
		canopy.position.y = 0.16;
		canopy.castShadow = true;
		uGroup.add(canopy);

		const trim = new THREE.Mesh(tracker.geo(createBeveledBlock(0.36, 0.04, 0.25)), goldMat);
		trim.position.y = 0.16;
		uGroup.add(trim);

		const wheelGeo = tracker.geo(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 10));
		wheelGeo.rotateX(Math.PI / 2);
		for (const [wx, wz] of [
			[-0.12, 0.12],
			[0.12, 0.12],
			[-0.12, -0.12],
			[0.12, -0.12],
		] as const) {
			const w = new THREE.Mesh(wheelGeo, woodMat);
			w.position.set(wx, 0.07, wz);
			uGroup.add(w);
		}
	}
	return uGroup;
}

export function addDistrictPiece3D(
	parent: THREE.Group,
	districtType: DistrictType,
	pMat: THREE.Material,
	accentMat: THREE.Material,
	ctx: {
		marbleMat: THREE.Material;
		goldMat: THREE.Material;
		stoneWallMat: THREE.Material;
		tracker: ResourceTracker;
	},
	x: number,
	topY: number,
	z: number
): void {
	const g = new THREE.Group();
	const plinth = new THREE.Mesh(ctx.tracker.geo(new THREE.CylinderGeometry(0.46, 0.5, 0.07, 6)), pMat);
	plinth.position.y = 0.035;
	plinth.receiveShadow = true;
	g.add(plinth);

	if (districtType === "campus") {
		// Astronomical Observatory Dome
		const base = new THREE.Mesh(ctx.tracker.geo(new THREE.CylinderGeometry(0.28, 0.3, 0.22, 12)), ctx.marbleMat);
		base.position.y = 0.18;
		base.castShadow = true;
		g.add(base);
		const dome = new THREE.Mesh(
			ctx.tracker.geo(new THREE.SphereGeometry(0.27, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2)),
			accentMat
		);
		dome.position.y = 0.29;
		dome.castShadow = true;
		g.add(dome);
		const scope = new THREE.Mesh(ctx.tracker.geo(new THREE.CylinderGeometry(0.045, 0.05, 0.26, 8)), ctx.goldMat);
		scope.position.set(0.14, 0.48, 0);
		scope.rotation.z = -0.7;
		g.add(scope);
	} else if (districtType === "commercialHub") {
		// Market Pavilion with canopy & golden spire
		const hall = new THREE.Mesh(ctx.tracker.geo(createBeveledBlock(0.46, 0.18, 0.34)), ctx.marbleMat);
		hall.position.y = 0.16;
		hall.castShadow = true;
		g.add(hall);
		const canopy = new THREE.Mesh(ctx.tracker.geo(new THREE.ConeGeometry(0.38, 0.22, 4)), accentMat);
		canopy.rotation.y = Math.PI / 4;
		canopy.position.y = 0.36;
		canopy.castShadow = true;
		g.add(canopy);
		const finial = new THREE.Mesh(ctx.tracker.geo(new THREE.OctahedronGeometry(0.075, 0)), ctx.goldMat);
		finial.position.y = 0.52;
		g.add(finial);
	} else if (districtType === "industrialZone") {
		// Brick Foundry Hall + Twin Smokestacks
		const hall = new THREE.Mesh(ctx.tracker.geo(createBeveledBlock(0.46, 0.24, 0.36)), pMat);
		hall.position.set(-0.04, 0.19, 0.04);
		hall.castShadow = true;
		g.add(hall);
		const stack1 = new THREE.Mesh(ctx.tracker.geo(new THREE.CylinderGeometry(0.06, 0.08, 0.56, 8)), ctx.stoneWallMat);
		stack1.position.set(0.16, 0.35, -0.12);
		stack1.castShadow = true;
		g.add(stack1);
		const stack2 = new THREE.Mesh(ctx.tracker.geo(new THREE.CylinderGeometry(0.055, 0.072, 0.46, 8)), accentMat);
		stack2.position.set(-0.14, 0.3, -0.14);
		stack2.castShadow = true;
		g.add(stack2);
	} else if (districtType === "encampment") {
		// Military Fort Tower + Banner
		const walls = new THREE.Mesh(ctx.tracker.geo(createBeveledBlock(0.44, 0.24, 0.44)), ctx.stoneWallMat);
		walls.position.y = 0.19;
		walls.castShadow = true;
		g.add(walls);
		const tower = new THREE.Mesh(ctx.tracker.geo(new THREE.CylinderGeometry(0.14, 0.16, 0.44, 8)), pMat);
		tower.position.set(-0.12, 0.29, -0.12);
		tower.castShadow = true;
		g.add(tower);
		const flag = new THREE.Mesh(ctx.tracker.geo(createBeveledBlock(0.22, 0.12, 0.03)), accentMat);
		flag.position.set(0.02, 0.54, -0.12);
		g.add(flag);
	} else {
		// Theater Square: Stepped classical semicircular amphitheater
		const outerArc = new THREE.Mesh(
			ctx.tracker.geo(new THREE.CylinderGeometry(0.38, 0.4, 0.24, 14, 1, false, 0, Math.PI)),
			ctx.marbleMat
		);
		outerArc.position.y = 0.19;
		outerArc.castShadow = true;
		g.add(outerArc);
		const innerArc = new THREE.Mesh(
			ctx.tracker.geo(new THREE.CylinderGeometry(0.24, 0.26, 0.14, 12, 1, false, 0, Math.PI)),
			accentMat
		);
		innerArc.position.y = 0.14;
		g.add(innerArc);
		const stage = new THREE.Mesh(ctx.tracker.geo(createBeveledBlock(0.46, 0.1, 0.14)), pMat);
		stage.position.set(0, 0.12, -0.14);
		g.add(stage);
	}

	g.position.set(x, topY, z);
	parent.add(g);
}

export interface OverlayBuildResult {
	group: THREE.Group;
	pulsingMeshes: THREE.Mesh[];
	targetMaterials: THREE.ShaderMaterial[];
}

/** Build action-only perimeters, subtle inspection washes, path arcs, and exploration ghosts. */
export function buildOverlays3D(
	gameState: GameState,
	highlights: Map<HexKey, HexHighlight>,
	previewPath: HexCoord[],
	explorePreview: ExplorePreviewHex[],
	hoveredPlayerHexes: Set<HexKey>,
	hoveredPlayerColor: string,
	hoveredKey: HexKey | null,
	inspectedKey: HexKey | null,
	darkTheme: boolean,
	tracker: ResourceTracker
): OverlayBuildResult {
	const group = new THREE.Group();
	const pulsingMeshes: THREE.Mesh[] = [];
	const targetMaterials: THREE.ShaderMaterial[] = [];
	const targetMaterialCache = new Map<string, THREE.ShaderMaterial>();

	const targetRingGeo = tracker.geo(createHexRingGeometry(0.83, 0.96));
	const targetRibbonGeo = tracker.geo(createTargetRibbonGeometry());

	const fillDiscGeo = tracker.geo(new THREE.CircleGeometry(0.84, 6));

	// 1. Legal Target & Live Hover Preview Highlight Rings
	for (const [k, hl] of highlights.entries()) {
		const sp = gameState.map[k];
		if (!sp) {
			continue;
		}
		const { x, z } = axialToWorld3D(sp.coord);
		const isPreview = hl.kind.startsWith("preview");
		const y = TERRAIN_HEIGHT_3D[sp.terrain] + (isPreview ? 0.044 : 0.05);
		const col = highlightHexColor3D(hl.kind);

		const emphasized = k === hoveredKey || k === inspectedKey || hl.kind === "selected";
		const materialKey = `${col}:${isPreview}:${emphasized}`;
		let ringMat = targetMaterialCache.get(materialKey);
		if (!ringMat) {
			ringMat = createTargetHighlightMaterial(col, isPreview, emphasized, tracker);
			targetMaterialCache.set(materialKey, ringMat);
			targetMaterials.push(ringMat);
		}
		const ring = new THREE.Mesh(targetRibbonGeo, ringMat);
		ring.name = `action-target:${k}`;
		ring.userData = { hexKey: k, highlightKind: hl.kind };
		ring.position.set(x, y, z);
		ring.renderOrder = 40;
		// These are visual annotations, never additional interaction targets.
		ring.raycast = () => {};
		group.add(ring);

		const fillMat = tracker.mat(
			new THREE.MeshBasicMaterial({
				color: col,
				transparent: true,
				opacity: isPreview ? 0.05 : 0.07,
				depthWrite: false,
				side: THREE.DoubleSide,
			})
		);
		const fill = new THREE.Mesh(fillDiscGeo, fillMat);
		fill.rotation.x = -Math.PI / 2;
		fill.rotation.z = Math.PI / 6;
		fill.position.set(x, y - 0.01, z);
		group.add(fill);
	}

	// 2. Ownership inspection uses a quiet wash, never an action-like perimeter.
	const addWash = (key: HexKey, material: THREE.Material): void => {
		const sp = gameState.map[key];
		if (!sp) {
			return;
		}
		const { x, z } = axialToWorld3D(sp.coord);
		const wash = new THREE.Mesh(fillDiscGeo, material);
		wash.name = `inspection-wash:${key}`;
		wash.rotation.set(-Math.PI / 2, 0, Math.PI / 6);
		wash.position.set(x, TERRAIN_HEIGHT_3D[sp.terrain] + 0.035, z);
		wash.raycast = () => {};
		group.add(wash);
	};
	if (hoveredPlayerHexes.size > 0) {
		const material = tracker.mat(
			new THREE.MeshBasicMaterial({
				color: hoveredPlayerColor,
				transparent: true,
				opacity: 0.16,
				depthWrite: false,
				side: THREE.DoubleSide,
			})
		);
		for (const key of hoveredPlayerHexes) {
			addWash(key, material);
		}
	}

	// 3. A non-actionable inspected hex gets a faint fill, not a target border.
	const cursorKey = hoveredKey ?? inspectedKey;
	if (cursorKey && !highlights.has(cursorKey)) {
		addWash(
			cursorKey,
			tracker.mat(
				new THREE.MeshBasicMaterial({
					color: 0xfff3cb,
					transparent: true,
					opacity: 0.08,
					depthWrite: false,
					side: THREE.DoubleSide,
				})
			)
		);
	}

	// 4. 3D Arched Path Ribbon for Caravan / Army Routes
	if (previewPath.length >= 2) {
		const pathMat = tracker.mat(
			new THREE.MeshStandardMaterial({
				color: 0xffe58f,
				emissive: 0xe0a932,
				emissiveIntensity: 0.7,
				roughness: 0.25,
			})
		);
		const nodeGeo = tracker.geo(new THREE.SphereGeometry(0.11, 10, 8));
		const endGeo = tracker.geo(new THREE.SphereGeometry(0.17, 12, 10));

		for (let i = 0; i < previewPath.length - 1; i += 1) {
			const a = previewPath[i]!;
			const b = previewPath[i + 1]!;
			const wa = axialToWorld3D(a);
			const wb = axialToWorld3D(b);
			const spA = gameState.map[hexKey(a)];
			const spB = gameState.map[hexKey(b)];
			const ya = (spA ? TERRAIN_HEIGHT_3D[spA.terrain] : 0.26) + 0.22;
			const yb = (spB ? TERRAIN_HEIGHT_3D[spB.terrain] : 0.26) + 0.22;

			const curve = new THREE.QuadraticBezierCurve3(
				new THREE.Vector3(wa.x, ya, wa.z),
				new THREE.Vector3((wa.x + wb.x) / 2, Math.max(ya, yb) + 0.55, (wa.z + wb.z) / 2),
				new THREE.Vector3(wb.x, yb, wb.z)
			);
			const tubeGeo = tracker.geo(new THREE.TubeGeometry(curve, 14, 0.055, 8, false));
			const tube = new THREE.Mesh(tubeGeo, pathMat);
			group.add(tube);
		}

		for (let i = 0; i < previewPath.length; i += 1) {
			const c = previewPath[i]!;
			const w = axialToWorld3D(c);
			const sp = gameState.map[hexKey(c)];
			const y = (sp ? TERRAIN_HEIGHT_3D[sp.terrain] : 0.26) + 0.22;
			const isEnd = i === previewPath.length - 1;
			const orb = new THREE.Mesh(isEnd ? endGeo : nodeGeo, pathMat);
			orb.position.set(w.x, y, w.z);
			group.add(orb);
		}
	}

	// 5. Exploration uses the placed board's sculpted geometry, not flat colour swatches.
	// Only the supplied preview is rendered: no lookup of unrevealed tile/state contents.
	if (explorePreview.length > 0) {
		const marbleMat = tracker.mat(
			new THREE.MeshStandardMaterial({ color: 0xf3eddd, roughness: 0.34, metalness: 0.02 })
		);
		const goldMat = tracker.mat(new THREE.MeshStandardMaterial({ color: 0xc4a570, roughness: 0.42, metalness: 0.66 }));
		const stoneWallMat = tracker.mat(new THREE.MeshStandardMaterial({ color: 0xb4b6a8, roughness: 0.8 }));
		// Ghosts omit the tiny canvas grain, but retain the same glazes and sculpted silhouettes.
		const terrainAssets = createTerrainAssets3D(tracker, darkTheme, marbleMat, goldMat, false);
		const createFort = createFortFactory3D(tracker, stoneWallMat, marbleMat);
		const resourceContext = explorePreview.some((pre) => pre.resource)
			? {
					tracker,
					marbleMat,
					goldMat,
					diamondMat: tracker.mat(
						new THREE.MeshStandardMaterial({
							color: 0xc3eeff,
							emissive: 0x3e9db5,
							emissiveIntensity: 0.26,
							roughness: 0.15,
							metalness: 0.32,
							flatShading: true,
						})
					),
					oilMat: tracker.mat(new THREE.MeshStandardMaterial({ color: 0x26211c, roughness: 0.2, metalness: 0.32 })),
					mercuryMat: tracker.mat(
						new THREE.MeshStandardMaterial({
							color: 0xe9f0f3,
							roughness: 0.2,
							metalness: 0.56,
							emissive: 0x7d9196,
							emissiveIntensity: 0.16,
						})
					),
					templates: new Map<ResourceType, THREE.Group>(),
				}
			: null;
		const ghostOutlineMat = tracker.mat(
			new THREE.MeshBasicMaterial({
				color: 0x7cb099,
				transparent: true,
				opacity: 0.9,
				depthWrite: false,
				side: THREE.DoubleSide,
			})
		);
		for (const pre of explorePreview) {
			const { x, z } = axialToWorld3D(pre.coord);
			const h = TERRAIN_HEIGHT_3D[pre.terrain];
			const ghost = new THREE.Group();
			ghost.name = `exploration-ghost:${hexKey(pre.coord)}`;
			const slab = new THREE.Mesh(terrainAssets.hexGeos[pre.terrain], terrainAssets.terrainMats[pre.terrain]);
			slab.name = "exploration-terrain";
			slab.position.set(x, h / 2, z);
			ghost.add(slab);
			terrainAssets.addLandscape(ghost, pre.coord, pre.terrain, {
				hasCenterPiece: !!pre.fortSlot || !!pre.cityStateSlot,
				resource: !!pre.resource,
			});
			if (pre.fortSlot) {
				const fort = createFort(goldMat);
				fort.position.set(x, h, z);
				ghost.add(fort);
			}
			if (pre.resource && resourceContext) {
				addResourcePiece3D(ghost, pre.resource, x - 0.61, h, z + 0.2, resourceContext);
			}
			// A city-state slot does not disclose its identity/category, so leave its plaza clear.
			// Natural-wonder terrain already has the same crystal landmark as the placed board.
			ghost.traverse((part) => {
				part.raycast = () => {};
				part.castShadow = false;
				part.receiveShadow = false;
				if (part instanceof THREE.Mesh) {
					for (const material of Array.isArray(part.material) ? part.material : [part.material]) {
						material.transparent = true;
						material.opacity = Math.min(material.opacity, 0.62);
						material.depthWrite = false;
					}
				}
			});
			const rim = new THREE.Mesh(targetRingGeo, ghostOutlineMat);
			rim.name = "exploration-footprint";
			rim.position.set(x, h + 0.03, z);
			rim.raycast = () => {};
			ghost.add(rim);
			group.add(ghost);
			pulsingMeshes.push(rim);
		}
	}

	return { group, pulsingMeshes, targetMaterials };
}
