import type { ViewerPreferences } from "@boardgamers/protocol/contracts";
import {
	CITY_STATE_BY_ID,
	hexKey,
	hexNeighbors,
	isMatureCity,
	LEADER_BY_ID,
	type DistrictType,
	type FocusType,
	type GameState,
	type HexCoord,
	type HexKey,
	type LeaderId,
	type ResourceType,
	type Terrain,
} from "civ-new-dawn-engine";
import * as THREE from "three";
import type { ExplorePreviewHex } from "../components/HexMap.svelte";
import { CIV_EMBLEMS } from "./civ-emblems.js";
import { DISTRICT_META, getPlayerColor, type HexHighlight } from "./ui-helpers.js";

export const HEX_R_3D = 1.0;
export const HEX_VISUAL_R_3D = 0.968;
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
	water: 0.14,
	grassland: 0.26,
	desert: 0.27,
	forest: 0.29,
	hills: 0.36,
	mountain: 0.31,
	naturalWonder: 0.36,
};

const TERRAIN_COLORS_DARK: Record<Terrain, number> = {
	grassland: 0x5c7f48,
	hills: 0x9b824c,
	forest: 0x35593c,
	desert: 0xc6a163,
	mountain: 0x70685f,
	water: 0x234f5e,
	naturalWonder: 0x3a7670,
};

const TERRAIN_COLORS_LIGHT: Record<Terrain, number> = {
	grassland: 0x779b5c,
	hills: 0xb79d5d,
	forest: 0x48734d,
	desert: 0xdab879,
	mountain: 0x8b8378,
	water: 0x346d7e,
	naturalWonder: 0x4a8c83,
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

/** Create a crisp billboarded Canvas2D sprite showing a player's unique Civ Emblem + nameplate above their Capital. */
function createCapitalBadgeSprite(
	leader: LeaderId,
	civName: string,
	colorHex: string,
	tracker: ResourceTracker
): THREE.Sprite {
	const w = 256;
	const h = 160;
	const canvas = document.createElement("canvas");
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext("2d");

	if (ctx) {
		ctx.clearRect(0, 0, w, h);
		const cx = w / 2;
		const cy = 54;
		const r = 40;

		// Soft outer golden halo
		const halo = ctx.createRadialGradient(cx, cy, r * 0.65, cx, cy, r + 14);
		halo.addColorStop(0, "rgba(245, 214, 138, 0.55)");
		halo.addColorStop(1, "rgba(245, 214, 138, 0)");
		ctx.fillStyle = halo;
		ctx.beginPath();
		ctx.arc(cx, cy, r + 14, 0, Math.PI * 2);
		ctx.fill();

		// Medallion body in player's color
		const grad = ctx.createRadialGradient(cx - 12, cy - 14, 6, cx, cy, r);
		grad.addColorStop(0, "#ffffff");
		grad.addColorStop(0.18, colorHex);
		grad.addColorStop(1, colorHex);
		ctx.fillStyle = grad;
		ctx.beginPath();
		ctx.arc(cx, cy, r, 0, Math.PI * 2);
		ctx.fill();

		// Subtle darkening vignette on lower half
		const shade = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
		shade.addColorStop(0, "rgba(255,255,255,0.16)");
		shade.addColorStop(0.6, "rgba(0,0,0,0)");
		shade.addColorStop(1, "rgba(0,0,0,0.32)");
		ctx.fillStyle = shade;
		ctx.beginPath();
		ctx.arc(cx, cy, r, 0, Math.PI * 2);
		ctx.fill();

		// Gilded medallion border
		ctx.lineWidth = 4.5;
		ctx.strokeStyle = "#f5d68a";
		ctx.stroke();

		// Draw exact unique Civ emblem from shared CIV_EMBLEMS Path2D definitions
		const emblemDef = CIV_EMBLEMS[leader];
		ctx.save();
		const scale = 2.4;
		ctx.translate(cx - 12 * scale, cy - 12 * scale);
		ctx.scale(scale, scale);
		ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
		ctx.shadowBlur = 2.5;
		ctx.shadowOffsetY = 1;
		for (const p of emblemDef.paths) {
			const path2d = new Path2D(p.d);
			ctx.globalAlpha = p.opacity ?? 1;
			if (p.mode === "fill") {
				ctx.fillStyle = "#fff8e4";
				ctx.fill(path2d, "evenodd");
			} else {
				ctx.strokeStyle = "#fff8e4";
				ctx.lineWidth = p.strokeWidth ?? 2;
				ctx.lineCap = "round";
				ctx.lineJoin = "round";
				ctx.stroke(path2d);
			}
		}
		ctx.restore();

		// Nameplate pill underneath medallion
		const label = civName.length > 14 ? `${civName.slice(0, 13)}…` : civName;
		ctx.font = '700 24px Georgia, "Times New Roman", serif';
		const textW = ctx.measureText(label).width;
		const pillW = Math.min(w - 16, Math.max(96, textW + 28));
		const pillH = 36;
		const px = cx - pillW / 2;
		const py = 104;

		ctx.fillStyle = "rgba(28, 22, 16, 0.92)";
		ctx.strokeStyle = "#c89b4b";
		ctx.lineWidth = 2.5;
		ctx.beginPath();
		ctx.roundRect(px, py, pillW, pillH, 18);
		ctx.fill();
		ctx.stroke();

		ctx.fillStyle = "#f4ead4";
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillText(label, cx, py + pillH / 2 + 1);
	}

	const tex = tracker.tex(new THREE.CanvasTexture(canvas));
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.needsUpdate = true;

	const mat = tracker.mat(
		new THREE.SpriteMaterial({
			map: tex,
			transparent: true,
			depthTest: false,
			depthWrite: false,
		})
	);
	const sprite = new THREE.Sprite(mat);
	sprite.scale.set(1.88, 1.18, 1);
	sprite.renderOrder = 20;
	return sprite;
}

/** Create a subtle floating label pill sprite for City-States. */
function createCityStateLabelSprite(name: string, accentHex: number, tracker: ResourceTracker): THREE.Sprite {
	const w = 220;
	const h = 54;
	const canvas = document.createElement("canvas");
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext("2d");

	if (ctx) {
		ctx.clearRect(0, 0, w, h);
		const label = name.length > 13 ? `${name.slice(0, 12)}…` : name;
		ctx.font = '700 22px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
		const textW = ctx.measureText(label).width;
		const pillW = Math.min(w - 12, Math.max(84, textW + 26));
		const pillH = 34;
		const px = (w - pillW) / 2;
		const py = (h - pillH) / 2;

		ctx.fillStyle = "rgba(28, 22, 16, 0.9)";
		ctx.strokeStyle = `#${accentHex.toString(16).padStart(6, "0")}`;
		ctx.lineWidth = 3;
		ctx.beginPath();
		ctx.roundRect(px, py, pillW, pillH, 17);
		ctx.fill();
		ctx.stroke();

		ctx.fillStyle = "#f2e7cf";
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillText(label, w / 2, h / 2 + 1);
	}

	const tex = tracker.tex(new THREE.CanvasTexture(canvas));
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.needsUpdate = true;

	const mat = tracker.mat(
		new THREE.SpriteMaterial({
			map: tex,
			transparent: true,
			depthTest: false,
			depthWrite: false,
		})
	);
	const sprite = new THREE.Sprite(mat);
	sprite.scale.set(1.22, 0.3, 1);
	sprite.renderOrder = 15;
	return sprite;
}

/** Create decorative tabletop compass rings underneath the board. */
export function buildTabletopGround(darkTheme: boolean, tracker: ResourceTracker): THREE.Group {
	const group = new THREE.Group();

	const groundGeo = tracker.geo(new THREE.CircleGeometry(70, 64));
	groundGeo.rotateX(-Math.PI / 2);
	const groundMat = tracker.mat(
		new THREE.MeshStandardMaterial({
			color: darkTheme ? 0x221b14 : 0xeadec6,
			roughness: darkTheme ? 0.9 : 0.95,
			metalness: darkTheme ? 0.05 : 0.02,
		})
	);
	const ground = new THREE.Mesh(groundGeo, groundMat);
	ground.position.y = -0.02;
	ground.receiveShadow = true;
	group.add(ground);

	// Subtle engraved brass cartographic compass rings
	const ringColor = darkTheme ? 0xc89b4b : 0x8c6629;
	const ringMat = tracker.mat(
		new THREE.MeshBasicMaterial({
			color: ringColor,
			transparent: true,
			opacity: darkTheme ? 0.14 : 0.2,
			side: THREE.DoubleSide,
		})
	);
	for (const rad of [7.5, 13.5, 20.5]) {
		const ringGeo = tracker.geo(new THREE.RingGeometry(rad - 0.035, rad + 0.035, 96));
		ringGeo.rotateX(-Math.PI / 2);
		const ring = new THREE.Mesh(ringGeo, ringMat);
		ring.position.y = -0.005;
		group.add(ring);
	}

	return group;
}

export interface BoardBuildResult {
	group: THREE.Group;
	pickMeshes: THREE.Mesh[];
	bounds: { cx: number; cz: number; radius: number };
}

/** Build the complete 3D tabletop board: sculpted hex terrain, seams, features, cities, districts, and units. */
export function buildBoard3D(
	gameState: GameState,
	preferences: ViewerPreferences | null,
	darkTheme: boolean,
	selectedUnitId: string | null,
	tracker: ResourceTracker
): BoardBuildResult {
	const group = new THREE.Group();
	const pickMeshes: THREE.Mesh[] = [];
	const spaces = Object.values(gameState.map);

	// Shared reusable geometries
	const hexGeos: Record<Terrain, THREE.CylinderGeometry> = {
		water: tracker.geo(new THREE.CylinderGeometry(HEX_VISUAL_R_3D, HEX_VISUAL_R_3D, TERRAIN_HEIGHT_3D.water, 6)),
		grassland: tracker.geo(
			new THREE.CylinderGeometry(HEX_VISUAL_R_3D * 0.985, HEX_VISUAL_R_3D, TERRAIN_HEIGHT_3D.grassland, 6)
		),
		desert: tracker.geo(
			new THREE.CylinderGeometry(HEX_VISUAL_R_3D * 0.985, HEX_VISUAL_R_3D, TERRAIN_HEIGHT_3D.desert, 6)
		),
		forest: tracker.geo(
			new THREE.CylinderGeometry(HEX_VISUAL_R_3D * 0.985, HEX_VISUAL_R_3D, TERRAIN_HEIGHT_3D.forest, 6)
		),
		hills: tracker.geo(new THREE.CylinderGeometry(HEX_VISUAL_R_3D * 0.98, HEX_VISUAL_R_3D, TERRAIN_HEIGHT_3D.hills, 6)),
		mountain: tracker.geo(
			new THREE.CylinderGeometry(HEX_VISUAL_R_3D * 0.98, HEX_VISUAL_R_3D, TERRAIN_HEIGHT_3D.mountain, 6)
		),
		naturalWonder: tracker.geo(
			new THREE.CylinderGeometry(HEX_VISUAL_R_3D * 0.98, HEX_VISUAL_R_3D, TERRAIN_HEIGHT_3D.naturalWonder, 6)
		),
	};

	const palette = darkTheme ? TERRAIN_COLORS_DARK : TERRAIN_COLORS_LIGHT;
	const terrainMats: Record<Terrain, THREE.MeshStandardMaterial> = {
		water: tracker.mat(
			new THREE.MeshStandardMaterial({
				color: palette.water,
				roughness: 0.22,
				metalness: 0.2,
			})
		),
		grassland: tracker.mat(new THREE.MeshStandardMaterial({ color: palette.grassland, roughness: 0.82 })),
		desert: tracker.mat(new THREE.MeshStandardMaterial({ color: palette.desert, roughness: 0.88 })),
		forest: tracker.mat(new THREE.MeshStandardMaterial({ color: palette.forest, roughness: 0.84 })),
		hills: tracker.mat(new THREE.MeshStandardMaterial({ color: palette.hills, roughness: 0.84 })),
		mountain: tracker.mat(new THREE.MeshStandardMaterial({ color: palette.mountain, roughness: 0.86 })),
		naturalWonder: tracker.mat(
			new THREE.MeshStandardMaterial({
				color: palette.naturalWonder,
				roughness: 0.52,
				metalness: 0.14,
			})
		),
	};

	// Shared decorative materials
	const woodMat = tracker.mat(new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.9 }));
	const pineDarkMat = tracker.mat(
		new THREE.MeshStandardMaterial({ color: darkTheme ? 0x1d4d31 : 0x26633c, roughness: 0.82 })
	);
	const pineLightMat = tracker.mat(
		new THREE.MeshStandardMaterial({ color: darkTheme ? 0x2c6b42 : 0x36804f, roughness: 0.8 })
	);
	const hillMoundMat = tracker.mat(
		new THREE.MeshStandardMaterial({ color: darkTheme ? 0x9b8c4f : 0xb5a362, roughness: 0.85 })
	);
	const duneMat = tracker.mat(
		new THREE.MeshStandardMaterial({ color: darkTheme ? 0xd9b36c : 0xe4c583, roughness: 0.88 })
	);
	const rockMat = tracker.mat(
		new THREE.MeshStandardMaterial({ color: darkTheme ? 0x766e63 : 0x8f8578, roughness: 0.9, flatShading: true })
	);
	const snowMat = tracker.mat(new THREE.MeshStandardMaterial({ color: 0xf5f0e4, roughness: 0.68, flatShading: true }));
	const marbleMat = tracker.mat(new THREE.MeshStandardMaterial({ color: 0xefe7d6, roughness: 0.5 }));
	const stoneWallMat = tracker.mat(new THREE.MeshStandardMaterial({ color: 0x8e8679, roughness: 0.8 }));
	const goldMat = tracker.mat(
		new THREE.MeshStandardMaterial({
			color: 0xd6aa4c,
			roughness: 0.34,
			metalness: 0.62,
		})
	);
	const goldGlowMat = tracker.mat(
		new THREE.MeshStandardMaterial({
			color: 0xebc974,
			emissive: 0xb8842a,
			emissiveIntensity: 0.42,
			roughness: 0.38,
			metalness: 0.42,
		})
	);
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
	const waveMat = tracker.mat(new THREE.MeshBasicMaterial({ color: 0xd3e3df, transparent: true, opacity: 0.28 }));
	const barbBodyMat = tracker.mat(new THREE.MeshStandardMaterial({ color: 0x3b1b18, roughness: 0.72 }));
	const barbAccentMat = tracker.mat(
		new THREE.MeshStandardMaterial({ color: 0xb84a42, emissive: 0x5c1d18, emissiveIntensity: 0.28, roughness: 0.48 })
	);
	const diamondMat = tracker.mat(
		new THREE.MeshStandardMaterial({
			color: 0xdce6e8,
			emissive: 0x6c8c96,
			emissiveIntensity: 0.26,
			roughness: 0.15,
			metalness: 0.32,
			flatShading: true,
		})
	);
	const oilMat = tracker.mat(new THREE.MeshStandardMaterial({ color: 0x26211c, roughness: 0.2, metalness: 0.32 }));
	const mercuryMat = tracker.mat(new THREE.MeshStandardMaterial({ color: 0xd6dfe0, roughness: 0.14, metalness: 0.88 }));
	const selUnitRingMat = tracker.mat(new THREE.MeshBasicMaterial({ color: 0xefc974, side: THREE.DoubleSide }));

	// Shared micro geometries
	const trunkGeo = tracker.geo(new THREE.CylinderGeometry(0.032, 0.045, 0.16, 5));
	const pineBotGeo = tracker.geo(new THREE.ConeGeometry(0.15, 0.28, 6));
	const pineTopGeo = tracker.geo(new THREE.ConeGeometry(0.11, 0.24, 6));
	const hillGeo = tracker.geo(new THREE.SphereGeometry(0.32, 10, 7));
	const duneGeo = tracker.geo(new THREE.SphereGeometry(0.32, 12, 7, 0, Math.PI * 2, 0, Math.PI / 2));
	const mtnMainGeo = tracker.geo(new THREE.ConeGeometry(0.42, 0.86, 5));
	const mtnSideGeo = tracker.geo(new THREE.ConeGeometry(0.28, 0.56, 5));
	const snowMainGeo = tracker.geo(new THREE.ConeGeometry(0.165, 0.32, 5));
	const snowSideGeo = tracker.geo(new THREE.ConeGeometry(0.11, 0.21, 5));
	const crystalTallGeo = tracker.geo(new THREE.ConeGeometry(0.14, 0.68, 6));
	const crystalSmallGeo = tracker.geo(new THREE.ConeGeometry(0.1, 0.44, 6));
	const matureHaloGeo = tracker.geo(createHexRingGeometry(0.76, 0.87));
	const controlHexRingGeo = tracker.geo(createHexRingGeometry(0.68, 0.84));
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
					roughness: 0.46,
					metalness: 0.14,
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
	const barbKeys = new Set<HexKey>(gameState.barbarians.map((b) => hexKey(b.pos)));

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
		const slab = new THREE.Mesh(hexGeos[sp.terrain], terrainMats[sp.terrain]);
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

		// Sculpted terrain props
		if (sp.terrain === "hills") {
			const count = hasCenterPiece ? 2 : 3;
			for (let i = 0; i < count; i += 1) {
				const angle = hexHash(sp.coord.q, sp.coord.r, i * 11 + 1) * Math.PI * 2;
				const dist = hasCenterPiece ? 0.5 : 0.2 + hexHash(sp.coord.q, sp.coord.r, i * 7 + 3) * 0.24;
				const mound = new THREE.Mesh(hillGeo, hillMoundMat);
				const sc = 0.72 + hexHash(sp.coord.q, sp.coord.r, i * 13 + 5) * 0.35;
				mound.scale.set(sc, sc * 0.44, sc * 0.9);
				mound.position.set(x + Math.cos(angle) * dist, topY - 0.02, z + Math.sin(angle) * dist);
				mound.receiveShadow = true;
				mound.castShadow = true;
				group.add(mound);
			}
		} else if (sp.terrain === "forest") {
			const treeOffsets = hasCenterPiece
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
					];
			for (let i = 0; i < treeOffsets.length; i += 1) {
				const off = treeOffsets[i]!;
				const jitterX = (hexHash(sp.coord.q, sp.coord.r, i * 17 + 1) - 0.5) * 0.1;
				const jitterZ = (hexHash(sp.coord.q, sp.coord.r, i * 19 + 2) - 0.5) * 0.1;
				const tx = x + off.ox + jitterX;
				const tz = z + off.oz + jitterZ;
				const tree = new THREE.Group();
				const trunk = new THREE.Mesh(trunkGeo, woodMat);
				trunk.position.y = 0.08;
				tree.add(trunk);
				const bot = new THREE.Mesh(pineBotGeo, pineDarkMat);
				bot.position.y = 0.23;
				bot.castShadow = true;
				tree.add(bot);
				const top = new THREE.Mesh(pineTopGeo, pineLightMat);
				top.position.y = 0.38;
				top.castShadow = true;
				tree.add(top);
				tree.scale.setScalar(off.sc);
				tree.position.set(tx, topY, tz);
				group.add(tree);
			}
		} else if (sp.terrain === "desert") {
			const rot = hexHash(sp.coord.q, sp.coord.r, 5) * Math.PI;
			for (let i = 0; i < 2; i += 1) {
				const dune = new THREE.Mesh(duneGeo, duneMat);
				dune.scale.set(1.32, 0.36, 0.56);
				dune.rotation.y = rot + i * 0.25;
				const dOff = (i === 0 ? -0.24 : 0.24) * (hasCenterPiece ? 1.5 : 1);
				dune.position.set(x + Math.cos(rot + Math.PI / 2) * dOff, topY - 0.01, z + Math.sin(rot + Math.PI / 2) * dOff);
				dune.receiveShadow = true;
				group.add(dune);
			}
		} else if (sp.terrain === "mountain") {
			const rot = hexHash(sp.coord.q, sp.coord.r, 9) * Math.PI * 2;
			const p1 = new THREE.Mesh(mtnMainGeo, rockMat);
			p1.position.set(x - 0.08, topY + 0.42, z - 0.06);
			p1.rotation.y = rot;
			p1.castShadow = true;
			p1.receiveShadow = true;
			group.add(p1);

			const s1 = new THREE.Mesh(snowMainGeo, snowMat);
			s1.position.set(x - 0.08, topY + 0.71, z - 0.06);
			s1.rotation.y = rot;
			group.add(s1);

			const p2 = new THREE.Mesh(mtnSideGeo, rockMat);
			p2.position.set(x + 0.28, topY + 0.27, z + 0.18);
			p2.rotation.y = rot + 1.1;
			p2.castShadow = true;
			group.add(p2);

			const s2 = new THREE.Mesh(snowSideGeo, snowMat);
			s2.position.set(x + 0.28, topY + 0.47, z + 0.18);
			s2.rotation.y = rot + 1.1;
			group.add(s2);
		} else if (sp.terrain === "water") {
			const wGeo = tracker.geo(new THREE.BoxGeometry(0.42, 0.012, 0.04));
			const w1 = new THREE.Mesh(wGeo, waveMat);
			w1.position.set(x - 0.14, topY + 0.01, z - 0.14);
			group.add(w1);
			const w2 = new THREE.Mesh(wGeo, waveMat);
			w2.position.set(x + 0.18, topY + 0.01, z + 0.16);
			w2.scale.x = 0.72;
			group.add(w2);
		} else if (sp.terrain === "naturalWonder") {
			const ped = new THREE.Mesh(tracker.geo(new THREE.CylinderGeometry(0.46, 0.56, 0.12, 6)), marbleMat);
			ped.position.set(x, topY + 0.06, z);
			ped.receiveShadow = true;
			group.add(ped);

			const c1 = new THREE.Mesh(crystalTallGeo, crystalGoldMat);
			c1.position.set(x, topY + 0.44, z);
			c1.castShadow = true;
			group.add(c1);

			const c2 = new THREE.Mesh(crystalSmallGeo, crystalTealMat);
			c2.position.set(x - 0.22, topY + 0.3, z + 0.14);
			c2.rotation.z = 0.22;
			c2.castShadow = true;
			group.add(c2);

			const c3 = new THREE.Mesh(crystalSmallGeo, crystalTealMat);
			c3.position.set(x + 0.2, topY + 0.28, z - 0.14);
			c3.rotation.z = -0.2;
			c3.castShadow = true;
			group.add(c3);

			const nwHalo = new THREE.Mesh(matureHaloGeo, crystalTealMat);
			nwHalo.position.set(x, topY + 0.015, z);
			group.add(nwHalo);
		}

		// Sculpted Resources
		if (sp.resource) {
			addResourcePiece3D(group, sp.resource, x - 0.48, topY, z + 0.34, {
				marbleMat,
				diamondMat,
				oilMat,
				mercuryMat,
				goldMat,
				tracker,
			});
		}

		// Control Token (player-colored beveled hex border + disc; elevated crenellated shield ring when Reinforced)
		if (sp.control) {
			const pMat = getPlayerMat(sp.control.owner);
			const ring = new THREE.Mesh(controlHexRingGeo, pMat);
			ring.position.set(x, topY + 0.018, z);
			group.add(ring);

			const disc = new THREE.Mesh(
				tracker.geo(new THREE.CylinderGeometry(0.28, 0.32, sp.control.reinforced ? 0.14 : 0.08, 12)),
				pMat
			);
			disc.position.set(x, topY + (sp.control.reinforced ? 0.07 : 0.04), z);
			disc.castShadow = true;
			group.add(disc);

			const seal = new THREE.Mesh(tracker.geo(new THREE.CylinderGeometry(0.14, 0.14, 0.03, 12)), marbleMat);
			seal.position.set(x, topY + (sp.control.reinforced ? 0.15 : 0.085), z);
			group.add(seal);

			if (sp.control.reinforced) {
				// Elevated crenellated golden shield ring
				const shieldTorus = new THREE.Mesh(tracker.geo(new THREE.TorusGeometry(0.42, 0.045, 8, 18)), goldMat);
				shieldTorus.rotation.x = Math.PI / 2;
				shieldTorus.position.set(x, topY + 0.14, z);
				group.add(shieldTorus);

				for (let b = 0; b < 6; b += 1) {
					const a = (b * Math.PI) / 3;
					const merlon = new THREE.Mesh(tracker.geo(new THREE.BoxGeometry(0.12, 0.14, 0.07)), goldMat);
					merlon.position.set(x + Math.cos(a) * 0.42, topY + 0.19, z + Math.sin(a) * 0.42);
					merlon.rotation.y = -a + Math.PI / 2;
					merlon.castShadow = true;
					group.add(merlon);
				}
			}
		}

		// Fort (stone octagonal bastion tower)
		if (sp.fort) {
			const fortGroup = new THREE.Group();
			const baseWall = new THREE.Mesh(tracker.geo(new THREE.CylinderGeometry(0.42, 0.46, 0.24, 8)), stoneWallMat);
			baseWall.position.y = 0.12;
			baseWall.castShadow = true;
			baseWall.receiveShadow = true;
			fortGroup.add(baseWall);

			const keep = new THREE.Mesh(tracker.geo(new THREE.CylinderGeometry(0.24, 0.27, 0.44, 8)), stoneWallMat);
			keep.position.y = 0.22;
			keep.castShadow = true;
			fortGroup.add(keep);

			const capMat = sp.fort.owner !== null ? getPlayerMat(sp.fort.owner) : goldMat;
			const cap = new THREE.Mesh(tracker.geo(new THREE.CylinderGeometry(0.28, 0.28, 0.08, 8)), capMat);
			cap.position.y = 0.46;
			fortGroup.add(cap);

			if (sp.fort.owner !== null) {
				const fRing = new THREE.Mesh(controlHexRingGeo, capMat);
				fRing.position.y = 0.02;
				fortGroup.add(fRing);
			}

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

			const ring = new THREE.Mesh(cityStateRingGeo, accentMat);
			ring.position.y = 0.05;
			csGroup.add(ring);

			const labelSprite = createCityStateLabelSprite(csDef.name, FOCUS_HEX_COLORS[csDef.focusType], tracker);
			labelSprite.position.set(0, 0.72, 0);
			csGroup.add(labelSprite);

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
			const owner = gameState.players[sp.city.owner];
			const pMat = getPlayerMat(sp.city.owner);
			const mature = isMatureCity(gameState, sp, sp.city.owner);
			const cityGroup = new THREE.Group();

			if (mature) {
				const halo = new THREE.Mesh(matureHaloGeo, goldGlowMat);
				halo.position.y = 0.022;
				cityGroup.add(halo);
			}

			// Territory base ring
			const baseRing = new THREE.Mesh(
				tracker.geo(new THREE.CylinderGeometry(0.56, 0.6, 0.07, 12)),
				sp.city.isCapital ? goldMat : marbleMat
			);
			baseRing.position.y = 0.035;
			baseRing.receiveShadow = true;
			cityGroup.add(baseRing);

			if (sp.city.isCapital) {
				// Grand gilded-roof palace/keep
				const keep = new THREE.Mesh(tracker.geo(new THREE.BoxGeometry(0.46, 0.42, 0.46)), pMat);
				keep.position.y = 0.28;
				keep.castShadow = true;
				cityGroup.add(keep);

				const roof = new THREE.Mesh(tracker.geo(new THREE.ConeGeometry(0.4, 0.28, 4)), goldMat);
				roof.rotation.y = Math.PI / 4;
				roof.position.y = 0.62;
				roof.castShadow = true;
				cityGroup.add(roof);

				// Flanking corner spires
				for (const [sx, sz] of [
					[-0.32, -0.26],
					[0.32, -0.26],
					[-0.32, 0.26],
					[0.32, 0.26],
				] as const) {
					const tower = new THREE.Mesh(tracker.geo(new THREE.CylinderGeometry(0.08, 0.1, 0.36, 8)), marbleMat);
					tower.position.set(sx, 0.24, sz);
					tower.castShadow = true;
					cityGroup.add(tower);
					const tip = new THREE.Mesh(tracker.geo(new THREE.ConeGeometry(0.1, 0.14, 8)), goldMat);
					tip.position.set(sx, 0.48, sz);
					cityGroup.add(tip);
				}

				// Floating Civ Emblem + Civ Name Sprite Badge above Capital!
				if (owner) {
					const badge = createCapitalBadgeSprite(
						owner.leader,
						owner.name || LEADER_BY_ID[owner.leader].civilization,
						playerColorHex(owner.seat),
						tracker
					);
					badge.position.set(0, 1.42, 0);
					cityGroup.add(badge);
				}
			} else {
				// Regular City: settlement cluster
				const hall = new THREE.Mesh(tracker.geo(new THREE.BoxGeometry(0.32, 0.28, 0.32)), pMat);
				hall.position.set(0, 0.2, 0);
				hall.castShadow = true;
				cityGroup.add(hall);

				const hallRoof = new THREE.Mesh(tracker.geo(new THREE.ConeGeometry(0.26, 0.2, 4)), goldMat);
				hallRoof.rotation.y = Math.PI / 4;
				hallRoof.position.set(0, 0.44, 0);
				cityGroup.add(hallRoof);

				for (const [hx, hz] of [
					[-0.28, 0.16],
					[0.28, 0.12],
					[0.04, -0.3],
				] as const) {
					const house = new THREE.Mesh(tracker.geo(new THREE.BoxGeometry(0.18, 0.16, 0.18)), marbleMat);
					house.position.set(hx, 0.14, hz);
					house.castShadow = true;
					cityGroup.add(house);
					const hRoof = new THREE.Mesh(tracker.geo(new THREE.ConeGeometry(0.15, 0.11, 4)), pMat);
					hRoof.rotation.y = Math.PI / 4;
					hRoof.position.set(hx, 0.27, hz);
					cityGroup.add(hRoof);
				}
			}

			// Miniature gilded obelisks for built World Wonders
			if (sp.city.wonders.length > 0) {
				const count = Math.min(3, sp.city.wonders.length);
				for (let w = 0; w < count; w += 1) {
					const a = -0.6 + w * 0.6;
					const obelisk = new THREE.Mesh(tracker.geo(new THREE.ConeGeometry(0.08, 0.34, 4)), goldGlowMat);
					obelisk.position.set(Math.cos(a) * 0.52, 0.24, Math.sin(a) * 0.52);
					cityGroup.add(obelisk);
				}
			}

			cityGroup.position.set(x, topY, z);
			group.add(cityGroup);
		}

		// Barbarian Pawn
		if (barbKeys.has(sp.key)) {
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

				if (unit.kind === "army") {
					// Tactical Army pawn: pedestal + shield + raised battle banner
					const base = new THREE.Mesh(tracker.geo(new THREE.CylinderGeometry(0.2, 0.24, 0.1, 10)), goldMat);
					base.position.y = 0.05;
					uGroup.add(base);

					const shield = new THREE.Mesh(tracker.geo(new THREE.BoxGeometry(0.24, 0.34, 0.1)), pMat);
					shield.position.y = 0.26;
					shield.castShadow = true;
					uGroup.add(shield);

					const pole = new THREE.Mesh(tracker.geo(new THREE.CylinderGeometry(0.02, 0.02, 0.62, 6)), goldMat);
					pole.position.set(0.11, 0.36, 0);
					uGroup.add(pole);

					const banner = new THREE.Mesh(tracker.geo(new THREE.BoxGeometry(0.24, 0.16, 0.03)), pMat);
					banner.position.set(0.22, 0.56, 0);
					banner.castShadow = true;
					uGroup.add(banner);
				} else {
					// Caravan Wagon pawn: chassis + wheels + curved canopy
					const chassis = new THREE.Mesh(tracker.geo(new THREE.BoxGeometry(0.38, 0.1, 0.22)), woodMat);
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

					const trim = new THREE.Mesh(tracker.geo(new THREE.BoxGeometry(0.36, 0.04, 0.25)), goldMat);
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

				uGroup.position.set(x + ox, topY, z + oz);
				group.add(uGroup);
			}
		}
	}

	// Build raised gilded tile seam borders between distinct map tiles & outer perimeter
	const edgeNeighborIndex = [0, 5, 4, 3, 2, 1];
	const outerSeamPositions: number[] = [];
	const innerSeamPositions: number[] = [];

	for (const sp of spaces) {
		const { x, z } = axialToWorld3D(sp.coord);
		const neighs = hexNeighbors(sp.coord);
		const y = TERRAIN_HEIGHT_3D[sp.terrain] + 0.014;
		for (let edge = 0; edge < 6; edge += 1) {
			const nCoord = neighs[edgeNeighborIndex[edge]!]!;
			const nSp = gameState.map[hexKey(nCoord)];
			const isOuter = !nSp;
			const isDiffTile = nSp !== undefined && nSp.tileId !== sp.tileId && sp.key < nSp.key;
			if (!isOuter && !isDiffTile) {
				continue;
			}
			const a1 = ((60 * edge - 30) * Math.PI) / 180;
			const a2 = ((60 * ((edge + 1) % 6) - 30) * Math.PI) / 180;
			const segY = nSp ? Math.max(y, TERRAIN_HEIGHT_3D[nSp.terrain] + 0.014) : y;
			const target = isOuter ? outerSeamPositions : innerSeamPositions;
			target.push(
				x + HEX_R_3D * Math.cos(a1),
				segY,
				z + HEX_R_3D * Math.sin(a1),
				x + HEX_R_3D * Math.cos(a2),
				segY,
				z + HEX_R_3D * Math.sin(a2)
			);
		}
	}

	if (outerSeamPositions.length > 0) {
		const geo = tracker.geo(new THREE.BufferGeometry());
		geo.setAttribute("position", new THREE.Float32BufferAttribute(outerSeamPositions, 3));
		const mat = tracker.mat(
			new THREE.LineBasicMaterial({
				color: darkTheme ? 0xe5c174 : 0x7b5b26,
				transparent: true,
				opacity: 0.72,
			})
		);
		group.add(new THREE.LineSegments(geo, mat));
	}
	if (innerSeamPositions.length > 0) {
		const geo = tracker.geo(new THREE.BufferGeometry());
		geo.setAttribute("position", new THREE.Float32BufferAttribute(innerSeamPositions, 3));
		const mat = tracker.mat(
			new THREE.LineBasicMaterial({
				color: darkTheme ? 0xf0d291 : 0x8f6b32,
				transparent: true,
				opacity: 0.45,
			})
		);
		group.add(new THREE.LineSegments(geo, mat));
	}

	if (!Number.isFinite(minX)) {
		return { group, pickMeshes, bounds: { cx: 0, cz: 0, radius: 6 } };
	}

	const cx = (minX + maxX) / 2;
	const cz = (minZ + maxZ) / 2;
	const spanX = maxX - minX + 2.5;
	const spanZ = maxZ - minZ + 2.5;
	const radius = Math.max(4.5, Math.hypot(spanX, spanZ) * 0.5);

	return { group, pickMeshes, bounds: { cx, cz, radius } };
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
	}
): void {
	const g = new THREE.Group();
	if (resource === "marble") {
		const plinth = new THREE.Mesh(ctx.tracker.geo(new THREE.BoxGeometry(0.24, 0.05, 0.24)), ctx.marbleMat);
		plinth.position.y = 0.025;
		g.add(plinth);
		for (const [cx, cz] of [
			[-0.06, -0.05],
			[0.06, -0.05],
			[0, 0.06],
		] as const) {
			const col = new THREE.Mesh(ctx.tracker.geo(new THREE.CylinderGeometry(0.032, 0.035, 0.22, 8)), ctx.marbleMat);
			col.position.set(cx, 0.14, cz);
			col.castShadow = true;
			g.add(col);
		}
	} else if (resource === "diamond") {
		const main = new THREE.Mesh(ctx.tracker.geo(new THREE.OctahedronGeometry(0.13, 0)), ctx.diamondMat);
		main.position.y = 0.16;
		main.scale.set(0.85, 1.35, 0.85);
		g.add(main);
		const side = new THREE.Mesh(ctx.tracker.geo(new THREE.OctahedronGeometry(0.08, 0)), ctx.diamondMat);
		side.position.set(0.1, 0.1, 0.05);
		g.add(side);
	} else if (resource === "oil") {
		const pool = new THREE.Mesh(ctx.tracker.geo(new THREE.CylinderGeometry(0.15, 0.16, 0.04, 12)), ctx.oilMat);
		pool.position.y = 0.02;
		g.add(pool);
		const derrick = new THREE.Mesh(ctx.tracker.geo(new THREE.ConeGeometry(0.09, 0.28, 4)), ctx.goldMat);
		derrick.position.y = 0.16;
		g.add(derrick);
	} else {
		// Mercury: gleaming silver globules in alchemical dish
		const dish = new THREE.Mesh(ctx.tracker.geo(new THREE.CylinderGeometry(0.14, 0.11, 0.05, 12)), ctx.goldMat);
		dish.position.y = 0.025;
		g.add(dish);
		const orb1 = new THREE.Mesh(ctx.tracker.geo(new THREE.SphereGeometry(0.085, 10, 8)), ctx.mercuryMat);
		orb1.position.set(-0.02, 0.1, 0);
		g.add(orb1);
		const orb2 = new THREE.Mesh(ctx.tracker.geo(new THREE.SphereGeometry(0.055, 8, 6)), ctx.mercuryMat);
		orb2.position.set(0.07, 0.08, 0.04);
		g.add(orb2);
	}
	g.position.set(x, topY, z);
	parent.add(g);
}

function addDistrictPiece3D(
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
		const hall = new THREE.Mesh(ctx.tracker.geo(new THREE.BoxGeometry(0.46, 0.18, 0.34)), ctx.marbleMat);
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
		const hall = new THREE.Mesh(ctx.tracker.geo(new THREE.BoxGeometry(0.46, 0.24, 0.36)), pMat);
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
		const walls = new THREE.Mesh(ctx.tracker.geo(new THREE.BoxGeometry(0.44, 0.24, 0.44)), ctx.stoneWallMat);
		walls.position.y = 0.19;
		walls.castShadow = true;
		g.add(walls);
		const tower = new THREE.Mesh(ctx.tracker.geo(new THREE.CylinderGeometry(0.14, 0.16, 0.44, 8)), pMat);
		tower.position.set(-0.12, 0.29, -0.12);
		tower.castShadow = true;
		g.add(tower);
		const flag = new THREE.Mesh(ctx.tracker.geo(new THREE.BoxGeometry(0.22, 0.12, 0.03)), accentMat);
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
		const stage = new THREE.Mesh(ctx.tracker.geo(new THREE.BoxGeometry(0.46, 0.1, 0.14)), pMat);
		stage.position.set(0, 0.12, -0.14);
		g.add(stage);
	}

	g.position.set(x, topY, z);
	parent.add(g);
}

export interface OverlayBuildResult {
	group: THREE.Group;
	pulsingMeshes: THREE.Mesh[];
}

/** Build the dynamic interactive overlays: legal target rings, hovered player aura rings, path arcs, and explore ghosts. */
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

	const targetRingGeo = tracker.geo(createHexRingGeometry(0.74, 0.95));
	const previewRingGeo = tracker.geo(createHexRingGeometry(0.77, 0.95));
	const previewInnerGeo = tracker.geo(createHexRingGeometry(0.64, 0.69));
	const playerAuraOuterGeo = tracker.geo(createHexRingGeometry(0.8, 0.96));
	const playerAuraInnerGeo = tracker.geo(createHexRingGeometry(0.68, 0.74));
	const cursorRingGeo = tracker.geo(createHexRingGeometry(0.86, 0.96));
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

		const ringMat = tracker.mat(
			new THREE.MeshBasicMaterial({
				color: col,
				transparent: true,
				opacity: isPreview ? 0.88 : 0.94,
				side: THREE.DoubleSide,
			})
		);
		const ring = new THREE.Mesh(isPreview ? previewRingGeo : targetRingGeo, ringMat);
		ring.position.set(x, y, z);
		group.add(ring);
		pulsingMeshes.push(ring);

		if (isPreview) {
			const innerMat = tracker.mat(
				new THREE.MeshBasicMaterial({
					color: 0xf7e7be,
					transparent: true,
					opacity: 0.68,
					side: THREE.DoubleSide,
				})
			);
			const inner = new THREE.Mesh(previewInnerGeo, innerMat);
			inner.position.set(x, y + 0.004, z);
			group.add(inner);
		}

		const fillMat = tracker.mat(
			new THREE.MeshBasicMaterial({
				color: col,
				transparent: true,
				opacity: isPreview ? 0.22 : 0.24,
				side: THREE.DoubleSide,
			})
		);
		const fill = new THREE.Mesh(fillDiscGeo, fillMat);
		fill.rotation.x = -Math.PI / 2;
		fill.rotation.z = Math.PI / 6;
		fill.position.set(x, y - 0.01, z);
		group.add(fill);
	}

	// 2. Hovered Player Territory Highlight Rings
	if (hoveredPlayerHexes.size > 0) {
		const pCol = new THREE.Color(hoveredPlayerColor);
		const outerMat = tracker.mat(
			new THREE.MeshBasicMaterial({
				color: pCol,
				transparent: true,
				opacity: 0.92,
				side: THREE.DoubleSide,
			})
		);
		const innerMat = tracker.mat(
			new THREE.MeshBasicMaterial({
				color: 0xfff3cb,
				transparent: true,
				opacity: 0.78,
				side: THREE.DoubleSide,
			})
		);
		for (const k of hoveredPlayerHexes) {
			const sp = gameState.map[k];
			if (!sp) {
				continue;
			}
			const { x, z } = axialToWorld3D(sp.coord);
			const y = TERRAIN_HEIGHT_3D[sp.terrain] + 0.06;
			const outer = new THREE.Mesh(playerAuraOuterGeo, outerMat);
			outer.position.set(x, y, z);
			group.add(outer);
			pulsingMeshes.push(outer);

			const inner = new THREE.Mesh(playerAuraInnerGeo, innerMat);
			inner.position.set(x, y + 0.005, z);
			group.add(inner);
		}
	}

	// 3. Hovered / Inspected Hex Cursor Outline
	const cursorKey = hoveredKey ?? inspectedKey;
	if (cursorKey && !highlights.has(cursorKey)) {
		const sp = gameState.map[cursorKey];
		if (sp) {
			const { x, z } = axialToWorld3D(sp.coord);
			const y = TERRAIN_HEIGHT_3D[sp.terrain] + 0.038;
			const mat = tracker.mat(
				new THREE.MeshBasicMaterial({
					color: 0xf5d68a,
					transparent: true,
					opacity: 0.85,
					side: THREE.DoubleSide,
				})
			);
			const mesh = new THREE.Mesh(cursorRingGeo, mat);
			mesh.position.set(x, y, z);
			group.add(mesh);
		}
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

	// 5. Exploration Tile Translucent Ghost Hexes
	if (explorePreview.length > 0) {
		const palette = darkTheme ? TERRAIN_COLORS_DARK : TERRAIN_COLORS_LIGHT;
		const ghostOutlineMat = tracker.mat(
			new THREE.MeshBasicMaterial({
				color: 0x7cb099,
				transparent: true,
				opacity: 0.9,
				side: THREE.DoubleSide,
			})
		);
		for (const pre of explorePreview) {
			const { x, z } = axialToWorld3D(pre.coord);
			const h = TERRAIN_HEIGHT_3D[pre.terrain];
			const gGeo = tracker.geo(new THREE.CylinderGeometry(HEX_VISUAL_R_3D * 0.98, HEX_VISUAL_R_3D, h, 6));
			const gMat = tracker.mat(
				new THREE.MeshStandardMaterial({
					color: palette[pre.terrain],
					transparent: true,
					opacity: 0.62,
					roughness: 0.6,
				})
			);
			const mesh = new THREE.Mesh(gGeo, gMat);
			mesh.position.set(x, h / 2, z);
			group.add(mesh);

			const rim = new THREE.Mesh(targetRingGeo, ghostOutlineMat);
			rim.position.set(x, h + 0.03, z);
			group.add(rim);
			pulsingMeshes.push(rim);
		}
	}

	return { group, pulsingMeshes };
}
