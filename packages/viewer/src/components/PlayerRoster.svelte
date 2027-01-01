<script lang="ts">
	import type { ViewerPreferences } from "@boardgamers/protocol/contracts";
	import {
		countPlayerCities,
		countPlayerControlTokens,
		countPlayerDistricts,
		countPlayerForts,
		countPlayerNaturalWonders,
		FOCUS_BAR_SLOT_VALUES,
		getEffectiveSlotValue,
		getFocusCard,
		getPlayerControlledResources,
		getPlayerNaturalWonderResources,
		getPlayerUnits,
		getPlayerVictoryCardCount,
		GOVERNMENTS,
		isMatureCity,
		LEADER_BY_ID,
		WONDER_BY_ID,
		type GameState,
	} from "civ-new-dawn-engine";
	import {
		ChevronDown,
		ChevronUp,
		Coins,
		Crown,
		FlaskConical,
		Hammer,
		Handshake,
		LocateFixed,
		Mountain,
		Palette,
		Sparkles,
		Sprout,
		Star,
		Swords,
		Users,
		X,
	} from "lucide-svelte";
	import {
		FOCUS_META,
		getPlayerColor,
		isColorBlindMode,
		RESOURCE_META,
		SLOT_TERRAIN_LABELS,
		TIER_ROMAN,
	} from "../lib/ui-helpers.js";
	import type { PlayerProfiles } from "../lib/viewer-state.svelte.js";
	import CivEmblem from "./CivEmblem.svelte";
	import GameIcon from "./GameIcon.svelte";
	import PlayerIdentity from "./PlayerIdentity.svelte";
	import PlayerSymbolBadge from "./PlayerSymbolBadge.svelte";
	import ResourceIcon from "./ResourceIcon.svelte";
	import WonderArt from "./WonderArt.svelte";

	interface Props {
		state: GameState;
		viewerSeat: number | undefined;
		preferences: ViewerPreferences | null;
		avatars?: readonly string[];
		profiles?: PlayerProfiles | null;
		showPlayerAccounts?: boolean;
		hoveredPlayerId: number | null;
		selectedPlayerId: number | null;
		onHoverPlayer: (seat: number | null) => void;
		onSelectPlayer: (seat: number | null) => void;
		onFocusPlayer: (seat: number) => void;
	}

	let {
		state: gameState,
		viewerSeat,
		preferences,
		avatars = [],
		profiles = null,
		showPlayerAccounts = true,
		hoveredPlayerId,
		selectedPlayerId,
		onHoverPlayer,
		onSelectPlayer,
		onFocusPlayer,
	}: Props = $props();

	// Mobile (<640px) collapsible pill toggle — collapsed by default on narrow viewports so map stays unobstructed
	let mobileExpanded = $state(false);

	const activePlayerObj = $derived(gameState.players[gameState.activePlayer] ?? gameState.players[0] ?? null);
	const colorBlind = $derived(isColorBlindMode(preferences));
	const inspectedPlayer = $derived(
		selectedPlayerId !== null ? (gameState.players[selectedPlayerId] ?? null) : null
	);

	function countPlayerMatureCities(seat: number): number {
		let count = 0;
		for (const sp of Object.values(gameState.map)) {
			if (sp.city?.owner === seat && isMatureCity(gameState, sp, seat)) {
				count += 1;
			}
		}
		return count;
	}

	function handleRowClick(seat: number): void {
		onFocusPlayer(seat);
		if (selectedPlayerId === seat) {
			onSelectPlayer(null);
		} else {
			onSelectPlayer(seat);
			mobileExpanded = false;
		}
	}
</script>

<!-- Floating Top-Left Player Roster Dock -->
<div class="cnd-roster-dock" class:many-players={gameState.players.length > 4} data-player-roster data-tutorial="player-roster">

	<!-- Narrow-screen collapsible trigger pill (< 640px) -->
	{#if activePlayerObj}
		{@const aCol = getPlayerColor(activePlayerObj, preferences)}
		<button
			type="button"
			class="cnd-roster-mobile-pill"
			data-roster-mobile-toggle
			aria-expanded={mobileExpanded}
			title="Toggle Civilizations roster"
			onclick={() => (mobileExpanded = !mobileExpanded)}
		>
			<CivEmblem leader={activePlayerObj.leader} color={aCol} size={18} />
			<Users size={12} />
			<span class="cnd-num">{gameState.players.length} Civs</span>
			{#if mobileExpanded}
				<ChevronUp size={13} />
			{:else}
				<ChevronDown size={13} />
			{/if}
		</button>
	{/if}

	<div class="cnd-roster-list" class:mobile-open={mobileExpanded} role="list" aria-label="Civilizations roster">
		{#each gameState.players as p (p.seat)}
			{@const lDef = LEADER_BY_ID[p.leader]}
			{@const pCol = getPlayerColor(p, preferences)}
			{@const isActive = p.seat === gameState.activePlayer && !gameState.ended}
			{@const isYou = viewerSeat === p.seat}
			{@const isHovered = hoveredPlayerId === p.seat}
			{@const isSelected = selectedPlayerId === p.seat}
			{@const vcCount = getPlayerVictoryCardCount(gameState, p.seat)}
			{@const cityCount = countPlayerCities(gameState, p.seat)}
			<button
				type="button"
				class="cnd-roster-row cnd-atlas-frame"
				class:active={isActive}
				class:hovered={isHovered}
				class:selected={isSelected}
				data-roster-player={p.seat}
				style={`--p-col:${pCol};`}
				title={`${lDef.civilization} (${lDef.name})${showPlayerAccounts ? ` · ${p.name}` : ""}: Hover to highlight territory · Click to focus Capital & inspect Focus Row`}
				onmouseenter={() => onHoverPlayer(p.seat)}
				onmouseleave={() => {
					if (hoveredPlayerId === p.seat) {
						onHoverPlayer(null);
					}
				}}
				onfocus={() => onHoverPlayer(p.seat)}
				onblur={() => {
					if (hoveredPlayerId === p.seat) {
						onHoverPlayer(null);
					}
				}}
				onclick={() => handleRowClick(p.seat)}
			>
				<CivEmblem leader={p.leader} color={pCol} size={34} active={isActive} />

				<div class="cnd-roster-info">
					<div class="cnd-roster-name-line">
						{#if colorBlind}
							<PlayerSymbolBadge seat={p.seat} {preferences} color={pCol} size={15} />
						{/if}
						<span class="cnd-roster-civ cnd-serif">{lDef.civilization}</span>
						{#if isYou}
							<span class="cnd-you-tag" title="Your civilization">You</span>
						{/if}
						{#if isActive}
							<span class="cnd-active-dot" title="Active turn"></span>
						{/if}
					</div>
					{#if showPlayerAccounts}
						<PlayerIdentity seat={p.seat} name={p.name} avatar={avatars[p.seat]} {preferences} {profiles} />
					{:else}
						<span class="cnd-roster-leader">{lDef.name}</span>
					{/if}
					<div class="cnd-roster-stats">
						<span class="cnd-rstat cnd-rstat-gold cnd-num" title={`Victory Cards: ${vcCount} / 4 to win`}>
							<GameIcon kind="victory" size={15} />
							{vcCount}/4
						</span>
						<span
							class="cnd-rstat cnd-rstat-sci cnd-num"
							title={`Tech Dial: ${p.techDial}/24 (Tier ${TIER_ROMAN[p.techLevel]})`}
						>
							<GameIcon kind="tech" size={15} />
							{p.techDial}
						</span>
						<span class="cnd-rstat cnd-num" title={`Cities: ${cityCount}`}>
							<GameIcon kind="city" size={15} />
							{cityCount}
						</span>
						{#if p.diplomacy.length > 0}
							<span
								class="cnd-rstat cnd-rstat-dip cnd-num"
								title={`Diplomacy (${p.diplomacy.length}): ${p.diplomacy.map((d) => `${d.name}: ${d.description}`).join(" · ")}`}
							>
								<Handshake size={13} />
								{p.diplomacy.length}
							</span>
						{/if}
					</div>
				</div>
			</button>
		{/each}
	</div>
</div>

<!-- 1-Click Compact Player Detail Inspection Card -->
{#if inspectedPlayer}
	{@const p = inspectedPlayer}
	{@const lDef = LEADER_BY_ID[p.leader]}
	{@const pCol = getPlayerColor(p, preferences)}
	{@const isActive = p.seat === gameState.activePlayer && !gameState.ended}
	{@const isYou = viewerSeat === p.seat}
	{@const pGov = p.government ? GOVERNMENTS[p.government] : null}
	{@const pRes = getPlayerControlledResources(gameState, p.seat)}
	{@const pNw = countPlayerNaturalWonders(gameState, p.seat)}
	{@const pNatural = getPlayerNaturalWonderResources(gameState, p.seat)}
	{@const vcCount = getPlayerVictoryCardCount(gameState, p.seat)}
	{@const cityCount = countPlayerCities(gameState, p.seat)}
	{@const matureCount = countPlayerMatureCities(p.seat)}
	{@const distCount = countPlayerDistricts(gameState, p.seat)}
	{@const fortCount = countPlayerForts(gameState, p.seat)}
	{@const ctrlCount = countPlayerControlTokens(gameState, p.seat)}
	{@const totalTokens = p.focusRow.reduce((sum, s) => sum + s.tradeTokens, 0)}
	{@const deployedArmies = getPlayerUnits(gameState, p.seat, "army").length}
	{@const restingArmies = Math.max(0, p.maxArmies - deployedArmies)}
	{@const deployedCaravans = getPlayerUnits(gameState, p.seat, "caravan").length}
	{@const restingCaravans = Math.max(0, p.maxCaravans - deployedCaravans)}

	<aside
		class="cnd-player-detail cnd-atlas-frame cnd-scroll"
		data-player-detail={p.seat}
		style={`--p-col:${pCol};`}
		aria-label={`${lDef.civilization} civilization details`}
	>
		<!-- Header -->
		<div class="cnd-pd-head">
			<CivEmblem leader={p.leader} color={pCol} size={32} active={isActive} />
			<div class="cnd-pd-title">
				<div class="cnd-pd-name-row">
					{#if colorBlind}
						<PlayerSymbolBadge seat={p.seat} {preferences} color={pCol} size={16} />
					{/if}
					<h3 class="cnd-serif">{lDef.civilization}</h3>
					{#if isYou}
						<span class="cnd-you-tag">You</span>
					{/if}
					{#if isActive}
						<span class="cnd-pd-active-pill">Active</span>
					{/if}
				</div>
				{#if showPlayerAccounts}
					<PlayerIdentity seat={p.seat} name={p.name} avatar={avatars[p.seat]} {preferences} {profiles} />
				{/if}
				<span class="cnd-pd-leader">{lDef.name}</span>
			</div>
			<div class="cnd-pd-actions">
				{#if showPlayerAccounts && profiles}
					<button type="button" class="cnd-btn cnd-btn-sm cnd-btn-icon" title={`Open ${p.name}'s BGS profile`} aria-label={`Open ${p.name}'s BGS profile`} onclick={() => profiles?.openPlayer(p.seat)}>
						<Users size={13} />
					</button>
				{/if}
				<button
					type="button"
					class="cnd-btn cnd-btn-sm cnd-btn-icon"
					title="Center map on Capital"
					aria-label="Center map on Capital"
					onclick={() => onFocusPlayer(p.seat)}
				>
					<LocateFixed size={13} />
				</button>
				<button
					type="button"
					class="cnd-btn cnd-btn-sm cnd-btn-icon"
					title="Close player card"
					aria-label="Close player card"
					onclick={() => onSelectPlayer(null)}
				>
					<X size={13} />
				</button>
			</div>
		</div>

		<!-- Scrollable Content -->
		<div class="cnd-pd-body cnd-scroll">
			<!-- Leader Power -->
			<div class="cnd-pd-ability">
				<Sparkles size={13} class="cnd-pd-ico-gold" />
				<div>
					<strong>{lDef.abilityName}:</strong>
					<span>{lDef.abilityDescription}</span>
				</div>
			</div>

			<!-- Compact Icon Stats -->
			<div class="cnd-pd-stats">
				<span class="cnd-pd-stat cnd-pd-gold cnd-num" title={`Victory Cards: ${vcCount} / 4 to win`}>
					<GameIcon kind="victory" size={16} />
					<strong>{vcCount}/4</strong>
				</span>
				<span
					class="cnd-pd-stat cnd-pd-sci cnd-num"
					title={`Tech Dial: ${p.techDial}/24 · Level ${TIER_ROMAN[p.techLevel]}`}
				>
					<GameIcon kind="tech" size={16} />
					<strong>{p.techDial}</strong>
					<span class="cnd-pd-sub">{TIER_ROMAN[p.techLevel]}</span>
				</span>
				<span
					class="cnd-pd-stat cnd-num"
					title={`Cities: ${cityCount} (${matureCount} Mature)`}
				>
					<GameIcon kind="city" size={16} />
					<strong>{cityCount}</strong>
				</span>
				<span class="cnd-pd-stat cnd-num" title={`Districts: ${distCount} / 5`}>
					<GameIcon kind="district" size={16} />
					<strong>{distCount}</strong>
				</span>
				<span class="cnd-pd-stat cnd-num" title={`Forts: ${fortCount}`}>
					<GameIcon kind="fort" size={16} />
					<strong>{fortCount}</strong>
				</span>
				<span class="cnd-pd-stat cnd-num" title={`Control Tokens: ${ctrlCount} / ${p.maxControlTokens}`}>
					<GameIcon kind="control" size={16} />
					<strong>{ctrlCount}</strong>
				</span>
				<span class="cnd-pd-stat cnd-pd-gold cnd-num" title={`Total Trade Tokens on Focus Row: ${totalTokens}`}>
					<GameIcon kind="trade" size={16} />
					<strong>{totalTokens}</strong>
				</span>
				<span
					class="cnd-pd-stat cnd-num"
					title={`Armies: ${deployedArmies} on map, ${restingArmies} resting in supply`}
				>
					<GameIcon kind="army" size={16} />
					<strong>{deployedArmies}/{p.maxArmies}</strong>
				</span>
				<span
					class="cnd-pd-stat cnd-num"
					title={`Caravans: ${deployedCaravans} on map, ${restingCaravans} resting in supply`}
				>
					<GameIcon kind="caravan" size={16} />
					<strong>{deployedCaravans}/{p.maxCaravans}</strong>
				</span>
			</div>

			<!-- Active Government Summary -->
			{#if pGov}
				<div class="cnd-pd-gov" title={pGov.description}>
					<Crown size={12} class="cnd-pd-ico-gold" />
					<strong>{pGov.name}</strong>
					<span>(+{pGov.bonus} {FOCUS_META[pGov.focusType].label})</span>
				</div>
			{/if}

			<!-- Complete 6-Slot Focus Row -->
			<div class="cnd-pd-section" data-player-detail-focus-row>
				<div class="cnd-pd-sec-head">
					<span>Focus Row</span>
					<span class="cnd-pd-sec-hint">Slots 1–5 · Tiers · Tokens</span>
				</div>
				<div class="cnd-pd-focus-grid">
					{#each p.focusRow as slot, idx (slot.focusType)}
						{@const rawSlot = FOCUS_BAR_SLOT_VALUES[idx] ?? 1}
						{@const effSlot = getEffectiveSlotValue(gameState, p.seat, slot.focusType)}
						{@const card = getFocusCard(slot.cardId)}
						{@const meta = FOCUS_META[slot.focusType]}
						{@const terrainLbl = SLOT_TERRAIN_LABELS[idx]?.label ?? "Grassland"}
						{@const hasGov = pGov?.focusType === slot.focusType}
						<div
							class="cnd-mini-focus"
							style={`--mf-accent:${meta.colorVar};`}
							title={`${meta.label} · ${card.name} (Tier ${TIER_ROMAN[slot.tier]}, Slot ${rawSlot} / ${terrainLbl}${effSlot > rawSlot ? `, Effective ${effSlot}` : ""}): ${card.description}`}
						>
							<div class="cnd-mf-top">
								<span class="cnd-mf-slot cnd-num">
									{rawSlot}{#if effSlot > rawSlot}<span class="cnd-mf-eff">→{effSlot}</span>{/if}
								</span>
								<span class="cnd-mf-ico">
									{#if slot.focusType === "culture"}
										<Palette size={11} />
									{:else if slot.focusType === "economy"}
										<Coins size={11} />
									{:else if slot.focusType === "growth"}
										<Sprout size={11} />
									{:else if slot.focusType === "industry"}
										<Hammer size={11} />
									{:else if slot.focusType === "military"}
										<Swords size={11} />
									{:else}
										<FlaskConical size={11} />
									{/if}
								</span>
								<span class="cnd-mf-tier" class:unique={card.uniqueForLeader !== undefined}>
									{#if card.uniqueForLeader}
										<Star size={8} />
									{/if}
									{TIER_ROMAN[slot.tier]}
								</span>
							</div>

							<div class="cnd-mf-name" title={card.name}>{card.name}</div>

							<div class="cnd-mf-foot">
								<span class="cnd-mf-pips" title={`${slot.tradeTokens} / 3 Trade Tokens`}>
									{#each [0, 1, 2] as pip (pip)}
										<span class="cnd-mf-pip" class:filled={pip < slot.tradeTokens}></span>
									{/each}
								</span>
								{#if slot.focusType === "economy" && restingCaravans > 0}
									<span class="cnd-mf-unit cnd-num" title={`${restingCaravans} resting Caravan(s)`}>
										<GameIcon kind="caravan" size={12} />{restingCaravans}
									</span>
								{/if}
								{#if slot.focusType === "military" && restingArmies > 0}
									<span class="cnd-mf-unit cnd-num" title={`${restingArmies} resting Army/Armies`}>
										<GameIcon kind="army" size={12} />{restingArmies}
									</span>
								{/if}
								{#if hasGov && pGov}
									<span class="cnd-mf-gov" title={`Government: ${pGov.name} (+${pGov.bonus})`}>
										<Crown size={9} />
									</span>
								{/if}
							</div>
						</div>
					{/each}
				</div>
			</div>

			<!-- World Wonders (with WonderArt) -->
			{#if p.wonders.length > 0}
				<div class="cnd-pd-section">
					<div class="cnd-pd-sec-head">
						<span>World Wonders ({p.wonders.length})</span>
					</div>
					<div class="cnd-pd-wonders">
						{#each p.wonders as wId (wId)}
							{@const wDef = WONDER_BY_ID[wId]}
							{#if wDef}
								<div class="cnd-pd-wonder-row" title={wDef.description}>
									<WonderArt wonderId={wDef.id} category={wDef.category} size="sm" />
									<div class="cnd-pd-wonder-info">
										<strong class="cnd-serif">{wDef.name}</strong>
										<span>{wDef.description}</span>
									</div>
								</div>
							{/if}
						{/each}
					</div>
				</div>
			{/if}

			<!-- Resources & Natural Wonders -->
			{#if pRes.length > 0 || pNw > 0}
				<div class="cnd-pd-section">
					<div class="cnd-pd-sec-head">
						<span>Owned Resources &amp; reusable Natural Wonders</span>
					</div>
					<div class="cnd-pd-tags">
						{#each pRes as r, idx (`${r}-${idx}`)}
							<span class="cnd-pd-chip" title={`Owned ${RESOURCE_META[r].label}: spend for +${p.leader === "wilhelmina" ? 3 : 2} Production toward a matching World Wonder; returned to supply.`}>
								<ResourceIcon resource={r} size={11} />
								{RESOURCE_META[r].label}
							</span>
						{/each}
						{#if pNw > 0}
							<span class="cnd-pd-chip cnd-pd-chip-gold" title={`${pNw} Natural Wonder(s): reusable ${pNatural.map((r) => RESOURCE_META[r].label).join(", ")}. +${p.leader === "wilhelmina" ? 3 : 2} Production each toward matching Wonders only; never consumed.`}>
								<Mountain size={11} />
								Reusable: {pNatural.map((r) => RESOURCE_META[r].label).join(", ") || `${pNw} Natural Wonders`}
							</span>
						{/if}
					</div>
				</div>
			{/if}

			<!-- Diplomacy Cards -->
			{#if p.diplomacy.length > 0}
				<div class="cnd-pd-section">
					<div class="cnd-pd-sec-head">
						<span>Diplomacy ({p.diplomacy.length})</span>
					</div>
					<div class="cnd-pd-dips">
						{#each p.diplomacy as dip (dip.id)}
							<div class="cnd-pd-dip" title={dip.description}>
								<Handshake size={11} class="cnd-pd-ico-gold" />
								<div>
									<strong>{dip.name}:</strong> {dip.description}
								</div>
							</div>
						{/each}
					</div>
				</div>
			{/if}
		</div>
	</aside>
{/if}

<style>
	.cnd-roster-dock {
		position: absolute;
		top: 24px;
		left: 24px;
		z-index: 26;
		display: flex;
		flex-direction: column;
		gap: 6px;
		max-width: 244px;
		max-height: calc(100% - 40px);
		pointer-events: none;
	}

	.cnd-roster-mobile-pill {
		display: none;
		pointer-events: auto;
		align-items: center;
		gap: 6px;
		padding: 5px 11px 5px 7px;
		border-radius: 999px;
		background: var(--cnd-bg-panel);
		border: 1px solid var(--cnd-border);
		box-shadow:
			inset 0 0 0 1px var(--cnd-card-inset),
			var(--cnd-shadow-sm);
		backdrop-filter: blur(10px);
		font-size: 13px;
		font-weight: 700;
		color: var(--cnd-text);
		width: fit-content;
	}

	.cnd-roster-list {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-height: 0;
		overflow-y: auto;
		scrollbar-width: thin;
		scrollbar-color: var(--cnd-border) transparent;
		pointer-events: auto;
	}


	.cnd-roster-leader { font-size: 10px; color: var(--cnd-text-dim); margin-bottom: 3px; }

	/* Enamel civilization plaques, with ownership shown by a single colored edge. */
	.cnd-roster-row {
		position: relative;
		flex-shrink: 0;
		display: flex;
		align-items: center;
		gap: 12px;
		width: 210px;
		padding: 12px 12px;
		border-radius: 5px;
		background: var(--cnd-bg-panel);
		border: 1px solid var(--cnd-border-subtle);
		border-left: 2px solid var(--p-col);
		backdrop-filter: blur(10px);
		text-align: left;
		color: var(--cnd-text);
		transition:
			transform 130ms ease,
			border-color 140ms ease,
			box-shadow 140ms ease;
	}

	.cnd-roster-row:hover,
	.cnd-roster-row.hovered {
		transform: translateX(2px);
		border-color: color-mix(in srgb, var(--p-col) 68%, var(--cnd-gold-bright));
		box-shadow:
			inset 0 0 0 1px color-mix(in srgb, var(--p-col) 28%, var(--cnd-card-inset)),
			0 5px 15px rgba(8, 5, 2, 0.42);
	}

	.cnd-roster-row.active {
		background: linear-gradient(110deg, color-mix(in srgb, var(--p-col) 10%, var(--cnd-bg-panel-solid)), var(--cnd-bg-panel-solid));
		border-left-color: var(--p-col);
	}

	.cnd-roster-row.selected {
		border-color: var(--cnd-gold-bright);
		box-shadow:
			inset 0 0 0 1px color-mix(in srgb, var(--cnd-gold-bright) 42%, transparent),
			0 0 0 1px color-mix(in srgb, var(--cnd-gold-bright) 38%, transparent),
			var(--cnd-shadow-md);
	}

	.cnd-roster-info {
		display: flex;
		flex-direction: column;
		gap: 3px;
		min-width: 0;
		flex: 1;
	}

	.cnd-roster-name-line {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}

	.cnd-roster-civ {
		font-size: 16px;
		font-weight: 400;
		line-height: 1.15;
		color: var(--cnd-text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.cnd-you-tag {
		padding: 2px 4px;
		border-radius: 2px;
		background: var(--cnd-bg-subtle-hover);
		border: 0;
		color: var(--cnd-text-muted);
		font-size: 8px;
		font-weight: 500;
		text-transform: uppercase;
		letter-spacing: 0.03em;
		flex-shrink: 0;
	}

	.cnd-active-dot {
		margin-left: auto;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--cnd-gold-bright);
		box-shadow: 0 0 7px var(--cnd-gold-glow);
		flex-shrink: 0;
	}

	.cnd-roster-stats {
		display: flex;
		align-items: center;
		gap: 9px;
		font-size: 12.5px;
		font-weight: 700;
		color: var(--cnd-text-muted);
	}

	.cnd-rstat {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		line-height: 1;
	}

	.cnd-rstat-gold {
		color: var(--cnd-gold-bright);
	}

	.cnd-rstat-sci {
		color: color-mix(in srgb, var(--cnd-focus-science) 72%, var(--cnd-text));
	}

	.cnd-rstat-dip {
		color: var(--cnd-accent-sea-bright);
	}

	/* 1-Click Compact Player Detail Panel */
	.cnd-player-detail {
		position: absolute;
		top: 10px;
		left: 254px;
		width: min(416px, calc(100% - 268px));
		max-height: calc(100% - 20px);
		display: flex;
		flex-direction: column;
		border-radius: 12px;
		border: 1px solid color-mix(in srgb, var(--p-col) 48%, var(--cnd-border-strong));
		backdrop-filter: blur(12px);
		z-index: 36;
		overflow: hidden;
	}

	.cnd-pd-head {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 10px 13px;
		border-bottom: 1px solid var(--cnd-border);
		background: var(--cnd-bg-panel);
		flex-shrink: 0;
	}

	.cnd-pd-title {
		display: flex;
		flex-direction: column;
		min-width: 0;
		flex: 1;
	}

	.cnd-pd-name-row {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}

	.cnd-pd-name-row h3 {
		margin: 0;
		font-size: 17px;
		line-height: 1.15;
		color: var(--cnd-text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.cnd-pd-active-pill {
		padding: 1px 7px;
		border-radius: 999px;
		background: color-mix(in srgb, var(--cnd-success) 18%, transparent);
		border: 1px solid var(--cnd-success);
		color: var(--cnd-success);
		font-size: 11.5px;
		font-weight: 800;
		text-transform: uppercase;
		flex-shrink: 0;
	}

	.cnd-pd-leader {
		font-size: 13px;
		color: var(--cnd-text-muted);
	}

	.cnd-pd-actions {
		display: flex;
		align-items: center;
		gap: 4px;
		flex-shrink: 0;
	}

	.cnd-pd-body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 11px 13px 14px;
		display: flex;
		flex-direction: column;
		gap: 10px;
		font-size: 13.5px;
	}

	.cnd-pd-ability {
		display: flex;
		align-items: flex-start;
		gap: 7px;
		padding: 8px 10px;
		border-radius: 8px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border-subtle);
		color: var(--cnd-text-muted);
		line-height: 1.38;
	}

	.cnd-pd-ability strong {
		color: var(--cnd-text);
	}

	.cnd-player-detail :global(.cnd-pd-ico-gold) {
		color: var(--cnd-gold-bright);
		flex-shrink: 0;
		margin-top: 3px;
	}

	.cnd-pd-stats {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.cnd-pd-stat {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 3px 8px;
		border-radius: 6px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border-subtle);
		font-size: 12.5px;
		color: var(--cnd-text-muted);
	}

	.cnd-pd-stat strong {
		color: var(--cnd-text);
		font-weight: 800;
	}

	.cnd-pd-sub {
		font-size: 11.5px;
		font-weight: 700;
		opacity: 0.88;
	}

	.cnd-pd-gold {
		color: var(--cnd-gold-bright);
		border-color: color-mix(in srgb, var(--cnd-gold) 38%, var(--cnd-border-subtle));
	}

	.cnd-pd-sci {
		color: color-mix(in srgb, var(--cnd-focus-science) 72%, var(--cnd-text));
		border-color: color-mix(in srgb, var(--cnd-focus-science) 42%, var(--cnd-border-subtle));
	}

	.cnd-pd-gov {
		display: flex;
		align-items: center;
		gap: 7px;
		padding: 6px 10px;
		border-radius: 7px;
		background: var(--cnd-gold-soft);
		border: 1px solid color-mix(in srgb, var(--cnd-gold) 52%, transparent);
		color: var(--cnd-gold-bright);
		font-size: 13px;
	}

	.cnd-pd-section {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.cnd-pd-sec-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: 11.5px;
		font-weight: 800;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--cnd-text-dim);
	}

	.cnd-pd-sec-hint {
		font-weight: 600;
		text-transform: none;
		letter-spacing: 0;
	}

	.cnd-pd-focus-grid {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 6px;
	}

	.cnd-mini-focus {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 6px 7px;
		border-radius: 8px;
		border: 1px solid color-mix(in srgb, var(--mf-accent) 44%, var(--cnd-border));
		background: var(--cnd-card-surface);
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mf-accent) 14%, var(--cnd-card-inset));
		min-width: 0;
	}

	.cnd-mf-top {
		display: flex;
		align-items: center;
		gap: 4px;
	}

	.cnd-mf-slot {
		display: inline-flex;
		align-items: center;
		gap: 1px;
		padding: 0 5px;
		height: 18px;
		border-radius: 4px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border);
		font-size: 11.5px;
		font-weight: 800;
		color: var(--cnd-gold-bright);
	}

	.cnd-mf-eff {
		color: var(--cnd-success);
		font-size: 11.5px;
	}

	.cnd-mf-ico {
		display: inline-flex;
		align-items: center;
		color: var(--mf-accent);
	}

	.cnd-mf-tier {
		margin-left: auto;
		display: inline-flex;
		align-items: center;
		gap: 2px;
		padding: 0 5px;
		border-radius: 4px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border-subtle);
		font-size: 11.5px;
		font-weight: 800;
		color: var(--cnd-text-muted);
	}

	.cnd-mf-tier.unique {
		background: var(--cnd-gold-soft);
		border-color: var(--cnd-gold);
		color: var(--cnd-gold-bright);
	}

	.cnd-mf-name {
		font-size: 12px;
		font-weight: 700;
		line-height: 1.2;
		color: var(--cnd-text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.cnd-mf-foot {
		display: flex;
		align-items: center;
		gap: 4px;
		margin-top: auto;
		padding-top: 3px;
		border-top: 1px solid var(--cnd-border-subtle);
	}

	.cnd-mf-pips {
		display: inline-flex;
		align-items: center;
		gap: 3px;
	}

	.cnd-mf-pip {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		border: 1px solid var(--cnd-border);
		background: var(--cnd-bg-subtle);
	}

	.cnd-mf-pip.filled {
		background: #c9933b;
		border-color: #eed188;
	}

	.cnd-mf-unit {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		font-size: 11.5px;
		font-weight: 700;
		color: var(--cnd-text-muted);
		margin-left: auto;
	}

	.cnd-mf-gov {
		display: inline-flex;
		align-items: center;
		color: var(--cnd-gold-bright);
		margin-left: auto;
	}

	.cnd-pd-wonders {
		display: flex;
		flex-direction: column;
		gap: 7px;
	}

	.cnd-pd-wonder-row {
		display: flex;
		align-items: center;
		gap: 9px;
		padding: 6px 8px;
		border-radius: 8px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border-subtle);
	}

	.cnd-pd-wonder-info {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.cnd-pd-wonder-info strong {
		font-size: 13.5px;
		color: var(--cnd-gold-bright);
	}

	.cnd-pd-wonder-info span {
		font-size: 12px;
		color: var(--cnd-text-muted);
		line-height: 1.32;
	}

	.cnd-pd-tags {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.cnd-pd-chip {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 3px 8px;
		border-radius: 999px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border-subtle);
		font-size: 12px;
		font-weight: 600;
		color: var(--cnd-text);
	}

	.cnd-pd-chip-gold {
		background: var(--cnd-gold-soft);
		border-color: var(--cnd-gold);
		color: var(--cnd-gold-bright);
	}

	.cnd-pd-dips {
		display: flex;
		flex-direction: column;
		gap: 5px;
	}

	.cnd-pd-dip {
		display: flex;
		align-items: flex-start;
		gap: 6px;
		padding: 6px 8px;
		border-radius: 7px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border-subtle);
		color: var(--cnd-text-muted);
		line-height: 1.35;
	}

	.cnd-pd-dip strong {
		color: var(--cnd-text);
	}

	@media (max-width: 760px) {
		.cnd-player-detail {
			top: 52px;
			left: 10px;
			right: 10px;
			width: auto;
			max-height: calc(100% - 62px);
		}
	}

	@media (max-height: 850px) {
		.many-players .cnd-roster-leader { display: none; }
	}
	@media (max-height: 800px) {
		.cnd-roster-row { padding-top: 9px; padding-bottom: 9px; }
	}
	@media (max-height: 660px) and (min-width: 641px) {
		.cnd-roster-leader { display: none; }
		.cnd-roster-row { padding-top: 7px; padding-bottom: 7px; }
	}
	@media (max-width: 640px) {
		.cnd-roster-dock {
			top: 12px;
			left: 12px;
			max-width: calc(100% - 66px);
		}


		.cnd-roster-mobile-pill {
			display: inline-flex;
		}

		.cnd-roster-list {
			display: none;
		}

		.cnd-roster-list.mobile-open {
			display: flex;
		}

		.cnd-roster-row {
			width: 214px;
		}

		.cnd-pd-focus-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
</style>
