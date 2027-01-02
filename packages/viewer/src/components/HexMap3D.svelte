<script lang="ts">
	import type { ViewerPreferences } from "@boardgamers/protocol/contracts";
	import {
		CITY_STATE_BY_ID,
		LEADER_BY_ID,
		type FocusType,
		type GameState,
		type HexCoord,
		type HexKey,
		type LeaderId,
		type MapSpace,
	} from "civ-new-dawn-engine";
	import { Flag, LocateFixed, Minus, Plus, RotateCw, SlidersHorizontal } from "lucide-svelte";
	import { onDestroy, onMount, untrack } from "svelte";
	import * as THREE from "three";
	import type { ActionPiecePreview } from "../lib/action-piece-preview.js";
	import type { LiveFeedbackBatch } from "../lib/live-feedback-types.js";
	import LiveMapLabels from "../lib/LiveMapLabels.svelte";
	import { MapLiveLabelQueue, type MapLiveLabel } from "../lib/map-live-labels.js";
	import {
		LivePieceAnimator,
		MapFeedbackGate,
		snapshotPiecePlacements,
		type MapPiecePlacement,
		type MapPieceTarget,
	} from "../lib/map-live-motion.js";
	import { map3dPieceTargets } from "../lib/map3d-live-motion.js";
	import { buildActionPiecePreviews3D } from "../lib/map3d-action-preview.js";
	import { animateTargetHighlights } from "../lib/map3d-target-highlight.js";
	import {
		axialToWorld3D,
		buildBoard3D,
		buildOverlays3D,
		buildTabletopGround,
		type BoardBuildResult,
		ResourceTracker,
		TERRAIN_HEIGHT_3D,
	} from "../lib/map3d-scene.js";
	import {
		FOCUS_META,
		getPlayerColor,
		getPlayerOwnedHexKeys,
		getPlayerSymbol,
		isColorBlindMode,
		type FocusCoordRequest,
		type HexHighlight,
	} from "../lib/ui-helpers.js";
	import CivEmblem from "./CivEmblem.svelte";
	import type { ExplorePreviewHex } from "./HexMap.svelte";
	import PlayerSymbolBadge from "./PlayerSymbolBadge.svelte";

	interface Props {
		state: GameState;
		preferences: ViewerPreferences | null;
		highlights: Map<HexKey, HexHighlight>;
		previewPath?: HexCoord[];
		piecePreviews?: ActionPiecePreview[];
		explorePreview?: ExplorePreviewHex[];
		selectedUnitId?: string | null;
		inspectedKey?: HexKey | null;
		hoveredPlayer?: number | null;
		focusCoord?: FocusCoordRequest | null;
		showHighlightLabels?: boolean;
		darkTheme?: boolean;
		paused?: boolean;
		feedback?: LiveFeedbackBatch | null;
		onHexClick: (space: MapSpace) => void;
		onHexHover?: (space: MapSpace | null) => void;
		onBackgroundClick?: () => void;
		onWebGLFallback?: () => void;
	}

	let {
		state: gameState,
		preferences,
		highlights,
		previewPath = [],
		piecePreviews = [],
		explorePreview = [],
		selectedUnitId = null,
		inspectedKey = null,
		hoveredPlayer = null,
		focusCoord = null,
		showHighlightLabels = false,
		darkTheme = true,
		paused = false,
		feedback = null,
		onHexClick,
		onHexHover,
		onBackgroundClick,
		onWebGLFallback,
	}: Props = $props();

	let containerEl = $state<HTMLDivElement | null>(null);
	let canvasHostEl = $state<HTMLDivElement | null>(null);
	let hoveredKey = $state<HexKey | null>(null);
	let draggingMode = $state<"none" | "pan" | "orbit">("none");
	let ready = $state(false);
	let boardRebuilds = 0;
	let boardRebuildCount = $state(0);
	let lastBoardVisualKey = "";
	let lastOverlayKey = "";
	let lastPiecePreviewKey = "";
	let lastPulseRenderMs = 0;
	let needsRender = true;

	// Three.js persistent core objects (non-reactive for zero Svelte proxy overhead)
	let renderer: THREE.WebGLRenderer | null = null;
	let scene: THREE.Scene | null = null;
	let camera: THREE.PerspectiveCamera | null = null;
	let keyLight: THREE.DirectionalLight | null = null;
	let fillLight: THREE.DirectionalLight | null = null;
	let hemiLight: THREE.HemisphereLight | null = null;

	let groundGroup: THREE.Group | null = null;
	let boardGroup: THREE.Group | null = null;
	let overlayGroup: THREE.Group | null = null;
	let piecePreviewGroup: THREE.Group | null = null;

	const groundTracker = new ResourceTracker();
	const boardTracker = new ResourceTracker();
	const overlayTracker = new ResourceTracker();
	const piecePreviewTracker = new ResourceTracker();

	let pickMeshes: THREE.Mesh[] = [];
	let pulsingMeshes: THREE.Mesh[] = [];
	let targetMaterials: THREE.ShaderMaterial[] = [];
	let reducedMotion = $state(false);
	const pieceAnimator = new LivePieceAnimator();
	const feedbackGate = new MapFeedbackGate();
	let pieceTargets = new Map<string, MapPieceTarget>();
	let previousPiecePositions = new Map<string, MapPiecePlacement>();
	let liveMovementCount = $state(0);
	let liveLabels = $state.raw<MapLiveLabel[]>([]);
	let liveLabelView = $state<{ refresh: () => void } | undefined>(undefined);
	const labelQueue = new MapLiveLabelQueue((labels) => {
		liveLabels = labels;
	});

	function settleLiveMotion(): void {
		if (pieceAnimator.active) {
			pieceAnimator.settle();
			liveMovementCount = 0;
			if (renderer) {
				renderer.shadowMap.needsUpdate = true;
			}
			markRenderDirty();
		}
	}

	function clearLiveFeedback(): void {
		settleLiveMotion();
		labelQueue.clear();
	}

	function syncLiveFeedback(batch: LiveFeedbackBatch | null, st: GameState, motionReduced: boolean): void {
		if (!batch || batch.afterLogLength !== st.log.length) {
			clearLiveFeedback();
			return;
		}
		const fresh = feedbackGate.claim(batch, st.log.length);
		if (document.hidden) {
			clearLiveFeedback();
			return;
		}
		if (motionReduced) {
			settleLiveMotion();
		}
		if (!fresh) {
			return;
		}
		labelQueue.add(batch);
		pieceAnimator.start(
			batch,
			pieceTargets,
			previousPiecePositions,
			(coord) => {
				const sp = st.map[`${coord.q},${coord.r}`];
				return sp ? { ...axialToWorld3D(coord), y: TERRAIN_HEIGHT_3D[sp.terrain] } : null;
			},
			Date.now(),
			{ reducedMotion: motionReduced, popOffset: { x: 0, y: -0.14, z: 0 } }
		);
		liveMovementCount = pieceAnimator.count;
		if (renderer) {
			renderer.shadowMap.needsUpdate = true;
		}
		markRenderDirty();
	}

	function projectLiveLabel(coord: HexCoord): { x: number; y: number } | null {
		if (!camera || lastRenderW <= 0 || lastRenderH <= 0) {
			return null;
		}
		const sp = gameState.map[`${coord.q},${coord.r}`];
		if (!sp) {
			return null;
		}
		const point = axialToWorld3D(coord);
		projVec.set(point.x, TERRAIN_HEIGHT_3D[sp.terrain] + 0.6, point.z).project(camera);
		if (projVec.z < -1 || projVec.z > 1) {
			return null;
		}
		return { x: (projVec.x * 0.5 + 0.5) * lastRenderW, y: (-projVec.y * 0.5 + 0.5) * lastRenderH };
	}
	let boardBounds: BoardBuildResult["bounds"] = { cx: 0, cz: 0, radius: 7, fitPoints: [] };
	let cameraIsFitted = true;
	let fitViewOffsetX = 0;
	let fitViewOffsetY = 0;
	let initializedMapSig = "";
	let lastRenderW = 0;
	let lastRenderH = 0;

	const colorBlind = $derived(isColorBlindMode(preferences));

	// Screen-space projected HTML map flags (constant sharp pixel size at every zoom level!)
	type MapFlagAnchor =
		| {
				id: string;
				kind: "capital" | "city";
				hexKey: HexKey;
				seat: number;
				worldX: number;
				worldY: number;
				worldZ: number;
				leader: LeaderId;
				name: string;
				color: string;
				isActive: boolean;
		  }
		| {
				id: string;
				kind: "cityState";
				hexKey: HexKey;
				worldX: number;
				worldY: number;
				worldZ: number;
				name: string;
				focusType: FocusType;
				conqueredSeat: number | null;
				conqueredLeader: LeaderId | null;
				conqueredColor: string | null;
		  }
		| {
				id: string;
				kind: "cbOwner";
				hexKey: HexKey;
				seat: number;
				worldX: number;
				worldY: number;
				worldZ: number;
				color: string;
		  }
		| {
				id: string;
				kind: "hlTag";
				hexKey: HexKey;
				worldX: number;
				worldY: number;
				worldZ: number;
				label: string;
				hlKind: HexHighlight["kind"];
		  };

	const mapFlags = $derived.by((): MapFlagAnchor[] => {
		const out: MapFlagAnchor[] = [];
		const cbHexMarked = new Set<string>();
		for (const sp of Object.values(gameState.map)) {
			if (sp.city) {
				const owner = gameState.players[sp.city.owner];
				if (!owner) {
					continue;
				}
				const { x, z } = axialToWorld3D(sp.coord);
				const topY = TERRAIN_HEIGHT_3D[sp.terrain];
				cbHexMarked.add(sp.key);
				out.push({
					id: `city:${sp.key}`,
					kind: sp.city.isCapital ? "capital" : "city",
					hexKey: sp.key,
					seat: owner.seat,
					worldX: x,
					worldY: topY + (sp.city.isCapital || sp.city.wonders.length > 0 ? 1.12 : 0.72),
					worldZ: z,
					leader: owner.leader,
					name: LEADER_BY_ID[owner.leader].civilization,
					color: getPlayerColor(owner, preferences),
					isActive: owner.seat === gameState.activePlayer && !gameState.ended,
				});
			} else if (sp.cityState) {
				const csDef = CITY_STATE_BY_ID[sp.cityState.id];
				const { x, z } = axialToWorld3D(sp.coord);
				const topY = TERRAIN_HEIGHT_3D[sp.terrain];
				const conqOwner =
					sp.cityState.conqueredBy !== null ? (gameState.players[sp.cityState.conqueredBy] ?? null) : null;
				cbHexMarked.add(sp.key);
				out.push({
					id: `cs:${sp.key}`,
					kind: "cityState",
					hexKey: sp.key,
					worldX: x,
					worldY: topY + 0.56,
					worldZ: z,
					name: csDef.name,
					focusType: csDef.focusType,
					conqueredSeat: conqOwner ? conqOwner.seat : null,
					conqueredLeader: conqOwner ? conqOwner.leader : null,
					conqueredColor: conqOwner ? getPlayerColor(conqOwner, preferences) : null,
				});
			} else if (colorBlind) {
				const ownerSeat =
					sp.district?.owner ??
					(sp.fort && sp.fort.owner !== null ? sp.fort.owner : null) ??
					sp.control?.owner ??
					null;
				if (ownerSeat !== null && gameState.players[ownerSeat]) {
					const owner = gameState.players[ownerSeat]!;
					const { x, z } = axialToWorld3D(sp.coord);
					const topY = TERRAIN_HEIGHT_3D[sp.terrain];
					cbHexMarked.add(sp.key);
					out.push({
						id: `cb:${sp.key}`,
						kind: "cbOwner",
						hexKey: sp.key,
						seat: owner.seat,
						worldX: x,
						worldY: topY + 0.34,
						worldZ: z,
						color: getPlayerColor(owner, preferences),
					});
				}
			}
		}
		if (colorBlind) {
			for (const unit of gameState.units) {
				const key = `${unit.pos.q},${unit.pos.r}` as HexKey;
				if (cbHexMarked.has(key)) {
					continue;
				}
				const sp = gameState.map[key];
				const owner = gameState.players[unit.owner];
				if (!sp || !owner) {
					continue;
				}
				cbHexMarked.add(key);
				const { x, z } = axialToWorld3D(sp.coord);
				const topY = TERRAIN_HEIGHT_3D[sp.terrain];
				out.push({
					id: `cb-unit:${unit.id}`,
					kind: "cbOwner",
					hexKey: key,
					seat: owner.seat,
					worldX: x,
					worldY: topY + 0.42,
					worldZ: z,
					color: getPlayerColor(owner, preferences),
				});
			}
		}
		if (showHighlightLabels && highlights.size > 0) {
			for (const [key, hl] of highlights.entries()) {
				if (!hl.label) {
					continue;
				}
				const sp = gameState.map[key];
				if (!sp) {
					continue;
				}
				const { x, z } = axialToWorld3D(sp.coord);
				const topY = TERRAIN_HEIGHT_3D[sp.terrain];
				out.push({
					id: `hl:${key}`,
					kind: "hlTag",
					hexKey: key,
					worldX: x,
					worldY: topY + (sp.city ? 1.55 : 0.45),
					worldZ: z,
					label: hl.label,
					hlKind: hl.kind,
				});
			}
		}
		return out;
	});

	let currentFlags: MapFlagAnchor[] = [];
	const flagElements = new Map<string, HTMLElement>();
	const projVec = new THREE.Vector3();

	function registerFlagNode(node: HTMLElement, id: string) {
		flagElements.set(id, node);
		// Position immediately on mount so there's zero frame at (0,0)
		updateProjectedFlags();
		return {
			destroy() {
				flagElements.delete(id);
			},
		};
	}

	function updateProjectedFlags(): void {
		if (!camera || lastRenderW <= 0 || lastRenderH <= 0 || currentFlags.length === 0) {
			return;
		}
		camera.updateMatrixWorld();
		for (const flag of currentFlags) {
			const el = flagElements.get(flag.id);
			if (!el) {
				continue;
			}
			projVec.set(flag.worldX, flag.worldY, flag.worldZ).project(camera);
			if (projVec.z < -1 || projVec.z > 1) {
				el.style.visibility = "hidden";
				continue;
			}
			const sx = (projVec.x * 0.5 + 0.5) * lastRenderW;
			const sy = (-projVec.y * 0.5 + 0.5) * lastRenderH;
			if (sx < -120 || sx > lastRenderW + 120 || sy < -80 || sy > lastRenderH + 80) {
				el.style.visibility = "hidden";
				continue;
			}
			el.style.visibility = "visible";
			el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
		}
	}

	$effect(() => {
		currentFlags = mapFlags;
		updateProjectedFlags();
	});

	function markRenderDirty(): void {
		needsRender = true;
	}

	function computeBoardVisualKey(
		st: GameState,
		prefs: ViewerPreferences | null,
		isDark: boolean,
		selUnit: string | null
	): string {
		const parts: string[] = [isDark ? "1" : "0", selUnit ?? "", isColorBlindMode(prefs) ? "1" : "0"];
		for (const p of st.players) {
			parts.push(
				`${p.seat}:${p.leader}:${p.dropped ? 1 : 0}:${getPlayerColor(p, prefs)}:${getPlayerSymbol(p.seat, prefs)}`
			);
		}
		for (const t of st.placedTiles) {
			parts.push(`T:${t.tileId}:${t.side}:${t.rotation}:${t.anchor.q},${t.anchor.r}`);
		}
		for (const sp of Object.values(st.map)) {
			parts.push(
				`H:${sp.key}:${sp.terrain}:${sp.tileId}:${sp.resource ?? ""}:${sp.naturalWonder ?? ""}:${
					sp.control ? `${sp.control.owner}${sp.control.reinforced ? "R" : ""}` : ""
				}:${sp.city ? `${sp.city.owner}${sp.city.isCapital ? "C" : ""}${sp.city.wonders.join(",")}` : ""}:${
					sp.district ? `${sp.district.owner}:${sp.district.type}` : ""
				}:${sp.fort ? String(sp.fort.owner) : ""}:${
					sp.cityState ? `${sp.cityState.id}:${String(sp.cityState.conqueredBy ?? "")}` : ""
				}`
			);
		}
		for (const u of st.units) {
			parts.push(`U:${u.id}:${u.owner}:${u.kind}:${u.pos.q},${u.pos.r}`);
		}
		for (const b of st.barbarians) {
			parts.push(`B:${b.id}:${b.pos.q},${b.pos.r}`);
		}
		return parts.join("|");
	}

	// Smooth damped spherical camera state
	// Polar = angle down from +Y axis: 0.32 rad ≈ 72° elevation (near top-down), 0.96 rad ≈ 35° elevation (tabletop iso)
	const MIN_POLAR = 0.32;
	const MAX_POLAR = 0.96;
	const DEFAULT_POLAR = 0.84; // ~42° elevation — a tactile tabletop silhouette without hiding terrain
	const MIN_DIST = 5.5;
	const MAX_DIST = 64;

	const curTarget = new THREE.Vector3(0, 0, 0);
	const dstTarget = new THREE.Vector3(0, 0, 0);
	let curDist = 16;
	let dstDist = 16;
	let curAzimuth = 0;
	let dstAzimuth = 0;
	let curPolar = DEFAULT_POLAR;
	let dstPolar = DEFAULT_POLAR;

	// Pointer & raycaster state
	const raycaster = new THREE.Raycaster();
	const ndc = new THREE.Vector2();
	let activePointerId: number | null = null;
	let dragMoved = false;
	let dragStartX = 0;
	let dragStartY = 0;
	let prevX = 0;
	let prevY = 0;
	let rafId = 0;
	let resizeObserver: ResizeObserver | null = null;
	let disposed = false;

	const hoveredPlayerHexes = $derived.by((): Set<HexKey> => {
		if (hoveredPlayer === null) {
			return new Set();
		}
		return getPlayerOwnedHexKeys(gameState, hoveredPlayer);
	});

	const hoveredPlayerColor = $derived.by((): string => {
		if (hoveredPlayer === null) {
			return "#f5d68a";
		}
		const p = gameState.players[hoveredPlayer];
		return p ? getPlayerColor(p, preferences) : "#f5d68a";
	});

	function updateCameraTransform(): void {
		if (!camera) {
			return;
		}
		const sinP = Math.sin(curPolar);
		const cosP = Math.cos(curPolar);
		camera.position.set(
			curTarget.x + curDist * sinP * Math.sin(curAzimuth),
			curTarget.y + curDist * cosP,
			curTarget.z + curDist * sinP * Math.cos(curAzimuth)
		);
		camera.lookAt(curTarget);
	}

	function mapInsets(): { left: number; right: number; top: number; bottom: number } {
		// Tutorials reserve a wider margin for their floating lesson card.
		const layout = containerEl ? getComputedStyle(containerEl) : null;
		const reservedLeft = Number.parseFloat(layout?.getPropertyValue("--cnd-map-inset-left") ?? "");
		const reservedTop = Number.parseFloat(layout?.getPropertyValue("--cnd-map-inset-top") ?? "");
		return {
			left: Number.isFinite(reservedLeft) ? reservedLeft : lastRenderW > 640 ? 235 : 20,
			right: 58,
			top: Number.isFinite(reservedTop) ? reservedTop : 36,
			bottom: 56,
		};
	}

	function updateViewOffset(): void {
		if (!camera || lastRenderW <= 0 || lastRenderH <= 0) {
			return;
		}
		const { left, right, top, bottom } = mapInsets();
		camera.setViewOffset(
			lastRenderW,
			lastRenderH,
			-(left - right) / 2 + fitViewOffsetX,
			-(top - bottom) / 2 + fitViewOffsetY,
			lastRenderW,
			lastRenderH
		);
	}

	function fitToBoard(immediate = false): void {
		const fovRad = ((camera?.fov ?? 42) * Math.PI) / 180;
		const aspect = camera?.aspect ?? 1.5;
		const { left, right, top, bottom } = mapInsets();
		const usableX = Math.max(0.2, 1 - (left + right) / Math.max(1, lastRenderW));
		const usableY = Math.max(0.2, 1 - (top + bottom) / Math.max(1, lastRenderH));
		const tanV = Math.tan(fovRad / 2) * usableY;
		const tanH = Math.tan(fovRad / 2) * aspect * usableX;
		const sinP = Math.sin(DEFAULT_POLAR);
		const cosP = Math.cos(DEFAULT_POLAR);
		const projectedExtents = (distance: number, azimuth: number) => {
			if (boardBounds.fitPoints.length === 0) {
				return null;
			}
			let minX = Infinity,
				maxX = -Infinity,
				minY = Infinity,
				maxY = -Infinity;
			const sinA = Math.sin(azimuth);
			const cosA = Math.cos(azimuth);
			for (const point of boardBounds.fitPoints) {
				const dx = point.x - boardBounds.cx;
				const dz = point.z - boardBounds.cz;
				const x = dx * cosA - dz * sinA;
				const y = point.y - 0.2;
				const z = dx * sinA + dz * cosA;
				const depth = distance - y * cosP - z * sinP;
				if (depth <= 0.2) {
					return null;
				}
				const sx = x / depth;
				const sy = (y * sinP - z * cosP) / depth;
				minX = Math.min(minX, sx);
				maxX = Math.max(maxX, sx);
				minY = Math.min(minY, sy);
				maxY = Math.max(maxY, sy);
			}
			return { minX, maxX, minY, maxY };
		};
		let needed = MAX_DIST;
		let bestAzimuth = 0;
		// Modular boards vary wildly in shape. Fit their actual projected silhouette,
		// including perspective, and choose a natural angle that uses the table well.
		for (const azimuth of [0, Math.PI / 3, -Math.PI / 3, Math.PI / 2, -Math.PI / 2, Math.PI]) {
			let low = MIN_DIST + 1;
			let high = MAX_DIST;
			for (let step = 0; step < 20; step += 1) {
				const distance = (low + high) / 2;
				const bounds = projectedExtents(distance, azimuth);
				if (!bounds || bounds.maxX - bounds.minX > 2 * tanH || bounds.maxY - bounds.minY > 2 * tanV) {
					low = distance;
				} else {
					high = distance;
				}
			}
			if (high < needed) {
				needed = high;
				bestAzimuth = azimuth;
			}
		}
		if (boardBounds.fitPoints.length === 0) {
			needed = 16;
		}
		cameraIsFitted = true;
		dstTarget.set(boardBounds.cx, 0.2, boardBounds.cz);
		dstDist = Math.max(MIN_DIST, Math.min(MAX_DIST, needed * 1.035));
		dstAzimuth = bestAzimuth;
		const fittedBounds = projectedExtents(dstDist, bestAzimuth);
		const pxPerSlope = lastRenderH / (2 * Math.tan(fovRad / 2));
		fitViewOffsetX = fittedBounds ? (fittedBounds.minX + fittedBounds.maxX) * 0.5 * pxPerSlope : 0;
		fitViewOffsetY = fittedBounds ? -(fittedBounds.minY + fittedBounds.maxY) * 0.5 * pxPerSlope : 0;
		updateViewOffset();
		dstPolar = DEFAULT_POLAR;

		if (immediate) {
			curTarget.copy(dstTarget);
			curDist = dstDist;
			curAzimuth = dstAzimuth;
			curPolar = dstPolar;
			updateCameraTransform();
		}
		markRenderDirty();
	}

	function zoomBy(factor: number): void {
		cameraIsFitted = false;
		dstDist = Math.max(MIN_DIST, Math.min(MAX_DIST, dstDist * factor));
		markRenderDirty();
	}

	function rotateStep(): void {
		cameraIsFitted = false;
		dstAzimuth += Math.PI / 4;
		markRenderDirty();
	}

	function toggleTilt(): void {
		cameraIsFitted = false;
		dstPolar = dstPolar > 0.56 ? 0.36 : DEFAULT_POLAR;
		markRenderDirty();
	}

	function applyThemeToScene(isDark: boolean): void {
		if (!scene || !keyLight || !fillLight || !hemiLight) {
			return;
		}
		const bgHex = isDark ? 0x0b2026 : 0xb3c3b9;
		scene.background = new THREE.Color(bgHex);
		scene.fog = new THREE.Fog(bgHex, 48, 110);

		if (isDark) {
			keyLight.color.setHex(0xfff1dc);
			keyLight.intensity = 2.5;
			fillLight.color.setHex(0xb7d9d4);
			fillLight.intensity = 0.8;
			hemiLight.color.setHex(0xe4efec);
			hemiLight.groundColor.setHex(0x26433d);
			hemiLight.intensity = 1.15;
		} else {
			keyLight.color.setHex(0xfff6e2);
			keyLight.intensity = 2.35;
			fillLight.color.setHex(0xc8dcd5);
			fillLight.intensity = 0.75;
			hemiLight.color.setHex(0xfffaf0);
			hemiLight.groundColor.setHex(0x7c978f);
			hemiLight.intensity = 1.25;
		}

		if (groundGroup) {
			scene.remove(groundGroup);
			groundTracker.disposeAll();
			groundGroup = null;
		}
		groundGroup = buildTabletopGround(isDark, groundTracker);
		scene.add(groundGroup);
		if (renderer) {
			renderer.shadowMap.needsUpdate = true;
		}
		markRenderDirty();
	}

	function rebuildBoard(st: GameState, prefs: ViewerPreferences | null, isDark: boolean, selUnit: string | null): void {
		if (!scene) {
			return;
		}
		const visualKey = computeBoardVisualKey(st, prefs, isDark, selUnit);
		if (boardGroup && visualKey === lastBoardVisualKey) {
			return;
		}
		lastBoardVisualKey = visualKey;
		settleLiveMotion();
		previousPiecePositions = snapshotPiecePlacements(pieceTargets);
		pieceTargets.clear();
		if (boardGroup) {
			scene.remove(boardGroup);
			boardTracker.disposeAll();
			boardGroup = null;
		}
		const built = buildBoard3D(st, prefs, isDark, selUnit, boardTracker);
		boardGroup = built.group;
		pieceTargets = map3dPieceTargets(st, built.pieces);
		pickMeshes = built.pickMeshes;
		boardBounds = built.bounds;
		boardRebuilds += 1;
		boardRebuildCount = boardRebuilds;
		scene.add(boardGroup);

		// Center shadow frustum cleanly around the board
		if (keyLight) {
			const r = Math.max(9, boardBounds.radius * 1.05);
			keyLight.position.set(boardBounds.cx - 9, 18, boardBounds.cz + 7);
			keyLight.target.position.set(boardBounds.cx, 0, boardBounds.cz);
			keyLight.target.updateMatrixWorld();
			keyLight.shadow.camera.left = -r;
			keyLight.shadow.camera.right = r;
			keyLight.shadow.camera.top = r;
			keyLight.shadow.camera.bottom = -r;
			keyLight.shadow.camera.updateProjectionMatrix();
		}

		const sig = `${st.players.length}:${st.placedTiles[0]?.tileId ?? ""}:${st.placedTiles[0]?.side ?? ""}`;
		if (sig !== initializedMapSig) {
			initializedMapSig = sig;
			fitToBoard(true);
		}
		if (renderer) {
			renderer.shadowMap.needsUpdate = true;
		}
		markRenderDirty();
	}

	function rebuildOverlays(
		st: GameState,
		hl: Map<HexKey, HexHighlight>,
		path: HexCoord[],
		ghosts: ExplorePreviewHex[],
		hovPlayerHexes: Set<HexKey>,
		hovPlayerCol: string,
		hovKey: HexKey | null,
		inspKey: HexKey | null,
		isDark: boolean
	): void {
		if (!scene) {
			return;
		}
		const overlayParts: string[] = [isDark ? "1" : "0", hovKey ?? "", inspKey ?? "", hovPlayerCol];
		for (const [k, v] of hl) {
			overlayParts.push(`H:${k}:${v.kind}:${v.label ?? ""}`);
		}
		for (const c of path) {
			overlayParts.push(`P:${c.q},${c.r}`);
		}
		for (const g of ghosts) {
			overlayParts.push(`G:${g.coord.q},${g.coord.r}:${g.terrain}`);
		}
		for (const k of hovPlayerHexes) {
			overlayParts.push(`O:${k}`);
		}
		const overlayKey = overlayParts.join("|");
		if (overlayGroup && overlayKey === lastOverlayKey) {
			return;
		}
		lastOverlayKey = overlayKey;
		if (overlayGroup) {
			scene.remove(overlayGroup);
			overlayTracker.disposeAll();
			overlayGroup = null;
		}
		const built = buildOverlays3D(
			st,
			hl,
			path,
			ghosts,
			hovPlayerHexes,
			hovPlayerCol,
			hovKey,
			inspKey,
			isDark,
			overlayTracker
		);
		overlayGroup = built.group;
		pulsingMeshes = built.pulsingMeshes;
		targetMaterials = built.targetMaterials;
		animateTargetHighlights(targetMaterials, performance.now(), reducedMotion);
		scene.add(overlayGroup);
		markRenderDirty();
	}

	function resizeRenderer(): void {
		if (!renderer || !camera || !containerEl) {
			return;
		}
		const rect = containerEl.getBoundingClientRect();
		const w = Math.max(1, Math.floor(rect.width));
		const h = Math.max(1, Math.floor(rect.height));
		if (w === lastRenderW && h === lastRenderH) {
			return;
		}
		lastRenderW = w;
		lastRenderH = h;
		camera.aspect = w / h;
		camera.updateProjectionMatrix();
		updateViewOffset();
		renderer.setSize(w, h, false);
		if (cameraIsFitted && boardBounds.fitPoints.length > 0) {
			fitToBoard(true);
		}
		markRenderDirty();
	}

	function pickHexAtClientPos(clientX: number, clientY: number): HexKey | null {
		if (!camera || !containerEl || pickMeshes.length === 0) {
			return null;
		}
		const rect = containerEl.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0) {
			return null;
		}
		ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
		ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
		raycaster.setFromCamera(ndc, camera);
		const hits = raycaster.intersectObjects(pickMeshes, false);
		const first = hits[0];
		if (!first) {
			return null;
		}
		const key = first.object.userData?.hexKey;
		return typeof key === "string" ? (key as HexKey) : null;
	}

	function handlePointerDown(e: PointerEvent): void {
		if (!containerEl) {
			return;
		}
		if ((e.target as HTMLElement | null)?.closest(".cnd-map-controls")) {
			return;
		}
		if (e.button === 2 || (e.button === 0 && e.shiftKey)) {
			draggingMode = "orbit";
		} else if (e.button === 0) {
			draggingMode = "pan";
		} else {
			return;
		}
		activePointerId = e.pointerId;
		dragMoved = false;
		dragStartX = e.clientX;
		dragStartY = e.clientY;
		prevX = e.clientX;
		prevY = e.clientY;
		try {
			containerEl.setPointerCapture(e.pointerId);
		} catch {
			// Ignore synthetic events without capture support
		}
	}

	function handlePointerMove(e: PointerEvent): void {
		if (draggingMode !== "none" && (activePointerId === null || e.pointerId === activePointerId)) {
			const dx = e.clientX - prevX;
			const dy = e.clientY - prevY;
			prevX = e.clientX;
			prevY = e.clientY;

			if (Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY) > 5) {
				dragMoved = true;
				cameraIsFitted = false;
			}

			if (draggingMode === "orbit") {
				dstAzimuth -= dx * 0.0075;
				dstPolar = Math.max(MIN_POLAR, Math.min(MAX_POLAR, dstPolar - dy * 0.006));
			} else if (draggingMode === "pan") {
				const panScale = dstDist * 0.00145;
				const cosA = Math.cos(curAzimuth);
				const sinA = Math.sin(curAzimuth);
				// Right vector in XZ: (cosA, 0, -sinA), Forward vector into screen in XZ: (-sinA, 0, -cosA)
				dstTarget.x += (-dx * cosA - dy * sinA) * panScale;
				dstTarget.z += (dx * sinA - dy * cosA) * panScale;
				// Soft clamp pan so board cannot get lost off-screen
				const maxOffset = boardBounds.radius + 7;
				dstTarget.x = Math.max(boardBounds.cx - maxOffset, Math.min(boardBounds.cx + maxOffset, dstTarget.x));
				dstTarget.z = Math.max(boardBounds.cz - maxOffset, Math.min(boardBounds.cz + maxOffset, dstTarget.z));
			}
			return;
		}

		// Raycast hover when pointer moves freely
		const key = pickHexAtClientPos(e.clientX, e.clientY);
		if (key !== hoveredKey) {
			hoveredKey = key;
			onHexHover?.(key ? (gameState.map[key] ?? null) : null);
		}
	}

	function handlePointerUp(e: PointerEvent): void {
		const wasPanClick = draggingMode === "pan" && !dragMoved && e.button === 0;
		if (activePointerId !== null && containerEl) {
			try {
				containerEl.releasePointerCapture(activePointerId);
			} catch {
				// Ignore
			}
		}
		activePointerId = null;
		draggingMode = "none";

		if (wasPanClick) {
			const key = pickHexAtClientPos(e.clientX, e.clientY);
			if (key) {
				const sp = gameState.map[key];
				if (sp) {
					onHexClick(sp);
				}
			} else {
				onBackgroundClick?.();
			}
		}
	}

	function handlePointerLeave(): void {
		if (draggingMode === "none" && hoveredKey !== null) {
			hoveredKey = null;
			onHexHover?.(null);
		}
	}

	function handleWheel(e: WheelEvent): void {
		e.preventDefault();
		const factor = e.deltaY > 0 ? 1.1 : 0.91;
		zoomBy(factor);
	}

	function handleContextMenu(e: MouseEvent): void {
		e.preventDefault();
	}

	onMount(() => {
		if (!canvasHostEl || !containerEl) {
			return;
		}

		try {
			const testCanvas = document.createElement("canvas");
			const gl =
				testCanvas.getContext("webgl2", { antialias: true }) ?? testCanvas.getContext("webgl", { antialias: true });
			if (!gl) {
				onWebGLFallback?.();
				return;
			}

			const r = new THREE.WebGLRenderer({
				canvas: testCanvas,
				context: gl,
				antialias: true,
				alpha: false,
				powerPreference: "high-performance",
			});
			r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
			r.shadowMap.enabled = true;
			r.shadowMap.autoUpdate = false;
			r.shadowMap.needsUpdate = true;
			r.shadowMap.type = THREE.PCFShadowMap;
			r.toneMapping = THREE.ACESFilmicToneMapping;
			r.toneMappingExposure = 1.04;
			r.outputColorSpace = THREE.SRGBColorSpace;
			r.domElement.className = "cnd-map-canvas";
			r.domElement.setAttribute("data-map-3d-canvas", "true");
			canvasHostEl.appendChild(r.domElement);
			renderer = r;
		} catch {
			onWebGLFallback?.();
			return;
		}

		scene = new THREE.Scene();
		camera = new THREE.PerspectiveCamera(42, 1.5, 0.2, 140);

		hemiLight = new THREE.HemisphereLight(0xf3dfc0, 0x2a2016, 0.86);
		scene.add(hemiLight);

		keyLight = new THREE.DirectionalLight(0xffe9c4, 2.0);
		keyLight.position.set(12, 20, 10);
		keyLight.castShadow = true;
		keyLight.shadow.mapSize.width = 2048;
		keyLight.shadow.mapSize.height = 2048;
		keyLight.shadow.camera.near = 2;
		keyLight.shadow.camera.far = 55;
		keyLight.shadow.bias = -0.0003;
		keyLight.shadow.normalBias = 0.025;
		keyLight.shadow.radius = 3;
		keyLight.shadow.intensity = 0.78;
		scene.add(keyLight);
		scene.add(keyLight.target);

		fillLight = new THREE.DirectionalLight(0xd4a46a, 0.52);
		fillLight.position.set(-14, 12, -10);
		scene.add(fillLight);

		resizeRenderer();

		if (typeof ResizeObserver !== "undefined") {
			resizeObserver = new ResizeObserver(() => resizeRenderer());
			resizeObserver.observe(containerEl);
		}

		const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
		const syncMotionPreference = () => {
			reducedMotion = motionPreference.matches;
			if (reducedMotion) {
				settleLiveMotion();
			}
			markRenderDirty();
		};
		const onVisibilityChange = () => {
			if (document.hidden) {
				clearLiveFeedback();
			}
		};
		document.addEventListener("visibilitychange", onVisibilityChange);
		syncMotionPreference();
		motionPreference.addEventListener("change", syncMotionPreference);
		ready = true;

		const animate = (timeMs: number): void => {
			if (disposed) {
				return;
			}
			rafId = requestAnimationFrame(animate);

			const cameraMoving =
				curTarget.distanceToSquared(dstTarget) > 1e-6 ||
				Math.abs(curDist - dstDist) > 1e-4 ||
				Math.abs(curAzimuth - dstAzimuth) > 1e-5 ||
				Math.abs(curPolar - dstPolar) > 1e-5;
			const hasAnimation =
				!paused && !reducedMotion && !document.hidden && (targetMaterials.length > 0 || pulsingMeshes.length > 0);
			// Essential committed feedback continues behind prompts; `paused` only quiets idle halos.
			// Piece travel uses the existing RAF rate; idle boards still render on demand.
			if (pieceAnimator.active) {
				if (reducedMotion || document.hidden) {
					settleLiveMotion();
				} else if (pieceAnimator.update(Date.now())) {
					liveMovementCount = pieceAnimator.count;
					if (renderer) {
						renderer.shadowMap.needsUpdate = true;
					}
					markRenderDirty();
				}
			}


			if (!needsRender && !cameraMoving) {
				if (!hasAnimation || timeMs - lastPulseRenderMs < 55) {
					return;
				}
			}
			needsRender = false;
			if (hasAnimation) {
				lastPulseRenderMs = timeMs;
			}

			if (cameraMoving) {
				// Smooth exponential damping
				const damp = 0.16;
				curTarget.lerp(dstTarget, damp);
				curDist += (dstDist - curDist) * damp;
				curAzimuth += (dstAzimuth - curAzimuth) * damp;
				curPolar += (dstPolar - curPolar) * damp;
				updateCameraTransform();
			}

			// Only action halos breathe gently; the perimeter itself remains steady.
			if (targetMaterials.length > 0) {
				animateTargetHighlights(targetMaterials, timeMs, reducedMotion);
			}
			if (pulsingMeshes.length > 0) {
				const pulse = reducedMotion ? 1 : 0.68 + 0.32 * Math.sin(timeMs * 0.0042);
				for (const mesh of pulsingMeshes) {
					const mat = mesh.material;
					if (mat instanceof THREE.MeshBasicMaterial) {
						mat.opacity = 0.52 + pulse * 0.42;
					}
				}
			}

			if (renderer && scene && camera) {
				renderer.render(scene, camera);
				updateProjectedFlags();
				liveLabelView?.refresh();
			}
		};

		rafId = requestAnimationFrame(animate);
		return () => {
			motionPreference.removeEventListener("change", syncMotionPreference);
			document.removeEventListener("visibilitychange", onVisibilityChange);
		};
	});

	// Reactive Theme & Lighting Sync
	$effect(() => {
		if (!ready) {
			return;
		}
		applyThemeToScene(darkTheme);
	});

	// Reactive Board Geometry Sync
	$effect(() => {
		if (!ready) {
			return;
		}
		const st = gameState;
		const prefs = preferences;
		const isDark = darkTheme;
		const selected = selectedUnitId;
		const batch = feedback;
		const motionReduced = reducedMotion;
		// Effects never subscribe to per-frame transforms, label timers, or diagnostic counters.
		untrack(() => {
			rebuildBoard(st, prefs, isDark, selected);
			syncLiveFeedback(batch, st, motionReduced);
		});
	});

	// Reactive Overlay Sync (cheap rebuild on hover/highlights/path/ghosts)
	$effect(() => {
		if (!ready) {
			return;
		}
		rebuildOverlays(
			gameState,
			highlights,
			previewPath,
			explorePreview,
			hoveredPlayerHexes,
			hoveredPlayerColor,
			hoveredKey,
			inspectedKey,
			darkTheme
		);
	});

	// Draft pieces are separate from both the cached board and pointer-hover overlays.
	$effect(() => {
		if (!ready || !scene) {
			return;
		}
		const ppKey = piecePreviews.length === 0 ? "" : JSON.stringify(piecePreviews);
		if (piecePreviewGroup && ppKey === lastPiecePreviewKey) {
			return;
		}
		lastPiecePreviewKey = ppKey;
		if (piecePreviewGroup) {
			scene.remove(piecePreviewGroup);
		}
		piecePreviewTracker.disposeAll();
		piecePreviewGroup = buildActionPiecePreviews3D(gameState, preferences, piecePreviews, piecePreviewTracker);
		scene.add(piecePreviewGroup);
		markRenderDirty();
	});

	// Smooth camera focus flight when clicking a player in PlayerRoster
	let lastFocusSeq = -1;
	$effect(() => {
		if (!ready || !focusCoord || focusCoord.seq === lastFocusSeq) {
			return;
		}
		lastFocusSeq = focusCoord.seq;
		cameraIsFitted = false;
		fitViewOffsetX = fitViewOffsetY = 0;
		updateViewOffset();
		const { x, z } = axialToWorld3D(focusCoord.coord);
		dstTarget.set(x, 0, z);
		dstDist = Math.min(dstDist, 12.5);
		markRenderDirty();
	});

	onDestroy(() => {
		disposed = true;
		clearLiveFeedback();
		pieceTargets.clear();
		previousPiecePositions.clear();
		if (rafId !== 0) {
			cancelAnimationFrame(rafId);
			rafId = 0;
		}
		resizeObserver?.disconnect();
		resizeObserver = null;

		if (scene) {
			if (groundGroup) {
				scene.remove(groundGroup);
			}
			if (boardGroup) {
				scene.remove(boardGroup);
			}
			if (overlayGroup) {
				scene.remove(overlayGroup);
			}
			if (piecePreviewGroup) {
				scene.remove(piecePreviewGroup);
			}
		}
		groundTracker.disposeAll();
		boardTracker.disposeAll();
		overlayTracker.disposeAll();
		piecePreviewTracker.disposeAll();
		pickMeshes = [];
		pulsingMeshes = [];
		targetMaterials = [];

		if (renderer) {
			const dom = renderer.domElement;
			renderer.dispose();
			if (dom.parentNode) {
				dom.parentNode.removeChild(dom);
			}
			renderer = null;
		}
		scene = null;
		camera = null;
		keyLight = null;
		fillLight = null;
		hemiLight = null;
	});
</script>

<div
	bind:this={containerEl}
	class="cnd-map-stage cnd-map-3d"
	class:dragging={draggingMode !== "none"}
	class:interactive-hover={hoveredKey !== null && highlights.has(hoveredKey) && !highlights.get(hoveredKey)?.kind.startsWith("preview")}
	data-map-view-active="3d"
	data-action-preview-count={piecePreviews.length}
	data-board-rebuild-count={boardRebuildCount}
	data-live-animation-count={liveMovementCount}
	data-preview-highlight-count={[...highlights.values()].filter((h) => h.kind.startsWith("preview")).length}
	role="application"
	aria-label="Terra Incognita 3D interactive tabletop hex map"
	onpointerdown={handlePointerDown}
	onpointermove={handlePointerMove}
	onpointerup={handlePointerUp}
	onpointercancel={handlePointerUp}
	onpointerleave={handlePointerLeave}
	onwheel={handleWheel}
	oncontextmenu={handleContextMenu}
>
	<div bind:this={canvasHostEl} class="cnd-canvas-host"></div>
	<LiveMapLabels bind:this={liveLabelView} labels={liveLabels} {reducedMotion} project={projectLiveLabel} />

	<!-- Screen-Space Projected HTML Flags (fixed crisp pixel size at every zoom level!) -->
	<div class="cnd-map-flags" aria-hidden="true">
		{#each mapFlags as flag (flag.id)}
			{#if flag.kind === "capital"}
				<div
					use:registerFlagNode={flag.id}
					class="cnd-flag cnd-flag-capital"
					class:active={flag.isActive}
					data-map-flag="capital"
					data-map-flag-hex={flag.hexKey}
					style={`--flag-col:${flag.color};`}
				>
					<CivEmblem leader={flag.leader} color={flag.color} size={19} active={flag.isActive} />
					{#if colorBlind}
						<PlayerSymbolBadge seat={flag.seat} {preferences} color={flag.color} size={15} />
					{/if}
					<span class="cnd-flag-name">{flag.name}</span>
				</div>
			{:else if flag.kind === "city"}
				<div
					use:registerFlagNode={flag.id}
					class="cnd-flag cnd-flag-city"
					data-map-flag="city"
					data-map-flag-hex={flag.hexKey}
					style={`--flag-col:${flag.color};`}
				>
					<CivEmblem leader={flag.leader} color={flag.color} size={15} />
					{#if colorBlind}
						<PlayerSymbolBadge seat={flag.seat} {preferences} color={flag.color} size={14} />
					{/if}
					<span class="cnd-flag-sub">{flag.name}</span>
				</div>
			{:else if flag.kind === "cityState"}
				<div
					use:registerFlagNode={flag.id}
					class="cnd-flag cnd-flag-cs"
					data-map-flag="cityState"
					data-map-flag-hex={flag.hexKey}
					style={`--flag-col:${flag.conqueredColor ?? FOCUS_META[flag.focusType].colorVar};`}
				>
					{#if flag.conqueredLeader && flag.conqueredColor}
						<CivEmblem leader={flag.conqueredLeader} color={flag.conqueredColor} size={15} />
						{#if colorBlind && flag.conqueredSeat !== null}
							<PlayerSymbolBadge seat={flag.conqueredSeat} {preferences} color={flag.conqueredColor} size={14} />
						{/if}
					{:else}
						<span class="cnd-flag-cs-ico">
							<Flag size={10} />
						</span>
					{/if}
					<span class="cnd-flag-cs-name">{flag.name}</span>
					{#if !flag.conqueredLeader}
						<span class="cnd-flag-cs-type">{FOCUS_META[flag.focusType].short}</span>
					{/if}
				</div>
			{:else if flag.kind === "cbOwner"}
				<div
					use:registerFlagNode={flag.id}
					class="cnd-flag-cb-dot"
					data-map-flag="cbOwner"
					data-map-flag-hex={flag.hexKey}
				>
					<PlayerSymbolBadge seat={flag.seat} {preferences} color={flag.color} size={14} />
				</div>
			{:else if flag.kind === "hlTag"}
				<div
					use:registerFlagNode={flag.id}
					class="cnd-flag-hl-tag"
					class:is-danger={flag.hlKind === "attack"}
					class:is-gold={flag.hlKind === "selected"}
					class:is-explore={flag.hlKind === "explore"}
					data-map-flag="hlTag"
					data-map-flag-hex={flag.hexKey}
				>
					{flag.label}
				</div>
			{/if}
		{/each}
	</div>

	{#if piecePreviews.length > 0}
		<div class="cnd-piece-preview-note" role="status">
			Translucent pieces · unconfirmed
			{#each piecePreviews as piece (piece.id)}
				<span class="cnd-preview-description" data-action-preview={piece.kind} data-preview-key={piece.key}>{piece.label}.</span>
			{/each}
		</div>
	{/if}

	<!-- Compact 3D Camera Controls (top-right, matching HexMap.svelte) -->
	<div class="cnd-map-controls">
		<button type="button" class="cnd-btn cnd-btn-icon" title="Zoom In" aria-label="Zoom in" onclick={() => zoomBy(0.82)}>
			<Plus size={15} />
		</button>
		<button type="button" class="cnd-btn cnd-btn-icon" title="Zoom Out" aria-label="Zoom out" onclick={() => zoomBy(1.22)}>
			<Minus size={15} />
		</button>
		<button
			type="button"
			class="cnd-btn cnd-btn-icon"
			title="Rotate Camera 45° (or Right-drag / Shift+drag)"
			aria-label="Rotate camera"
			onclick={rotateStep}
		>
			<RotateCw size={14} />
		</button>
		<button
			type="button"
			class="cnd-btn cnd-btn-icon"
			title="Toggle Tabletop Tilt / Top-Down Angle"
			aria-label="Toggle camera tilt"
			onclick={toggleTilt}
		>
			<SlidersHorizontal size={14} />
		</button>
		<button
			type="button"
			class="cnd-btn cnd-btn-icon"
			title="Fit Map to View"
			aria-label="Fit map to view"
			onclick={() => fitToBoard(false)}
		>
			<LocateFixed size={15} />
		</button>
	</div>
</div>

<style>
	.cnd-preview-description {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}

	.cnd-map-stage {
		position: relative;
		flex: 1;
		min-height: 0;
		width: 100%;
		overflow: hidden;
		cursor: grab;
		touch-action: none;
	}

	.cnd-map-stage.dragging {
		cursor: grabbing;
	}

	.cnd-map-stage.interactive-hover:not(.dragging) {
		cursor: pointer;
	}

	.cnd-canvas-host {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	.cnd-canvas-host :global(.cnd-map-canvas) {
		display: block;
		width: 100%;
		height: 100%;
	}

	/* Crisp, quiet porcelain labels over the miniature landscape. */
	.cnd-map-flags {
		position: absolute;
		inset: 0;
		overflow: hidden;
		pointer-events: none;
		z-index: 12;
	}

	.cnd-flag {
		position: absolute;
		left: 0;
		top: 0;
		display: inline-flex;
		align-items: center;
		gap: 5px;
		border-radius: 4px;
		background: rgba(247, 244, 233, 0.96);
		border: 1px solid rgba(255, 255, 250, 0.7);
		border-left: 3px solid var(--flag-col);
		box-shadow:
			0 2px 3px rgba(4, 22, 23, 0.16),
			0 5px 14px rgba(4, 22, 23, 0.16);
		color: #263d39;
		font-family: var(--cnd-font-body, "Inter", system-ui, sans-serif);
		white-space: nowrap;
		visibility: hidden;
		will-change: transform;
	}

	.cnd-flag::after {
		content: "";
		position: absolute;
		left: 50%;
		bottom: -6px;
		width: 1px;
		height: 5px;
		background: rgba(238, 235, 222, 0.75);
	}

	.cnd-flag-capital {
		padding: 3px 8px 3px 4px;
		font-size: 11px;
		font-weight: 650;
	}

	.cnd-flag-capital.active {
		box-shadow:
			0 0 0 2px color-mix(in srgb, var(--flag-col) 40%, transparent),
			0 5px 14px rgba(4, 22, 23, 0.2);
	}

	.cnd-flag-name,
	.cnd-flag-sub,
	.cnd-flag-cs-name {
		line-height: 1.15;
		letter-spacing: 0.01em;
		color: #263d39;
	}

	.cnd-flag-city {
		padding: 2px 7px 2px 3px;
		font-size: 10px;
		font-weight: 550;
	}

	.cnd-flag-cs {
		padding: 3px 7px 3px 4px;
		font-size: 10px;
		font-weight: 550;
	}

	.cnd-flag-cb-dot {
		display: flex;
		align-items: center;
		justify-content: center;
		line-height: 1;
		position: absolute;
		left: 0;
		top: 0;
		visibility: hidden;
		will-change: transform;
	}

	.cnd-flag-hl-tag {
		position: absolute;
		left: 0;
		top: 0;
		padding: 2px 6px;
		border-radius: 999px;
		background: rgba(14, 33, 39, 0.92);
		border: 1px solid var(--cnd-accent-sea-bright);
		color: #f4f1e6;
		font-size: 9.5px;
		font-weight: 800;
		letter-spacing: 0.04em;
		white-space: nowrap;
		box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
		visibility: hidden;
		will-change: transform;
	}

	.cnd-flag-hl-tag.is-danger {
		background: rgba(74, 24, 22, 0.94);
		border-color: var(--cnd-danger);
		color: #ffe3de;
	}

	.cnd-flag-hl-tag.is-gold {
		background: rgba(54, 42, 16, 0.95);
		border-color: var(--cnd-gold-bright);
		color: #fff2cc;
	}

	.cnd-flag-hl-tag.is-explore {
		background: rgba(18, 46, 36, 0.92);
		border-color: var(--cnd-success);
		color: #dff5e4;
	}

	.cnd-flag-cs-type {
		font-size: 8.5px;
		font-weight: 750;
		letter-spacing: 0.04em;
		padding: 1px 4px;
		border-radius: 3px;
		background: color-mix(in srgb, var(--flag-col) 18%, transparent);
		color: color-mix(in srgb, var(--flag-col) 75%, #263d39);
	}

	.cnd-flag-cs-ico {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 14px;
		height: 14px;
		color: color-mix(in srgb, var(--flag-col) 65%, #263d39);
		flex-shrink: 0;
	}

	@media (max-width: 640px) {
		.cnd-flag-capital {
			font-size: 10px;
		}
	}
</style>
