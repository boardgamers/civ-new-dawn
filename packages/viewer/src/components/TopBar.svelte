<script lang="ts">
	import type { ViewerPreferences } from "@boardgamers/protocol/contracts";
	import {
		EVENT_DIAL_SECTIONS,
		getExpectedActor,
		getPlayerVictoryCardCount,
		LEADER_BY_ID,
		TECH_BREAKPOINTS,
		type GameState,
		type PlayerState,
	} from "civ-new-dawn-engine";
	import {
		BookOpen,
		Box,
		Compass,
		FlaskConical,
		Landmark,
		Map as MapIcon,
		Moon,
		Sun,
		Trophy,
		Users,
	} from "lucide-svelte";
	import { EVENT_ICON_META, getPlayerColor, TIER_ROMAN } from "../lib/ui-helpers.js";
	import CivEmblem from "./CivEmblem.svelte";

	export type DrawerKind = "eventDial" | "victory" | "wonders" | "players" | "journal" | null;

	interface Props {
		state: GameState;
		viewedPlayer: PlayerState;
		viewerSeat: number | undefined;
		preferences: ViewerPreferences | null;
		activeDrawer: DrawerKind;
		darkTheme: boolean;
		mapView: "3d" | "2d";
		replayActive: boolean;
		onToggleDrawer: (drawer: Exclude<DrawerKind, null>) => void;
		onToggleTheme: () => void;
		onSetMapView: (mode: "3d" | "2d") => void;
	}

	let {
		state: gameState,
		viewedPlayer,
		viewerSeat,
		preferences,
		activeDrawer,
		darkTheme,
		mapView,
		replayActive,
		onToggleDrawer,
		onToggleTheme,
		onSetMapView,
	}: Props = $props();

	const expectedSeat = $derived(getExpectedActor(gameState));
	const expectedPlayer = $derived(expectedSeat !== undefined ? gameState.players[expectedSeat] : undefined);
	const isMyTurn = $derived(!replayActive && !gameState.ended && viewerSeat !== undefined && expectedSeat === viewerSeat);
	const myVictoryCount = $derived(getPlayerVictoryCardCount(gameState, viewedPlayer.seat));
	const dialSection = $derived(EVENT_DIAL_SECTIONS[gameState.eventDial] ?? EVENT_DIAL_SECTIONS[0]!);
	const activeLeader = $derived(expectedPlayer ? LEADER_BY_ID[expectedPlayer.leader] : null);
	const activeColor = $derived(expectedPlayer ? getPlayerColor(expectedPlayer, preferences) : "#e0b85c");
	const techPct = $derived(Math.min(100, Math.round((viewedPlayer.techDial / 24) * 100)));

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

<header class="cnd-topbar">
	<!-- Left: Round + Turn Status -->
	<div class="cnd-tb-left">
		<span
			class="cnd-round-chip cnd-num"
			title={`Round ${gameState.round}: each player takes 1 turn per round, then Victory Cards are checked before advancing the Event Dial.`}
		>
			R{gameState.round}
		</span>

		<div class="cnd-turn-badge" class:my-turn={isMyTurn}>
			{#if expectedPlayer}
				<CivEmblem leader={expectedPlayer.leader} color={activeColor} size={18} />
			{:else}
				<span class="cnd-turn-dot" style={`background:${activeColor};`}></span>
			{/if}
			{#if gameState.ended}
				<strong class="cnd-serif">Game Ended</strong>
			{:else if isMyTurn}
				<strong class="cnd-serif">Your Turn</strong>
				{#if pendingLabel}
					<span class="cnd-pending-tag">{pendingLabel}</span>
				{/if}
			{:else if expectedPlayer && activeLeader}
				<span class="cnd-wait-text">
					<strong>{expectedPlayer.name}</strong>
					<span class="cnd-hide-xs">({activeLeader.name})</span>
				</span>
				{#if pendingLabel}
					<span class="cnd-pending-tag">{pendingLabel}</span>
				{/if}
			{/if}
		</div>

		{#if replayActive}
			<span class="cnd-replay-tag">REPLAY</span>
		{/if}
	</div>

	<!-- Right: Compact Strategic Pills -->
	<div class="cnd-tb-right">
		<!-- Tech Dial Pill (0..24 with milestone markers 3,6,10,14,19,24) -->
		<div
			class="cnd-tech-pill"
			title={`Tech Dial ${viewedPlayer.techDial}/24 · Level ${TIER_ROMAN[viewedPlayer.techLevel]}. Unlocks Focus Card upgrades at steps 3 & 6 (II), 10 & 14 (III), 19 & 24 (IV). Loops 24 → 15.`}
		>
			<FlaskConical size={13} class="cnd-sci-ico" />
			<span class="cnd-tech-lvl cnd-num">{TIER_ROMAN[viewedPlayer.techLevel]}</span>
			<div class="cnd-tech-track">
				<div class="cnd-tech-fill" style={`width:${techPct}%;`}></div>
				{#each TECH_BREAKPOINTS as bp (bp.step)}
					<span
						class="cnd-tech-tick"
						class:passed={viewedPlayer.techDial >= bp.step}
						style={`left:${(bp.step / 24) * 100}%;`}
					></span>
				{/each}
			</div>
			<span class="cnd-tech-val cnd-num">{viewedPlayer.techDial}/24</span>
		</div>

		<!-- Event Dial Button -->
		<button
			type="button"
			class="cnd-pill"
			class:active={activeDrawer === "eventDial"}
			data-drawer-btn="eventDial"
			title={`Event Dial Section ${gameState.eventDial + 1}/6 (${dialSection.icons.map((i) => EVENT_ICON_META[i].label).join(" + ")}). Advances at the end of every round.`}
			onclick={() => onToggleDrawer("eventDial")}
		>
			<Compass size={13} />
			<span class="cnd-num">{gameState.eventDial + 1}/6</span>
			<span class="cnd-hide-sm cnd-dial-icons">
				{dialSection.icons.map((i) => EVENT_ICON_META[i].short).join(" + ")}
			</span>
		</button>

		<!-- Victory Cards Button -->
		<button
			type="button"
			class="cnd-pill"
			class:active={activeDrawer === "victory"}
			data-drawer-btn="victory"
			title="Victory Cards: claim 4 of 5 active Victory Cards to win (checked at end of round)."
			onclick={() => onToggleDrawer("victory")}
		>
			<Trophy size={13} />
			<span class="cnd-num">{myVictoryCount}/4</span>
			<span class="cnd-hide-md">Victory</span>
		</button>

		<!-- World Wonders Button -->
		<button
			type="button"
			class="cnd-pill"
			class:active={activeDrawer === "wonders"}
			data-drawer-btn="wonders"
			title="World Wonders Market: view the 4 face-up Wonders and stacked era decks."
			onclick={() => onToggleDrawer("wonders")}
		>
			<Landmark size={13} />
			<span class="cnd-hide-sm">Wonders</span>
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
			<Users size={13} />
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
			<BookOpen size={13} />
			<span class="cnd-hide-md">Journal</span>
		</button>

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
				<Box size={12} />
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
				<MapIcon size={12} />
				<span>2D</span>
			</button>
		</div>

		<!-- Theme Toggle -->
		<button
			type="button"
			class="cnd-btn cnd-btn-icon cnd-theme-btn"
			data-theme-toggle
			title={darkTheme ? "Switch to Parchment Light Theme" : "Switch to Navy Gold Dark Theme"}
			aria-label="Toggle theme"
			onclick={onToggleTheme}
		>
			{#if darkTheme}
				<Sun size={14} />
			{:else}
				<Moon size={14} />
			{/if}
		</button>
	</div>
</header>

<style>
	.cnd-topbar {
		flex-shrink: 0;
		width: 100%;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 6px 10px;
		background: var(--cnd-bg-panel);
		border-bottom: 1px solid var(--cnd-border);
		box-shadow: var(--cnd-shadow-sm);
		backdrop-filter: blur(12px);
		z-index: 30;
		min-width: 0;
	}

	.cnd-tb-left {
		display: flex;
		align-items: center;
		gap: 6px;
		flex-shrink: 0;
	}

	.cnd-tb-right {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 6px;
		flex: 1;
		min-width: 0;
		overflow-x: auto;
		scrollbar-width: none;
	}

	.cnd-tb-right::-webkit-scrollbar {
		display: none;
	}

	.cnd-round-chip {
		padding: 3px 8px;
		border-radius: 6px;
		background: var(--cnd-gold-soft);
		border: 1px solid var(--cnd-gold);
		color: var(--cnd-gold-bright);
		font-size: 11.5px;
		font-weight: 800;
		flex-shrink: 0;
	}

	.cnd-turn-badge {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 3px 9px;
		border-radius: 999px;
		border: 1px solid var(--cnd-border);
		background: var(--cnd-bg-subtle);
		font-size: 12px;
		white-space: nowrap;
		min-width: 0;
	}

	.cnd-turn-badge.my-turn {
		border-color: var(--cnd-gold-bright);
		background: var(--cnd-gold-soft);
		color: var(--cnd-gold-bright);
		box-shadow: 0 0 12px var(--cnd-gold-glow);
	}

	.cnd-turn-dot {
		width: 9px;
		height: 9px;
		border-radius: 50%;
		border: 1px solid rgba(255, 255, 255, 0.55);
		flex-shrink: 0;
	}

	.cnd-wait-text {
		color: var(--cnd-text);
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.cnd-pending-tag {
		padding: 1px 6px;
		border-radius: 4px;
		background: rgba(226, 85, 85, 0.22);
		border: 1px solid rgba(226, 85, 85, 0.55);
		color: var(--cnd-danger);
		font-size: 10px;
		font-weight: 800;
		text-transform: uppercase;
	}

	.cnd-replay-tag {
		padding: 2px 7px;
		border-radius: 5px;
		background: rgba(74, 163, 240, 0.2);
		border: 1px solid var(--cnd-info);
		color: var(--cnd-info);
		font-size: 10.5px;
		font-weight: 800;
	}

	.cnd-tech-pill {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 4px 9px;
		border-radius: 999px;
		border: 1px solid var(--cnd-border);
		background: var(--cnd-bg-subtle);
		font-size: 11.5px;
		font-weight: 700;
		flex-shrink: 0;
	}

	.cnd-tech-pill :global(.cnd-sci-ico) {
		color: var(--cnd-focus-science);
	}

	.cnd-tech-lvl {
		color: var(--cnd-focus-science);
		font-weight: 800;
	}

	.cnd-tech-track {
		position: relative;
		width: 68px;
		height: 7px;
		border-radius: 999px;
		background: rgba(255, 255, 255, 0.1);
		overflow: visible;
	}

	.cnd-tech-fill {
		height: 100%;
		border-radius: 999px;
		background: linear-gradient(90deg, #3b82d6 0%, #68c5ff 100%);
		transition: width 220ms ease;
	}

	.cnd-tech-tick {
		position: absolute;
		top: -2px;
		width: 2px;
		height: 11px;
		background: var(--cnd-border-strong);
		transform: translateX(-50%);
		border-radius: 1px;
	}

	.cnd-tech-tick.passed {
		background: var(--cnd-gold-bright);
	}

	.cnd-tech-val {
		color: var(--cnd-text-muted);
		font-size: 11px;
	}

	.cnd-dial-icons {
		color: var(--cnd-gold-bright);
		font-size: 11px;
		font-weight: 600;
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
		gap: 3px;
		padding: 3px 7px;
		border: 1px solid transparent;
		border-radius: 999px;
		background: transparent;
		color: var(--cnd-text-muted);
		font-size: 11px;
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
		background: var(--cnd-gold-soft);
		border-color: var(--cnd-gold);
		color: var(--cnd-gold-bright);
	}

	.cnd-theme-btn {
		flex-shrink: 0;
	}

	@media (max-width: 1080px) {
		.cnd-hide-md {
			display: none;
		}
		.cnd-tech-track {
			width: 48px;
		}
	}

	@media (max-width: 760px) {
		.cnd-topbar {
			padding: 5px 7px;
			gap: 6px;
		}
		.cnd-tb-right {
			justify-content: flex-start;
		}
		.cnd-hide-sm,
		.cnd-hide-xs,
		.cnd-tech-track {
			display: none;
		}
		.cnd-tech-pill {
			padding: 4px 7px;
		}
		.cnd-pill {
			padding: 4px 7px;
			font-size: 11.5px;
		}
	}
</style>
