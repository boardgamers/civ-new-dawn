<script lang="ts">
	import type { ViewerPreferences } from "@boardgamers/protocol/contracts";
	import {
		EVENT_DIAL_SECTIONS,
		getEffectiveSlotValue,
		getExpectedActor,
		getPlayerVictoryCardCount,
		LEADER_BY_ID,
		TECH_BREAKPOINTS,
		type GameState,
		type PlayerState,
	} from "civ-new-dawn-engine";
	import {
		ArrowRight,
		BookOpen,
		Box,
		Compass,
		Handshake,
		History,
		Map as MapIcon,
		MessageSquare,
		Moon,
		Plus,
		RotateCcw,
		Sparkles,
		Sun,
		Swords,
		Users,
		Volume2,
		VolumeX,
		X,
	} from "lucide-svelte";
	import {
		previewFocusCardHover,
		type IndustryHoverPreview,
		type ScienceHoverPreview,
	} from "../lib/action-draft.svelte.js";
	import { EVENT_ICON_META, getPlayerColor, isColorBlindMode, TIER_ROMAN } from "../lib/ui-helpers.js";
	import CivEmblem from "./CivEmblem.svelte";
	import GameIcon from "./GameIcon.svelte";
	import PlayerSymbolBadge from "./PlayerSymbolBadge.svelte";
	import ResourceStock from "./ResourceStock.svelte";

	export type DrawerKind = "eventDial" | "victory" | "wonders" | "players" | "journal" | "chat" | null;

	interface Props {
		state: GameState;
		viewedPlayer: PlayerState;
		viewerSeat: number | undefined;
		preferences: ViewerPreferences | null;
		activeDrawer: DrawerKind;
		darkTheme: boolean;
		showThemeToggle?: boolean;
		soundEnabled?: boolean;
		onToggleSound?: () => void;
		recapAvailable?: boolean;
		recapActive?: boolean;
		recapUnreadCount?: number;
		onToggleRecap?: () => void;
		showChat?: boolean;
		chatUnread?: number;
		onOpenChat?: () => void;
		hostUndoVisible: boolean;
		hostUndoLocked: boolean;
		hostUndoSeconds: number | null;
		onHostUndo: () => void;
		sameTurnUndoVisible?: boolean;
		onSameTurnUndo?: () => void;
		mapView: "3d" | "2d";
		replayActive: boolean;
		canAct?: boolean;
		sciencePreview?: ScienceHoverPreview | null;
		industryPreview?: IndustryHoverPreview | null;
		onToggleDrawer: (drawer: Exclude<DrawerKind, null>) => void;
		onToggleTheme: () => void;
		onSetMapView: (mode: "3d" | "2d") => void;
		onActivateScience?: () => void;
	}

	let {
		state: gameState,
		viewedPlayer,
		viewerSeat,
		preferences,
		activeDrawer,
		darkTheme,
		showThemeToggle = true,
		soundEnabled = true,
		onToggleSound,
		recapAvailable = false,
		recapActive = false,
		recapUnreadCount = 0,
		onToggleRecap,
		showChat = false,
		chatUnread = 0,
		onOpenChat,
		hostUndoVisible,
		hostUndoLocked,
		hostUndoSeconds,
		onHostUndo,
		sameTurnUndoVisible = false,
		onSameTurnUndo,
		mapView,
		replayActive,
		canAct = false,
		sciencePreview = null,
		industryPreview = null,
		onToggleDrawer,
		onToggleTheme,
		onSetMapView,
		onActivateScience,
	}: Props = $props();

	let techPopoverOpen = $state(false);
	let resourcesOpen = $state(false);
	let diplomacyOpen = $state(false);

	const expectedSeat = $derived(getExpectedActor(gameState));
	const expectedPlayer = $derived(expectedSeat !== undefined ? gameState.players[expectedSeat] : undefined);
	const isMyTurn = $derived(!replayActive && !gameState.ended && viewerSeat !== undefined && expectedSeat === viewerSeat);
	const myVictoryCount = $derived(getPlayerVictoryCardCount(gameState, viewedPlayer.seat));
	const dialSection = $derived(EVENT_DIAL_SECTIONS[gameState.eventDial] ?? EVENT_DIAL_SECTIONS[0]!);
	const activeLeader = $derived(expectedPlayer ? LEADER_BY_ID[expectedPlayer.leader] : null);
	const activeColor = $derived(expectedPlayer ? getPlayerColor(expectedPlayer, preferences) : "#c89b4b");
	const techPct = $derived(Math.min(100, Math.round((viewedPlayer.techDial / 24) * 100)));
	const projectedTechPct = $derived(
		sciencePreview ? Math.min(100, Math.round((sciencePreview.toDial / 24) * 100)) : techPct
	);
	const hasAffordableWonders = $derived(
		industryPreview !== null && industryPreview.affordableWonders.length > 0
	);

	const liveScienceProjection = $derived.by(() => {
		const preview = previewFocusCardHover(gameState, viewedPlayer.seat, "science");
		return preview.science ?? null;
	});
	const scienceSlotValue = $derived(getEffectiveSlotValue(gameState, viewedPlayer.seat, "science"));
	const popoverProjectedPct = $derived(
		liveScienceProjection ? Math.min(100, Math.round((liveScienceProjection.toDial / 24) * 100)) : techPct
	);

	// Close header details when the viewed civilization/turn changes or a prompt opens.
	let lastTechSig = "";
	$effect(() => {
		const sig = `${viewedPlayer.seat}:${gameState.log.length}:${gameState.activePlayer}:${gameState.pending?.kind ?? "none"}`;
		if (sig !== lastTechSig) {
			lastTechSig = sig;
			techPopoverOpen = false;
			resourcesOpen = false;
			diplomacyOpen = false;
		}
	});

	function handleWindowKeydown(e: KeyboardEvent): void {
		if (e.key === "Escape") {
			if (techPopoverOpen) {
				techPopoverOpen = false;
			}
			if (diplomacyOpen) {
				diplomacyOpen = false;
			}
		}
	}

	function handleWindowPointerDown(e: PointerEvent): void {
		const target = e.target as Element | null;
		if (techPopoverOpen && !target?.closest("[data-tech-popover], [data-tech-pill]")) {
			techPopoverOpen = false;
		}
		if (diplomacyOpen && !target?.closest("[data-diplomacy-popover], [data-diplomacy-pill]")) {
			diplomacyOpen = false;
		}
	}

	function handleActivateScience(): void {
		techPopoverOpen = false;
		onActivateScience?.();
	}

	const pendingLabel = $derived.by(() => {
		const p = gameState.pending;
		if (!p) {
			return null;
		}
		switch (p.kind) {
			case "combat":
				return "Combat";
			case "exploreTile":
				return "Explore Tile";
			case "techUpgrade":
				return `Tech Upgrade ${TIER_ROMAN[p.unlockedTier]}`;
			case "districtActivation":
				return "District Event";
			case "governmentAdoption":
				return "Government";
			case "bonusSlotOne":
				return "Capitalism Bonus";
			case "leaderDraft":
				return "Leader Draft";
		}
	});
</script>

<svelte:window onkeydown={handleWindowKeydown} onpointerdown={handleWindowPointerDown} />

<header class="cnd-topbar">
	<!-- Left: Round + Turn Status -->
	<div class="cnd-tb-left">
		<div class="cnd-wordmark" aria-label="A New Dawn / Terra Incognita">
			<div>
				<span class="cnd-brand-title">A New Dawn</span>
				<span class="cnd-brand-sub">Terra Incognita</span>
			</div>
		</div>
		<span
			class="cnd-round-chip cnd-num"
			title={`Round ${gameState.round}: each player takes 1 turn per round, then Victory Cards are checked before advancing the Event Dial.`}
		>
			<span class="cnd-round-label">Round</span><strong>{String(gameState.round).padStart(2, "0")}</strong>
		</span>

		<div class="cnd-turn-badge" class:my-turn={isMyTurn}>
			{#if expectedPlayer}
				<CivEmblem leader={expectedPlayer.leader} color={activeColor} size={20} />
				{#if isColorBlindMode(preferences)}
					<PlayerSymbolBadge seat={expectedPlayer.seat} {preferences} color={activeColor} size={15} />
				{/if}
			{:else}
				<span class="cnd-turn-dot" style={`background:${activeColor};`}></span>
			{/if}
			{#if gameState.cancelled}
				<strong class="cnd-serif">Game Cancelled</strong>
			{:else if gameState.ended}
				<strong class="cnd-serif">Game Ended</strong>
			{:else if isMyTurn}
				<strong class="cnd-serif">Your Turn</strong>
				{#if pendingLabel}
					<span class="cnd-pending-tag" title={pendingLabel}>{pendingLabel}</span>
				{/if}
			{:else if expectedPlayer && activeLeader}
				<span class="cnd-wait-text">
					<strong>{expectedPlayer.name}</strong>
					<span class="cnd-hide-xs">({activeLeader.name})</span>
				</span>
				{#if pendingLabel}
					<span class="cnd-pending-tag" title={pendingLabel}>{pendingLabel}</span>
				{/if}
			{/if}
		</div>

		{#if replayActive}
			<span class="cnd-replay-tag">REPLAY</span>
		{/if}
	</div>

	<!-- Stock remains visible while the secondary controls can scroll on narrow screens. -->

	<div class="cnd-tb-tools">
		<ResourceStock
			state={gameState}
			player={viewedPlayer}
			open={resourcesOpen}
			onToggle={() => { resourcesOpen = !resourcesOpen; techPopoverOpen = false; diplomacyOpen = false; }}
			onClose={() => (resourcesOpen = false)}
		/>
		<div class="cnd-tb-right">
			{#if viewedPlayer.diplomacy.length > 0}
				<button
					type="button"
					class="cnd-pill cnd-dip-pill"
					class:active={diplomacyOpen}
					data-diplomacy-pill
					aria-expanded={diplomacyOpen}
					title={`Active Diplomacy Cards (${viewedPlayer.diplomacy.length}): ${viewedPlayer.diplomacy.map((d) => `${d.name}: ${d.description}`).join(" · ")}`}
					onclick={() => { diplomacyOpen = !diplomacyOpen; techPopoverOpen = false; resourcesOpen = false; }}
				>
					<Handshake size={14} />
					<span class="cnd-num">{viewedPlayer.diplomacy.length}</span>
					<span class="cnd-hide-lg">Diplomacy</span>
				</button>
			{/if}

			<!-- Tech Dial Pill (0..24 with milestone markers 3,6,10,14,19,24 + Live Science Hover Preview + Interactive Popover) -->
			<button
				type="button"
				class="cnd-tech-pill"
				class:previewing={sciencePreview !== null}
				class:active={techPopoverOpen}
				data-tech-pill
				data-tutorial="tech-dial"
				aria-expanded={techPopoverOpen}
				title={`Tech Dial ${viewedPlayer.techDial}/24 · Level ${TIER_ROMAN[viewedPlayer.techLevel]}. Click to inspect breakpoints${canAct ? " or advance Tech with Science" : ""}.`}
				onclick={() => { techPopoverOpen = !techPopoverOpen; resourcesOpen = false; diplomacyOpen = false; }}
			>
				<GameIcon kind="tech" size={15} />
				<span class="cnd-tech-lvl cnd-num">{TIER_ROMAN[viewedPlayer.techLevel]}</span>
				<div class="cnd-tech-track">
					{#if sciencePreview && projectedTechPct > techPct}
						<div class="cnd-tech-proj" style={`width:${projectedTechPct}%;`}></div>
					{/if}
					<div class="cnd-tech-fill" style={`width:${techPct}%;`}></div>
					{#each TECH_BREAKPOINTS as bp (bp.step)}
						<span
							class="cnd-tech-tick"
							class:passed={viewedPlayer.techDial >= bp.step}
							class:will-pass={sciencePreview !== null && viewedPlayer.techDial < bp.step && sciencePreview.toDial >= bp.step}
							style={`left:${(bp.step / 24) * 100}%;`}
						></span>
					{/each}
				</div>
				{#if sciencePreview}
					<span class="cnd-tech-preview cnd-num" data-tech-preview>
						Tech {sciencePreview.fromDial} → {sciencePreview.toDial}
						{#if sciencePreview.unlockTiers.length > 0}
							<span class="cnd-tech-unlock">
								<Sparkles size={10} />
								Tier {sciencePreview.unlockTiers.map((t) => TIER_ROMAN[t]).join(", ")}!
							</span>
						{/if}
					</span>
				{:else}
					<span class="cnd-tech-val cnd-num">{viewedPlayer.techDial}/24</span>
				{/if}
			</button>

			<!-- Event Dial Button -->
			<button
				type="button"
				class="cnd-pill"
				class:active={activeDrawer === "eventDial"}
				data-drawer-btn="eventDial"
				data-tutorial="event-dial"
				aria-label={`Event Dial, section ${gameState.eventDial + 1} of 6: ${dialSection.icons.map((i) => EVENT_ICON_META[i].label).join(" and ")}. Open event details.`}
				title={`Event Dial Section ${gameState.eventDial + 1}/6 (${dialSection.icons.map((i) => EVENT_ICON_META[i].label).join(" + ")}). Advances at the end of every round.`}
				onclick={() => onToggleDrawer("eventDial")}
			>
				<Compass size={14} />
				<span class="cnd-num">{gameState.eventDial + 1}/6</span>
				<span class="cnd-dial-icons">
					{#each dialSection.icons as icon, index (icon)}
						{@const meta = EVENT_ICON_META[icon]}
						{#if index > 0}
							<span class="cnd-dial-separator" aria-hidden="true">+</span>
						{/if}
						<span
							class="cnd-dial-event"
							data-event-icon={icon}
							role="img"
							aria-label={meta.label}
							title={`${meta.label}: ${meta.description}`}
						>
							{#if icon === "barbarianSpawn" || icon === "barbarianMove"}
								<Swords size={17} aria-hidden="true" />
								{#if icon === "barbarianSpawn"}
									<Plus size={10} aria-hidden="true" />
								{:else}
									<ArrowRight size={12} aria-hidden="true" />
								{/if}
							{:else if icon === "district"}
								<GameIcon kind="district" size={18} color="currentColor" />
							{:else if icon === "government"}
								<GameIcon kind="government" size={18} color="currentColor" />
							{:else}
								<GameIcon kind="wonder" size={18} color="currentColor" />
							{/if}
						</span>
					{/each}
				</span>
			</button>

			<!-- Victory Cards Button -->
			<button
				type="button"
				class="cnd-pill"
				class:active={activeDrawer === "victory"}
				data-drawer-btn="victory"
				data-tutorial="victory-cards"
				title="Victory Cards: claim 4 of 5 active Victory Cards to win (checked at end of round)."
				onclick={() => onToggleDrawer("victory")}
			>
				<GameIcon kind="victory" size={15} />
				<span class="cnd-num">{myVictoryCount}/4</span>
				<span class="cnd-hide-md">Victory</span>
			</button>

			<!-- World Wonders Button (lights up warmly on Industry hover when any Wonder is affordable!) -->
			<button
				type="button"
				class="cnd-pill"
				class:active={activeDrawer === "wonders"}
				class:preview-ready={hasAffordableWonders}
				data-drawer-btn="wonders"
				data-tutorial="wonders"
				data-wonders-preview={hasAffordableWonders ? String(industryPreview?.affordableWonders.length ?? 0) : undefined}
				title={hasAffordableWonders && industryPreview
					? `Affordable right now with Industry: ${industryPreview.affordableWonders.map((w) => w.name).join(", ")}`
					: "World Wonders Market: view the 4 face-up Wonders and stacked era decks."}
				onclick={() => onToggleDrawer("wonders")}
			>
				<GameIcon kind="wonder" size={15} />
				<span class="cnd-hide-sm">Wonders</span>
				{#if hasAffordableWonders && industryPreview}
					<span class="cnd-ready-tag cnd-num">{industryPreview.affordableWonders.length} ready!</span>
				{/if}
			</button>

			<!-- Players & Diplomacy Button -->
			<button
				type="button"
				class="cnd-pill"
				class:active={activeDrawer === "players"}
				data-drawer-btn="players"
				title="Civilizations: compare Tech, Cities, Districts, Forts, Control, Wonders & Diplomacy."
				onclick={() => onToggleDrawer("players")}
			>
				<Users size={14} />
				<span class="cnd-hide-sm">Players</span>
			</button>

			<!-- Action Journal Button -->
			<button
				type="button"
				class="cnd-pill"
				class:active={activeDrawer === "journal"}
				data-drawer-btn="journal"
				title="Action Journal: chronological log of moves and round events."
				onclick={() => onToggleDrawer("journal")}
			>
				<BookOpen size={14} />
				<span class="cnd-hide-md">Journal</span>
			</button>

			{#if recapAvailable && onToggleRecap}
				<button
					type="button"
					class="cnd-pill cnd-recap-pill"
					class:active={recapActive}
					class:has-unread={recapUnreadCount > 0 && !recapActive}
					data-recap-toggle
					title="Replay moves and Event Dial resolutions since your last turn."
					onclick={onToggleRecap}
				>
					<History size={14} />
					<span class="cnd-hide-md">Recap</span>
					{#if recapUnreadCount > 0 && !recapActive}
						<span class="cnd-unread-badge cnd-num" data-recap-unread aria-label={`${recapUnreadCount} new since last turn`}>
							{recapUnreadCount > 9 ? "9+" : recapUnreadCount}
						</span>
					{/if}
				</button>
			{/if}

			{#if showChat && onOpenChat}
				<button
					type="button"
					class="cnd-pill cnd-chat-pill"
					class:active={activeDrawer === "chat"}
					class:has-unread={chatUnread > 0 && activeDrawer !== "chat"}
					data-chat-btn
					aria-label={chatUnread > 0 ? `Chat (${chatUnread} unread)` : "Chat"}
					title={chatUnread > 0 ? `Table chat (${chatUnread} unread)` : "Table chat"}
					onclick={onOpenChat}
				>
					<MessageSquare size={14} />
					<span class="cnd-hide-md">Chat</span>
					{#if chatUnread > 0 && activeDrawer !== "chat"}
						<span class="cnd-unread-badge cnd-num" data-chat-unread aria-hidden="true">
							{chatUnread > 9 ? "9+" : chatUnread}
						</span>
					{/if}
				</button>
			{/if}

			{#if hostUndoVisible}
				<button
					type="button"
					class="cnd-pill cnd-host-undo"
					data-host-undo
					data-platform-undo
					aria-label="Undo last move"
					title="Undo last move"
					disabled={hostUndoLocked}
					onclick={onHostUndo}
				>
					<RotateCcw size={14} />
					<span>Undo</span>
					{#if hostUndoSeconds !== null}<span class="cnd-undo-countdown cnd-num" data-platform-undo-countdown aria-hidden="true">{hostUndoSeconds}s</span>{/if}
				</button>
			{:else if sameTurnUndoVisible && onSameTurnUndo}
				<button
					type="button"
					class="cnd-pill cnd-host-undo"
					data-same-turn-undo
					aria-label="Undo previous action"
					title="Undo your last non-final action"
					onclick={onSameTurnUndo}
				>
					<RotateCcw size={14} />
					<span>Undo</span>
				</button>
			{/if}

			<!-- 3D / 2D Map View Toggle -->
			<div class="cnd-view-toggle" data-map-view-toggle role="group" aria-label="Map view mode">
				<button
					type="button"
					class="cnd-view-btn"
					class:active={mapView === "3d"}
					data-map-view="3d"
					title="3D Tabletop Map View (drag to pan, right-drag / Shift+drag to orbit)"
					aria-pressed={mapView === "3d"}
					onclick={() => onSetMapView("3d")}
				>
					<Box size={13} />
					<span>3D</span>
				</button>
				<button
					type="button"
					class="cnd-view-btn"
					class:active={mapView === "2d"}
					data-map-view="2d"
					title="2D Strategy Map View (flat cartographic SVG)"
					aria-pressed={mapView === "2d"}
					onclick={() => onSetMapView("2d")}
				>
					<MapIcon size={13} />
					<span>2D</span>
				</button>
			</div>

			{#if onToggleSound}
				<button
					type="button"
					class="cnd-btn cnd-btn-icon cnd-sound-btn"
					class:muted={!soundEnabled}
					data-sound-toggle
					aria-pressed={soundEnabled}
					aria-label={soundEnabled ? "Mute sound effects" : "Enable sound effects"}
					title={soundEnabled ? "Sound effects on (click to mute)" : "Sound effects muted (click to enable)"}
					onclick={onToggleSound}
				>
					{#if soundEnabled}
						<Volume2 size={15} />
					{:else}
						<VolumeX size={15} />
					{/if}
				</button>
			{/if}

			<!-- The BGS host owns its theme; keep a manual control only in standalone playtests. -->
			{#if showThemeToggle}
				<button
					type="button"
					class="cnd-btn cnd-btn-icon cnd-theme-btn"
					data-theme-toggle
					title={darkTheme ? "Day expedition · light theme" : "Night expedition · dark theme"}
					aria-label="Toggle theme"
					onclick={onToggleTheme}
				>
					{#if darkTheme}
						<Sun size={15} />
					{:else}
						<Moon size={15} />
					{/if}
				</button>
			{/if}
		</div>
	</div>

	{#if diplomacyOpen && viewedPlayer.diplomacy.length > 0}
		<div class="cnd-tech-popover cnd-dip-popover cnd-atlas-frame" data-diplomacy-popover role="dialog" aria-label="Active Diplomacy Cards">
			<div class="cnd-tp-head">
				<Handshake size={15} class="cnd-dip-ico" />
				<strong class="cnd-serif">Ongoing Diplomacy</strong>
				<span class="cnd-tp-stat cnd-num">{viewedPlayer.diplomacy.length} active</span>
				<button
					type="button"
					class="cnd-tp-close"
					aria-label="Close Diplomacy"
					onclick={() => (diplomacyOpen = false)}
				>
					<X size={13} />
				</button>
			</div>
			<div class="cnd-dip-list">
				{#each viewedPlayer.diplomacy as dip (dip.id)}
					<div class="cnd-dip-item">
						<div class="cnd-dip-item-head">
							<strong>{dip.name}</strong>
							<span class="cnd-dip-kind">{dip.kind === "cityState" ? "City-State" : "Rival"}</span>
						</div>
						<p class="cnd-dip-desc">{dip.description}</p>
					</div>
				{/each}
			</div>
			<p class="cnd-dip-foot">
				No card limit. City-State cards transfer if another player trades there; Rival cards stay active unless broken.
			</p>
		</div>
	{/if}

	{#if techPopoverOpen}
		<div class="cnd-tech-popover cnd-atlas-frame" data-tech-popover role="dialog" aria-label="Tech Dial">
			<div class="cnd-tp-head">
				<GameIcon kind="tech" size={16} />
				<strong class="cnd-serif">Tech Dial</strong>
				<span class="cnd-tp-stat cnd-num">
					{viewedPlayer.techDial}/24 · Tier {TIER_ROMAN[viewedPlayer.techLevel]}
				</span>
				<button
					type="button"
					class="cnd-tp-close"
					aria-label="Close Tech Dial"
					onclick={() => (techPopoverOpen = false)}
				>
					<X size={13} />
				</button>
			</div>

			<div class="cnd-tp-track-wrap">
				<div class="cnd-tp-track">
					{#if canAct && liveScienceProjection && popoverProjectedPct > techPct}
						<div class="cnd-tp-proj" style={`width:${popoverProjectedPct}%;`}></div>
					{/if}
					<div class="cnd-tp-fill" style={`width:${techPct}%;`}></div>
					{#each TECH_BREAKPOINTS as bp (bp.step)}
						<span
							class="cnd-tp-tick"
							class:passed={viewedPlayer.techDial >= bp.step}
							class:will-pass={canAct &&
								liveScienceProjection !== null &&
								viewedPlayer.techDial < bp.step &&
								liveScienceProjection.toDial >= bp.step}
							style={`left:${(bp.step / 24) * 100}%;`}
						></span>
					{/each}
				</div>
				<div class="cnd-tp-labels">
					<span class="cnd-tp-zero cnd-num">0</span>
					{#each TECH_BREAKPOINTS as bp (bp.step)}
						<span
							class="cnd-tp-bp cnd-num"
							class:passed={viewedPlayer.techDial >= bp.step}
							style={`left:${(bp.step / 24) * 100}%;`}
							title={`Step ${bp.step}: unlocks a Tier ${TIER_ROMAN[bp.tier]} Focus Card upgrade`}
						>
							<strong>{bp.step}</strong>
							<span>{TIER_ROMAN[bp.tier]}</span>
						</span>
					{/each}
				</div>
			</div>

			<div class="cnd-tp-note">
				Milestones unlock Focus Card upgrades (II at 3 &amp; 6, III at 10 &amp; 14, IV at 19 &amp; 24). After 24, the dial loops back to 15.
			</div>

			{#if canAct && liveScienceProjection}
				<button
					type="button"
					class="cnd-btn cnd-btn-primary cnd-tp-action"
					data-tech-advance-btn
					onclick={handleActivateScience}
				>
					<GameIcon kind="tech" size={15} color="currentColor" />
					<span>Advance Tech (+{liveScienceProjection.steps}) · Science (Slot {scienceSlotValue})</span>
				</button>
			{/if}
		</div>
	{/if}
</header>

<style>
	.cnd-topbar {
		position: relative;
		flex-shrink: 0;
		width: 100%;
		height: 56px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		padding: 0 24px;
		background: var(--cnd-bg-panel);
		border-bottom: 1px solid var(--cnd-border);
		box-shadow: 0 4px 24px #00000012;
		backdrop-filter: blur(12px);
		z-index: 40;
		min-width: 0;
	}

	.cnd-wordmark {
		display: flex;
		flex-shrink: 0;
		white-space: nowrap;
		align-items: center;
		gap: 10px;
		padding-right: 22px;
		margin-right: 6px;
		border-right: 1px solid var(--cnd-border);
		color: var(--cnd-gold-bright);
	}
	.cnd-brand-title {
		display: block;
		font-family: var(--cnd-font-display);
		font-size: 21px;
		letter-spacing: 0.065em;
		line-height: 1.3;
		text-transform: uppercase;
		color: var(--cnd-text);
	}
	.cnd-brand-sub {
		display: block;
		font-size: 8px;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: var(--cnd-text-muted);
		margin-top: 3px;
	}

	.cnd-round-label {
		font-size: 9px;
		font-weight: 500;
		letter-spacing: 0.13em;
		text-transform: uppercase;
		color: var(--cnd-text-dim);
	}
	.cnd-tb-left {
		display: flex;
		align-items: center;
		gap: 14px;
		flex: 0 1 auto;
		min-width: 0;
		max-width: 50%;
	}

	.cnd-host-undo {
		color: var(--cnd-gold-bright);
		border-color: var(--cnd-gold);
		white-space: nowrap;
	}
	.cnd-host-undo:disabled { opacity: 0.55; cursor: default; }
	.cnd-undo-countdown { font-size: 10px; font-variant-numeric: tabular-nums; }

	.cnd-tb-tools {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 10px;
		flex: 1;
		min-width: 0;
	}

	.cnd-tb-right {
		display: flex;
		align-items: center;
		justify-content: flex-start;
		gap: 6px;
		flex: 0 1 auto;
		min-width: 0;
		overflow-x: auto;
		scrollbar-width: none;
	}

	.cnd-tb-right::-webkit-scrollbar {
		display: none;
	}

	.cnd-round-chip {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1px;
		color: var(--cnd-text);
		font-family: var(--cnd-font-sans);
		font-size: 23px;
		font-weight: 400;
		flex-shrink: 0;
	}
	.cnd-round-chip strong { font-weight: 400; line-height: 1.15; }

	.cnd-turn-badge {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		padding: 7px 10px;
		border-radius: 4px;
		border: 1px solid transparent;
		background: transparent;
		font-size: 12px;
		white-space: nowrap;
		min-width: 0;
		overflow: hidden;
	}

	.cnd-turn-badge.my-turn {
		background: var(--cnd-accent-sea-soft);
		color: var(--cnd-accent-sea-bright);
	}
	.cnd-turn-badge strong {
		font-family: var(--cnd-font-sans);
		font-weight: 500;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.cnd-turn-dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		border: 1px solid rgba(255, 245, 224, 0.55);
		flex-shrink: 0;
	}

	.cnd-wait-text {
		color: var(--cnd-text);
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.cnd-pending-tag {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		padding: 2px 7px;
		border-radius: 4px;
		background: color-mix(in srgb, var(--cnd-danger) 20%, transparent);
		border: 1px solid color-mix(in srgb, var(--cnd-danger) 58%, transparent);
		color: var(--cnd-danger);
		font-size: 11.5px;
		font-weight: 800;
		text-transform: uppercase;
	}

	.cnd-replay-tag {
		padding: 3px 8px;
		border-radius: 5px;
		background: color-mix(in srgb, var(--cnd-info) 20%, transparent);
		border: 1px solid var(--cnd-info);
		color: var(--cnd-info);
		font-size: 12px;
		font-weight: 800;
	}

	.cnd-tech-pill {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		height: 36px;
		padding: 0 10px;
		border-radius: 4px;
		border: 1px solid var(--cnd-border-subtle);
		background: transparent;
		font-size: 12px;
		font-weight: 500;
		line-height: 1;
		flex-shrink: 0;
		white-space: nowrap;
		transition:
			border-color 150ms ease,
			background 150ms ease,
			box-shadow 150ms ease;
	}

	.cnd-tech-pill:hover {
		background: var(--cnd-bg-subtle-hover);
		border-color: var(--cnd-border-strong);
	}

	.cnd-tech-pill.active,
	.cnd-tech-pill.previewing {
		border-color: var(--cnd-gold-bright);
		background: color-mix(in srgb, var(--cnd-focus-science) 22%, var(--cnd-gold-soft));
		box-shadow: 0 0 12px var(--cnd-gold-glow);
	}

	.cnd-tech-popover {
		position: absolute;
		top: calc(100% + 7px);
		right: 12px;
		width: min(364px, calc(100vw - 24px));
		padding: 11px 13px;
		border-radius: 11px;
		border: 1px solid var(--cnd-gold-bright);
		backdrop-filter: blur(12px);
		z-index: 60;
		display: flex;
		flex-direction: column;
		gap: 10px;
		box-shadow: var(--cnd-shadow-lg);
	}

	.cnd-tp-head {
		display: flex;
		align-items: center;
		gap: 7px;
		font-size: 15px;
	}

	.cnd-tp-stat {
		padding: 2px 8px;
		border-radius: 999px;
		background: color-mix(in srgb, var(--cnd-focus-science) 20%, transparent);
		border: 1px solid color-mix(in srgb, var(--cnd-focus-science) 48%, transparent);
		color: color-mix(in srgb, var(--cnd-focus-science) 75%, var(--cnd-text));
		font-size: 12px;
		font-weight: 800;
	}

	.cnd-tp-close {
		margin-left: auto;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 24px;
		height: 24px;
		border-radius: 6px;
		border: 1px solid var(--cnd-border);
		background: var(--cnd-bg-subtle);
		color: var(--cnd-text-muted);
		padding: 0;
	}

	.cnd-tp-close:hover {
		background: var(--cnd-bg-subtle-hover);
		color: var(--cnd-text);
	}

	.cnd-dip-pill {
		color: var(--cnd-accent-sea-bright);
		border-color: color-mix(in srgb, var(--cnd-accent-sea) 45%, var(--cnd-border));
	}

	.cnd-dip-popover {
		width: min(360px, calc(100vw - 24px));
	}

	.cnd-dip-popover :global(.cnd-dip-ico) {
		color: var(--cnd-accent-sea-bright);
		flex-shrink: 0;
	}

	.cnd-dip-list {
		display: flex;
		flex-direction: column;
		gap: 7px;
	}

	.cnd-dip-item {
		padding: 7px 10px;
		border-radius: 6px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border-subtle);
	}

	.cnd-dip-item-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		font-size: 12.5px;
		color: var(--cnd-text);
		margin-bottom: 2px;
	}

	.cnd-dip-kind {
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--cnd-gold-bright);
	}

	.cnd-dip-desc {
		margin: 0;
		font-size: 12px;
		line-height: 1.4;
		color: var(--cnd-text-muted);
	}

	.cnd-dip-foot {
		margin: 0;
		font-size: 11px;
		line-height: 1.4;
		color: var(--cnd-text-dim);
	}

	.cnd-unread-badge {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 17px;
		height: 17px;
		padding: 0 5px;
		border-radius: 999px;
		background: var(--cnd-gold-bright);
		color: var(--cnd-text-inverse);
		font-size: 10px;
		font-weight: 800;
		line-height: 1;
	}

	.cnd-chat-pill.has-unread,
	.cnd-recap-pill.has-unread {
		border-color: var(--cnd-gold);
	}

	.cnd-sound-btn.muted {
		color: var(--cnd-text-dim);
	}

	.cnd-tp-track-wrap {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 4px 4px 20px;
	}

	.cnd-tp-track {
		position: relative;
		width: 100%;
		height: 10px;
		border-radius: 999px;
		background: var(--cnd-border-subtle);
		overflow: visible;
	}

	.cnd-tp-proj {
		position: absolute;
		left: 0;
		top: 0;
		height: 100%;
		border-radius: 999px;
		background: color-mix(in srgb, var(--cnd-gold-bright) 78%, transparent);
	}

	.cnd-tp-fill {
		position: relative;
		height: 100%;
		border-radius: 999px;
		background: linear-gradient(90deg, var(--cnd-focus-science) 0%, color-mix(in srgb, var(--cnd-focus-science) 68%, #e9dfc8) 100%);
	}

	.cnd-tp-tick {
		position: absolute;
		top: -3px;
		width: 2px;
		height: 16px;
		background: var(--cnd-border-strong);
		transform: translateX(-50%);
		border-radius: 1px;
	}

	.cnd-tp-tick.passed,
	.cnd-tp-tick.will-pass {
		background: var(--cnd-gold-bright);
	}

	.cnd-tp-labels {
		position: relative;
		width: 100%;
		height: 18px;
	}

	.cnd-tp-zero {
		position: absolute;
		left: 0;
		top: 0;
		font-size: 11px;
		font-weight: 700;
		color: var(--cnd-text-dim);
	}

	.cnd-tp-bp {
		position: absolute;
		top: 0;
		transform: translateX(-50%);
		display: inline-flex;
		flex-direction: column;
		align-items: center;
		line-height: 1.05;
		font-size: 10.5px;
		color: var(--cnd-text-muted);
	}

	.cnd-tp-bp strong {
		font-weight: 800;
	}

	.cnd-tp-bp span {
		color: var(--cnd-gold-bright);
		font-weight: 800;
		font-size: 10px;
	}

	.cnd-tp-bp.passed {
		color: var(--cnd-gold-bright);
	}

	.cnd-tp-bp:last-child {
		transform: translateX(-85%);
	}

	.cnd-tp-note {
		font-size: 12px;
		color: var(--cnd-text-muted);
		line-height: 1.38;
	}

	.cnd-tp-action {
		width: 100%;
		justify-content: center;
		font-size: 13px;
	}

	.cnd-tech-lvl {
		color: color-mix(in srgb, var(--cnd-focus-science) 72%, var(--cnd-text));
		font-weight: 800;
	}

	.cnd-tech-track {
		position: relative;
		width: 72px;
		height: 8px;
		border-radius: 999px;
		background: var(--cnd-border-subtle);
		overflow: visible;
	}

	.cnd-tech-proj {
		position: absolute;
		left: 0;
		top: 0;
		height: 100%;
		border-radius: 999px;
		background: color-mix(in srgb, var(--cnd-gold-bright) 78%, transparent);
		transition: width 180ms ease;
	}

	.cnd-tech-fill {
		position: relative;
		height: 100%;
		border-radius: 999px;
		background: linear-gradient(90deg, var(--cnd-focus-science) 0%, color-mix(in srgb, var(--cnd-focus-science) 68%, #e9dfc8) 100%);
		transition: width 220ms ease;
	}

	.cnd-tech-tick {
		position: absolute;
		top: -2px;
		width: 2px;
		height: 12px;
		background: var(--cnd-border-strong);
		transform: translateX(-50%);
		border-radius: 1px;
	}

	.cnd-tech-tick.passed,
	.cnd-tech-tick.will-pass {
		background: var(--cnd-gold-bright);
	}

	.cnd-tech-val {
		color: var(--cnd-text-muted);
		font-size: 12.5px;
	}

	.cnd-tech-preview {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		color: var(--cnd-gold-bright);
		font-size: 12.5px;
		font-weight: 800;
		white-space: nowrap;
	}

	.cnd-tech-unlock {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 2px 6px;
		border-radius: 999px;
		background: var(--cnd-gold-soft);
		border: 1px solid var(--cnd-gold);
		color: var(--cnd-gold-bright);
		font-size: 11px;
		line-height: 1;
	}

	.cnd-dial-icons {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		color: var(--cnd-gold-bright);
	}
	.cnd-dial-event {
		display: inline-flex;
		align-items: center;
		gap: 1px;
		flex-shrink: 0;
	}
	.cnd-dial-separator {
		color: var(--cnd-text-muted);
		font-size: 10px;
	}

	.cnd-topbar :global(.cnd-pill) {
		height: 36px;
		padding: 0 10px;
		line-height: 1;
		font-size: 12.5px;
		font-weight: 500;
		border-radius: 4px;
		border-color: transparent;
		background: transparent;
		color: var(--cnd-text-muted);
		box-shadow: none;
	}
	.cnd-topbar :global(.cnd-pill:hover), .cnd-topbar :global(.cnd-pill.active) {
		background: var(--cnd-bg-subtle-hover);
		color: var(--cnd-text);
	}
	.cnd-topbar :global(.cnd-pill.active) { border-bottom-color: var(--cnd-gold); }

	.cnd-pill.preview-ready {
		border-color: var(--cnd-gold-bright);
		background: var(--cnd-gold-soft);
		color: var(--cnd-gold-bright);
		box-shadow: 0 0 12px var(--cnd-gold-glow);
	}

	.cnd-ready-tag {
		padding: 2px 6px;
		border-radius: 999px;
		background: var(--cnd-gold);
		color: var(--cnd-text-inverse);
		font-size: 11px;
		font-weight: 800;
		line-height: 1;
	}

	.cnd-view-toggle {
		display: inline-flex;
		align-items: center;
		padding: 2px;
		border-radius: 999px;
		border: 1px solid var(--cnd-border);
		background: var(--cnd-bg-subtle);
		flex-shrink: 0;
	}

	.cnd-view-btn {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 4px 8px;
		border: 1px solid transparent;
		border-radius: 999px;
		background: transparent;
		color: var(--cnd-text-muted);
		font-size: 12px;
		font-weight: 800;
		line-height: 1;
		transition:
			background 130ms ease,
			color 130ms ease,
			border-color 130ms ease;
	}

	.cnd-view-btn:hover:not(.active) {
		color: var(--cnd-text);
		background: var(--cnd-bg-subtle-hover);
	}

	.cnd-view-btn.active {
		background: var(--cnd-accent-sea-soft);
		border-color: var(--cnd-accent-sea-bright);
		color: var(--cnd-accent-sea-bright);
	}

	.cnd-theme-btn {
		flex-shrink: 0;
	}

	@media (max-width: 1500px) {
		.cnd-hide-lg {
			display: none;
		}
	}

	@media (max-width: 1380px) {
		.cnd-hide-md {
			display: none;
		}
		.cnd-tech-track {
			width: 48px;
		}
	}

	@media (max-width: 1100px) and (min-width: 761px) {
		.cnd-wordmark { padding-right: 12px; }

		.cnd-brand-title { font-size: 15px; }

		.cnd-hide-sm { display: none; }
		.cnd-topbar { padding: 0 16px; gap: 8px; }
	}
	@media (max-width: 760px) {
		.cnd-topbar {
			height: 84px;
			padding: 4px 12px;
			gap: 4px;
			flex-wrap: wrap;
		}
		.cnd-tb-left { width: 100%; max-width: 100%; gap: 12px; }
		.cnd-wordmark { margin-right: auto; padding: 0; border: 0; gap: 8px; }
		.cnd-brand-title { font-size: 15px; }
		.cnd-brand-sub { font-size: 8px; }

		.cnd-round-chip { font-size: 18px; }
		.cnd-tb-tools { flex-basis: 100%; justify-content: flex-start; gap: 8px; }
		.cnd-hide-sm,
		.cnd-hide-xs,
		.cnd-tech-track {
			display: none;
		}
		.cnd-tech-pill {
			height: 28px;
			padding: 0 8px;
			font-size: 12px;
		}
		.cnd-topbar :global(.cnd-pill) {
			height: 28px;
			padding: 0 8px;
			font-size: 12px;
		}
		.cnd-turn-badge {
			padding: 3px 8px;
			font-size: 12.5px;
		}
	}
</style>
