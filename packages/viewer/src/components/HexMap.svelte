<script lang="ts">
	import type { ViewerPreferences } from "@boardgamers/protocol/contracts";
	import {
		CITY_STATE_BY_ID,
		hexKey,
		hexNeighbors,
		isMatureCity,
		type GameState,
		type HexCoord,
		type HexKey,
		type MapSpace,
		type ResourceType,
		type Terrain,
	} from "civ-new-dawn-engine";
	import { Columns3, Droplet, Flame, Gem, LocateFixed, Minus, Plus } from "lucide-svelte";
	import { onMount, untrack } from "svelte";
	import type { ActionPiecePreview } from "../lib/action-piece-preview.js";
	import type { LiveFeedbackBatch } from "../lib/live-feedback-types.js";
	import LiveMapLabels from "../lib/LiveMapLabels.svelte";
	import { MapLiveLabelQueue, type MapLiveLabel } from "../lib/map-live-labels.js";
	import {
		LivePieceAnimator,
		MapFeedbackGate,
		livePieceKey,
		map2dPiecePlacements,
		type MapPiecePlacement,
		type MapPieceTarget,
	} from "../lib/map-live-motion.js";
	import {
		DISTRICT_META,
		FOCUS_META,
		getPlayerColor,
		getPlayerOwnedHexKeys,
		getPlayerSymbol,
		HEX_SIZE,
		hexPolygonPoints,
		hexToPixel,
		isColorBlindMode,
		RESOURCE_META,
		TERRAIN_LABELS,
		type FocusCoordRequest,
		type HexHighlight,
	} from "../lib/ui-helpers.js";

	export interface ExplorePreviewHex {
		coord: HexCoord;
		terrain: Terrain;
		resource?: ResourceType;
		fortSlot?: boolean;
		cityStateSlot?: boolean;
		naturalWonder?: string;
		naturalWonderResource?: ResourceType;
	}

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
		feedback?: LiveFeedbackBatch | null;
		onHexClick: (space: MapSpace) => void;
		onHexHover?: (space: MapSpace | null) => void;
		onBackgroundClick?: () => void;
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
		feedback = null,
		onHexClick,
		onHexHover,
		onBackgroundClick,
	}: Props = $props();

	let containerEl = $state<HTMLDivElement | null>(null);
	let hoveredKey = $state<HexKey | null>(null);

	// Camera pan & zoom state in SVG view coordinates
	let panX = $state(0);
	let panY = $state(0);
	let zoom = $state(1);
	let initializedKey = $state("");

	// Drag state
	let dragging = $state(false);
	let dragMoved = false;
	let dragStartX = 0;
	let dragStartY = 0;
	let dragOriginPanX = 0;
	let dragOriginPanY = 0;

	const colorBlind = $derived(isColorBlindMode(preferences));
	const spaces = $derived(Object.values(gameState.map));
	const piecePlacements = $derived(map2dPiecePlacements(gameState));
	const pieceElements = new Map<string, SVGGElement>();
	const pieceAnimator = new LivePieceAnimator();
	const feedbackGate = new MapFeedbackGate();
	let lastPlacements: Map<string, MapPiecePlacement> | null = null;
	let previousPiecePositions = new Map<string, MapPiecePlacement>();
	let lastPreferences: ViewerPreferences | null = null;
	let reducedMotion = $state(false);
	let motionReady = $state(false);
	let liveMovementCount = $state(0);
	let liveLabels = $state.raw<MapLiveLabel[]>([]);
	const labelQueue = new MapLiveLabelQueue((labels) => {
		liveLabels = labels;
	});
	let movementRaf = 0;

	function registerLivePiece(node: SVGGElement, key: string) {
		pieceElements.set(key, node);
		return {
			destroy: () => {
				if (pieceElements.get(key) === node) {
					pieceElements.delete(key);
				}
			},
		};
	}

	function settleLiveMotion(): void {
		if (movementRaf) {
			cancelAnimationFrame(movementRaf);
		}
		movementRaf = 0;
		pieceAnimator.settle();
		liveMovementCount = 0;
	}

	function clearLiveFeedback(): void {
		settleLiveMotion();
		labelQueue.clear();
	}

	function tickLiveMovement(): void {
		movementRaf = 0;
		if (document.hidden || reducedMotion) {
			settleLiveMotion();
			return;
		}
		pieceAnimator.update(Date.now());
		liveMovementCount = pieceAnimator.count;
		if (pieceAnimator.active) {
			movementRaf = requestAnimationFrame(tickLiveMovement);
		}
	}

	$effect(() => {
		if (!motionReady) {
			return;
		}
		const st = gameState;
		const placements = piecePlacements;
		const prefs = preferences;
		const batch = feedback;
		const reduced = reducedMotion;
		untrack(() => {
			if (lastPlacements !== placements || lastPreferences !== prefs) {
				settleLiveMotion();
				previousPiecePositions = lastPlacements ?? new Map();
				lastPlacements = placements;
				lastPreferences = prefs;
			}
			if (!batch || batch.afterLogLength !== st.log.length) {
				clearLiveFeedback();
				return;
			}
			const fresh = feedbackGate.claim(batch, st.log.length);
			if (document.hidden) {
				clearLiveFeedback();
				return;
			}
			if (reduced) {
				settleLiveMotion();
			}
			if (!fresh) {
				return;
			}
			labelQueue.add(batch);
			const targets = new Map<string, MapPieceTarget>();
			for (const [key, placement] of placements) {
				targets.set(key, {
					...placement,
					apply(position, scale) {
						const node = pieceElements.get(key);
						if (!node) {
							return;
						}
						if (scale === 1 && position.x === placement.position.x && position.y === placement.position.y) {
							node.removeAttribute("transform");
							return;
						}
						node.setAttribute(
							"transform",
							`translate(${position.x},${position.y}) scale(${scale}) translate(${-placement.position.x},${-placement.position.y})`
						);
					},
				});
			}
			pieceAnimator.start(
				batch,
				targets,
				previousPiecePositions,
				(coord) => {
					return st.map[hexKey(coord)] ? { ...hexToPixel(coord), z: 0 } : null;
				},
				Date.now(),
				{ reducedMotion: reduced, popOffset: { x: 0, y: 7, z: 0 } }
			);
			liveMovementCount = pieceAnimator.count;
			if (pieceAnimator.active && !movementRaf) {
				movementRaf = requestAnimationFrame(tickLiveMovement);
			}
		});
	});

	onMount(() => {
		const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
		const syncPreference = () => {
			reducedMotion = preference.matches;
			if (reducedMotion) {
				settleLiveMotion();
			}
		};
		const onVisibilityChange = () => {
			if (document.hidden) {
				clearLiveFeedback();
			}
		};
		syncPreference();
		motionReady = true;
		preference.addEventListener("change", syncPreference);
		document.addEventListener("visibilitychange", onVisibilityChange);
		return () => {
			preference.removeEventListener("change", syncPreference);
			document.removeEventListener("visibilitychange", onVisibilityChange);
			clearLiveFeedback();
			pieceElements.clear();
		};
	});

	function projectLiveLabel(coord: HexCoord): { x: number; y: number } | null {
		if (!gameState.map[hexKey(coord)]) {
			return null;
		}
		const point = hexToPixel(coord);
		return { x: panX + point.x * zoom, y: panY + point.y * zoom };
	}

	// Compute SVG bounds for all existing + preview hexes
	const boardBounds = $derived.by(() => {
		let minX = Infinity;
		let maxX = -Infinity;
		let minY = Infinity;
		let maxY = -Infinity;

		for (const sp of spaces) {
			const pt = hexToPixel(sp.coord);
			if (pt.x < minX) {
				minX = pt.x;
			}
			if (pt.x > maxX) {
				maxX = pt.x;
			}
			if (pt.y < minY) {
				minY = pt.y;
			}
			if (pt.y > maxY) {
				maxY = pt.y;
			}
		}
		for (const pre of explorePreview) {
			const pt = hexToPixel(pre.coord);
			if (pt.x < minX) {
				minX = pt.x;
			}
			if (pt.x > maxX) {
				maxX = pt.x;
			}
			if (pt.y < minY) {
				minY = pt.y;
			}
			if (pt.y > maxY) {
				maxY = pt.y;
			}
		}

		if (!Number.isFinite(minX)) {
			return { minX: -200, maxX: 200, minY: -200, maxY: 200, cx: 0, cy: 0, width: 400, height: 400 };
		}
		const pad = HEX_SIZE * 1.9;
		minX -= pad;
		maxX += pad;
		minY -= pad;
		maxY += pad;
		return {
			minX,
			maxX,
			minY,
			maxY,
			cx: (minX + maxX) / 2,
			cy: (minY + maxY) / 2,
			width: maxX - minX,
			height: maxY - minY,
		};
	});

	// Map of hexKey -> units & barbarians for fast rendering
	const unitsByKey = $derived.by(() => {
		const map = new Map<HexKey, typeof gameState.units>();
		for (const u of gameState.units) {
			const k = hexKey(u.pos);
			const list = map.get(k);
			if (list) {
				list.push(u);
			} else {
				map.set(k, [u]);
			}
		}
		return map;
	});

	const barbsByKey = $derived.by(() => {
		const map = new Map<HexKey, typeof gameState.barbarians>();
		for (const barbarian of gameState.barbarians) {
			const key = hexKey(barbarian.pos);
			const list = map.get(key) ?? [];
			list.push(barbarian);
			map.set(key, list);
		}
		return map;
	});

	// Compute outer seams between different map tiles for authentic tabletop tile definition
	const tileSeamSegments = $derived.by(() => {
		const segs: { x1: number; y1: number; x2: number; y2: number; outer: boolean }[] = [];
		// Pointy-top hex vertices i = 0..5 at angle (60*i - 30) deg:
		// Edge from vertex i to (i+1)%6 faces direction matching neighbor:
		// Let's map vertex pairs to exact axial neighbor directions:
		// v0: -30° (top-right), v1: 30° (bottom-right), v2: 90° (bottom),
		// v3: 150° (bottom-left), v4: 210° (top-left), v5: 270° (top)
		// Edge v0->v1 (right): East (+1, 0) -> HEX_DIRECTIONS[0]
		// Edge v1->v2 (bottom-right): SE (0, +1) -> HEX_DIRECTIONS[5]
		// Edge v2->v3 (bottom-left): SW (-1, +1) -> HEX_DIRECTIONS[4]
		// Edge v3->v4 (left): West (-1, 0) -> HEX_DIRECTIONS[3]
		// Edge v4->v5 (top-left): NW (0, -1) -> HEX_DIRECTIONS[2]
		// Edge v5->v0 (top-right): NE (+1, -1) -> HEX_DIRECTIONS[1]
		const edgeNeighborIndex = [0, 5, 4, 3, 2, 1];

		for (const sp of spaces) {
			const pt = hexToPixel(sp.coord);
			const neighs = hexNeighbors(sp.coord);
			for (let edge = 0; edge < 6; edge += 1) {
				const nCoord = neighs[edgeNeighborIndex[edge]!]!;
				const nSp = gameState.map[hexKey(nCoord)];
				const isOuter = !nSp;
				const isDifferentTile = nSp !== undefined && nSp.tileId !== sp.tileId && sp.key < nSp.key;
				if (!isOuter && !isDifferentTile) {
					continue;
				}
				const a1 = ((60 * edge - 30) * Math.PI) / 180;
				const a2 = ((60 * ((edge + 1) % 6) - 30) * Math.PI) / 180;
				segs.push({
					x1: pt.x + HEX_SIZE * Math.cos(a1),
					y1: pt.y + HEX_SIZE * Math.sin(a1),
					x2: pt.x + HEX_SIZE * Math.cos(a2),
					y2: pt.y + HEX_SIZE * Math.sin(a2),
					outer: isOuter,
				});
			}
		}
		return segs;
	});

	const pathPolyline = $derived.by(() => {
		if (previewPath.length < 2) {
			return "";
		}
		return previewPath
			.map((c) => {
				const p = hexToPixel(c);
				return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
			})
			.join(" ");
	});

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
		return seatColor(hoveredPlayer);
	});

	let panAnimRaf = 0;

	function stopPanAnim(): void {
		if (panAnimRaf !== 0) {
			cancelAnimationFrame(panAnimRaf);
			panAnimRaf = 0;
		}
	}

	function animatePanTo(targetPanX: number, targetPanY: number, targetZoom: number): void {
		stopPanAnim();
		const startX = panX;
		const startY = panY;
		const startZ = zoom;
		const startTime = performance.now();
		const duration = 360;

		function step(now: number): void {
			const t = Math.min(1, (now - startTime) / duration);
			const ease = 1 - (1 - t) * (1 - t) * (1 - t);
			panX = startX + (targetPanX - startX) * ease;
			panY = startY + (targetPanY - startY) * ease;
			zoom = startZ + (targetZoom - startZ) * ease;
			if (t < 1) {
				panAnimRaf = requestAnimationFrame(step);
			} else {
				panAnimRaf = 0;
			}
		}

		panAnimRaf = requestAnimationFrame(step);
	}

	let lastFocusSeq = -1;
	$effect(() => {
		if (!focusCoord || !containerEl || focusCoord.seq === lastFocusSeq) {
			return;
		}
		lastFocusSeq = focusCoord.seq;
		const rect = containerEl.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0) {
			return;
		}
		const pt = hexToPixel(focusCoord.coord);
		const targetZoom = Math.max(zoom, 0.95);
		const targetPanX = rect.width / 2 - pt.x * targetZoom;
		const targetPanY = rect.height / 2 - pt.y * targetZoom;
		animatePanTo(targetPanX, targetPanY, targetZoom);
	});

	$effect(() => {
		return () => stopPanAnim();
	});

	function fitToBoard(): void {
		stopPanAnim();
		if (!containerEl) {
			return;
		}
		const rect = containerEl.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0) {
			return;
		}
		const layout = getComputedStyle(containerEl);
		const reservedLeft = Number.parseFloat(layout.getPropertyValue("--cnd-map-inset-left"));
		const reservedTop = Number.parseFloat(layout.getPropertyValue("--cnd-map-inset-top"));
		const left = Number.isFinite(reservedLeft) ? reservedLeft : rect.width > 900 ? 250 : 20;
		const right = 60;
		const top = Number.isFinite(reservedTop) ? reservedTop : 36;
		const bottom = 54;
		const availableWidth = Math.max(100, rect.width - left - right);
		const availableHeight = Math.max(100, rect.height - top - bottom);
		const nextZoom = Math.max(0.18, Math.min(1.65, availableWidth / boardBounds.width, availableHeight / boardBounds.height));
		zoom = nextZoom;
		panX = left + availableWidth / 2 - boardBounds.cx * nextZoom;
		panY = top + availableHeight / 2 - boardBounds.cy * nextZoom;
	}

	$effect(() => {
		// Auto-fit whenever a brand new map loads (player count + first tile)
		const mapSignature = `${gameState.players.length}:${gameState.placedTiles[0]?.tileId ?? ""}:${gameState.placedTiles[0]?.side ?? ""}`;
		if (containerEl && mapSignature !== initializedKey) {
			initializedKey = mapSignature;
			fitToBoard();
		}
	});

	$effect(() => {
		if (!containerEl || typeof ResizeObserver === "undefined") {
			return;
		}
		const ro = new ResizeObserver(() => {
			if (initializedKey) {
				fitToBoard();
			}
		});
		ro.observe(containerEl);
		return () => ro.disconnect();
	});

	function handlePointerDown(e: PointerEvent): void {
		if (e.button !== 0) {
			return;
		}
		if ((e.target as HTMLElement | null)?.closest(".cnd-map-controls")) {
			return;
		}
		stopPanAnim();
		dragging = true;
		dragMoved = false;
		dragStartX = e.clientX;
		dragStartY = e.clientY;
		dragOriginPanX = panX;
		dragOriginPanY = panY;
	}

	function handlePointerMove(e: PointerEvent): void {
		if (!dragging) {
			return;
		}
		const dx = e.clientX - dragStartX;
		const dy = e.clientY - dragStartY;
		if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
			dragMoved = true;
		}
		if (dragMoved) {
			panX = dragOriginPanX + dx;
			panY = dragOriginPanY + dy;
		}
	}

	function handlePointerUp(): void {
		dragging = false;
	}

	function handleWheel(e: WheelEvent): void {
		e.preventDefault();
		stopPanAnim();
		if (!containerEl) {
			return;
		}
		const rect = containerEl.getBoundingClientRect();
		const mx = e.clientX - rect.left;
		const my = e.clientY - rect.top;
		const factor = e.deltaY < 0 ? 1.12 : 0.89;
		const nextZoom = Math.max(0.35, Math.min(2.6, zoom * factor));
		const ratio = nextZoom / zoom;
		panX = mx - (mx - panX) * ratio;
		panY = my - (my - panY) * ratio;
		zoom = nextZoom;
	}

	function zoomBy(factor: number): void {
		if (!containerEl) {
			return;
		}
		const rect = containerEl.getBoundingClientRect();
		const cx = rect.width / 2;
		const cy = rect.height / 2;
		const nextZoom = Math.max(0.35, Math.min(2.6, zoom * factor));
		const ratio = nextZoom / zoom;
		panX = cx - (cx - panX) * ratio;
		panY = cy - (cy - panY) * ratio;
		zoom = nextZoom;
	}

	function clickSpace(sp: MapSpace, e?: MouseEvent): void {
		e?.stopPropagation();
		if (dragMoved) {
			return;
		}
		onHexClick(sp);
	}

	function handleSvgClick(e: MouseEvent): void {
		if (dragMoved) {
			return;
		}
		const target = e.target as Element | null;
		if (target?.closest(".cnd-hex-cell")) {
			return;
		}
		onBackgroundClick?.();
	}

	function terrainFill(terrain: Terrain): string {
		return `var(--cnd-terrain-${terrain})`;
	}

	function highlightColors(kind: HexHighlight["kind"]): { stroke: string; fill: string } {
		switch (kind) {
			case "selected":
				return { stroke: "#f2cf7d", fill: "rgba(232, 194, 108, 0.3)" };
			case "attack":
			case "nuke":
			case "previewAttack":
				return { stroke: "#d46054", fill: "rgba(196, 78, 68, 0.26)" };
			case "trade":
			case "previewTrade":
				return { stroke: "#e5b04a", fill: "rgba(218, 162, 62, 0.26)" };
			case "explore":
			case "previewExplore":
				return { stroke: "#7cb39b", fill: "rgba(104, 160, 136, 0.24)" };
			case "replace":
				return { stroke: "#bc7492", fill: "rgba(168, 92, 124, 0.26)" };
			case "move":
				return { stroke: "#d8bc7e", fill: "rgba(208, 178, 116, 0.22)" };
			case "preview":
				return { stroke: "#e4bc68", fill: "rgba(224, 184, 96, 0.2)" };
			case "target":
			default:
				return { stroke: "#e6be6c", fill: "rgba(220, 176, 88, 0.25)" };
		}
	}

	function seatColor(seat: number): string {
		const p = gameState.players[seat];
		return p ? getPlayerColor(p, preferences) : "#8899aa";
	}
</script>

<div
	bind:this={containerEl}
	class="cnd-map-stage"
	data-map-view-active="2d"
	data-live-animation-count={liveMovementCount}
	data-action-preview-count={piecePreviews.length}
	class:dragging
	role="application"
	aria-label="Terra Incognita interactive hex map"
	onpointerdown={handlePointerDown}
	onpointermove={handlePointerMove}
	onpointerup={handlePointerUp}
	onpointercancel={handlePointerUp}
	onpointerleave={handlePointerUp}
	onwheel={handleWheel}
>
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<svg
		class="cnd-map-svg"
		width="100%"
		height="100%"
		data-preview-highlight-count={[...highlights.values()].filter((h) => h.kind.startsWith("preview")).length}
		onclick={handleSvgClick}
	>
		<defs>
			<radialGradient id="cnd-nw-glow" cx="50%" cy="50%" r="55%">
				<stop offset="0%" stop-color="#d8e9d2" stop-opacity="0.58" />
				<stop offset="60%" stop-color="#5d9b8c" stop-opacity="0.22" />
				<stop offset="100%" stop-color="#2b5a55" stop-opacity="0" />
			</radialGradient>
			<radialGradient id="cnd-mature-halo" cx="50%" cy="50%" r="50%">
				<stop offset="45%" stop-color="#efd086" stop-opacity="0.65" />
				<stop offset="100%" stop-color="#c89b4b" stop-opacity="0" />
			</radialGradient>
			<filter id="cnd-piece-shadow" x="-30%" y="-30%" width="160%" height="160%">
				<feDropShadow dx="0" dy="1.8" stdDeviation="1.6" flood-color="#000000" flood-opacity="0.55" />
			</filter>
		</defs>

		<!-- Fine ruled sea-chart, deliberately quieter than the playable board. -->
		<defs>
			<pattern id="cnd-chart-grid" width="64" height="64" patternUnits="userSpaceOnUse">
				<path d="M64 0H0V64" fill="none" stroke="var(--cnd-text)" stroke-width="0.4" opacity="0.09" />
				<path d="M30 32h4M32 30v4" fill="none" stroke="var(--cnd-gold)" stroke-width="0.5" opacity="0.2" />
			</pattern>
		</defs>
		<rect width="100%" height="100%" fill="url(#cnd-chart-grid)" pointer-events="none" />

		<g transform={`translate(${panX.toFixed(1)}, ${panY.toFixed(1)}) scale(${zoom.toFixed(3)})`}>
			<!-- Base Hexes -->
			{#each spaces as sp (sp.key)}
				{@const pt = hexToPixel(sp.coord)}
				{@const hl = highlights.get(sp.key)}
				{@const isHovered = hoveredKey === sp.key}
				{@const isInspected = inspectedKey === sp.key}
				<g
					class="cnd-hex-cell"
					class:interactive={hl !== undefined && !hl.kind.startsWith("preview")}
					data-hex-key={sp.key}
					role="button"
					tabindex="-1"
					aria-label={`Hex ${sp.key} ${TERRAIN_LABELS[sp.terrain]}`}
					onclick={(e) => clickSpace(sp, e)}
					onkeydown={(e) => {
						if (e.key === "Enter" || e.key === " ") {
							clickSpace(sp);
						}
					}}
					onmouseenter={() => {
						hoveredKey = sp.key;
						onHexHover?.(sp);
					}}
					onmouseleave={() => {
						if (hoveredKey === sp.key) {
							hoveredKey = null;
							onHexHover?.(null);
						}
					}}
				>
					<polygon
						points={hexPolygonPoints(pt.x, pt.y + 3, HEX_SIZE - 1)}
						fill="#0c282d"
						opacity="0.65"
						pointer-events="none"
					/>
					<polygon
						points={hexPolygonPoints(pt.x, pt.y, HEX_SIZE - 1)}
						fill={terrainFill(sp.terrain)}
						stroke="var(--cnd-hex-stroke)"
						stroke-width="1.2"
					/>

					<!-- Subtle inner cartographic bevel -->
					<polygon
						points={hexPolygonPoints(pt.x, pt.y, HEX_SIZE - 3.2)}
						fill="none"
						stroke="rgba(255, 255, 255, 0.08)"
						stroke-width="0.8"
						pointer-events="none"
					/>

					<!-- Stylized Terrain Artwork -->
					<g pointer-events="none" opacity={sp.terrain === "naturalWonder" ? 0.95 : 0.46}>
						{#if sp.terrain === "grassland"}
							<path
								d={`M ${pt.x - 14} ${pt.y + 8} Q ${pt.x - 11} ${pt.y + 1} ${pt.x - 9} ${pt.y + 8} M ${pt.x - 4} ${pt.y - 8} Q ${pt.x - 1} ${pt.y - 15} ${pt.x + 1} ${pt.y - 8} M ${pt.x + 10} ${pt.y + 10} Q ${pt.x + 13} ${pt.y + 3} ${pt.x + 15} ${pt.y + 10}`}
								fill="none"
								stroke="rgba(235, 255, 220, 0.55)"
								stroke-width="1.3"
								stroke-linecap="round"
							/>
						{:else if sp.terrain === "hills"}
							<path
								d={`M ${pt.x - 18} ${pt.y + 7} Q ${pt.x - 8} ${pt.y - 7} ${pt.x + 2} ${pt.y + 7} M ${pt.x - 3} ${pt.y + 10} Q ${pt.x + 8} ${pt.y - 5} ${pt.x + 19} ${pt.y + 10}`}
								fill="none"
								stroke="rgba(255, 245, 200, 0.55)"
								stroke-width="1.8"
								stroke-linecap="round"
							/>
						{:else if sp.terrain === "forest"}
							<polygon points={`${pt.x - 10},${pt.y - 14} ${pt.x - 16},${pt.y - 2} ${pt.x - 4},${pt.y - 2}`} fill="rgba(16, 40, 24, 0.72)" />
							<polygon points={`${pt.x + 8},${pt.y - 11} ${pt.x + 2},${pt.y + 1} ${pt.x + 14},${pt.y + 1}`} fill="rgba(16, 40, 24, 0.72)" />
							<polygon points={`${pt.x - 1},${pt.y - 5} ${pt.x - 8},${pt.y + 9} ${pt.x + 6},${pt.y + 9}`} fill="rgba(12, 32, 18, 0.78)" />
						{:else if sp.terrain === "desert"}
							<path
								d={`M ${pt.x - 18} ${pt.y - 4} Q ${pt.x - 6} ${pt.y - 11} ${pt.x + 6} ${pt.y - 4} T ${pt.x + 19} ${pt.y - 4} M ${pt.x - 16} ${pt.y + 9} Q ${pt.x - 4} ${pt.y + 3} ${pt.x + 8} ${pt.y + 9} T ${pt.x + 18} ${pt.y + 9}`}
								fill="none"
								stroke="rgba(255, 240, 195, 0.52)"
								stroke-width="1.5"
								stroke-linecap="round"
							/>
						{:else if sp.terrain === "mountain"}
							<polygon points={`${pt.x - 4},${pt.y - 17} ${pt.x - 18},${pt.y + 11} ${pt.x + 10},${pt.y + 11}`} fill="rgba(24, 30, 40, 0.55)" />
							<polygon points={`${pt.x + 9},${pt.y - 11} ${pt.x - 3},${pt.y + 11} ${pt.x + 20},${pt.y + 11}`} fill="rgba(32, 39, 52, 0.55)" />
							<polygon points={`${pt.x - 4},${pt.y - 17} ${pt.x - 9},${pt.y - 7} ${pt.x + 1},${pt.y - 7}`} fill="rgba(245, 248, 255, 0.8)" />
							<polygon points={`${pt.x + 9},${pt.y - 11} ${pt.x + 5},${pt.y - 4} ${pt.x + 13},${pt.y - 4}`} fill="rgba(245, 248, 255, 0.75)" />
						{:else if sp.terrain === "water"}
							<path
								d={`M ${pt.x - 17} ${pt.y - 5} Q ${pt.x - 11} ${pt.y - 9} ${pt.x - 5} ${pt.y - 5} T ${pt.x + 7} ${pt.y - 5} T ${pt.x + 17} ${pt.y - 5} M ${pt.x - 13} ${pt.y + 7} Q ${pt.x - 7} ${pt.y + 3} ${pt.x - 1} ${pt.y + 7} T ${pt.x + 13} ${pt.y + 7}`}
								fill="none"
								stroke="rgba(170, 224, 255, 0.45)"
								stroke-width="1.4"
								stroke-linecap="round"
							/>
						{:else if sp.terrain === "naturalWonder"}
							<circle cx={pt.x} cy={pt.y} r="28" fill="url(#cnd-nw-glow)" opacity="1" />
							<polygon
								points={`${pt.x},${pt.y - 16} ${pt.x + 4},${pt.y - 4} ${pt.x + 16},${pt.y} ${pt.x + 4},${pt.y + 4} ${pt.x},${pt.y + 16} ${pt.x - 4},${pt.y + 4} ${pt.x - 16},${pt.y} ${pt.x - 4},${pt.y - 4}`}
								fill="#f7e39c"
								opacity="0.88"
							/>
						{/if}
					</g>

					<!-- Barbarian Spawn Letter Stamp -->
					{#if sp.barbarianSpawnLetter}
						<g pointer-events="none">
							<circle cx={pt.x + 19} cy={pt.y - 14} r="7.5" fill="rgba(16, 12, 10, 0.65)" stroke="rgba(226, 85, 85, 0.65)" stroke-width="1" />
							<text
								x={pt.x + 19}
								y={pt.y - 11}
								text-anchor="middle"
								fill="#f4a29e"
								font-size="8.5"
								font-weight="700"
							>
								{sp.barbarianSpawnLetter}
							</text>
						</g>
					{/if}

					<!-- High-contrast resource pieces use the same symbols as the Wonder market. -->
					{#if sp.resource}
						{@const rMeta = RESOURCE_META[sp.resource]}
						<g data-map-resource={sp.resource} transform={`translate(${pt.x - 18},${pt.y + 13})`} pointer-events="none" filter="url(#cnd-piece-shadow)">
							<title>{rMeta.label} · World Wonder resource</title>
							<circle r="13" fill="#f5edd8" stroke="#314c46" stroke-width="1.5" />
							<circle r="10.8" fill="none" stroke={rMeta.color} stroke-width="1.2" />
							<g transform="translate(-8,-8)" color="#233f3a">
								{#if sp.resource === "marble"}
									<Columns3 size={16} strokeWidth={2.2} />
								{:else if sp.resource === "mercury"}
									<Droplet size={16} strokeWidth={2.2} />
								{:else if sp.resource === "oil"}
									<Flame size={16} strokeWidth={2.2} />
								{:else}
									<Gem size={16} strokeWidth={2.2} />
								{/if}
							</g>
						</g>
					{/if}

					<!-- Legal Target & Live Hover Preview Highlight Overlay -->
					{#if hl}
						{@const hCol = highlightColors(hl.kind)}
						{@const isPreview = hl.kind.startsWith("preview")}
						<polygon
							class={isPreview ? "cnd-hex-preview" : "cnd-hex-pulse"}
							data-preview-highlight={isPreview ? sp.key : undefined}
							points={hexPolygonPoints(pt.x, pt.y, HEX_SIZE - 3)}
							fill={hCol.fill}
							stroke={hCol.stroke}
							stroke-width={hl.kind === "selected" ? "3.2" : isPreview ? "2.4" : "2.6"}
							stroke-dasharray={isPreview ? "6 3" : undefined}
							pointer-events="none"
						/>
						{#if hl.label}
							<g pointer-events="none">
								<rect
									x={pt.x - 22}
									y={pt.y + 16}
									width="44"
									height="14"
									rx="7"
									fill="rgba(26, 20, 14, 0.9)"
									stroke={hCol.stroke}
									stroke-width="1"
								/>
								<text
									x={pt.x}
									y={pt.y + 25.8}
									text-anchor="middle"
									fill={hCol.stroke}
									font-size="8"
									font-weight="800"
								>
									{hl.label}
								</text>
							</g>
						{/if}
					{:else if isHovered || isInspected}
						<polygon
							points={hexPolygonPoints(pt.x, pt.y, HEX_SIZE - 2.2)}
							fill="rgba(255, 255, 255, 0.08)"
							stroke="var(--cnd-gold-bright)"
							stroke-width="1.8"
							pointer-events="none"
						/>
					{/if}
				</g>
			{/each}

			<!-- Tile Seam Borders -->
			<g pointer-events="none">
				{#each tileSeamSegments as seg, idx (idx)}
					<line
						x1={seg.x1}
						y1={seg.y1}
						x2={seg.x2}
						y2={seg.y2}
						stroke={seg.outer ? "var(--cnd-hex-tile-stroke)" : "rgba(240, 210, 145, 0.34)"}
						stroke-width={seg.outer ? "2.4" : "1.7"}
						stroke-linecap="round"
					/>
				{/each}
			</g>

			<!-- Exploration Tile Live Ghost Preview -->
			{#if explorePreview.length > 0}
				<g pointer-events="none">
					{#each explorePreview as pre (hexKey(pre.coord))}
						{@const pt = hexToPixel(pre.coord)}
						<polygon
							class="cnd-hex-pulse"
							points={hexPolygonPoints(pt.x, pt.y, HEX_SIZE - 1.5)}
							fill={terrainFill(pre.terrain)}
							fill-opacity="0.74"
							stroke="#7cb39b"
							stroke-width="2.4"
							stroke-dasharray="5 3"
						/>
						<text
							x={pt.x}
							y={pt.y + 3}
							text-anchor="middle"
							fill="#fbf4e2"
							font-size="8.5"
							font-weight="700"
							style="text-shadow: 0 1px 3px #18120c;"
						>
							{TERRAIN_LABELS[pre.terrain].slice(0, 6)}
						</text>
						{#if pre.fortSlot}
							<text x={pt.x} y={pt.y + 14} text-anchor="middle" fill="#efd086" font-size="7.5" font-weight="800">
								FORT
							</text>
						{:else if pre.cityStateSlot}
							<text x={pt.x} y={pt.y + 14} text-anchor="middle" fill="#dfd2b4" font-size="7.5" font-weight="800">
								CITY-ST
							</text>
						{/if}
					{/each}
				</g>
			{/if}

			<!-- Structures & Map Pieces Layer -->
			<g pointer-events="none">
				{#each spaces as sp (sp.key)}
					{@const pt = hexToPixel(sp.coord)}

					<!-- Color-blind ownership symbol marker -->
					{#if colorBlind}
						{@const cbOwner =
							sp.city?.owner ??
							sp.district?.owner ??
							(sp.fort && sp.fort.owner !== null ? sp.fort.owner : null) ??
							(sp.cityState && sp.cityState.conqueredBy !== null ? sp.cityState.conqueredBy : null) ??
							sp.control?.owner ??
							null}
						{#if cbOwner !== null}
							{@const sym = getPlayerSymbol(cbOwner, preferences)}
							<g transform={`translate(${pt.x + 15}, ${pt.y - 21})`} data-cb-hex-symbol={sym.id}>
								<rect x="-7" y="-7" width="14" height="14" rx="3" fill="rgba(10, 24, 28, 0.9)" stroke={seatColor(cbOwner)} stroke-width="1.4" />
								<svg x="-5" y="-5" width="10" height="10" viewBox="0 0 24 24">
									<path d={sym.path} fill="#fffdf5" />
								</svg>
							</g>
						{/if}
					{/if}

					<!-- Control Token -->
					{#if sp.control}
						{@const col = seatColor(sp.control.owner)}
						<g filter="url(#cnd-piece-shadow)">
							{#if sp.control.reinforced}
								<!-- Shielded Reinforced Ring -->
								<circle cx={pt.x} cy={pt.y} r="16.5" fill="none" stroke="#f5d68a" stroke-width="2.6" stroke-dasharray="6 2.2" />
								<circle cx={pt.x} cy={pt.y} r="13" fill={col} stroke="#f9ecc4" stroke-width="2.2" />
								<path
									d={`M ${pt.x} ${pt.y - 6.5} L ${pt.x + 5.5} ${pt.y - 3.5} V ${pt.y + 1.5} C ${pt.x + 5.5} ${pt.y + 5.2} ${pt.x + 2.5} ${pt.y + 7.2} ${pt.x} ${pt.y + 8} C ${pt.x - 2.5} ${pt.y + 7.2} ${pt.x - 5.5} ${pt.y + 5.2} ${pt.x - 5.5} ${pt.y + 1.5} V ${pt.y - 3.5} Z`}
									fill="rgba(255, 250, 235, 0.9)"
								/>
							{:else}
								<circle cx={pt.x} cy={pt.y} r="11.5" fill={col} stroke="#f5edd8" stroke-width="1.8" />
								<circle cx={pt.x} cy={pt.y} r="4.5" fill="rgba(255,255,255,0.45)" />
							{/if}
						</g>
					{/if}

					<!-- Fort Citadel -->
					{#if sp.fort}
						{@const fCol = sp.fort.owner !== null ? seatColor(sp.fort.owner) : "#6d7888"}
						<g filter="url(#cnd-piece-shadow)">
							<polygon
								points={hexPolygonPoints(pt.x, pt.y, 17)}
								fill={fCol}
								stroke={sp.fort.owner !== null ? "#f5d68a" : "#d8dde6"}
								stroke-width="2.2"
							/>
							<path
								d={`M ${pt.x - 7} ${pt.y + 6} V ${pt.y - 5} H ${pt.x - 4} V ${pt.y - 2} H ${pt.x - 1.5} V ${pt.y - 5} H ${pt.x + 1.5} V ${pt.y - 2} H ${pt.x + 4} V ${pt.y - 5} H ${pt.x + 7} V ${pt.y + 6} Z`}
								fill="#ffffff"
								opacity="0.92"
							/>
						</g>
					{/if}

					<!-- City-State Marker -->
					{#if sp.cityState}
						{@const csDef = CITY_STATE_BY_ID[sp.cityState.id]}
						{@const csFill =
							sp.cityState.conqueredBy !== null ? seatColor(sp.cityState.conqueredBy) : "#2e241b"}
						{@const csAccent = FOCUS_META[csDef.focusType].colorVar}
						<g filter="url(#cnd-piece-shadow)">
							<circle cx={pt.x} cy={pt.y - 2} r="15.5" fill={csFill} stroke={csAccent} stroke-width="2.8" />
							<circle cx={pt.x} cy={pt.y - 2} r="11.5" fill="none" stroke="rgba(244,234,210,0.45)" stroke-width="1" stroke-dasharray="3 2" />
							<text
								x={pt.x}
								y={pt.y + 1.5}
								text-anchor="middle"
								fill="#f6ebd4"
								font-size="8"
								font-weight="800"
							>
								CS
							</text>
							<rect x={pt.x - 24} y={pt.y + 12} width="48" height="12" rx="6" fill="rgba(28, 22, 16, 0.9)" stroke={csAccent} stroke-width="0.9" />
							<text
								x={pt.x}
								y={pt.y + 20.6}
								text-anchor="middle"
								fill="#f2ead8"
								font-size="7.2"
								font-weight="700"
							>
								{csDef.name.slice(0, 9)}
							</text>
						</g>
					{/if}

					<!-- District Badge -->
					{#if sp.district}
						{@const dCol = seatColor(sp.district.owner)}
						{@const dMeta = DISTRICT_META[sp.district.type]}
						<g filter="url(#cnd-piece-shadow)">
							<polygon
								points={hexPolygonPoints(pt.x, pt.y, 17)}
								fill={dCol}
								stroke={dMeta.color}
								stroke-width="2.6"
							/>
							<polygon
								points={hexPolygonPoints(pt.x, pt.y, 12.8)}
								fill="rgba(8, 14, 24, 0.45)"
								stroke="rgba(255,255,255,0.4)"
								stroke-width="0.8"
							/>
							<text
								x={pt.x}
								y={pt.y + 3.2}
								text-anchor="middle"
								fill="#ffffff"
								font-size="7.8"
								font-weight="800"
								letter-spacing="0.03em"
							>
								{dMeta.short}
							</text>
						</g>
					{/if}

					<!-- City / Capital City -->
					{#if sp.city}
						{@const cCol = seatColor(sp.city.owner)}
						{@const mature = isMatureCity(gameState, sp, sp.city.owner)}
						<g filter="url(#cnd-piece-shadow)">
							{#if mature}
								<circle cx={pt.x} cy={pt.y} r="24" fill="url(#cnd-mature-halo)" />
								<circle cx={pt.x} cy={pt.y} r="19.5" fill="none" stroke="#f5d68a" stroke-width="2" stroke-dasharray={sp.city.isCapital ? "none" : "4 2"} />
							{/if}
							<circle
								cx={pt.x}
								cy={pt.y}
								r={sp.city.isCapital ? "16.5" : "14.5"}
								fill={cCol}
								stroke={sp.city.isCapital ? "#ffe596" : "#f4ead4"}
								stroke-width={sp.city.isCapital ? "2.6" : "2"}
							/>
							{#if sp.city.isCapital}
								<!-- Crowned Capital Emblem -->
								<path
									d={`M ${pt.x - 8} ${pt.y + 5} L ${pt.x - 9} ${pt.y - 4} L ${pt.x - 4} ${pt.y} L ${pt.x} ${pt.y - 7} L ${pt.x + 4} ${pt.y} L ${pt.x + 9} ${pt.y - 4} L ${pt.x + 8} ${pt.y + 5} Z`}
									fill="#ffe596"
									stroke="#4a3106"
									stroke-width="0.8"
								/>
							{:else}
								<!-- City Citadel Emblem -->
								<rect x={pt.x - 6} y={pt.y - 3} width="12" height="8" rx="1" fill="#ffffff" opacity="0.92" />
								<polygon points={`${pt.x - 7.5},${pt.y - 3} ${pt.x},${pt.y - 9} ${pt.x + 7.5},${pt.y - 3}`} fill="#ffe596" />
							{/if}

							{#if sp.city.wonders.length > 0}
								<circle cx={pt.x + 13} cy={pt.y - 12} r="7.5" fill="#d9a12b" stroke="#181207" stroke-width="1.3" />
								<text x={pt.x + 13} y={pt.y - 9.2} text-anchor="middle" fill="#181207" font-size="8.5" font-weight="900">
									★{sp.city.wonders.length}
								</text>
							{/if}
						</g>
					{/if}

					<!-- Actual barbarian pieces retain their public IDs for live movement. -->
					{#each barbsByKey.get(sp.key) ?? [] as barbarian (barbarian.id)}
						<g filter="url(#cnd-piece-shadow)" use:registerLivePiece={livePieceKey({ id: barbarian.id, kind: "barbarian" })} data-live-entity={`barbarian:${barbarian.id}`} data-barbarian-id={barbarian.id}>
							<circle cx={pt.x} cy={pt.y} r="13" fill="#2b0c0e" stroke="#f05252" stroke-width="2.2" />
							<path
								d={`M ${pt.x - 6} ${pt.y - 6} L ${pt.x + 6} ${pt.y + 6} M ${pt.x + 6} ${pt.y - 6} L ${pt.x - 6} ${pt.y + 6}`}
								stroke="#ff8585"
								stroke-width="2.4"
								stroke-linecap="round"
							/>
							<circle cx={pt.x} cy={pt.y} r="3" fill="#ffe2e2" />
						</g>
					{/each}

					<!-- Armies & Caravans -->
					{#if unitsByKey.has(sp.key)}
						{@const hexUnits = unitsByKey.get(sp.key) ?? []}
						{#each hexUnits as unit (unit.id)}
							{@const uCol = seatColor(unit.owner)}
							{@const isSel = selectedUnitId === unit.id}
							{@const placement = piecePlacements.get(livePieceKey(unit))!}
							{@const ox = placement.position.x - pt.x}
							{@const oy = placement.position.y - pt.y}
							<g filter="url(#cnd-piece-shadow)" use:registerLivePiece={livePieceKey(unit)} data-live-entity={`unit:${unit.id}`} data-unit-id={unit.id}>
								{#if isSel}
									<circle cx={pt.x + ox} cy={pt.y + oy} r="15" fill="none" stroke="#f0cd78" stroke-width="2.6" />
								{/if}
								{#if unit.kind === "army"}
									<!-- Army Tactical Shield -->
									<path
										d={`M ${pt.x + ox} ${pt.y + oy - 12} L ${pt.x + ox + 10.5} ${pt.y + oy - 7.5} V ${pt.y + oy + 2} C ${pt.x + ox + 10.5} ${pt.y + oy + 8} ${pt.x + ox + 5} ${pt.y + oy + 11.5} ${pt.x + ox} ${pt.y + oy + 13} C ${pt.x + ox - 5} ${pt.y + oy + 11.5} ${pt.x + ox - 10.5} ${pt.y + oy + 8} ${pt.x + ox - 10.5} ${pt.y + oy + 2} V ${pt.y + oy - 7.5} Z`}
										fill={uCol}
										stroke="#ff9e85"
										stroke-width="2"
									/>
									<text x={pt.x + ox} y={pt.y + oy + 3} text-anchor="middle" fill="#ffffff" font-size="9" font-weight="900">
										⚔
									</text>
								{:else}
									<!-- Caravan Golden Medallion -->
									<polygon
										points={`${pt.x + ox},${pt.y + oy - 12} ${pt.x + ox + 12},${pt.y + oy} ${pt.x + ox},${pt.y + oy + 12} ${pt.x + ox - 12},${pt.y + oy}`}
										fill={uCol}
										stroke="#ffd97a"
										stroke-width="2"
									/>
									<text x={pt.x + ox} y={pt.y + oy + 3.2} text-anchor="middle" fill="#fff7d6" font-size="8.5" font-weight="900">
										C
									</text>
								{/if}
								{#if colorBlind}
									{@const uSym = getPlayerSymbol(unit.owner, preferences)}
									<g transform={`translate(${pt.x + ox + 10}, ${pt.y + oy - 10})`} data-cb-unit-symbol={uSym.id}>
										<rect x="-5.5" y="-5.5" width="11" height="11" rx="2.5" fill="rgba(10, 24, 28, 0.92)" stroke={uCol} stroke-width="1.2" />
										<svg x="-4" y="-4" width="8" height="8" viewBox="0 0 24 24">
											<path d={uSym.path} fill="#fffdf5" />
										</svg>
									</g>
								{/if}
							</g>
						{/each}
					{/if}
				{/each}
			</g>

			<!-- Hovered Player Territory Highlight Rings -->
			{#if hoveredPlayerHexes.size > 0}
				<g pointer-events="none" data-player-highlight-layer>
					{#each spaces as sp (sp.key)}
						{#if hoveredPlayerHexes.has(sp.key)}
							{@const pt = hexToPixel(sp.coord)}
							<polygon
								class="cnd-hex-pulse"
								data-player-highlight={sp.key}
								points={hexPolygonPoints(pt.x, pt.y, HEX_SIZE - 2.6)}
								fill={hoveredPlayerColor}
								fill-opacity="0.2"
								stroke={hoveredPlayerColor}
								stroke-width="3.2"
							/>
							<polygon
								points={hexPolygonPoints(pt.x, pt.y, HEX_SIZE - 5.2)}
								fill="none"
								stroke="#fff3cb"
								stroke-opacity="0.72"
								stroke-width="1.2"
							/>
						{/if}
					{/each}
				</g>
			{/if}

			<!-- Movement / Attack Path Preview Polyline -->
			{#if pathPolyline}
				<polyline
					points={pathPolyline}
					fill="none"
					stroke="#ffe58f"
					stroke-width="3.6"
					stroke-dasharray="7 4"
					stroke-linecap="round"
					stroke-linejoin="round"
					pointer-events="none"
					filter="url(#cnd-piece-shadow)"
				/>
				{#each previewPath as step, idx (hexKey(step))}
					{@const pt = hexToPixel(step)}
					<circle
						cx={pt.x}
						cy={pt.y}
						r={idx === previewPath.length - 1 ? 6 : 3.5}
						fill={idx === previewPath.length - 1 ? "#efd080" : "#f7efe0"}
						stroke="#231a12"
						stroke-width="1.5"
						pointer-events="none"
					/>
				{/each}
			{/if}

			<!-- Intention-only pieces: keep the actual board intact and allow clicks through. -->
			{#each piecePreviews as piece, pieceIndex (piece.id)}
				{@const pt = hexToPixel(piece.coord)}
				{@const col = seatColor(piece.owner)}
				{@const sp = gameState.map[piece.key]}
				{@const unit = piece.kind === "army" || piece.kind === "caravan"}
				{@const unitIndex = unit ? piecePreviews.slice(0, pieceIndex).filter((other) => other.key === piece.key && (other.kind === "army" || other.kind === "caravan")).length : 0}
				{@const occupied = sp?.city || sp?.cityState || sp?.district || sp?.fort || sp?.control || unitsByKey.has(piece.key)}
				{@const offset = unit && (occupied || unitIndex > 0) ? (unitIndex % 2 === 0 ? 15 : -15) : 0}
				<g
					data-action-preview={piece.kind}
					data-preview-key={piece.key}
					transform={`translate(${pt.x + offset},${pt.y + (offset ? 12 : 0)})`}
					opacity="0.55"
					pointer-events="none"
				>
					<title>{piece.label} · unconfirmed</title>
					{#if piece.kind === "control" || piece.kind === "reinforce"}
						{#if piece.kind === "control"}
							<circle r="11.5" fill={col} stroke="#f5edd8" stroke-width="1.8" stroke-dasharray="3 2" />
							<circle r="4.5" fill="#fff" />
						{/if}
						{#if piece.kind === "reinforce" || piece.reinforced}
							<circle r="16.5" fill="none" stroke="#f5d68a" stroke-width="2.6" stroke-dasharray="6 2.2" />
							<path d="M 0 -7 L 6 -4 V 2 Q 6 6 0 9 Q -6 6 -6 2 V -4 Z" fill="#fff4d9" stroke={col} stroke-width="1" />
						{/if}
					{:else if piece.kind === "city"}
						<circle r="14.5" fill={col} stroke="#f4ead4" stroke-width="2" stroke-dasharray="3 2" />
						<rect x="-6" y="-3" width="12" height="8" rx="1" fill="#fff" />
						<polygon points="-7.5,-3 0,-9 7.5,-3" fill="#ffe596" />
					{:else if piece.kind === "district"}
						{@const meta = DISTRICT_META[piece.districtType]}
						<polygon points={hexPolygonPoints(0, 0, 17)} fill={col} stroke={meta.color} stroke-width="2.6" stroke-dasharray="3 2" />
						<polygon points={hexPolygonPoints(0, 0, 12.8)} fill="rgba(8,14,24,0.45)" stroke="#fff" stroke-width="0.8" />
						<text y="3.2" text-anchor="middle" fill="#fff" font-size="7.8" font-weight="800">{meta.short}</text>
					{:else if piece.kind === "army"}
						<path d="M 0 -12 L 10.5 -7.5 V 2 Q 10.5 9 0 13 Q -10.5 9 -10.5 2 V -7.5 Z" fill={col} stroke="#ff9e85" stroke-width="2" stroke-dasharray="3 2" />
						<text y="3" text-anchor="middle" fill="#fff" font-size="9" font-weight="900">⚔</text>
					{:else}
						<polygon points="0,-12 12,0 0,12 -12,0" fill={col} stroke="#ffd97a" stroke-width="2" stroke-dasharray="3 2" />
						<text y="3.2" text-anchor="middle" fill="#fff7d6" font-size="8.5" font-weight="900">C</text>
					{/if}
				</g>
			{/each}
		</g>
	</svg>

	{#if piecePreviews.length > 0}
		<div class="cnd-piece-preview-note" role="status">Translucent pieces · unconfirmed</div>
	{/if}

	<LiveMapLabels labels={liveLabels} {reducedMotion} project={projectLiveLabel} />

	<!-- Map Zoom & Fit Controls (top-right, shared theme styling with 3D) -->
	<div class="cnd-map-controls">
		<button type="button" class="cnd-btn cnd-btn-icon" title="Zoom In" aria-label="Zoom in" onclick={() => zoomBy(1.2)}>
			<Plus size={15} />
		</button>
		<button type="button" class="cnd-btn cnd-btn-icon" title="Zoom Out" aria-label="Zoom out" onclick={() => zoomBy(0.82)}>
			<Minus size={15} />
		</button>
		<button type="button" class="cnd-btn cnd-btn-icon" title="Fit Map to View" aria-label="Fit map to view" onclick={fitToBoard}>
			<LocateFixed size={15} />
		</button>
	</div>
</div>

<style>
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

	.cnd-map-svg {
		display: block;
		width: 100%;
		height: 100%;
	}

	.cnd-hex-cell {
		outline: none;
	}

	.cnd-hex-cell.interactive {
		cursor: pointer;
	}
</style>
