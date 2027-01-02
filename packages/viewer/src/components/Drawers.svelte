<script lang="ts">
	import type { ViewerPreferences } from "@boardgamers/protocol/contracts";
	import {
		ALL_WONDER_CATEGORIES,
		countPlayerCities,
		countPlayerControlTokens,
		countPlayerDistricts,
		countPlayerForts,
		countPlayerNaturalWonders,
		EVENT_DIAL_SECTIONS,
		getPlayerControlledResources,
		getPlayerNaturalWonderResources,
		getPlayerVictoryCardCount,
		GOVERNMENTS,
		isMatureCity,
		LEADER_BY_ID,
		VICTORY_CARD_BY_ID,
		WONDER_BY_ID,
		type EventIcon,
		type GameState,
		type HexCoord,
		type PlayerState,
		type VictoryAgendaId,
		type WonderCategory,
	} from "civ-new-dawn-engine";
	import {
		BookOpen,
		CheckCircle2,
		Coins,
		Compass,
		Crown,
		FlaskConical,
		Gem,
		Hammer,
		Handshake,
		Layers,
		Minus,
		Mountain,
		Palette,
		Play,
		Shield,
		Sparkles,
		Swords,
		Users,
		X,
	} from "lucide-svelte";
	import { canAffordMarketWonder } from "../lib/action-draft.svelte.js";
	import { BARBARIAN_DIRECTION_KEY, computeBarbarianForecast } from "../lib/barbarian-forecast.js";
	import { buildJournalBlocks, type JournalFilter, type JournalTextSegment } from "../lib/journal.js";
	import {
		computeAgendaProgress,
		EVENT_ICON_META,
		FOCUS_META,
		getPlayerColor,
		isColorBlindMode,
		RESOURCE_META,
		TIER_ROMAN,
		WONDER_CATEGORY_META,
	} from "../lib/ui-helpers.js";
	import type { PlayerProfiles } from "../lib/viewer-state.svelte.js";
	import CivEmblem from "./CivEmblem.svelte";
	import GameIcon from "./GameIcon.svelte";
	import PlayerIdentity from "./PlayerIdentity.svelte";
	import PlayerSymbolBadge from "./PlayerSymbolBadge.svelte";
	import ResourceIcon from "./ResourceIcon.svelte";
	import type { DrawerKind } from "./TopBar.svelte";
	import WonderArt from "./WonderArt.svelte";

	interface Props {
		state: GameState;
		viewedPlayer: PlayerState;
		preferences: ViewerPreferences | null;
		avatars?: readonly string[];
		profiles?: PlayerProfiles | null;
		showPlayerAccounts?: boolean;
		activeDrawer: DrawerKind;
		minimized?: boolean;
		layer?: number;
		canAct?: boolean;
		onActivate: () => void;
		onMinimize: () => void;
		onClose: () => void;
		onBuildWonder?: (category: WonderCategory) => void;
		onShowBarbarianOverlay?: () => void;
		onReplayFromLogIndex?: (logIndex: number) => void;
		onFocusCoord?: (coord: HexCoord) => void;
	}

	let {
		state: gameState,
		viewedPlayer,
		preferences,
		avatars = [],
		profiles = null,
		showPlayerAccounts = true,
		activeDrawer,
		minimized = false,
		layer = 45,
		canAct = false,
		onActivate,
		onMinimize,
		onClose,
		onBuildWonder,
		onShowBarbarianOverlay,
		onReplayFromLogIndex,
		onFocusCoord,
	}: Props = $props();

	const colorBlind = $derived(isColorBlindMode(preferences));
	const dialBarbForecast = $derived(activeDrawer === "eventDial" ? computeBarbarianForecast(gameState) : null);

	let journalFilter = $state<JournalFilter>("all");

	const allJournalBlocks = $derived(activeDrawer === "journal" ? buildJournalBlocks(gameState, "all") : []);
	const journalBlocks = $derived(
		activeDrawer === "journal"
			? journalFilter === "all"
				? allJournalBlocks
				: buildJournalBlocks(gameState, journalFilter)
			: []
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

	function cleanAgendaDescription(desc: string): string {
		return desc.replace(/\s*\(continuous\)\.?/gi, ".").replace(/\.\.$/, ".");
	}

	function eraTooltip(era: "ancient" | "medieval" | "modern"): string {
		if (era === "ancient") {
			return "Ancient Era Wonder: stacked at the top of its category deck.";
		}
		if (era === "medieval") {
			return "Medieval Era Wonder: revealed after Ancient Wonders in this deck.";
		}
		return "Modern Era Wonder: stacked at the bottom of its category deck.";
	}

	function wedgePath(index: number, rOuter = 82, rInner = 28): string {
		const startDeg = index * 60 - 120;
		const endDeg = startDeg + 60;
		const a1 = (startDeg * Math.PI) / 180;
		const a2 = (endDeg * Math.PI) / 180;
		const x1 = 100 + rOuter * Math.cos(a1);
		const y1 = 100 + rOuter * Math.sin(a1);
		const x2 = 100 + rOuter * Math.cos(a2);
		const y2 = 100 + rOuter * Math.sin(a2);
		const ix1 = 100 + rInner * Math.cos(a2);
		const iy1 = 100 + rInner * Math.sin(a2);
		const ix2 = 100 + rInner * Math.cos(a1);
		const iy2 = 100 + rInner * Math.sin(a1);
		return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${rOuter} ${rOuter} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)} L ${ix1.toFixed(1)} ${iy1.toFixed(1)} A ${rInner} ${rInner} 0 0 0 ${ix2.toFixed(1)} ${iy2.toFixed(1)} Z`;
	}

	function wedgeLabelPos(index: number, r = 56): { x: number; y: number } {
		const midDeg = index * 60 - 90;
		const a = (midDeg * Math.PI) / 180;
		return { x: 100 + r * Math.cos(a), y: 100 + r * Math.sin(a) };
	}

	function agendaIconKind(id: VictoryAgendaId): string {
		switch (id) {
			case "fortified":
			case "expeditionary":
				return "castle";
			case "civilized":
				return "palette";
			case "money_grubber":
			case "hoarder":
				return "coins";
			case "warmonger":
			case "destroyer":
				return "swords";
			case "paranoid":
			case "technophile":
			case "scholarly":
				return "science";
			case "explorer":
				return "compass";
			case "aesthetic":
				return "mountain";
			case "populous":
				return "city";
			case "preservationist":
			case "expansionist":
				return "hex";
			case "progressive":
				return "district";
			case "industrious":
				return "wonder";
			case "diplomatic":
			case "patron":
				return "handshake";
			case "defensive":
				return "shield";
			case "investor":
				return "gem";
			case "governor":
				return "crown";
		}
	}

	function eventIconKind(ic: EventIcon): string {
		return ic;
	}

	function categoryIconKind(cat: WonderCategory): WonderCategory {
		return cat;
	}
</script>

{#if activeDrawer}
	<aside
		class="cnd-drawer"
		class:minimized
		style:z-index={layer}
		inert={minimized}
		data-drawer={activeDrawer}
		data-minimized={minimized}
		aria-label={activeDrawer}
		onpointerdown={onActivate}
		onfocusin={onActivate}
	>
		<div class="cnd-drawer-head">
			{#if activeDrawer === "eventDial"}
				<Compass size={16} class="cnd-ico-gold" />
				<h3 class="cnd-serif">Event Dial</h3>
			{:else if activeDrawer === "victory"}
				<GameIcon kind="victory" size={17} />
				<h3 class="cnd-serif">Victory Cards</h3>
			{:else if activeDrawer === "wonders"}
				<GameIcon kind="wonder" size={17} />
				<h3 class="cnd-serif">World Wonders</h3>
			{:else if activeDrawer === "players"}
				<Users size={16} class="cnd-ico-gold" />
				<h3 class="cnd-serif">Civilizations</h3>
			{:else if activeDrawer === "journal"}
				<BookOpen size={16} class="cnd-ico-gold" />
				<h3 class="cnd-serif">Action Journal</h3>
			{/if}
			<button
				type="button"
				class="cnd-btn cnd-btn-sm cnd-btn-icon cnd-ml-auto"
				data-drawer-minimize
				aria-label="Minimize drawer"
				title="Minimize window to inspect the map"
				onclick={onMinimize}
			>
				<Minus size={14} />
			</button>
			<button
				type="button"
				class="cnd-btn cnd-btn-sm cnd-btn-icon"
				aria-label="Close drawer"
				onclick={onClose}
			>
				<X size={14} />
			</button>
		</div>

		<div class="cnd-drawer-body cnd-scroll">
			<!-- EVENT DIAL -->
			{#if activeDrawer === "eventDial"}
				<div class="cnd-dial-visual">
					<svg viewBox="0 0 200 200" width="184" height="184">
						{#each EVENT_DIAL_SECTIONS as sec (sec.index)}
							{@const isCur = sec.index === gameState.eventDial}
							{@const isNext = sec.index === (gameState.eventDial + 1) % 6}
							{@const pos = wedgeLabelPos(sec.index)}
							<path
								d={wedgePath(sec.index)}
								fill={isCur ? "var(--cnd-gold-soft)" : isNext ? "var(--cnd-accent-sea-soft)" : "var(--cnd-bg-subtle)"}
								stroke={isCur ? "var(--cnd-gold)" : "var(--cnd-border)"}
								stroke-width={isCur ? "2.4" : "1.1"}
							/>
							<text
								x={pos.x}
								y={pos.y - 3}
								text-anchor="middle"
								fill={isCur ? "var(--cnd-gold-bright)" : "var(--cnd-text)"}
								font-size="12"
								font-weight="800"
							>
								#{sec.index + 1}
							</text>
							<text
								x={pos.x}
								y={pos.y + 10}
								text-anchor="middle"
								fill="var(--cnd-text-muted)"
								font-size="8.2"
								font-weight="700"
							>
								{sec.icons.map((i) => EVENT_ICON_META[i].short.slice(0, 5)).join("+")}
							</text>
						{/each}
						<circle cx="100" cy="100" r="24" fill="var(--cnd-bg-panel-solid)" stroke="var(--cnd-gold)" stroke-width="1.8" />
						<text x="100" y="98" text-anchor="middle" fill="var(--cnd-gold-bright)" font-size="9" font-weight="800">
							ROUND
						</text>
						<text x="100" y="110" text-anchor="middle" fill="var(--cnd-text)" font-size="12" font-weight="900">
							{gameState.round}
						</text>
					</svg>
				</div>

				{#if dialBarbForecast}
					<div class="cnd-card-box cnd-framed-card cnd-dial-barb-box" style="--card-tint: var(--cnd-danger);">
						<div class="cnd-box-head">
							<strong>Barbarian Forecast</strong>
							{#if onShowBarbarianOverlay}
								<button type="button" class="cnd-btn cnd-btn-sm" onclick={onShowBarbarianOverlay}>
									Show on Map
								</button>
							{/if}
						</div>
						<div class="cnd-dial-barb-meta">
							<span>
								Next spawn:
								<strong>{dialBarbForecast.nextSpawn ? `Letter ${dialBarbForecast.nextSpawn.letter}` : "None"}</strong>
								({dialBarbForecast.roundsUntilSpawn === 1 ? "this round" : `in ${dialBarbForecast.roundsUntilSpawn} rds`})
							</span>
							<span>
								1d6 march: {BARBARIAN_DIRECTION_KEY.map((d) => `${d.roll}${d.arrow}${d.short}`).join(" · ")}
							</span>
						</div>
					</div>
				{/if}

				<div class="cnd-stack">
					{#each EVENT_DIAL_SECTIONS as sec (sec.index)}
						{@const isCur = sec.index === gameState.eventDial}
						{@const isNext = sec.index === (gameState.eventDial + 1) % 6}
						<div class="cnd-card-box cnd-framed-card" style="--card-tint: var(--cnd-gold);" class:highlight={isCur}>
							<div class="cnd-box-head">
								<strong class="cnd-num">Section {sec.index + 1}</strong>
								{#if isCur}
									<span class="cnd-badge-gold" title="Current Event Dial position">Active</span>
								{:else if isNext}
									<span class="cnd-badge-info" title="Will trigger at the end of this round after victory check">Next</span>
								{/if}
							</div>
							{#each sec.icons as ic (ic)}
								{@const meta = EVENT_ICON_META[ic]}
								{@const kind = eventIconKind(ic)}
								<div class="cnd-event-line" title={meta.description}>
									<span class="cnd-event-ico" style={`color:${meta.color};`}>
										{#if kind === "barbarianSpawn" || kind === "barbarianMove"}
											<Swords size={13} />
										{:else if kind === "district"}
											<GameIcon kind="district" size={14} />
										{:else if kind === "government"}
											<Crown size={13} />
										{:else}
											<GameIcon kind="wonder" size={14} />
										{/if}
									</span>
									<div>
										<strong>{meta.label}:</strong> {meta.description}
									</div>
								</div>
							{/each}
						</div>
					{/each}
				</div>

			<!-- VICTORY CARDS -->
			{:else if activeDrawer === "victory"}
				<div class="cnd-vc-summary">
					<span class="cnd-vc-viewer">
						<CivEmblem leader={viewedPlayer.leader} color={getPlayerColor(viewedPlayer, preferences)} size={20} />
						<strong>{viewedPlayer.name}</strong>
					</span>
					<span
						class="cnd-badge-gold cnd-num"
						title="Complete 4 of the 5 active Victory Cards to win. Victory is checked at the end of each round before advancing the Event Dial."
					>
						<GameIcon kind="victory" size={13} />
						{getPlayerVictoryCardCount(gameState, viewedPlayer.seat)} / 4 to Win
					</span>
				</div>

				<div class="cnd-stack">
					{#each gameState.victoryCards as vc (vc.cardId)}
						{@const def = VICTORY_CARD_BY_ID[vc.cardId]}
						{#if def}
							{@const viewerDone = vc.completedBy.includes(viewedPlayer.seat)}
							{@const isFort = vc.kind === "fort"}
							<div
								class="cnd-card-box cnd-framed-card cnd-vc-card"
								class:highlight={viewerDone}
								class:is-fort={isFort}
								style={`--card-tint:${isFort ? "var(--cnd-focus-military)" : "var(--cnd-gold)"};`}
							>
								{#if isFort || viewerDone}
									<div class="cnd-box-head cnd-vc-head">
										{#if isFort}
											<span
												class="cnd-hold-pill"
												title="Continuous requirement: you must hold the required Forts to keep this Victory Marker. Losing a Fort removes the marker."
											>
												<GameIcon kind="fort" size={12} color="currentColor" /> Hold
											</span>
										{/if}
										{#if viewerDone}
											<span
												class="cnd-done-pill cnd-ml-auto"
												title={isFort
													? "You currently hold this Fort Victory Card."
													: "Permanently claimed! Standard Victory Markers cannot be lost."}
											>
												<CheckCircle2 size={11} /> Claimed
											</span>
										{/if}
									</div>
								{/if}

								{#each def.agendas as ag, agIdx (ag.id)}
									{@const prog = computeAgendaProgress(gameState, viewedPlayer.seat, ag.id)}
									{@const ico = agendaIconKind(ag.id)}
									{#if agIdx > 0}
										<div
											class="cnd-or-divider"
											title="Complete either agenda on this card to permanently claim its Victory Marker."
										>
											<span>OR</span>
										</div>
									{/if}
									<div class="cnd-agenda-row">
										<div class="cnd-agenda-top">
											<span class="cnd-agenda-name">
												<span class="cnd-agenda-ico">
													{#if ico === "castle"}
														<GameIcon kind="fort" size={14} />
													{:else if ico === "palette"}
														<Palette size={13} />
													{:else if ico === "coins"}
														<GameIcon kind="trade" size={14} />
													{:else if ico === "swords"}
														<GameIcon kind="army" size={14} />
													{:else if ico === "science"}
														<GameIcon kind="tech" size={14} />
													{:else if ico === "compass"}
														<Compass size={13} />
													{:else if ico === "mountain"}
														<Mountain size={13} />
													{:else if ico === "city"}
														<GameIcon kind="city" size={14} />
													{:else if ico === "hex"}
														<GameIcon kind="control" size={14} />
													{:else if ico === "district"}
														<GameIcon kind="district" size={14} />
													{:else if ico === "wonder"}
														<GameIcon kind="wonder" size={14} />
													{:else if ico === "handshake"}
														<Handshake size={13} />
													{:else if ico === "shield"}
														<Shield size={13} />
													{:else if ico === "gem"}
														<Gem size={13} />
													{:else}
														<Crown size={13} />
													{/if}
												</span>
												<strong>{ag.name}</strong>
											</span>
											<span
												class="cnd-num cnd-agenda-val"
												class:met={prog.met}
												title={`${viewedPlayer.name}'s progress toward ${ag.name}: ${prog.current} / ${prog.target}`}
											>
												{Math.min(prog.current, prog.target)}/{prog.target}
											</span>
										</div>
										<div class="cnd-agenda-desc">{cleanAgendaDescription(ag.description)}</div>
										<div class="cnd-prog-bar">
											<div
												class="cnd-prog-fill"
												class:met={prog.met}
												style={`width:${Math.min(100, Math.round((prog.current / prog.target) * 100))}%;`}
											></div>
										</div>
									</div>
								{/each}

								{#if vc.completedBy.length > 0}
									<div class="cnd-vc-owners" title="Civilizations with a Victory Marker on this card">
										<GameIcon kind="victory" size={13} />
										{#each vc.completedBy as seat (seat)}
											{@const owner = gameState.players[seat]}
											{#if owner}
												<span class="cnd-owner-chip">
													<CivEmblem leader={owner.leader} color={getPlayerColor(owner, preferences)} size={16} />
													{owner.name}
												</span>
											{/if}
										{/each}
									</div>
								{/if}
							</div>
						{/if}
					{/each}
				</div>

			<!-- WORLD WONDERS MARKET -->
			{:else if activeDrawer === "wonders"}
				<div class="cnd-wonder-stack">
					{#each ALL_WONDER_CATEGORIES as cat (cat)}
						{@const slot = gameState.wonderMarket[cat]}
						{@const wDef = slot.wonderId ? WONDER_BY_ID[slot.wonderId] : null}
						{@const cMeta = WONDER_CATEGORY_META[cat]}
						{@const deckLeft = gameState.wonderDecks[cat].length}
						{@const catKind = categoryIconKind(cat)}
						<div
							class="cnd-card-box cnd-framed-card cnd-wonder-card"
							class:has-deck={deckLeft > 0}
							data-wonder-cat={cat}
							style={`--w-col:${cMeta.colorVar}; --card-tint:${cMeta.colorVar};`}
						>
							<div class="cnd-box-head">
								<span class="cnd-w-cat" title={`${cMeta.label} World Wonder deck`}>
									{#if catKind === "cultural"}
										<Palette size={12} />
									{:else if catKind === "economic"}
										<Coins size={12} />
									{:else if catKind === "military"}
										<Swords size={12} />
									{:else}
										<FlaskConical size={12} />
									{/if}
									<span>{cMeta.label}</span>
								</span>

								<div class="cnd-w-head-right">
									{#if wDef}
										<span class="cnd-era-pill" title={eraTooltip(wDef.era)}>{wDef.era}</span>
									{/if}
									<span
										class="cnd-deck-badge cnd-num"
										data-wonder-deck-count={cat}
										title={deckLeft > 0
											? `${deckLeft} more ${cMeta.label} Wonder${deckLeft === 1 ? "" : "s"} stacked face-down in this deck`
											: `No face-down Wonders remaining in the ${cMeta.label} deck`}
										aria-label={`${deckLeft} more wonders stacked in the ${cMeta.label} deck`}
									>
										<Layers size={11} />
										{deckLeft}
									</span>
								</div>
							</div>

							{#if wDef}
								{@const afford = canAffordMarketWonder(gameState, viewedPlayer.seat, cat)}
								{@const affordabilityLabel = afford.production < afford.cost
									? `Need ${afford.cost - afford.production}`
									: afford.hasWonderlessCity ? "Affordable" : "Needs a free city"}
								<div class="cnd-w-main">
									<WonderArt wonderId={wDef.id} category={cat} size="md" />
									<div class="cnd-w-info">
										<strong class="cnd-serif cnd-w-title">{wDef.name}</strong>
										<div class="cnd-w-meta">
											<span
												class="cnd-badge-gold cnd-num"
												title={`Fixed printed cost ${afford.printedCost}. Discount ${afford.discount} lowers the cost to ${afford.cost}; it does not add Production.`}
											>
												<Hammer size={10} />
												Printed {afford.printedCost}
											</span>
											{#if afford.discount > 0}
												<span
													class="cnd-done-pill cnd-num"
													title={`Discount ${afford.discount}: market ${slot.discount} + player ${viewedPlayer.wonderDiscountBonus}. Printed ${afford.printedCost} − discount ${afford.discount} = cost ${afford.cost}.`}
												>
													Discount −{afford.discount}
												</span>
											{/if}
											{#each wDef.resources as res (res)}
												<span
													class="cnd-res-chip"
													title={`${RESOURCE_META[res].label}: spend an owned token for +2 Production (+3 for Wilhelmina) toward ${wDef.name}; a controlled Natural Wonder of this type is reusable, not consumed.`}
												>
													<ResourceIcon resource={res} size={11} />
													<span>{RESOURCE_META[res].label}</span>
												</span>
											{/each}
										</div>
										<p class="cnd-w-desc">{wDef.description}</p>
									</div>
								</div>
								<div
									class="cnd-w-affordability"
									data-wonder-affordability={cat}
									data-production={afford.production}
									data-cost={afford.cost}
									data-printed-cost={afford.printedCost}
									data-discount={afford.discount}
									title={`Potential total for ${viewedPlayer.name} using the current Industry slot/card, all eligible owned Resource tokens, matching reusable Natural Wonder resources, and all available Industry Trade Tokens. This is all available Production, not a selected payment. Printed cost ${afford.printedCost} − market/player discount ${afford.discount} = cost ${afford.cost}. Discounts reduce cost, never add Production. Not a stored Production balance. Building still requires a normal turn and a free city (a city without a Wonder).`}
								>
									<div class="cnd-w-affordability-label">
										<span>Potential Production <strong class="cnd-num">{afford.production}</strong> / Cost <strong class="cnd-num">{afford.cost}</strong></span>
										<strong class:affordable={afford.affordable}>{affordabilityLabel}</strong>
									</div>
									<div
										class="cnd-prog-bar"
										role="meter"
										aria-label={`${wDef.name} potential Production`}
										aria-valuemin={0}
										aria-valuemax={afford.cost}
										aria-valuenow={Math.min(afford.production, afford.cost)}
										aria-valuetext={`${afford.production} potential Production against discounted cost ${afford.cost} (printed ${afford.printedCost}, discount ${afford.discount}). ${affordabilityLabel}.`}
									>
										<div
											class="cnd-prog-fill"
											class:met={afford.affordable}
											style:width={`${afford.cost === 0 ? 100 : Math.min(100, (afford.production / afford.cost) * 100)}%`}
										></div>
									</div>
								</div>
								{#if canAct && afford.affordable && onBuildWonder}
									<button
										type="button"
										class="cnd-btn cnd-btn-sm cnd-btn-primary cnd-w-build-btn"
										data-drawer-build-wonder={cat}
										title={`Open Industry with an affordable payment for ${wDef.name}, preserving Resource tokens first. Available Production ${afford.production} / Cost ${afford.cost}`}
										onclick={() => onBuildWonder(cat)}
									>
										<Hammer size={12} />
										<span>Build Wonder · Industry</span>
										<span class="cnd-w-build-prod cnd-num">{afford.production}/{afford.cost}</span>
									</button>
								{/if}
							{:else}
								<p class="cnd-dim cnd-w-empty">Deck exhausted.</p>
							{/if}
						</div>
					{/each}
				</div>

			<!-- PLAYERS & DIPLOMACY -->
			{:else if activeDrawer === "players"}
				<div class="cnd-stack">
					{#each gameState.players as p (p.seat)}
						{@const lDef = LEADER_BY_ID[p.leader]}
						{@const pCol = getPlayerColor(p, preferences)}
						{@const pRes = getPlayerControlledResources(gameState, p.seat)}
						{@const pNw = countPlayerNaturalWonders(gameState, p.seat)}
						{@const pNatural = getPlayerNaturalWonderResources(gameState, p.seat)}
						{@const pGov = p.government ? GOVERNMENTS[p.government] : null}
						{@const cityCount = countPlayerCities(gameState, p.seat)}
						{@const matureCount = countPlayerMatureCities(p.seat)}
						{@const distCount = countPlayerDistricts(gameState, p.seat)}
						{@const fortCount = countPlayerForts(gameState, p.seat)}
						{@const ctrlCount = countPlayerControlTokens(gameState, p.seat)}
						{@const tokenCount = p.focusRow.reduce((sum, s) => sum + s.tradeTokens, 0)}
						{@const vcCount = getPlayerVictoryCardCount(gameState, p.seat)}
						<div
							class="cnd-card-box cnd-framed-card cnd-player-card"
							data-player-card={p.seat}
							style={`--p-col:${pCol}; --card-tint:${pCol};`}
							class:highlight={p.seat === gameState.activePlayer}
						>
							<div class="cnd-box-head">
								<div class="cnd-p-identity">
									<CivEmblem
										leader={p.leader}
										color={pCol}
										size={28}
										active={p.seat === gameState.activePlayer && !gameState.ended}
									/>
									{#if colorBlind}
										<PlayerSymbolBadge seat={p.seat} {preferences} color={pCol} size={16} />
									{/if}
									<div class="cnd-p-names">
										<strong class="cnd-serif" title={lDef.name}>{lDef.civilization}</strong>
										{#if showPlayerAccounts}
											<PlayerIdentity seat={p.seat} name={p.name} avatar={avatars[p.seat]} {preferences} {profiles} />
										{:else}
											<span class="cnd-p-leader">{lDef.name}</span>
										{/if}
									</div>
								</div>
								<span
									class="cnd-badge-gold cnd-num"
									title={`${vcCount} of 4 Victory Cards claimed (${p.name} wins at 4 of 5).`}
									aria-label={`${vcCount} of 4 Victory Cards`}
								>
									<GameIcon kind="victory" size={14} />
									{vcCount}/4
								</span>
							</div>

							<!-- Crisp Icon+Value Stat Pills -->
							<div class="cnd-p-stat-grid">
								<span
									class="cnd-stat-pill cnd-stat-tech"
									title={`Tech Dial: ${p.techDial}/24 · Tech Level ${TIER_ROMAN[p.techLevel]} (unlocks Focus Card upgrades at steps 3, 6, 10, 14, 19, 24).`}
									aria-label={`Tech ${p.techDial}, Level ${TIER_ROMAN[p.techLevel]}`}
								>
									<GameIcon kind="tech" size={16} />
									<strong class="cnd-num">{p.techDial}</strong>
									<span class="cnd-stat-sub">{TIER_ROMAN[p.techLevel]}</span>
								</span>

								<span
									class="cnd-stat-pill"
									title={`Cities: ${cityCount} (${matureCount} Mature: Capitals, Cities with a Wonder, or Cities adjacent to a friendly District deploy Armies & Caravans).`}
									aria-label={`${cityCount} Cities`}
								>
									<GameIcon kind="city" size={16} />
									<strong class="cnd-num">{cityCount}</strong>
								</span>

								<span
									class="cnd-stat-pill"
									title={`Districts: ${distCount} / 5 built (activate during District Event Dial sections).`}
									aria-label={`${distCount} Districts`}
								>
									<GameIcon kind="district" size={16} />
									<strong class="cnd-num">{distCount}</strong>
								</span>

								<span
									class="cnd-stat-pill"
									title={`Forts: ${fortCount} controlled (Forts count toward the 2 continuous Fort Victory Cards).`}
									aria-label={`${fortCount} Forts`}
								>
									<GameIcon kind="fort" size={16} />
									<strong class="cnd-num">{fortCount}</strong>
								</span>

								<span
									class="cnd-stat-pill"
									title={`Control Tokens: ${ctrlCount} / ${p.maxControlTokens} on the map.`}
									aria-label={`${ctrlCount} Control Tokens`}
								>
									<GameIcon kind="control" size={16} />
									<strong class="cnd-num">{ctrlCount}</strong>
								</span>

								<span
									class="cnd-stat-pill cnd-stat-gold"
									title={`Trade Tokens: ${tokenCount} stored across Focus Cards (max 3 per card; spend for extra power, Production, or Combat boosts).`}
									aria-label={`${tokenCount} Trade Tokens`}
								>
									<GameIcon kind="trade" size={16} />
									<strong class="cnd-num">{tokenCount}</strong>
								</span>
							</div>

							<div class="cnd-p-ability" title={`Civilization ability for ${lDef.name} (${lDef.civilization})`}>
								<Sparkles size={12} class="cnd-p-ab-ico" />
								<span><strong>{lDef.abilityName}:</strong> {lDef.abilityDescription}</span>
							</div>

							{#if pGov}
								<div class="cnd-p-line" title={`Active Government: ${pGov.description}`}>
									<Crown size={12} class="cnd-ico-gold" />
									<span><strong>{pGov.name}</strong> (+{pGov.bonus} {pGov.focusType})</span>
								</div>
							{/if}

							{#if pRes.length > 0 || pNw > 0}
								<div class="cnd-p-tags">
									{#each pRes as r, idx (`${r}-${idx}`)}
										<span
											class="cnd-res-chip"
											title={`Owned ${RESOURCE_META[r].label} token: spend for +${p.leader === "wilhelmina" ? 3 : 2} Production toward a matching World Wonder; returned to supply.`}
										>
											<ResourceIcon resource={r} size={11} />
											{RESOURCE_META[r].label}
										</span>
									{/each}
									{#if pNw > 0}
										<span
											class="cnd-badge-gold"
											title={`${pNw} controlled Natural Wonder${pNw > 1 ? "s" : ""}: reusable matching types (${pNatural.map((r) => RESOURCE_META[r].label).join(", ") || "none"}), never consumed. +${p.leader === "wilhelmina" ? 3 : 2} Production each only toward Wonders accepting that type.`}
										>
											<Mountain size={11} /> Reusable: {pNatural.map((r) => RESOURCE_META[r].label).join(", ") || `${pNw} Natural`}
										</span>
									{/if}
								</div>
							{/if}

							{#if p.wonders.length > 0}
								<div class="cnd-p-tags">
									{#each p.wonders as wId (wId)}
										{@const wObj = WONDER_BY_ID[wId]}
										<span class="cnd-wonder-pill" title={wObj ? `${wObj.name}: ${wObj.description}` : wId}>
											<GameIcon kind="wonder" size={13} />
											{wObj?.name ?? wId}
										</span>
									{/each}
								</div>
							{/if}

							{#if p.diplomacy.length > 0}
								<div class="cnd-p-dip">
									<div class="cnd-p-dip-head" title="Active Diplomacy & City-State cards">
										<Handshake size={12} />
										<strong>Diplomacy ({p.diplomacy.length})</strong>
									</div>
									{#each p.diplomacy as dip (dip.id)}
										<div class="cnd-dip-item" title={dip.description}>
											<span class="cnd-dip-name">{dip.name}:</span> {dip.description}
										</div>
									{/each}
								</div>
							{/if}
						</div>
					{/each}
				</div>

			<!-- ACTION JOURNAL (Clash-inspired grouped turns, round dividers & structured event cards) -->
			{:else if activeDrawer === "journal"}
				{#snippet richSegments(segments: readonly JournalTextSegment[])}
					{#each segments as seg, sIdx (sIdx)}
						{#if seg.kind === "coord" && onFocusCoord}
							<button
								type="button"
								class="cnd-j-coord cnd-num"
								title={`Focus map on ${seg.label}`}
								onclick={() => onFocusCoord(seg.coord)}
							>
								{seg.label}
							</button>
						{:else if seg.kind === "coord"}
							<span class="cnd-j-coord-static cnd-num">{seg.label}</span>
						{:else}
							{seg.text}
						{/if}
					{/each}
				{/snippet}

				<div class="cnd-j-filters">
					<button
						type="button"
						class="cnd-btn cnd-btn-sm"
						class:cnd-btn-primary={journalFilter === "all"}
						onclick={() => (journalFilter = "all")}
					>
						All ({allJournalBlocks.length})
					</button>
					<button
						type="button"
						class="cnd-btn cnd-btn-sm"
						class:cnd-btn-primary={journalFilter === "move"}
						onclick={() => (journalFilter = "move")}
					>
						Turns
					</button>
					<button
						type="button"
						class="cnd-btn cnd-btn-sm"
						class:cnd-btn-primary={journalFilter === "event"}
						onclick={() => (journalFilter = "event")}
					>
						Events
					</button>
				</div>

				<div class="cnd-journal-list">
					{#each journalBlocks as block, bIdx (block.id)}
						{@const prevBlock = bIdx > 0 ? journalBlocks[bIdx - 1] : null}
						{#if !prevBlock || prevBlock.round !== block.round}
							<div class="cnd-j-round" class:first={bIdx === 0}>
								<span>{block.round === 0 ? "Setup" : `Round ${block.round}`}</span>
							</div>
						{/if}

						{@const blockPlayer = block.playerSeat !== undefined ? gameState.players[block.playerSeat] : undefined}
						{@const blockColor = blockPlayer ? getPlayerColor(blockPlayer, preferences) : undefined}
						<article
							class="cnd-j-block"
							class:is-turn={block.kind === "turn"}
							class:is-event={block.kind === "eventDial" || block.kind === "event"}
							class:is-victory={block.kind === "gameEnd"}
							class:is-drop={block.kind === "drop"}
							style={blockColor ? `--j-accent:${blockColor};` : undefined}
						>
							<header class="cnd-j-head">
								{#if block.kind === "turn" && blockPlayer && blockColor}
									<CivEmblem leader={blockPlayer.leader} color={blockColor} size={17} />
									{#if colorBlind}
										<PlayerSymbolBadge seat={blockPlayer.seat} {preferences} color={blockColor} size={13} />
									{/if}
									<strong class="cnd-j-actor">{blockPlayer.name}</strong>
									<span class="cnd-j-sep" aria-hidden="true">·</span>
									{#if block.focusType}
										<span class="cnd-j-focus-tag" style={`--f-col:${FOCUS_META[block.focusType].colorVar};`}>
											{FOCUS_META[block.focusType].label}
										</span>
									{:else}
										<span class="cnd-j-title">{block.title}</span>
									{/if}
								{:else if block.kind === "eventDial"}
									<span class="cnd-j-ev-icons">
										{#if block.eventIcons && block.eventIcons.length > 0}
											{#each block.eventIcons as ic, icIdx (`${ic}-${icIdx}`)}
												<GameIcon
													kind={ic === "barbarianSpawn" || ic === "barbarianMove" ? "combat" : ic}
													size={14}
												/>
											{/each}
										{:else}
											<Compass size={14} />
										{/if}
									</span>
									<strong class="cnd-j-title">{block.title}</strong>
								{:else if block.kind === "gameEnd"}
									<Crown size={15} class="cnd-j-ico-gold" />
									<strong class="cnd-j-title">{block.title}</strong>
								{:else if block.kind === "draft"}
									<Users size={14} class="cnd-j-ico-gold" />
									<strong class="cnd-j-title">{block.title}</strong>
								{:else}
									<BookOpen size={14} class="cnd-dim" />
									<strong class="cnd-j-title">{block.title}</strong>
								{/if}

								{#if block.badge}
									<span class="cnd-j-badge cnd-num">{block.badge}</span>
								{/if}

								{#if onReplayFromLogIndex && block.replayIndex >= 1}
									<button
										type="button"
										class="cnd-j-replay"
										aria-label="Replay from here"
										title="Replay from this action"
										onclick={() => onReplayFromLogIndex(block.replayIndex)}
									>
										<Play size={12} />
									</button>
								{/if}
							</header>

							<div class="cnd-j-rows">
								{#each block.rows as row (row.id)}
									<div
										class="cnd-j-row"
										class:tone-accent={row.tone === "accent"}
										class:tone-danger={row.tone === "danger"}
										class:tone-victory={row.tone === "victory"}
									>
										{#if row.wonderMarket}
											<div class="cnd-j-wonder-grid">
												{#each row.wonderMarket as wm (wm.category)}
													{@const catMeta = WONDER_CATEGORY_META[wm.category]}
													<div class="cnd-j-wonder-item" style={`--w-col:${catMeta.colorVar};`}>
														<span class="cnd-j-wonder-cat">
															<span class="cnd-j-wonder-dot"></span>
															{wm.categoryLabel}
														</span>
														{#if wm.kind === "discount"}
															<span class="cnd-j-pill neutral cnd-num">−1 Cost ({wm.discount})</span>
														{:else}
															<span class="cnd-j-wonder-name">
																<span class="cnd-j-wonder-verb">{wm.kind === "cycled" ? "→" : "+"}</span>
																{wm.wonderName}
															</span>
														{/if}
													</div>
												{/each}
											</div>
										{:else if row.combat}
											<div class="cnd-j-combat-line">
												<Swords size={13} class={row.combat.won ? "cnd-j-ico-win" : "cnd-j-ico-loss"} />
												<span class="cnd-j-row-text">
													{@render richSegments(row.segments)}
												</span>
											</div>
											<div class="cnd-j-pills">
												<span class="cnd-j-pill cnd-num" class:gain={row.combat.won} class:loss={!row.combat.won}>
													{row.combat.attackerScore} vs {row.combat.defenderScore}
												</span>
												{#if row.combat.attackerBoosts > 0}
													<span class="cnd-j-pill gain cnd-num">+{row.combat.attackerBoosts} Combat</span>
												{/if}
												{#if row.combat.attackerRerolls > 0}
													<span class="cnd-j-pill gold cnd-num">Reroll ×{row.combat.attackerRerolls}</span>
												{/if}
												{#if row.combat.defenderBoosts > 0}
													<span class="cnd-j-pill loss cnd-num">Def +{row.combat.defenderBoosts}</span>
												{/if}
												{#if row.combat.defenderRerolls > 0}
													<span class="cnd-j-pill loss cnd-num">Def Reroll ×{row.combat.defenderRerolls}</span>
												{/if}
											</div>
										{:else}
											<div class="cnd-j-row-line">
												{#if row.actorSeat !== undefined}
													{@const rowPlayer = gameState.players[row.actorSeat]}
													{#if rowPlayer}
														{@const rCol = getPlayerColor(rowPlayer, preferences)}
														<span class="cnd-j-inline-actor">
															<CivEmblem leader={rowPlayer.leader} color={rCol} size={14} />
															{#if colorBlind}
																<PlayerSymbolBadge seat={rowPlayer.seat} {preferences} color={rCol} size={12} />
															{/if}
															<strong>{rowPlayer.name}</strong>
														</span>
													{/if}
												{/if}
												<span class="cnd-j-row-text">
													{@render richSegments(row.segments)}
												</span>
											</div>
											{#if row.pills && row.pills.length > 0}
												<div class="cnd-j-pills">
													{#each row.pills as pill, pIdx (`${pill.label}-${pIdx}`)}
														<span
															class="cnd-j-pill cnd-num"
															class:gain={pill.tone === "gain"}
															class:loss={pill.tone === "loss"}
															class:gold={pill.tone === "gold"}
															class:neutral={pill.tone === "neutral"}
														>
															{pill.label}
														</span>
													{/each}
												</div>
											{/if}
										{/if}
									</div>
								{/each}
							</div>
						</article>
					{/each}
				</div>
			{/if}
		</div>
	</aside>
{/if}

<style>
	.cnd-drawer {
		position: absolute;
		top: 0;
		right: 0;
		bottom: 0;
		width: min(410px, 100%);
		display: flex;
		flex-direction: column;
		background: var(--cnd-bg-panel-solid);
		border-left: 1px solid var(--cnd-border);
		box-shadow: var(--cnd-shadow-lg);
		z-index: 45;
		overflow: hidden;
		border-radius: 8px 0 0 8px;
		animation: drawer-arrive 200ms ease-out;
	}

	/* Visibility (rather than unmounting) keeps scroll and local selections intact. */
	.cnd-drawer.minimized {
		visibility: hidden;
		pointer-events: none;
	}

	.cnd-drawer-head {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 20px;
		border-bottom: 1px solid var(--cnd-border-subtle);
		background: var(--cnd-bg-panel);
		flex-shrink: 0;
	}

	.cnd-drawer-head h3 {
		margin: 0;
		font-size: 23px;
		font-weight: 400;
		line-height: 1.2;
	}

	.cnd-drawer-head :global(.cnd-ico-gold),
	.cnd-drawer-body :global(.cnd-ico-gold) {
		color: var(--cnd-gold-bright);
		flex-shrink: 0;
	}

	.cnd-ml-auto {
		margin-left: auto;
	}

	.cnd-drawer-body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 20px 18px calc(28px + var(--cnd-panel-shelf-height, 0px));
		display: flex;
		flex-direction: column;
		gap: 20px;
		overscroll-behavior: contain;
	}

	.cnd-stack {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}

	.cnd-wonder-stack {
		display: flex;
		flex-direction: column;
		gap: 20px;
		padding-bottom: 4px;
	}

	/* Collection cards: quiet paper-like surfaces, a single rule, and room for the rules. */
	.cnd-card-box {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 17px;
		border-radius: 7px;
		background: var(--cnd-bg-elevated);
		border: 1px solid var(--cnd-border);
		font-size: 13px;
		line-height: 1.5;
	}

	.cnd-framed-card {
		border-top-color: color-mix(in srgb, var(--card-tint, var(--cnd-gold)) 55%, var(--cnd-border));
	}

	.cnd-card-box.highlight {
		border-color: var(--cnd-border-strong);
		background: color-mix(in srgb, var(--cnd-gold) 5%, var(--cnd-bg-elevated));
	}

	.cnd-box-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		flex-wrap: wrap;
	}

	/* Event Dial */
	.cnd-dial-visual {
		display: flex;
		justify-content: center;
		padding: 4px 0 10px;
	}

	.cnd-event-line {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		line-height: 1.55;
		color: var(--cnd-text-muted);
	}

	.cnd-event-line strong {
		color: var(--cnd-text);
	}

	.cnd-event-ico {
		display: inline-flex;
		align-items: center;
		margin-top: 3px;
		flex-shrink: 0;
	}

	/* Victory Cards */
	.cnd-vc-summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: 13px;
		color: var(--cnd-text-muted);
		gap: 10px;
		flex-wrap: wrap;
		padding-bottom: 14px;
		border-bottom: 1px solid var(--cnd-border-subtle);
	}

	.cnd-vc-viewer {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		color: var(--cnd-text);
	}

	.cnd-vc-head {
		margin-bottom: 2px;
	}

	.cnd-hold-pill {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 2px 8px;
		border-radius: 5px;
		background: color-mix(in srgb, var(--cnd-focus-military) 18%, transparent);
		border: 1px solid color-mix(in srgb, var(--cnd-focus-military) 55%, transparent);
		color: color-mix(in srgb, var(--cnd-focus-military) 78%, var(--cnd-text));
		font-size: 11.5px;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}

	.cnd-or-divider {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 4px 0;
		color: var(--cnd-text-dim);
		font-size: 10px;
		font-weight: 600;
		letter-spacing: 0.14em;
	}

	.cnd-or-divider::before,
	.cnd-or-divider::after {
		content: "";
		flex: 1;
		height: 1px;
		background: var(--cnd-border-subtle);
	}

	.cnd-badge-gold {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 2px 8px;
		border-radius: 5px;
		background: var(--cnd-gold-soft);
		border: 1px solid color-mix(in srgb, var(--cnd-gold) 30%, transparent);
		color: var(--cnd-gold-bright);
		font-size: 12px;
		font-weight: 600;
	}

	.cnd-badge-info {
		padding: 2px 8px;
		border-radius: 5px;
		background: color-mix(in srgb, var(--cnd-info) 18%, transparent);
		border: 1px solid color-mix(in srgb, var(--cnd-info) 30%, transparent);
		color: color-mix(in srgb, var(--cnd-info) 78%, var(--cnd-text));
		font-size: 12px;
		font-weight: 700;
	}

	.cnd-done-pill {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 2px 8px;
		border-radius: 5px;
		background: color-mix(in srgb, var(--cnd-success) 18%, transparent);
		border: 1px solid color-mix(in srgb, var(--cnd-success) 30%, transparent);
		color: var(--cnd-success);
		font-size: 12px;
		font-weight: 600;
	}

	.cnd-agenda-row {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.cnd-agenda-top {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 6px;
	}

	.cnd-agenda-name {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		font-size: 17px;
		color: var(--cnd-text);
		font-family: var(--cnd-font-display);
		line-height: 1.3;
	}

	.cnd-agenda-name strong {
		font-weight: 400;
	}

	.cnd-agenda-ico {
		display: inline-flex;
		align-items: center;
		color: var(--cnd-gold-bright);
		flex-shrink: 0;
	}

	.cnd-agenda-val {
		font-size: 13px;
		font-weight: 700;
		color: var(--cnd-text-muted);
		flex-shrink: 0;
	}

	.cnd-agenda-val.met {
		color: var(--cnd-success);
		font-weight: 600;
	}

	.cnd-agenda-desc {
		font-size: 13px;
		color: var(--cnd-text-muted);
		line-height: 1.55;
	}

	.cnd-prog-bar {
		width: 100%;
		height: 4px;
		border-radius: 5px;
		background: var(--cnd-border-subtle);
		border: 0;
		overflow: hidden;
	}

	.cnd-prog-fill {
		height: 100%;
		background: var(--cnd-gold);
		border-radius: 5px;
	}

	.cnd-prog-fill.met {
		background: var(--cnd-success);
	}

	.cnd-vc-owners {
		display: flex;
		align-items: center;
		gap: 6px;
		flex-wrap: wrap;
		padding-top: 12px;
		border-top: 1px solid var(--cnd-border-subtle);
		font-size: 12.5px;
	}

	.cnd-owner-chip,
	.cnd-res-chip,
	.cnd-wonder-pill {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 2px 8px;
		border-radius: 5px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border-subtle);
		font-size: 12px;
		font-weight: 600;
	}

	.cnd-wonder-pill {
		color: var(--cnd-gold-bright);
		border-color: color-mix(in srgb, var(--cnd-gold) 45%, transparent);
	}

	/* World Wonders Market — Stacked Deck Cards */
	.cnd-wonder-card {
		z-index: 1;
	}

	.cnd-wonder-card.has-deck::after {
		content: "";
		position: absolute;
		left: 7px;
		right: 7px;
		top: 100%;
		height: 4px;
		border-radius: 0 0 5px 5px;
		background: var(--cnd-card-stack-bg);
		border: 1px solid var(--cnd-border);
		border-top: 0;
		pointer-events: none;
	}

	.cnd-w-cat {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		font-size: 10px;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.12em;
		color: color-mix(in srgb, var(--w-col) 78%, var(--cnd-text));
	}

	.cnd-w-head-right {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}

	.cnd-era-pill {
		padding: 2px 7px;
		border-radius: 4px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border-subtle);
		font-size: 11.5px;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--cnd-text-muted);
	}

	.cnd-deck-badge {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 2px 7px;
		border-radius: 5px;
		background: color-mix(in srgb, var(--w-col) 15%, var(--cnd-bg-subtle));
		border: 1px solid color-mix(in srgb, var(--w-col) 40%, var(--cnd-border));
		color: var(--cnd-text);
		font-size: 12px;
		font-weight: 600;
	}

	.cnd-w-main {
		display: flex;
		align-items: flex-start;
		gap: 14px;
	}

	.cnd-w-info {
		display: flex;
		flex-direction: column;
		gap: 9px;
		min-width: 0;
		flex: 1;
	}

	.cnd-w-title {
		font-size: 20px;
		line-height: 1.2;
		color: var(--cnd-text);
		font-weight: 400;
	}

	.cnd-w-meta {
		display: flex;
		align-items: center;
		gap: 5px;
		flex-wrap: wrap;
	}

	.cnd-w-desc {
		margin: 0;
		font-size: 13px;
		color: var(--cnd-text-muted);
		line-height: 1.55;
	}

	.cnd-w-empty {
		margin: 2px 0 0;
		font-size: 13px;
	}

	.cnd-w-affordability {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding-top: 12px;
		border-top: 1px solid var(--cnd-border-subtle);
	}

	.cnd-w-affordability-label {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		flex-wrap: wrap;
		gap: 5px 10px;
		font-size: 12px;
		color: var(--cnd-text-muted);
	}

	.cnd-w-affordability-label strong {
		font-weight: 600;
		color: var(--cnd-text);
	}

	.cnd-w-affordability-label strong.affordable {
		color: var(--cnd-success);
	}

	.cnd-w-build-btn {
		width: 100%;
		justify-content: space-between;
		margin-top: 6px;
		min-height: 36px;
	}

	.cnd-w-build-prod {
		padding: 1px 6px;
		border-radius: 5px;
		background: var(--cnd-bg-subtle);
		font-size: 11.5px;
		font-weight: 600;
	}

	/* Players & Diplomacy */
	.cnd-p-identity {
		display: flex;
		align-items: center;
		gap: 9px;
		min-width: 0;
	}

	.cnd-p-names {
		display: flex;
		flex-direction: column;
		min-width: 0;
		line-height: 1.4;
		gap: 3px;
	}

	.cnd-p-names strong {
		font-size: 18px;
		color: var(--cnd-text);
		font-weight: 400;
	}

	.cnd-p-leader {
		font-size: 12.5px;
		color: var(--cnd-text-muted);
	}

	.cnd-p-stat-grid {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		padding: 12px 0;
		border-top: 1px solid var(--cnd-border-subtle);
		border-bottom: 1px solid var(--cnd-border-subtle);
	}

	.cnd-stat-pill {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 3px 8px;
		border-radius: 6px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border-subtle);
		font-size: 13px;
		color: var(--cnd-text-muted);
	}

	.cnd-stat-pill strong {
		color: var(--cnd-text);
		font-weight: 600;
	}

	.cnd-stat-sub {
		font-size: 11.5px;
		font-weight: 700;
		opacity: 0.88;
	}

	.cnd-stat-tech {
		color: color-mix(in srgb, var(--cnd-focus-science) 72%, var(--cnd-text));
		border-color: color-mix(in srgb, var(--cnd-focus-science) 38%, var(--cnd-border-subtle));
	}

	.cnd-stat-gold {
		color: var(--cnd-gold-bright);
		border-color: color-mix(in srgb, var(--cnd-gold) 36%, var(--cnd-border-subtle));
	}

	.cnd-p-ability {
		display: flex;
		align-items: flex-start;
		gap: 7px;
		font-size: 13px;
		color: var(--cnd-text-muted);
		line-height: 1.55;
	}

	.cnd-p-ability :global(.cnd-p-ab-ico) {
		color: var(--cnd-gold-bright);
		margin-top: 3px;
		flex-shrink: 0;
	}

	.cnd-p-ability strong {
		color: var(--cnd-text);
	}

	.cnd-p-line {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 13px;
		color: var(--cnd-text-muted);
	}

	.cnd-p-line strong {
		color: var(--cnd-text);
	}

	.cnd-p-tags {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.cnd-p-dip {
		display: flex;
		flex-direction: column;
		gap: 5px;
		font-size: 13px;
		color: var(--cnd-text-muted);
	}

	.cnd-p-dip-head {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		color: var(--cnd-text);
	}

	.cnd-dip-item {
		padding: 9px 10px;
		border-radius: 6px;
		background: var(--cnd-bg-subtle);
		border: 0;
		line-height: 1.5;
	}

	.cnd-dip-name {
		color: var(--cnd-text);
		font-weight: 700;
	}

	/* Journal (Clash-inspired grouped timeline) */
	.cnd-j-filters {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
		margin-bottom: 4px;
	}

	.cnd-journal-list {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.cnd-j-round {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 8px;
		padding-top: 10px;
		border-top: 1px solid var(--cnd-border-subtle);
		font-size: 10.5px;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.12em;
		color: var(--cnd-text-dim);
	}

	.cnd-j-round.first {
		margin-top: 0;
		padding-top: 2px;
		border-top: none;
	}

	.cnd-j-block {
		--j-accent: var(--cnd-border);
		padding: 10px 12px;
		border-radius: 7px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border-subtle);
		border-left: 3px solid var(--j-accent);
		font-size: 12.5px;
	}

	.cnd-j-block.is-turn {
		background: color-mix(in srgb, var(--j-accent) 5%, var(--cnd-bg-subtle));
	}

	.cnd-j-block.is-event {
		--j-accent: var(--cnd-gold);
		background: color-mix(in srgb, var(--cnd-gold) 7%, var(--cnd-bg-subtle));
	}

	.cnd-j-block.is-victory {
		--j-accent: var(--cnd-gold-bright);
		background: color-mix(in srgb, var(--cnd-gold) 12%, var(--cnd-bg-subtle));
		border-color: color-mix(in srgb, var(--cnd-gold) 40%, var(--cnd-border-subtle));
	}

	.cnd-j-block.is-drop {
		--j-accent: var(--cnd-danger);
		background: color-mix(in srgb, var(--cnd-danger) 6%, var(--cnd-bg-subtle));
	}

	.cnd-j-head {
		display: flex;
		align-items: center;
		gap: 6px;
		padding-bottom: 7px;
		margin-bottom: 7px;
		border-bottom: 1px solid color-mix(in srgb, var(--cnd-border-subtle) 75%, transparent);
		min-height: 24px;
	}

	.cnd-j-actor,
	.cnd-j-title {
		font-size: 12.5px;
		font-weight: 700;
		color: var(--cnd-text);
		line-height: 1.2;
	}

	.cnd-j-sep {
		color: var(--cnd-text-dim);
		font-weight: 600;
	}

	.cnd-j-focus-tag {
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.03em;
		padding: 1px 6px;
		border-radius: 4px;
		color: var(--f-col, var(--cnd-text));
		background: color-mix(in srgb, var(--f-col, var(--cnd-text)) 14%, transparent);
		border: 1px solid color-mix(in srgb, var(--f-col, var(--cnd-text)) 32%, transparent);
	}

	.cnd-j-ev-icons {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		color: var(--cnd-gold-bright);
	}

	.cnd-j-badge {
		font-size: 10.5px;
		font-weight: 600;
		color: var(--cnd-text-dim);
		padding: 1px 5px;
		border-radius: 4px;
		background: var(--cnd-bg-panel);
		border: 1px solid var(--cnd-border-subtle);
	}

	.cnd-j-replay {
		margin-left: auto;
		width: 24px;
		height: 24px;
		padding: 0;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border-radius: 5px;
		border: 1px solid transparent;
		background: transparent;
		color: var(--cnd-text-dim);
		cursor: pointer;
		flex-shrink: 0;
		transition:
			opacity 140ms ease,
			color 140ms ease,
			background 140ms ease,
			border-color 140ms ease;
	}

	@media (hover: hover) and (pointer: fine) {
		.cnd-j-replay {
			opacity: 0.35;
		}
		.cnd-j-block:hover .cnd-j-replay,
		.cnd-j-replay:focus-visible {
			opacity: 1;
		}
	}

	.cnd-j-replay:hover,
	.cnd-j-replay:focus-visible {
		color: var(--cnd-accent-sea-bright);
		background: var(--cnd-bg-panel);
		border-color: var(--cnd-border);
	}

	.cnd-j-rows {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.cnd-j-row {
		display: flex;
		flex-direction: column;
		gap: 4px;
		color: var(--cnd-text-muted);
		line-height: 1.45;
	}

	.cnd-j-row + .cnd-j-row {
		padding-top: 6px;
		border-top: 1px dashed color-mix(in srgb, var(--cnd-border-subtle) 65%, transparent);
	}

	.cnd-j-row.tone-danger .cnd-j-row-text {
		color: var(--cnd-danger);
	}

	.cnd-j-row.tone-victory .cnd-j-row-text {
		color: var(--cnd-gold-bright);
		font-weight: 600;
	}

	.cnd-j-row-line,
	.cnd-j-combat-line {
		display: flex;
		align-items: baseline;
		flex-wrap: wrap;
		gap: 5px;
	}

	.cnd-j-combat-line {
		align-items: center;
	}

	.cnd-j-inline-actor {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--cnd-text);
		font-size: 12px;
		margin-right: 2px;
	}

	.cnd-j-row-text {
		color: var(--cnd-text-muted);
		font-size: 12.5px;
	}

	.cnd-j-coord {
		display: inline;
		padding: 0 3px;
		margin: 0 1px;
		border: none;
		border-bottom: 1px dotted var(--cnd-accent-sea-bright);
		border-radius: 3px;
		background: color-mix(in srgb, var(--cnd-accent-sea-bright) 10%, transparent);
		color: var(--cnd-accent-sea-bright);
		font-size: 11.5px;
		font-weight: 600;
		cursor: pointer;
	}

	.cnd-j-coord:hover,
	.cnd-j-coord:focus-visible {
		background: color-mix(in srgb, var(--cnd-accent-sea-bright) 22%, transparent);
		border-bottom-style: solid;
	}

	.cnd-j-coord-static {
		font-size: 11.5px;
		font-weight: 600;
		color: var(--cnd-text);
	}

	.cnd-j-pills {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 5px;
	}

	.cnd-j-pill {
		display: inline-flex;
		align-items: center;
		padding: 1px 6px;
		border-radius: 4px;
		font-size: 11px;
		font-weight: 700;
		line-height: 1.45;
		border: 1px solid var(--cnd-border-subtle);
		background: var(--cnd-bg-panel);
		color: var(--cnd-text-muted);
	}

	.cnd-j-pill.gain {
		color: var(--cnd-success);
		background: color-mix(in srgb, var(--cnd-success) 12%, transparent);
		border-color: color-mix(in srgb, var(--cnd-success) 35%, transparent);
	}

	.cnd-j-pill.loss {
		color: var(--cnd-danger);
		background: color-mix(in srgb, var(--cnd-danger) 12%, transparent);
		border-color: color-mix(in srgb, var(--cnd-danger) 35%, transparent);
	}

	.cnd-j-pill.gold {
		color: var(--cnd-gold-bright);
		background: color-mix(in srgb, var(--cnd-gold) 14%, transparent);
		border-color: color-mix(in srgb, var(--cnd-gold) 38%, transparent);
	}

	.cnd-j-wonder-grid {
		display: flex;
		flex-direction: column;
		gap: 5px;
	}

	.cnd-j-wonder-item {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 4px 7px;
		border-radius: 5px;
		background: color-mix(in srgb, var(--w-col, var(--cnd-gold)) 8%, var(--cnd-bg-panel));
		border: 1px solid color-mix(in srgb, var(--w-col, var(--cnd-border)) 24%, var(--cnd-border-subtle));
	}

	.cnd-j-wonder-cat {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		font-size: 11px;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--cnd-text-dim);
		flex-shrink: 0;
	}

	.cnd-j-wonder-dot {
		width: 7px;
		height: 7px;
		border-radius: 999px;
		background: var(--w-col, var(--cnd-gold));
	}

	.cnd-j-wonder-name {
		font-size: 12px;
		font-weight: 600;
		color: var(--cnd-text);
		text-align: right;
	}

	.cnd-j-wonder-verb {
		color: var(--cnd-gold-bright);
		margin-right: 3px;
		font-weight: 700;
	}

	.cnd-j-head :global(.cnd-j-ico-gold) {
		color: var(--cnd-gold-bright);
	}

	.cnd-j-combat-line :global(.cnd-j-ico-win) {
		color: var(--cnd-success);
		flex-shrink: 0;
	}

	.cnd-j-combat-line :global(.cnd-j-ico-loss) {
		color: var(--cnd-danger);
		flex-shrink: 0;
	}

	.cnd-dial-barb-box {
		margin-bottom: 10px;
	}

	.cnd-dial-barb-meta {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 11.5px;
		line-height: 1.4;
		color: var(--cnd-text-muted);
	}

	.cnd-dial-barb-meta strong {
		color: var(--cnd-gold-bright);
	}

	.cnd-dim {
		color: var(--cnd-text-dim);
	}

	@keyframes drawer-arrive {
		from {
			opacity: 0;
			transform: translateX(12px);
		}
		to {
			opacity: 1;
			transform: translateX(0);
		}
	}

	@media (max-width: 480px) {
		.cnd-drawer {
			border-radius: 0;
		}
		.cnd-drawer-head {
			padding: 16px;
		}
		.cnd-drawer-body {
			padding: 16px 14px calc(24px + var(--cnd-panel-shelf-height, 0px));
		}
		.cnd-card-box {
			padding: 14px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.cnd-drawer {
			animation: none;
		}
	}
</style>
