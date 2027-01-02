<script lang="ts">
	import {
		canUndoSameTurn,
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
		type WonderCategory,
	} from "civ-new-dawn-engine";
	import { AlertTriangle, Compass, Maximize2, Sparkles, Swords, X } from "lucide-svelte";
	import { tick } from "svelte";
	import {
		ActionDraft,
		computeHexContextualActions,
		explainHexBlocker,
		previewFocusCardHover,
		type HexContextualAction,
	} from "../lib/action-draft.svelte.js";
	import {
		FOCUS_META,
		getPlayerCapitalCoord,
		type FocusCoordRequest,
		type HexHighlight,
	} from "../lib/ui-helpers.js";
	import { buildBarbarianOverlayHighlights, computeBarbarianForecast } from "../lib/barbarian-forecast.js";
	import { remainingUndoSeconds } from "../lib/platform-undo.js";
	import { getSelectedExplorationPlacement } from "../lib/exploration-controls.js";
	import {
		getTradeTokenPicker,
		pickTradeTokenTarget,
		tradeTokenPickerKey,
		tradeTokenRewardMove,
	} from "../lib/trade-token-picker.js";
	import { soundEngine } from "../lib/sound.js";
	import { LiveFeedbackTracker } from "../lib/live-feedback.js";
	import type { LiveFeedbackBatch } from "../lib/live-feedback-types.js";
	import LiveFeedback from "./LiveFeedback.svelte";
	import type { ViewerStore } from "../lib/viewer-state.svelte.js";
	import ActionTray from "./ActionTray.svelte";
	import BarbarianGuide from "./BarbarianGuide.svelte";
	import ChatDrawer from "./ChatDrawer.svelte";
	import Drawers from "./Drawers.svelte";
	import FocusRow from "./FocusRow.svelte";
	import HexInspector from "./HexInspector.svelte";
	import HexMap, { type ExplorePreviewHex } from "./HexMap.svelte";
	import HexMap3D from "./HexMap3D.svelte";
	import MapEventDial from "./MapEventDial.svelte";
	import MapTechDial from "./MapTechDial.svelte";
	import PlayerRoster from "./PlayerRoster.svelte";
	import PromptModal from "./PromptModal.svelte";
	import RecapBar from "./RecapBar.svelte";
	import TopBar, { type DrawerKind } from "./TopBar.svelte";

	interface Props {
		store: ViewerStore;
	}

	let { store }: Props = $props();

	const draft = new ActionDraft();
	let activeDrawer = $state<DrawerKind>(null);
	let techPopoverOpen = $state(false);
	// Keep opened drawers mounted when minimized, preserving filters and scroll positions.
	let openedDrawers = $state<Exclude<DrawerKind, null>[]>([]);
	let foregroundPanel = $state<"prompt" | "drawer">("prompt");
	let promptMinimized = $state(false);
	let panelShelfHeight = $state(0);
	const minimizedDrawers = $derived(openedDrawers.filter((drawer) => drawer !== activeDrawer));
	const drawerLabels: Record<Exclude<DrawerKind, null>, string> = {
		eventDial: "Event Dial",
		victory: "Victory Cards",
		wonders: "World Wonders",
		players: "Civilizations",
		journal: "Action Journal",
		chat: "Chat",
	};
	let pinnedHexKey = $state<HexKey | null>(null);
	let hoveredHexKey = $state<HexKey | null>(null);
	let hoveredPlayerId = $state<number | null>(null);
	let selectedPlayerId = $state<number | null>(null);
	let hoveredFocus = $state<FocusType | null>(null);
	let focusCoord = $state<FocusCoordRequest | null>(null);
	let focusSeq = 0;
	let exploreIndex = $state<number>(0);
	let exploreSide = $state<TileSide>("A");
	let barbarianOverlay = $state<boolean>(false);

	let undoNow = $state(Date.now());
	$effect(() => {
		const expiresAt = store.platformUndo.expiresAt;
		if (!store.platformUndoHosted || !store.platformUndo.available || expiresAt === null) {
			return;
		}
		undoNow = Date.now();
		const timer = setInterval(() => {
			undoNow = Date.now();
			if (undoNow >= expiresAt) {
				clearInterval(timer);
			}
		}, 250);
		return () => clearInterval(timer);
	});
	const hostUndoVisible = $derived(store.showHostUndo(undoNow));
	const hostUndoSeconds = $derived(remainingUndoSeconds(store.platformUndo, undoNow));

	const gameState = $derived(store.displayState);
	const viewerSeat = $derived(store.playerIndex);
	const feedbackTracker = new LiveFeedbackTracker();
	let feedback = $state.raw<LiveFeedbackBatch | null>(null);
	// Compare presented states, not raw arrivals: paced live recap frames must not
	// animate a future destination over an older board. Navigation only rebases.
	$effect(() => {
		const batch = feedbackTracker.observe(
			gameState,
			!store.replayActive && (!store.recapActive || store.recapLiveAuto) && !store.isAnalysis,
			viewerSeat
		);
		const remaining = batch ? 4400 - (Date.now() - batch.createdAt) : 0;
		feedback = remaining > 0 ? batch : null;
		if (remaining > 0) {
			const timer = setTimeout(() => { feedback = null; }, remaining);
			return () => clearTimeout(timer);
		}
	});
	const canUndoSameTurnStep = $derived(
		!store.replayActive &&
			!store.recapActive &&
			!store.movePending &&
			gameState !== null &&
			canUndoSameTurn(gameState, viewerSeat)
	);
	const expectedSeat = $derived(gameState ? getExpectedActor(gameState) : undefined);
	const promptLabel = $derived.by(() => {
		switch (gameState?.pending?.kind) {
			case "combat":
				return "Battle";
			case "techUpgrade":
				return "Technology Upgrade";
			case "exploreTile":
				return "Explore Tile";
			case "districtActivation":
				return "District Activation";
			case "governmentAdoption":
				return "Government Adoption";
			case "bonusSlotOne":
				return "Capitalism Bonus";
			case "leaderDraft":
				return "Leader Draft";
			default:
				return gameState?.cancelled ? "Game Cancelled" : gameState?.ended ? "Final Standings" : null;
		}
	});
	const hasMinimizedPanels = $derived((promptMinimized && promptLabel !== null) || minimizedDrawers.length > 0);
	const canResolvePrompt = $derived(
		!!gameState?.pending && !promptMinimized && !store.replayActive && !store.recapActive &&
		!store.movePending && !store.tutorialBlocked && !gameState.ended &&
		viewerSeat !== undefined && expectedSeat === viewerSeat
	);

	// Reward picks are a local draft, independent of Focus actions and scoped to this exact prompt/history.
	const tokenPickerIdentity = $derived(tradeTokenPickerKey(
		gameState,
		viewerSeat,
		`${store.replayActive}:${store.replayIndex}:${store.recapActive}:${store.recapIndex}`
	));
	let tokenSelection = $state<{ key: string; targets: FocusType[] }>({ key: "", targets: [] });
	const tokenPicker = $derived(store.replayActive || store.recapActive ? null : getTradeTokenPicker(
		gameState,
		viewerSeat,
		tokenSelection.key === tokenPickerIdentity ? tokenSelection.targets : [],
		!canResolvePrompt
	));
	$effect(() => {
		if (tokenSelection.key !== tokenPickerIdentity) {
			tokenSelection = { key: tokenPickerIdentity, targets: [] };
		}
	});

	function handlePickTradeToken(focus: FocusType): void {
		if (!tokenPicker?.enabled) {
			return;
		}
		tokenSelection = { key: tokenPickerIdentity, targets: pickTradeTokenTarget(tokenPicker, focus) };
		hoveredFocus = null;
	}

	function handleUndoTradeToken(reset = false): void {
		if (tokenPicker?.enabled) {
			tokenSelection = { key: tokenPickerIdentity, targets: reset ? [] : tokenPicker.targets.slice(0, -1) };
		}
	}

	function handleConfirmTradeTokens(): void {
		const move = tradeTokenRewardMove(tokenPicker);
		if (move) {
			submitPrompt(move);
		}
	}

	// Only a genuinely new/changed choice comes forward automatically. Viewer-only
	// changes (theme, map view, drawer state) must not restore a minimized prompt.
	let lastPromptIdentity = "";
	$effect(() => {
		const identity = JSON.stringify([gameState?.pending ?? null, gameState?.ended ?? false]);
		if (identity !== lastPromptIdentity) {
			lastPromptIdentity = identity;
			promptMinimized = false;
			if (gameState?.pending || gameState?.ended) {
				foregroundPanel = "prompt";
			}
		}
	});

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
		if (
			!gameState ||
			store.replayActive ||
			store.recapActive ||
			store.movePending ||
			store.tutorialBlocked ||
			gameState.ended
		) {
			return false;
		}
		if (gameState.pending !== null) {
			return false;
		}
		return viewerSeat !== undefined && expectedSeat === viewerSeat;
	});

	// Reserve the right corner for the dial only when no larger panel needs it.
	// The root marker lets TopBar retain its compact fallback in those contexts.
	const showMapEventDial = $derived(
		activeDrawer === null &&
			!barbarianOverlay &&
			!(canPlayFocusCard && draft.selectedFocus !== null) &&
			(store.replayActive || store.recapActive || promptMinimized || (gameState?.pending === null && !gameState?.ended))
	);

	// Focus the camera smoothly on changed hexes while stepping through the recap.
	$effect(() => {
		const coord = store.activeRecapFrame?.focusCoord ?? null;
		if (coord) {
			focusSeq += 1;
			focusCoord = { coord, seq: focusSeq };
		}
	});

	// Close chat drawer automatically if entering analysis mode.
	$effect(() => {
		if (store.isAnalysis && openedDrawers.includes("chat")) {
			closeDrawer("chat");
		}
	});

	// Reset draft, hover preview & explore preview whenever turn / log / pending changes
	let lastTurnSig = "";
	$effect(() => {
		if (!gameState) {
			return;
		}
		const sig = `${gameState.log.length}:${gameState.activePlayer}:${gameState.pending?.kind ?? "none"}:${viewerSeat ?? "spec"}`;
		if (sig !== lastTurnSig) {
			lastTurnSig = sig;
			draft.reset();
			pinnedHexKey = null;
			hoveredFocus = null;
			exploreIndex = 0;
			exploreSide = "A";
		}
	});

	// Live Hover Impact Preview when it's your turn and no Focus Card is locked in yet
	const activeHoveredFocus = $derived(canPlayFocusCard && draft.selectedFocus === null ? hoveredFocus : null);
	const focusHoverPreview = $derived.by(() => {
		if (!gameState || !viewedPlayer || !activeHoveredFocus) {
			return null;
		}
		return previewFocusCardHover(gameState, viewedPlayer.seat, activeHoveredFocus);
	});

	const barbarianForecast = $derived.by(() => {
		if (!gameState) {
			return null;
		}
		return computeBarbarianForecast(gameState);
	});

	const hasMyBarbarianThreat = $derived.by(() => {
		if (!barbarianForecast || viewerSeat === undefined) {
			return false;
		}
		return barbarianForecast.threats.some(
			(t) => t.ownerSeat === viewerSeat && t.impact !== "empty" && t.impact !== "protected"
		);
	});

	// Compute live map highlights (recap diff OR main turn draft OR live Focus Card hover preview OR Barbarian Forecast overlay OR district prompt)
	const highlights = $derived.by((): Map<HexKey, HexHighlight> => {
		if (!gameState || !viewedPlayer) {
			return new Map();
		}
		if (store.activeRecapFrame) {
			return store.activeRecapFrame.highlights;
		}
		if (canPlayFocusCard && draft.selectedFocus) {
			return draft.computeHighlights(gameState, viewedPlayer.seat);
		}
		if (focusHoverPreview && focusHoverPreview.highlights.size > 0) {
			return focusHoverPreview.highlights;
		}
		if (barbarianOverlay && barbarianForecast) {
			return buildBarbarianOverlayHighlights(barbarianForecast, viewerSeat);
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
		const chosen = getSelectedExplorationPlacement(getLegalExplorePlacements(gameState), exploreIndex, exploreSide);
		if (!chosen) {
			return [];
		}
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
				...(spec.naturalWonderResource ? { naturalWonderResource: spec.naturalWonderResource } : {}),
			};
		});
	});

	function handleSelectFocus(focus: FocusType): void {
		if (!gameState || !viewedPlayer || !canPlayFocusCard) {
			return;
		}
		pinnedHexKey = null;
		hoveredFocus = null;
		barbarianOverlay = false;
		soundEngine.play("select");
		draft.selectFocus(gameState, viewedPlayer.seat, focus);
	}

	function handleToggleBarbarianOverlay(): void {
		soundEngine.play("click");
		barbarianOverlay = !barbarianOverlay;
		if (barbarianOverlay) {
			draft.reset();
			pinnedHexKey = null;
		}
	}

	function handleFocusHexCoord(coord: { q: number; r: number }): void {
		focusSeq += 1;
		focusCoord = { coord, seq: focusSeq };
	}

	function handleOpenChat(): void {
		if (store.chatController && store.chatEnabled) {
			toggleDrawer("chat");
		} else {
			soundEngine.play("click");
			store.openPlatformChat();
		}
	}

	function handleToggleRecap(): void {
		if (store.recapActive) {
			soundEngine.play("click");
			store.endRecap();
		} else {
			draft.reset();
			pinnedHexKey = null;
			barbarianOverlay = false;
			store.startRecap();
		}
	}

	function handleHexClick(space: MapSpace): void {
		if (!gameState || !viewedPlayer) {
			return;
		}

		// Minimized mandatory choices are inspection-only: a map click must not
		// silently resolve a district target while its controls are out of sight.
		if (gameState.pending && !canResolvePrompt) {
			pinnedHexKey = space.key;
			return;
		}

		// Handle map-click resolution for Theater Square / Encampment District Activation
		if (gameState.pending?.kind === "districtActivation" && canResolvePrompt) {
			const item = gameState.pending.queue[0];
			if (item && item.districtType === "theaterSquare") {
				const sp = gameState.map[item.districtKey];
				if (sp && hexNeighbors(sp.coord).some((c) => hexKey(c) === space.key)) {
					if (space.control?.owner === item.player && !space.control.reinforced) {
						submitMove({ type: "resolveDistrict", reinforceHex: { q: space.coord.q, r: space.coord.r } });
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
						submitMove({ type: "resolveDistrict", targetHex: { q: space.coord.q, r: space.coord.r } });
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
						submitMove({
							type: "resolveDistrict",
							moveArmyId: army.id,
							moveArmyTo: { q: space.coord.q, r: space.coord.r },
						});
						return;
					}
				}
			}
			return;
		}

		if (canPlayFocusCard && draft.selectedFocus) {
			const handled = draft.handleHexClick(gameState, viewedPlayer.seat, space);
			if (handled) {
				soundEngine.play("select");
				pinnedHexKey = null;
			} else if (explainHexBlocker(gameState, viewedPlayer.seat, draft, space.coord)) {
				soundEngine.play("error");
				pinnedHexKey = space.key;
			}
			return;
		}

		// When no Focus Card or map-target prompt is active, clicking any hex pins it for rich details & actions
		soundEngine.play("click");
		pinnedHexKey = space.key;
	}

	function handleBackgroundClick(): void {
		if (pinnedHexKey !== null) {
			pinnedHexKey = null;
		}
	}

	function handleWindowKeydown(e: KeyboardEvent): void {
		if (e.key === "Escape") {
			if (store.recapActive) {
				store.endRecap();
			} else if (barbarianOverlay) {
				barbarianOverlay = false;
			} else if (pinnedHexKey !== null) {
				pinnedHexKey = null;
			}
		}
	}

	function handleContextualAction(action: HexContextualAction): void {
		if (!gameState || !viewedPlayer || !canPlayFocusCard) {
			return;
		}
		pinnedHexKey = null;
		hoveredFocus = null;
		draft.activateFromHexAction(gameState, viewedPlayer.seat, action);
	}

	function handleSelectMatchingWonder(category: WonderCategory, affordable: boolean): void {
		if (affordable && canPlayFocusCard && gameState && viewedPlayer) {
			pinnedHexKey = null;
			activeDrawer = null;
			hoveredFocus = null;
			draft.activateBuildWonder(gameState, viewedPlayer.seat, category);
			return;
		}
		openDrawer("wonders");
	}

	function handleActivateScience(): void {
		if (!gameState || !viewedPlayer || !canPlayFocusCard) {
			return;
		}
		pinnedHexKey = null;
		activeDrawer = null;
		hoveredFocus = null;
		draft.activateScience(gameState, viewedPlayer.seat);
	}

	function handleDrawerBuildWonder(category: WonderCategory): void {
		if (!gameState || !viewedPlayer || !canPlayFocusCard) {
			return;
		}
		pinnedHexKey = null;
		activeDrawer = null;
		hoveredFocus = null;
		draft.activateBuildWonder(gameState, viewedPlayer.seat, category);
	}

	const activeInspectSpace = $derived.by((): MapSpace | null => {
		if (!gameState) {
			return null;
		}
		const k = pinnedHexKey ?? hoveredHexKey;
		if (!k) {
			return null;
		}
		return gameState.map[k] ?? null;
	});

	const isHexPinned = $derived(pinnedHexKey !== null && activeInspectSpace?.key === pinnedHexKey);

	const pinnedContextualActions = $derived.by((): HexContextualAction[] => {
		if (
			!isHexPinned ||
			!activeInspectSpace ||
			!gameState ||
			!viewedPlayer ||
			!canPlayFocusCard ||
			draft.selectedFocus !== null
		) {
			return [];
		}
		return computeHexContextualActions(gameState, viewedPlayer.seat, activeInspectSpace);
	});

	const inspectBlockerReason = $derived.by((): string | null => {
		if (!activeInspectSpace || !gameState || !viewedPlayer || !canPlayFocusCard || !draft.selectedFocus) {
			return null;
		}
		return explainHexBlocker(gameState, viewedPlayer.seat, draft, activeInspectSpace.coord);
	});

	function handleHexHover(space: MapSpace | null): void {
		const k = space ? space.key : null;
		if (k !== null && k !== hoveredHexKey && highlights.has(k) && !highlights.get(k)?.kind.startsWith("preview")) {
			soundEngine.play("hover");
		}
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

	function openDrawer(drawer: Exclude<DrawerKind, null>): void {
		if (!openedDrawers.includes(drawer)) {
			openedDrawers = [...openedDrawers, drawer];
		}
		activeDrawer = drawer;
		foregroundPanel = "drawer";
	}

	function closeDrawer(drawer: Exclude<DrawerKind, null>): void {
		openedDrawers = openedDrawers.filter((item) => item !== drawer);
		if (activeDrawer === drawer) {
			activeDrawer = null;
		}
	}

	function toggleDrawer(drawer: Exclude<DrawerKind, null>): void {
		soundEngine.play("click");
		// A toolbar click raises a covered/minimized panel instead of closing it.
		const coveredByPrompt = promptLabel !== null && !promptMinimized && foregroundPanel === "prompt";
		if (activeDrawer === drawer && !coveredByPrompt) {
			closeDrawer(drawer);
		} else {
			openDrawer(drawer);
		}
	}

	async function minimizeDrawer(drawer: Exclude<DrawerKind, null>): Promise<void> {
		if (activeDrawer === drawer) {
			activeDrawer = null;
		}
		await tick();
		document.querySelector<HTMLButtonElement>(`[data-restore-drawer="${drawer}"]`)?.focus();
	}

	async function restoreDrawer(drawer: Exclude<DrawerKind, null>): Promise<void> {
		openDrawer(drawer);
		await tick();
		document.querySelector<HTMLButtonElement>(`[data-drawer="${drawer}"] [data-drawer-minimize]`)?.focus();
	}

	async function toggleMapTechDial(): Promise<void> {
		techPopoverOpen = !techPopoverOpen;
		if (techPopoverOpen) {
			await tick();
			document.querySelector<HTMLButtonElement>('[data-tech-popover] button[aria-label="Close Tech Dial"]')?.focus();
		}
	}

	async function minimizePrompt(): Promise<void> {
		promptMinimized = true;
		await tick();
		document.querySelector<HTMLButtonElement>("[data-restore-prompt]")?.focus();
	}

	async function restorePrompt(): Promise<void> {
		promptMinimized = false;
		foregroundPanel = "prompt";
		await tick();
		document.querySelector<HTMLButtonElement>("[data-prompt-minimize]")?.focus();
	}

	function submitPrompt(move: Move): void {
		if (canResolvePrompt) {
			submitMove(move);
		}
	}

	function submitMove(move: Move): void {
		store.submitMove(move);
	}
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<div
	class="cnd-root"
	data-theme={store.darkTheme ? "dark" : "light"}
	data-color-blind={store.colorBlind ? "true" : undefined}
	data-map-event-dial={showMapEventDial ? "available" : undefined}
>
	{#if gameState && viewedPlayer}
		<TopBar
			state={gameState}
			{viewedPlayer}
			{viewerSeat}
			preferences={store.preferences}
			{activeDrawer}
			darkTheme={store.darkTheme}
			showThemeToggle={!store.platformHosted}
			soundEnabled={store.soundEnabled}
			onToggleSound={() => store.toggleSound()}
			recapAvailable={store.recapRange !== null}
			recapActive={store.recapActive}
			recapUnreadCount={store.recapUnreadCount}
			onToggleRecap={handleToggleRecap}
			showChat={store.showChatButton}
			chatUnread={store.chatUnread}
			onOpenChat={handleOpenChat}
			{hostUndoVisible}
			hostUndoLocked={store.platformUndoLocked}
			{hostUndoSeconds}
			onHostUndo={() => store.requestHostUndo()}
			sameTurnUndoVisible={canUndoSameTurnStep}
			onSameTurnUndo={() => submitMove({ type: "undo" })}
			mapView={store.mapView}
			replayActive={store.replayActive}
			canAct={canPlayFocusCard}
			bind:techPopoverOpen
			sciencePreview={focusHoverPreview?.science ?? null}
			industryPreview={focusHoverPreview?.industry ?? null}
			onToggleDrawer={toggleDrawer}
			onToggleTheme={() => store.toggleTheme()}
			onSetMapView={(mode) => {
				soundEngine.play("click");
				store.setMapView(mode);
			}}
			onActivateScience={handleActivateScience}
		/>

		<main
			class="cnd-main"
			data-tutorial="map"
			class:has-drawer={activeDrawer !== null}
			style={`--cnd-panel-shelf-height: ${hasMinimizedPanels ? panelShelfHeight + 10 : 0}px;`}
		>
			{#if store.mapView === "3d"}
				<HexMap3D
					state={gameState}
					{feedback}
					preferences={store.preferences}
					{highlights}
					{previewPath}
					piecePreviews={canPlayFocusCard && viewedPlayer ? draft.computePiecePreviews(gameState, viewedPlayer.seat) : []}
					{explorePreview}
					{selectedUnitId}
					inspectedKey={pinnedHexKey}
					hoveredPlayer={hoveredPlayerId}
					{focusCoord}
					showHighlightLabels={barbarianOverlay || store.recapActive}
					darkTheme={store.darkTheme}
					paused={
						!promptMinimized &&
						!store.replayActive &&
						!store.recapActive &&
						(gameState.ended ||
							(gameState.pending !== null &&
								gameState.pending.kind !== "exploreTile" &&
								gameState.pending.kind !== "districtActivation"))
					}
					onHexClick={handleHexClick}
					onHexHover={handleHexHover}
					onBackgroundClick={handleBackgroundClick}
					onWebGLFallback={() => store.setMapView("2d")}
				/>
			{:else}
				<HexMap
					state={gameState}
					{feedback}
					preferences={store.preferences}
					{highlights}
					{previewPath}
					piecePreviews={canPlayFocusCard && viewedPlayer ? draft.computePiecePreviews(gameState, viewedPlayer.seat) : []}
					{explorePreview}
					{selectedUnitId}
					inspectedKey={pinnedHexKey}
					hoveredPlayer={hoveredPlayerId}
					{focusCoord}
					onHexClick={handleHexClick}
					onHexHover={handleHexHover}
					onBackgroundClick={handleBackgroundClick}
				/>
			{/if}


			<!-- Shared Top-Right Map HUD Pills (Barbarian Forecast overlay toggle + Unexplored counter — identical in 2D & 3D) -->
			<div class="cnd-map-top-pills">
				<button
					type="button"
					class="cnd-barb-toggle-pill"
					class:active={barbarianOverlay}
					class:has-risk={hasMyBarbarianThreat && !barbarianOverlay}
					data-barbarian-overlay-toggle
					aria-pressed={barbarianOverlay}
					title={barbarianForecast?.nextSpawn
						? `Barbarian Forecast: next spawn at ${barbarianForecast.nextSpawn.letter} (${barbarianForecast.roundsUntilSpawn === 1 ? "this round" : `in ${barbarianForecast.roundsUntilSpawn} rounds`}). Click to toggle spawn & raid threat overlay.`
						: "Toggle Barbarian spawn & movement threat overlay."}
					onclick={handleToggleBarbarianOverlay}
				>
					<Swords size={13} />
					<span class="cnd-barb-pill-lbl">
						Barbarians
						{#if barbarianForecast?.nextSpawn}
							<strong class="cnd-num">{barbarianForecast.nextSpawn.letter}</strong>
						{/if}
					</span>
					{#if hasMyBarbarianThreat && !barbarianOverlay}
						<span class="cnd-risk-dot" aria-label="Friendly hexes threatened by Barbarians"></span>
					{/if}
				</button>

				<div
					class="cnd-unexplored-pill"
					title={`${gameState.unexploredTileStack.length} face-down Map Tiles remaining. Move a Caravan or Army onto an outer map edge to explore a new tile.`}
				>
					<Compass size={13} />
					<span class="cnd-num">{gameState.unexploredTileStack.length}</span>
					<span class="cnd-unexp-lbl">Unexplored</span>
				</div>
			</div>

			{#if barbarianOverlay && barbarianForecast && !store.recapActive && !store.replayActive}
				<BarbarianGuide
					state={gameState}
					forecast={barbarianForecast}
					{viewerSeat}
					onFocusCoord={handleFocusHexCoord}
					onClose={() => (barbarianOverlay = false)}
				/>
			{/if}

			<!-- 1-Click Floating Player Roster & Player Detail Card (top-left) -->
			<PlayerRoster
				state={gameState}
				{viewerSeat}
				preferences={store.preferences}
				avatars={store.avatars}
				profiles={store.playerProfiles}
				showPlayerAccounts={!store.isTutorial}
				{hoveredPlayerId}
				{selectedPlayerId}
				onHoverPlayer={(seat) => (hoveredPlayerId = seat)}
				onSelectPlayer={(seat) => (selectedPlayerId = seat)}
				onFocusPlayer={handleFocusPlayer}
			/>

			<LiveFeedback {feedback} players={gameState.players} preferences={store.preferences} />

			{#if showMapEventDial}
				<MapEventDial section={gameState.eventDial} onOpen={() => restoreDrawer("eventDial")} />
				<MapTechDial
					player={viewedPlayer}
					preview={focusHoverPreview?.science ?? null}
					open={techPopoverOpen}
					onOpen={toggleMapTechDial}
				/>
			{/if}

			<!-- Shared Floating Hex Inspector: Hover Preview & Click-to-Pin Detail Card (bottom-left — 3D & 2D) -->
			{#if activeInspectSpace}
				<HexInspector
					state={gameState}
					space={activeInspectSpace}
					preferences={store.preferences}
					pinned={isHexPinned}
					{viewerSeat}
					canAct={canPlayFocusCard && draft.selectedFocus === null}
					contextualActions={pinnedContextualActions}
					blockerReason={inspectBlockerReason}
					onClose={() => (pinnedHexKey = null)}
					onContextualAction={handleContextualAction}
					onSelectMatchingWonder={handleSelectMatchingWonder}
				/>
			{/if}

			<!-- Floating Turn Prompt / Live Hover Cue (anchored above Focus Row — zero map shift!) -->
			{#if canPlayFocusCard && !draft.selectedFocus}
				<div
					class="cnd-turn-cue cnd-atlas-frame"
					class:previewing={focusHoverPreview !== null}
					data-turn-cue
					style={focusHoverPreview ? `--cue-accent: ${FOCUS_META[focusHoverPreview.focusType].colorVar};` : ""}
					role="status"
					aria-live="polite"
				>
					<Sparkles size={15} class="cnd-cue-ico" />
					{#if focusHoverPreview}
						<span class="cnd-cue-text">
							<strong class="cnd-serif">{FOCUS_META[focusHoverPreview.focusType].label}:</strong>
							{focusHoverPreview.detailText}
						</span>
					{:else}
						<span class="cnd-cue-text">
							<strong class="cnd-serif">Choose a Focus Card</strong>
							<span class="cnd-cue-sub">Hover to preview · Click to play</span>
						</span>
					{/if}
				</div>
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

			{#if store.recapActive}
				<RecapBar
					state={gameState}
					preferences={store.preferences}
					frames={store.recapFrames}
					index={store.recapIndex}
					playing={store.recapPlaying}
					liveAuto={store.recapLiveAuto}
					onStep={(delta) => store.stepRecap(delta)}
					onTogglePlay={() => store.toggleRecapPlay()}
					onClose={() => store.endRecap()}
				/>
			{/if}

			{#each openedDrawers as drawer (drawer)}
				{#if drawer === "chat" && store.chatController && !store.isAnalysis}
					<ChatDrawer
						chat={store.chatController}
						minimized={activeDrawer !== "chat"}
						layer={foregroundPanel === "drawer" ? 65 : 45}
						onActivate={() => (foregroundPanel = "drawer")}
						onMinimize={() => minimizeDrawer("chat")}
						onClose={() => closeDrawer("chat")}
						onOpenPlayer={(seat) => store.playerProfiles?.openPlayer(seat)}
					/>
				{:else if drawer !== "chat"}
					<Drawers
						state={gameState}
						{viewedPlayer}
						preferences={store.preferences}
						avatars={store.avatars}
						profiles={store.playerProfiles}
						showPlayerAccounts={!store.isTutorial}
						activeDrawer={drawer}
						minimized={activeDrawer !== drawer}
						layer={foregroundPanel === "drawer" ? 65 : 45}
						canAct={canPlayFocusCard}
						onActivate={() => (foregroundPanel = "drawer")}
						onMinimize={() => minimizeDrawer(drawer)}
						onClose={() => closeDrawer(drawer)}
						onBuildWonder={handleDrawerBuildWonder}
						onShowBarbarianOverlay={() => {
							closeDrawer(drawer);
							barbarianOverlay = true;
							draft.reset();
							pinnedHexKey = null;
						}}
						onReplayFromLogIndex={
							!store.isTutorial && !store.replayActive
								? (idx) => {
										closeDrawer(drawer);
										barbarianOverlay = false;
										draft.reset();
										store.startRecapFrom(idx);
									}
								: undefined
						}
						onFocusCoord={(coord) => {
							focusSeq += 1;
							focusCoord = { coord, seq: focusSeq };
						}}
					/>
				{/if}
			{/each}

			<!-- Prompts & Modals (suppressed during replay/recap so historical modals never block the board) -->
			{#if !store.replayActive && !store.recapActive}
				<PromptModal
					state={gameState}
					{viewerSeat}
					preferences={store.preferences}
					minimized={promptMinimized}
					canUndoStep={canUndoSameTurnStep}
					onUndoStep={() => submitMove({ type: "undo" })}
					onMinimize={minimizePrompt}
					onActivate={() => (foregroundPanel = "prompt")}
					{exploreIndex}
					{exploreSide}
					onExploreChange={(nextIdx, nextSide) => {
						exploreIndex = nextIdx;
						exploreSide = nextSide;
					}}
					onSubmit={submitPrompt}
					{tokenPicker}
					onConfirmTradeTokens={handleConfirmTradeTokens}
					onUndoTradeToken={() => handleUndoTradeToken()}
					onResetTradeTokens={() => handleUndoTradeToken(true)}
				/>
			{/if}

			{#if hasMinimizedPanels}
				<nav class="cnd-minimized-panels" aria-label="Minimized windows" bind:clientHeight={panelShelfHeight}>
					{#if promptMinimized && promptLabel}
						<button
							type="button"
							class="cnd-btn cnd-minimized-chip cnd-pending-chip"
							data-restore-prompt
							aria-label={`Restore ${promptLabel}`}
							title={gameState.pending ? "Choice still pending. Restore to continue; normal actions remain locked." : "Restore final standings"}
							onclick={restorePrompt}
						>
							<Maximize2 size={14} />
							<span>{gameState.pending ? "Pending choice" : "Minimized"} · {promptLabel}</span>
						</button>
					{/if}
					{#each minimizedDrawers as drawer (drawer)}
						<button
							type="button"
							class="cnd-btn cnd-minimized-chip"
							data-restore-drawer={drawer}
							aria-label={`Restore ${drawerLabels[drawer]}`}
							title={`Restore ${drawerLabels[drawer]} (minimized)`}
							onclick={() => restoreDrawer(drawer)}
						>
							<Maximize2 size={14} /> {drawerLabels[drawer]}
						</button>
					{/each}
				</nav>
			{/if}
		</main>

		<!-- Error Toast -->
		{#if store.lastError}
			<div class="cnd-toast" role="alert">
				<AlertTriangle size={16} />
				<span>{store.lastError}</span>
				<button type="button" class="cnd-btn cnd-btn-sm cnd-btn-icon" aria-label="Dismiss" onclick={() => store.clearError()}>
					<X size={14} />
				</button>
			</div>
		{/if}

		<!-- Bottom-docked 6-Slot Extended Focus Row -->
		<FocusRow
			state={gameState}
			player={viewedPlayer}
			canAct={canPlayFocusCard}
			selectedFocus={draft.selectedFocus}
			spendTokens={draft.spendTokens}
			hoveredFocus={activeHoveredFocus}
			hoverPreview={focusHoverPreview}
			onSelectFocus={handleSelectFocus}
			{tokenPicker}
			onPickTradeToken={handlePickTradeToken}
			animateChanges={!store.replayActive && (!store.recapActive || store.recapLiveAuto) && !store.isAnalysis}
			onHoverFocus={(focus) => {
				if (focus !== null && focus !== hoveredFocus && canPlayFocusCard && draft.selectedFocus === null) {
					soundEngine.play("hover");
				}
				hoveredFocus = focus;
			}}
		/>
	{:else}
		<div class="cnd-loading">
			<Compass size={38} class="cnd-spin-slow" />
			<h2 class="cnd-serif">A New Dawn / Terra Incognita</h2>
			<p>Loading game…</p>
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


	/* The shelf stays above every panel, but only its compact buttons intercept
	   pointer events so the uncovered board remains pannable. */
	.cnd-minimized-panels {
		position: absolute;
		bottom: 10px;
		right: 10px;
		left: 10px;
		display: flex;
		justify-content: flex-end;
		align-items: flex-end;
		flex-wrap: wrap;
		gap: 6px;
		pointer-events: none;
		z-index: 70;
	}

	.cnd-minimized-chip {
		pointer-events: auto;
		min-height: 36px;
		max-width: 100%;
		background: var(--cnd-bg-panel-solid);
		box-shadow: var(--cnd-shadow-md);
		font-size: 12px;
		white-space: normal;
		text-align: left;
	}

	.cnd-pending-chip {
		border-color: var(--cnd-gold);
		color: var(--cnd-gold-bright);
	}

	/* Floating onboarding & live-hover cue banner — ZERO map layout shift */
	.cnd-turn-cue {
		position: absolute;
		left: 50%;
		bottom: 12px;
		transform: translateX(-50%);
		display: inline-flex;
		align-items: center;
		gap: 10px;
		padding: 10px 18px;
		border-radius: 5px;
		border: 1px solid var(--cnd-border);
		background: var(--cnd-bg-panel);
		color: var(--cnd-text);
		font-size: 13.5px;
		line-height: 1.25;
		max-width: calc(100% - 28px);
		backdrop-filter: blur(10px);
		pointer-events: none;
		z-index: 24;
		transition:
			border-color 150ms ease,
			box-shadow 150ms ease;
	}

	.cnd-turn-cue.previewing {
		border-color: color-mix(in srgb, var(--cue-accent, var(--cnd-gold)) 82%, var(--cnd-gold-bright));
		box-shadow:
			inset 0 0 0 1px color-mix(in srgb, var(--cue-accent, var(--cnd-gold)) 26%, var(--cnd-card-inset)),
			0 6px 20px rgba(8, 5, 2, 0.45);
	}

	.cnd-turn-cue :global(.cnd-cue-ico) {
		color: var(--cnd-gold-bright);
		flex-shrink: 0;
	}

	.cnd-cue-text {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.cnd-cue-text strong {
		color: var(--cnd-text);
		font-size: 14px;
		font-weight: 400;
	}

	.cnd-cue-sub {
		color: var(--cnd-text-muted);
		margin-left: 8px;
		font-size: 11px;
	}

	@media (min-width: 820px) {
		.cnd-main.has-drawer .cnd-turn-cue {
			left: calc((100% - 410px) / 2);
			max-width: calc(100% - 436px);
		}
	}

	@media (max-width: 760px) {
		.cnd-turn-cue {
			bottom: 8px;
			padding: 6px 12px;
			font-size: 12.5px;
		}
		.cnd-cue-sub {
			display: none;
		}
	}

	.cnd-toast {
		position: absolute;
		top: 60px;
		left: 50%;
		transform: translateX(-50%);
		display: inline-flex;
		align-items: center;
		gap: 8px;
		padding: 8px 14px;
		border-radius: 9px;
		background: rgba(54, 20, 18, 0.96);
		border: 1px solid var(--cnd-danger);
		color: #f6ddd8;
		font-size: 13.5px;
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
		font-size: 22px;
	}

	.cnd-loading p {
		margin: 0;
		font-size: 14.5px;
		color: var(--cnd-text-muted);
	}
</style>
