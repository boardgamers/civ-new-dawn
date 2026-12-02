<script lang="ts">
	import type { ViewerPreferences } from "@boardgamers/protocol/contracts";
	import {
		CITY_STATE_BY_ID,
		DISTRICTS,
		hexKey,
		hexNeighbors,
		isMatureCity,
		LEADER_BY_ID,
		TERRAIN_DIFFICULTY,
		WONDER_BY_ID,
		type GameState,
		type HexCoord,
		type HexKey,
		type MapSpace,
		type ResourceType,
		type Terrain,
	} from "civ-new-dawn-engine";
	import {
		Building2,
		Castle,
		Compass,
		Crown,
		Flag,
		Hexagon,
		Landmark,
		LocateFixed,
		Minus,
		Mountain,
		Plus,
		Shield,
		Swords,
		Truck,
	} from "lucide-svelte";
	import {
		DISTRICT_META,
		FOCUS_META,
		getPlayerColor,
		HEX_SIZE,
		hexPolygonPoints,
		hexToPixel,
		RESOURCE_META,
		TERRAIN_LABELS,
		type HexHighlight,
	} from "../lib/ui-helpers.js";
	import DistrictIcon from "./DistrictIcon.svelte";
	import ResourceIcon from "./ResourceIcon.svelte";

	export interface ExplorePreviewHex {
		coord: HexCoord;
		terrain: Terrain;
		resource?: ResourceType;
		fortSlot?: boolean;
		cityStateSlot?: boolean;
		naturalWonder?: string;
	}

	interface Props {
		state: GameState;
		preferences: ViewerPreferences | null;
		highlights: Map<HexKey, HexHighlight>;
		previewPath?: HexCoord[];
		explorePreview?: ExplorePreviewHex[];
		selectedUnitId?: string | null;
		inspectedKey?: HexKey | null;
		onHexClick: (space: MapSpace) => void;
		onHexHover?: (space: MapSpace | null) => void;
	}

	let {
		state: gameState,
		preferences,
		highlights,
		previewPath = [],
		explorePreview = [],
		selectedUnitId = null,
		inspectedKey = null,
		onHexClick,
		onHexHover,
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

	const spaces = $derived(Object.values(gameState.map));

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

	const barbByKey = $derived.by(() => {
		const set = new Set<HexKey>();
		for (const b of gameState.barbarians) {
			set.add(hexKey(b.pos));
		}
		return set;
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

	const activeInspectSpace = $derived.by((): MapSpace | null => {
		const k = hoveredKey ?? inspectedKey;
		if (!k) {
			return null;
		}
		return gameState.map[k] ?? null;
	});

	function fitToBoard(): void {
		if (!containerEl) {
			return;
		}
		const rect = containerEl.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0) {
			return;
		}
		const scaleX = (rect.width * 0.92) / boardBounds.width;
		const scaleY = (rect.height * 0.88) / boardBounds.height;
		const nextZoom = Math.max(0.42, Math.min(1.65, Math.min(scaleX, scaleY)));
		zoom = nextZoom;
		panX = rect.width / 2 - boardBounds.cx * nextZoom;
		panY = rect.height / 2 - boardBounds.cy * nextZoom;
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

	function clickSpace(sp: MapSpace): void {
		if (dragMoved) {
			return;
		}
		onHexClick(sp);
	}

	function terrainFill(terrain: Terrain): string {
		return `var(--cnd-terrain-${terrain})`;
	}

	function highlightColors(kind: HexHighlight["kind"]): { stroke: string; fill: string } {
		switch (kind) {
			case "selected":
				return { stroke: "#5bf29f", fill: "rgba(69, 190, 123, 0.28)" };
			case "attack":
			case "nuke":
				return { stroke: "#ff6969", fill: "rgba(226, 85, 85, 0.28)" };
			case "trade":
				return { stroke: "#ffd166", fill: "rgba(232, 164, 58, 0.28)" };
			case "explore":
				return { stroke: "#63f0e0", fill: "rgba(54, 196, 184, 0.26)" };
			case "replace":
				return { stroke: "#d49bff", fill: "rgba(179, 116, 240, 0.28)" };
			case "move":
				return { stroke: "#7cc8ff", fill: "rgba(74, 163, 240, 0.22)" };
			case "target":
			default:
				return { stroke: "#f5d68a", fill: "rgba(245, 214, 138, 0.24)" };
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
	<svg class="cnd-map-svg" width="100%" height="100%">
		<defs>
			<radialGradient id="cnd-nw-glow" cx="50%" cy="50%" r="55%">
				<stop offset="0%" stop-color="#a8fff0" stop-opacity="0.65" />
				<stop offset="60%" stop-color="#35b7be" stop-opacity="0.22" />
				<stop offset="100%" stop-color="#195c68" stop-opacity="0" />
			</radialGradient>
			<radialGradient id="cnd-mature-halo" cx="50%" cy="50%" r="50%">
				<stop offset="45%" stop-color="#ffe48a" stop-opacity="0.7" />
				<stop offset="100%" stop-color="#e0b85c" stop-opacity="0" />
			</radialGradient>
			<filter id="cnd-piece-shadow" x="-30%" y="-30%" width="160%" height="160%">
				<feDropShadow dx="0" dy="1.8" stdDeviation="1.6" flood-color="#000000" flood-opacity="0.55" />
			</filter>
		</defs>

		<!-- Subtle Cartographic Compass Rings in Ocean Backdrop -->
		<g opacity="0.09" pointer-events="none">
			<circle cx={panX + boardBounds.cx * zoom} cy={panY + boardBounds.cy * zoom} r={240 * zoom} fill="none" stroke="var(--cnd-gold)" stroke-width="1" stroke-dasharray="4 8" />
			<circle cx={panX + boardBounds.cx * zoom} cy={panY + boardBounds.cy * zoom} r={420 * zoom} fill="none" stroke="var(--cnd-gold)" stroke-width="1" stroke-dasharray="2 10" />
			<line x1={panX + (boardBounds.cx - 560) * zoom} y1={panY + boardBounds.cy * zoom} x2={panX + (boardBounds.cx + 560) * zoom} y2={panY + boardBounds.cy * zoom} stroke="var(--cnd-gold)" stroke-width="0.75" />
			<line x1={panX + boardBounds.cx * zoom} y1={panY + (boardBounds.cy - 560) * zoom} x2={panX + boardBounds.cx * zoom} y2={panY + (boardBounds.cy + 560) * zoom} stroke="var(--cnd-gold)" stroke-width="0.75" />
		</g>

		<g transform={`translate(${panX.toFixed(1)}, ${panY.toFixed(1)}) scale(${zoom.toFixed(3)})`}>
			<!-- Base Hexes -->
			{#each spaces as sp (sp.key)}
				{@const pt = hexToPixel(sp.coord)}
				{@const hl = highlights.get(sp.key)}
				{@const isHovered = hoveredKey === sp.key}
				{@const isInspected = inspectedKey === sp.key}
				<g
					class="cnd-hex-cell"
					class:interactive={hl !== undefined}
					data-hex-key={sp.key}
					role="button"
					tabindex="-1"
					aria-label={`Hex ${sp.key} ${TERRAIN_LABELS[sp.terrain]}`}
					onclick={() => clickSpace(sp)}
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
						points={hexPolygonPoints(pt.x, pt.y, HEX_SIZE - 0.6)}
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
					<g pointer-events="none" opacity="0.46">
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

					<!-- Resource Token -->
					{#if sp.resource}
						{@const rMeta = RESOURCE_META[sp.resource]}
						<g pointer-events="none" filter="url(#cnd-piece-shadow)">
							<polygon
								points={`${pt.x - 18},${pt.y + 6} ${pt.x - 10},${pt.y + 14} ${pt.x - 18},${pt.y + 22} ${pt.x - 26},${pt.y + 14}`}
								fill={rMeta.color}
								stroke="#121822"
								stroke-width="1.4"
							/>
							<text
								x={pt.x - 18}
								y={pt.y + 16.8}
								text-anchor="middle"
								fill={sp.resource === "oil" ? "#f4e8ce" : "#101620"}
								font-size="7.5"
								font-weight="800"
							>
								{rMeta.short}
							</text>
						</g>
					{/if}

					<!-- Legal Target Highlight Overlay -->
					{#if hl}
						{@const hCol = highlightColors(hl.kind)}
						<polygon
							class="cnd-hex-pulse"
							points={hexPolygonPoints(pt.x, pt.y, HEX_SIZE - 3)}
							fill={hCol.fill}
							stroke={hCol.stroke}
							stroke-width={hl.kind === "selected" ? "3.2" : "2.5"}
							pointer-events="none"
						/>
						{#if hl.label}
							<g pointer-events="none">
								<rect
									x={pt.x - 20}
									y={pt.y + 16}
									width="40"
									height="13"
									rx="6.5"
									fill="rgba(8, 15, 27, 0.88)"
									stroke={hCol.stroke}
									stroke-width="1"
								/>
								<text
									x={pt.x}
									y={pt.y + 25.3}
									text-anchor="middle"
									fill={hCol.stroke}
									font-size="7.5"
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
							fill-opacity="0.72"
							stroke="#63f0e0"
							stroke-width="2.4"
							stroke-dasharray="5 3"
						/>
						<text
							x={pt.x}
							y={pt.y + 3}
							text-anchor="middle"
							fill="#ffffff"
							font-size="8.5"
							font-weight="700"
							style="text-shadow: 0 1px 3px #000;"
						>
							{TERRAIN_LABELS[pre.terrain].slice(0, 6)}
						</text>
						{#if pre.fortSlot}
							<text x={pt.x} y={pt.y + 14} text-anchor="middle" fill="#ffe28a" font-size="7.5" font-weight="800">
								FORT
							</text>
						{:else if pre.cityStateSlot}
							<text x={pt.x} y={pt.y + 14} text-anchor="middle" fill="#a8f0ff" font-size="7.5" font-weight="800">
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
							sp.cityState.conqueredBy !== null ? seatColor(sp.cityState.conqueredBy) : "#1a2940"}
						{@const csAccent = FOCUS_META[csDef.focusType].colorVar}
						<g filter="url(#cnd-piece-shadow)">
							<circle cx={pt.x} cy={pt.y - 2} r="15.5" fill={csFill} stroke={csAccent} stroke-width="2.8" />
							<circle cx={pt.x} cy={pt.y - 2} r="11.5" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="1" stroke-dasharray="3 2" />
							<text
								x={pt.x}
								y={pt.y + 1.5}
								text-anchor="middle"
								fill="#ffffff"
								font-size="8"
								font-weight="800"
							>
								CS
							</text>
							<rect x={pt.x - 24} y={pt.y + 12} width="48" height="12" rx="6" fill="rgba(8, 14, 24, 0.85)" stroke={csAccent} stroke-width="0.9" />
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

					<!-- Barbarians -->
					{#if barbByKey.has(sp.key)}
						<g filter="url(#cnd-piece-shadow)">
							<circle cx={pt.x} cy={pt.y} r="13" fill="#2b0c0e" stroke="#f05252" stroke-width="2.2" />
							<path
								d={`M ${pt.x - 6} ${pt.y - 6} L ${pt.x + 6} ${pt.y + 6} M ${pt.x + 6} ${pt.y - 6} L ${pt.x - 6} ${pt.y + 6}`}
								stroke="#ff8585"
								stroke-width="2.4"
								stroke-linecap="round"
							/>
							<circle cx={pt.x} cy={pt.y} r="3" fill="#ffe2e2" />
						</g>
					{/if}

					<!-- Armies & Caravans -->
					{#if unitsByKey.has(sp.key)}
						{@const hexUnits = unitsByKey.get(sp.key) ?? []}
						{@const hasCenter = sp.city !== undefined || sp.district !== undefined || sp.fort !== undefined || sp.cityState !== undefined}
						{#each hexUnits as unit, uIdx (unit.id)}
							{@const uCol = seatColor(unit.owner)}
							{@const isSel = selectedUnitId === unit.id}
							{@const ox = hasCenter ? (uIdx % 2 === 0 ? 15 : -15) : (hexUnits.length > 1 ? (uIdx === 0 ? -11 : 11) : 0)}
							{@const oy = hasCenter ? (uIdx < 2 ? 12 : -12) : 0}
							<g filter="url(#cnd-piece-shadow)">
								{#if isSel}
									<circle cx={pt.x + ox} cy={pt.y + oy} r="15" fill="none" stroke="#5bf29f" stroke-width="2.6" />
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
							</g>
						{/each}
					{/if}
				{/each}
			</g>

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
						fill={idx === previewPath.length - 1 ? "#ffe58f" : "#ffffff"}
						stroke="#0e1726"
						stroke-width="1.5"
						pointer-events="none"
					/>
				{/each}
			{/if}
		</g>
	</svg>

	<!-- Floating Hex Inspector Badge (top-left) -->
	{#if activeInspectSpace}
		{@const sp = activeInspectSpace}
		{@const spUnits = unitsByKey.get(sp.key) ?? []}
		{@const hasBarb = barbByKey.has(sp.key)}
		<div class="cnd-inspector" aria-live="polite">
			<div class="cnd-inspector-head">
				<span class="cnd-terrain-dot" style={`background:${terrainFill(sp.terrain)};`}></span>
				<strong>{TERRAIN_LABELS[sp.terrain]}</strong>
				<span class="cnd-inspector-diff">Diff {TERRAIN_DIFFICULTY[sp.terrain]}</span>
				<span class="cnd-inspector-coord">({sp.coord.q}, {sp.coord.r})</span>
			</div>
			<div class="cnd-inspector-body">
				{#if sp.naturalWonder}
					<div class="cnd-insp-row cnd-insp-gold">
						<Mountain size={12} />
						<strong>{sp.naturalWonder}</strong>
						<span class="cnd-insp-dim">(+2 Wonder Prod)</span>
					</div>
				{/if}
				{#if sp.resource}
					<div class="cnd-insp-row">
						<ResourceIcon resource={sp.resource} size={12} />
						<strong>{RESOURCE_META[sp.resource].label}</strong>
						<span class="cnd-insp-dim">(+2 matching Wonder)</span>
					</div>
				{/if}
				{#if sp.city}
					{@const owner = gameState.players[sp.city.owner]}
					{@const mature = isMatureCity(gameState, sp, sp.city.owner)}
					<div class="cnd-insp-row">
						<span class="cnd-seat-dot" style={`background:${seatColor(sp.city.owner)};`}></span>
						{#if sp.city.isCapital}
							<Crown size={12} class="cnd-insp-gold" />
						{:else}
							<Building2 size={12} />
						{/if}
						<span>{owner?.name}</span>
						<strong>{sp.city.isCapital ? "Capital" : "City"}</strong>
						{#if mature}<span class="cnd-tag-gold">Mature</span>{/if}
					</div>
					{#if sp.city.wonders.length > 0}
						<div class="cnd-insp-sub cnd-insp-row">
							<Landmark size={11} class="cnd-insp-gold" />
							{sp.city.wonders.map((id) => WONDER_BY_ID[id]?.name ?? id).join(", ")}
						</div>
					{/if}
				{/if}
				{#if sp.district}
					{@const owner = gameState.players[sp.district.owner]}
					<div class="cnd-insp-row">
						<span class="cnd-seat-dot" style={`background:${seatColor(sp.district.owner)};`}></span>
						<DistrictIcon district={sp.district.type} size={12} />
						<span>{owner?.name}</span>
						<strong>{DISTRICTS[sp.district.type].name}</strong>
					</div>
				{/if}
				{#if sp.control}
					{@const owner = gameState.players[sp.control.owner]}
					<div class="cnd-insp-row">
						<span class="cnd-seat-dot" style={`background:${seatColor(sp.control.owner)};`}></span>
						<Hexagon size={12} />
						<span>{owner?.name} Control</span>
						{#if sp.control.reinforced}
							<span class="cnd-tag-gold"><Shield size={9} /> Reinforced</span>
						{/if}
					</div>
				{/if}
				{#if sp.fort}
					<div class="cnd-insp-row">
						<Castle size={12} />
						<span>Fort</span>
						<strong>
							{sp.fort.owner !== null ? gameState.players[sp.fort.owner]?.name : "Neutral"}
						</strong>
					</div>
				{/if}
				{#if sp.cityState}
					{@const cs = CITY_STATE_BY_ID[sp.cityState.id]}
					<div class="cnd-insp-row">
						<Flag size={12} />
						<strong>{cs.name}</strong>
						<span class="cnd-insp-dim">(Def {cs.defense})</span>
					</div>
					<div class="cnd-insp-sub">{cs.diplomacyBonus}</div>
				{/if}
				{#if hasBarb}
					<div class="cnd-insp-row cnd-insp-danger">
						<Swords size={12} /> Barbarian
					</div>
				{/if}
				{#each spUnits as u (u.id)}
					{@const owner = gameState.players[u.owner]}
					<div class="cnd-insp-row">
						<span class="cnd-seat-dot" style={`background:${seatColor(u.owner)};`}></span>
						{#if u.kind === "army"}
							<Swords size={12} />
						{:else}
							<Truck size={12} />
						{/if}
						<span>{owner ? LEADER_BY_ID[owner.leader].civilization : `P${u.owner + 1}`}</span>
						<strong>{u.kind === "army" ? "Army" : "Caravan"}</strong>
					</div>
				{/each}
			</div>
		</div>
	{/if}

	<!-- Map Zoom & Fit Controls (top-right) -->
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

	<!-- Unexplored Tiles Counter Badge (top-right beside zoom controls — stays clear of floating Action Tray) -->
	<div
		class="cnd-unexplored-pill"
		title={`${gameState.unexploredTileStack.length} face-down Map Tiles remaining. Move a Caravan or Army onto an outer map edge to explore a new tile.`}
	>
		<Compass size={13} />
		<span class="cnd-num">{gameState.unexploredTileStack.length}</span>
		<span class="cnd-unexp-lbl">Unexplored</span>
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

	.cnd-map-controls {
		position: absolute;
		top: 10px;
		right: 10px;
		display: flex;
		flex-direction: column;
		gap: 5px;
		padding: 4px;
		border-radius: 9px;
		background: var(--cnd-bg-panel);
		border: 1px solid var(--cnd-border);
		box-shadow: var(--cnd-shadow-sm);
		backdrop-filter: blur(8px);
		z-index: 15;
	}

	.cnd-unexplored-pill {
		position: absolute;
		top: 10px;
		right: 54px;
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 5px 10px;
		border-radius: 999px;
		background: var(--cnd-bg-panel);
		border: 1px solid var(--cnd-border);
		box-shadow:
			inset 0 0 0 1px var(--cnd-card-inset),
			var(--cnd-shadow-sm);
		backdrop-filter: blur(8px);
		font-size: 11.5px;
		font-weight: 600;
		color: var(--cnd-text-muted);
		z-index: 14;
	}

	.cnd-inspector {
		position: absolute;
		top: 10px;
		left: 10px;
		max-width: min(270px, calc(100% - 70px));
		padding: 8px 10px;
		border-radius: 10px;
		background: var(--cnd-bg-panel);
		border: 1px solid var(--cnd-border);
		box-shadow:
			inset 0 0 0 1px var(--cnd-card-inset),
			var(--cnd-shadow-md);
		backdrop-filter: blur(10px);
		font-size: 12px;
		pointer-events: none;
		z-index: 15;
	}

	.cnd-inspector-head {
		display: flex;
		align-items: center;
		gap: 6px;
		padding-bottom: 5px;
		border-bottom: 1px solid var(--cnd-border-subtle);
	}

	.cnd-terrain-dot {
		width: 10px;
		height: 10px;
		border-radius: 3px;
		border: 1px solid rgba(255, 255, 255, 0.35);
		flex-shrink: 0;
	}

	.cnd-inspector-diff {
		padding: 1px 5px;
		border-radius: 4px;
		background: var(--cnd-bg-subtle);
		font-size: 10.5px;
		font-weight: 700;
		color: var(--cnd-gold-bright);
	}

	.cnd-inspector-coord {
		margin-left: auto;
		font-size: 10.5px;
		color: var(--cnd-text-dim);
		font-variant-numeric: tabular-nums;
	}

	.cnd-inspector-body {
		display: flex;
		flex-direction: column;
		gap: 3px;
		margin-top: 5px;
	}

	.cnd-insp-row {
		display: flex;
		align-items: center;
		gap: 5px;
		flex-wrap: wrap;
		color: var(--cnd-text);
		line-height: 1.3;
	}

	.cnd-insp-sub {
		font-size: 11px;
		color: var(--cnd-text-muted);
		line-height: 1.3;
	}

	.cnd-insp-gold {
		color: var(--cnd-gold-bright);
		font-weight: 600;
	}

	.cnd-insp-danger {
		color: var(--cnd-danger);
		font-weight: 700;
	}

	.cnd-seat-dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		border: 1px solid rgba(255, 255, 255, 0.45);
		flex-shrink: 0;
	}

	.cnd-insp-dim {
		font-size: 11px;
		color: var(--cnd-text-dim);
	}

	.cnd-tag-gold {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 0 5px;
		border-radius: 4px;
		background: var(--cnd-gold-soft);
		border: 1px solid var(--cnd-gold);
		color: var(--cnd-gold-bright);
		font-size: 10px;
		font-weight: 700;
	}

	@media (max-width: 640px) {
		.cnd-inspector {
			font-size: 11px;
			padding: 6px 8px;
		}

		.cnd-unexplored-pill {
			display: none;
		}
	}
</style>
