<script lang="ts">
	import {
		countPlayerControlTokens,
		getExpectedActor,
		getLegalExplorePlacements,
		getPlayerUnits,
		getTerrainDifficulty,
		hasBarbarianAt,
		hexKey,
		hexNeighbors,
		MAP_TILE_BY_ID,
		transformTileCoords,
		type FocusType,
		type HexKey,
		type MapSpace,
		type Move,
		type TileSide,
	} from "civ-new-dawn-engine";
	import { AlertTriangle, Compass, X } from "lucide-svelte";
	import { ActionDraft } from "../lib/action-draft.svelte.js";
	import {
		getPlayerCapitalCoord,
		type FocusCoordRequest,
		type HexHighlight,
	} from "../lib/ui-helpers.js";
	import type { ViewerStore } from "../lib/viewer-state.svelte.js";
	import ActionTray from "./ActionTray.svelte";
	import Drawers from "./Drawers.svelte";
	import FocusRow from "./FocusRow.svelte";
	import HexInspector from "./HexInspector.svelte";
	import HexMap, { type ExplorePreviewHex } from "./HexMap.svelte";
	import HexMap3D from "./HexMap3D.svelte";
	import PlayerRoster from "./PlayerRoster.svelte";
	import PromptModal from "./PromptModal.svelte";
	import TopBar, { type DrawerKind } from "./TopBar.svelte";

	interface Props {
		store: ViewerStore;
	}

	let { store }: Props = $props();

	const draft = new ActionDraft();
	let activeDrawer = $state<DrawerKind>(null);
	let inspectedKey = $state<HexKey | null>(null);
	let hoveredHexKey = $state<HexKey | null>(null);
	let hoveredPlayerId = $state<number | null>(null);
	let selectedPlayerId = $state<number | null>(null);
	let focusCoord = $state<FocusCoordRequest | null>(null);
	let focusSeq = 0;
	let exploreIndex = $state<number>(0);
	let exploreSide = $state<TileSide>("A");

	const gameState = $derived(store.displayState);
	const viewerSeat = $derived(store.playerIndex);
	const expectedSeat = $derived(gameState ? getExpectedActor(gameState) : undefined);

	// The player whose Focus Row / Tech Dial / Victory Progress we display
	const viewedPlayer = $derived.by(() => {
		if (!gameState || gameState.players.length === 0) {
			return null;
		}
		if (viewerSeat !== undefined && gameState.players[viewerSeat]) {
			return gameState.players[viewerSeat]!;
		}
		return gameState.players[gameState.activePlayer] ?? gameState.players[0]!;
	});

	const canPlayFocusCard = $derived.by(() => {
		if (!gameState || store.replayActive || store.movePending || gameState.ended) {
			return false;
		}
		if (gameState.pending !== null) {
			return false;
		}
		return viewerSeat !== undefined && expectedSeat === viewerSeat;
	});

	// Reset draft & explore preview whenever turn / log / pending changes
	let lastTurnSig = "";
	$effect(() => {
		if (!gameState) {
			return;
		}
		const sig = `${gameState.log.length}:${gameState.activePlayer}:${gameState.pending?.kind ?? "none"}:${viewerSeat ?? "spec"}`;
		if (sig !== lastTurnSig) {
			lastTurnSig = sig;
			draft.reset();
			exploreIndex = 0;
			exploreSide = "A";
		}
	});

	// Compute live map highlights (main turn draft OR district activation prompt)
	const highlights = $derived.by((): Map<HexKey, HexHighlight> => {
		if (!gameState || !viewedPlayer) {
			return new Map();
		}
		if (canPlayFocusCard && draft.selectedFocus) {
			return draft.computeHighlights(gameState, viewedPlayer.seat);
		}
		if (
			gameState.pending?.kind === "districtActivation" &&
			viewerSeat !== undefined &&
			expectedSeat === viewerSeat
		) {
			const map = new Map<HexKey, HexHighlight>();
			const item = gameState.pending.queue[0];
			if (!item) {
				return map;
			}
			const sp = gameState.map[item.districtKey];
			if (sp) {
				map.set(sp.key, { kind: "selected", label: "ACTIVE" });
			}
			if (item.districtType === "theaterSquare" && sp) {
				const player = gameState.players[item.player]!;
				for (const n of hexNeighbors(sp.coord)) {
					const adj = gameState.map[hexKey(n)];
					if (!adj) {
						continue;
					}
					if (adj.control?.owner === item.player && !adj.control.reinforced) {
						map.set(adj.key, { kind: "target", label: "REINF" });
					} else if (
						adj.terrain !== "water" &&
						getTerrainDifficulty(player, adj.terrain) <= 3 &&
						!adj.city &&
						!adj.cityState &&
						!adj.district &&
						!adj.fort &&
						!adj.control &&
						!hasBarbarianAt(gameState, adj.coord) &&
						countPlayerControlTokens(gameState, item.player) < player.maxControlTokens
					) {
						map.set(adj.key, { kind: "target", label: "PLACE" });
					}
				}
			} else if (item.districtType === "encampment") {
				for (const army of getPlayerUnits(gameState, item.player, "army")) {
					for (const n of hexNeighbors(army.pos)) {
						const adj = gameState.map[hexKey(n)];
						if (
							adj &&
							adj.terrain !== "water" &&
							!hasBarbarianAt(gameState, adj.coord) &&
							!(adj.city && adj.city.owner !== item.player)
						) {
							map.set(adj.key, { kind: "move", label: "MARCH" });
						}
					}
				}
			}
			return map;
		}
		if (gameState.pending?.kind === "combat") {
			const map = new Map<HexKey, HexHighlight>();
			map.set(hexKey(gameState.pending.combat.target), { kind: "attack", label: "BATTLE" });
			return map;
		}
		return new Map();
	});

	const previewPath = $derived.by(() => {
		if (!gameState || !viewedPlayer || !canPlayFocusCard) {
			return [];
		}
		return draft.computePreviewPath(gameState, viewedPlayer.seat);
	});

	const selectedUnitId = $derived.by((): string | null => {
		if (draft.selectedFocus === "economy" && draft.activeCaravanSource?.kind === "unit") {
			return draft.activeCaravanSource.id;
		}
		if (draft.selectedFocus === "military" && draft.activeArmySource?.kind === "unit") {
			return draft.activeArmySource.id;
		}
		return null;
	});

	// Compute ghost hexes for Exploration Tile placement preview
	const explorePreview = $derived.by((): ExplorePreviewHex[] => {
		if (!gameState || gameState.pending?.kind !== "exploreTile") {
			return [];
		}
		const tile = MAP_TILE_BY_ID[gameState.pending.drawnTileId];
		if (!tile) {
			return [];
		}
		const all = getLegalExplorePlacements(gameState);
		const bySide = all.filter((p) => p.side === exploreSide);
		const list = bySide.length > 0 ? bySide : all;
		if (list.length === 0) {
			return [];
		}
		const idx = ((exploreIndex % list.length) + list.length) % list.length;
		const chosen = list[idx]!;
		const template = tile.sides[chosen.side];
		return transformTileCoords(tile, chosen.side, chosen.anchor, chosen.rotation).map((t) => {
			const spec = template[t.index]!;
			return {
				coord: t.coord,
				terrain: spec.terrain,
				...(spec.resource ? { resource: spec.resource } : {}),
				...(spec.fortSlot ? { fortSlot: true } : {}),
				...(spec.cityStateSlot ? { cityStateSlot: true } : {}),
				...(spec.naturalWonder ? { naturalWonder: spec.naturalWonder } : {}),
			};
		});
	});

	function handleSelectFocus(focus: FocusType): void {
		if (!gameState || !viewedPlayer || !canPlayFocusCard) {
			return;
		}
		draft.selectFocus(gameState, viewedPlayer.seat, focus);
	}

	function handleHexClick(space: MapSpace): void {
		inspectedKey = space.key;
		if (!gameState || !viewedPlayer) {
			return;
		}

		// Handle map-click resolution for Theater Square / Encampment District Activation
		if (
			gameState.pending?.kind === "districtActivation" &&
			viewerSeat !== undefined &&
			expectedSeat === viewerSeat
		) {
			const item = gameState.pending.queue[0];
			if (item && item.districtType === "theaterSquare") {
				const sp = gameState.map[item.districtKey];
				if (sp && hexNeighbors(sp.coord).some((c) => hexKey(c) === space.key)) {
					if (space.control?.owner === item.player && !space.control.reinforced) {
						submitMove({ type: "resolveDistrict", reinforceHex: space.coord });
						return;
					}
					const player = gameState.players[item.player]!;
					if (
						space.terrain !== "water" &&
						getTerrainDifficulty(player, space.terrain) <= 3 &&
						!space.city &&
						!space.cityState &&
						!space.district &&
						!space.fort &&
						!space.control &&
						!hasBarbarianAt(gameState, space.coord) &&
						countPlayerControlTokens(gameState, item.player) < player.maxControlTokens
					) {
						submitMove({ type: "resolveDistrict", targetHex: space.coord });
						return;
					}
				}
			} else if (item && item.districtType === "encampment") {
				for (const army of getPlayerUnits(gameState, item.player, "army")) {
					if (
						hexNeighbors(army.pos).some((n) => hexKey(n) === space.key) &&
						space.terrain !== "water" &&
						!hasBarbarianAt(gameState, space.coord) &&
						!(space.city && space.city.owner !== item.player)
					) {
						submitMove({ type: "resolveDistrict", moveArmyId: army.id, moveArmyTo: space.coord });
						return;
					}
				}
			}
			return;
		}

		if (canPlayFocusCard && draft.selectedFocus) {
			draft.handleHexClick(gameState, viewedPlayer.seat, space);
		}
	}

	const activeInspectSpace = $derived.by((): MapSpace | null => {
		if (!gameState) {
			return null;
		}
		const k = hoveredHexKey ?? inspectedKey;
		if (!k) {
			return null;
		}
		return gameState.map[k] ?? null;
	});

	function handleHexHover(space: MapSpace | null): void {
		const k = space ? space.key : null;
		hoveredHexKey = k;
		draft.hoveredHexKey = k;
	}

	function handleFocusPlayer(seat: number): void {
		if (!gameState) {
			return;
		}
		const coord = getPlayerCapitalCoord(gameState, seat);
		if (coord) {
			focusSeq += 1;
			focusCoord = { coord, seq: focusSeq };
		}
	}

	function toggleDrawer(drawer: Exclude<DrawerKind, null>): void {
		activeDrawer = activeDrawer === drawer ? null : drawer;
	}

	function submitMove(move: Move): void {
		store.submitMove(move);
	}
</script>

<div class="cnd-root" data-theme={store.darkTheme ? "dark" : "light"}>
	{#if gameState && viewedPlayer}
		<TopBar
			state={gameState}
			{viewedPlayer}
			{viewerSeat}
			preferences={store.preferences}
			{activeDrawer}
			darkTheme={store.darkTheme}
			mapView={store.mapView}
			replayActive={store.replayActive}
			onToggleDrawer={toggleDrawer}
			onToggleTheme={() => store.toggleTheme()}
			onSetMapView={(mode) => store.setMapView(mode)}
		/>

		<main class="cnd-main" class:has-drawer={activeDrawer !== null}>
			{#if store.mapView === "3d"}
				<HexMap3D
					state={gameState}
					preferences={store.preferences}
					{highlights}
					{previewPath}
					{explorePreview}
					{selectedUnitId}
					{inspectedKey}
					hoveredPlayer={hoveredPlayerId}
					{focusCoord}
					darkTheme={store.darkTheme}
					onHexClick={handleHexClick}
					onHexHover={handleHexHover}
					onWebGLFallback={() => store.setMapView("2d")}
				/>
			{:else}
				<HexMap
					state={gameState}
					preferences={store.preferences}
					{highlights}
					{previewPath}
					{explorePreview}
					{selectedUnitId}
					{inspectedKey}
					hoveredPlayer={hoveredPlayerId}
					{focusCoord}
					onHexClick={handleHexClick}
					onHexHover={handleHexHover}
				/>
			{/if}

			<!-- 1-Click Floating Player Roster & Player Detail Card (top-left) -->
			<PlayerRoster
				state={gameState}
				{viewerSeat}
				preferences={store.preferences}
				{hoveredPlayerId}
				{selectedPlayerId}
				onHoverPlayer={(seat) => (hoveredPlayerId = seat)}
				onSelectPlayer={(seat) => (selectedPlayerId = seat)}
				onFocusPlayer={handleFocusPlayer}
			/>

			<!-- Shared Floating Hex Inspector (bottom-left — works identically in 3D & 2D!) -->
			{#if activeInspectSpace}
				<HexInspector state={gameState} space={activeInspectSpace} preferences={store.preferences} />
			{/if}

			<!-- Floating Contextual Action Tray (anchored above Focus Row — zero map shift!) -->
			{#if canPlayFocusCard && draft.selectedFocus}
				<ActionTray
					state={gameState}
					player={viewedPlayer}
					{draft}
					onSubmit={submitMove}
					onClose={() => draft.reset()}
				/>
			{/if}

			<Drawers
				state={gameState}
				{viewedPlayer}
				preferences={store.preferences}
				{activeDrawer}
				onClose={() => (activeDrawer = null)}
			/>

			<!-- Prompts & Modals (floating bar for Explore/District, modal overlay for Combat/Tech/Gov/Draft/GameOver) -->
			<PromptModal
				state={gameState}
				{viewerSeat}
				preferences={store.preferences}
				{exploreIndex}
				{exploreSide}
				onExploreChange={(nextIdx, nextSide) => {
					exploreIndex = nextIdx;
					exploreSide = nextSide;
				}}
				onSubmit={submitMove}
			/>
		</main>

		<!-- Error Toast -->
		{#if store.lastError}
			<div class="cnd-toast" role="alert">
				<AlertTriangle size={15} />
				<span>{store.lastError}</span>
				<button type="button" class="cnd-btn cnd-btn-sm cnd-btn-icon" aria-label="Dismiss" onclick={() => store.clearError()}>
					<X size={13} />
				</button>
			</div>
		{/if}

		<!-- Bottom-docked 6-Slot Extended Focus Row -->
		<FocusRow
			state={gameState}
			player={viewedPlayer}
			canAct={canPlayFocusCard}
			selectedFocus={draft.selectedFocus}
			onSelectFocus={handleSelectFocus}
		/>
	{:else}
		<div class="cnd-loading">
			<Compass size={36} class="cnd-spin-slow" />
			<h2 class="cnd-serif">Civilization: A New Dawn — Terra Incognita</h2>
			<p>Charting the uncharted realm...</p>
		</div>
	{/if}
</div>

<style>
	.cnd-main {
		position: relative;
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}

	.cnd-toast {
		position: absolute;
		top: 56px;
		left: 50%;
		transform: translateX(-50%);
		display: inline-flex;
		align-items: center;
		gap: 8px;
		padding: 7px 12px;
		border-radius: 9px;
		background: rgba(58, 16, 18, 0.96);
		border: 1px solid var(--cnd-danger);
		color: #ffdada;
		font-size: 12.5px;
		font-weight: 600;
		box-shadow: var(--cnd-shadow-md);
		z-index: 75;
		max-width: min(460px, calc(100% - 24px));
	}

	.cnd-loading {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 10px;
		color: var(--cnd-gold-bright);
		text-align: center;
		padding: 24px;
	}

	.cnd-loading h2 {
		margin: 0;
		font-size: 20px;
	}

	.cnd-loading p {
		margin: 0;
		font-size: 13px;
		color: var(--cnd-text-muted);
	}
</style>
