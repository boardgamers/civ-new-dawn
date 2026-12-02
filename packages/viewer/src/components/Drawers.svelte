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
		getPlayerVictoryCardCount,
		GOVERNMENTS,
		LEADER_BY_ID,
		VICTORY_CARD_BY_ID,
		WONDER_BY_ID,
		type GameState,
		type PlayerState,
	} from "civ-new-dawn-engine";
	import {
		BookOpen,
		CheckCircle2,
		Compass,
		Crown,
		Landmark,
		Shield,
		Trophy,
		Users,
		X,
	} from "lucide-svelte";
	import {
		computeAgendaProgress,
		EVENT_ICON_META,
		getPlayerColor,
		RESOURCE_META,
		TIER_ROMAN,
		WONDER_CATEGORY_META,
	} from "../lib/ui-helpers.js";
	import type { DrawerKind } from "./TopBar.svelte";

	interface Props {
		state: GameState;
		viewedPlayer: PlayerState;
		preferences: ViewerPreferences | null;
		activeDrawer: DrawerKind;
		onClose: () => void;
	}

	let { state: gameState, viewedPlayer, preferences, activeDrawer, onClose }: Props = $props();

	let journalFilter = $state<"all" | "move" | "event">("all");

	const filteredLog = $derived.by(() => {
		const entries = gameState.log.map((entry, idx) => ({ entry, idx })).reverse();
		if (journalFilter === "all") {
			return entries;
		}
		return entries.filter(({ entry }) => entry.type === journalFilter);
	});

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
</script>

{#if activeDrawer}
	<aside class="cnd-drawer" data-drawer={activeDrawer} aria-label={activeDrawer}>
		<div class="cnd-drawer-head">
			{#if activeDrawer === "eventDial"}
				<Compass size={16} class="cnd-ico-gold" />
				<h3 class="cnd-serif">6-Section Event Dial</h3>
			{:else if activeDrawer === "victory"}
				<Trophy size={16} class="cnd-ico-gold" />
				<h3 class="cnd-serif">Victory Cards (4 of 5 to Win)</h3>
			{:else if activeDrawer === "wonders"}
				<Landmark size={16} class="cnd-ico-gold" />
				<h3 class="cnd-serif">World Wonders Market</h3>
			{:else if activeDrawer === "players"}
				<Users size={16} class="cnd-ico-gold" />
				<h3 class="cnd-serif">Civilizations & Diplomacy</h3>
			{:else if activeDrawer === "journal"}
				<BookOpen size={16} class="cnd-ico-gold" />
				<h3 class="cnd-serif">Action Journal</h3>
			{/if}
			<button type="button" class="cnd-btn cnd-btn-sm cnd-btn-icon cnd-ml-auto" aria-label="Close drawer" onclick={onClose}>
				<X size={14} />
			</button>
		</div>

		<div class="cnd-drawer-body cnd-scroll">
			<!-- EVENT DIAL -->
			{#if activeDrawer === "eventDial"}
				<div class="cnd-dial-visual">
					<svg viewBox="0 0 200 200" width="188" height="188">
						{#each EVENT_DIAL_SECTIONS as sec (sec.index)}
							{@const isCur = sec.index === gameState.eventDial}
							{@const isNext = sec.index === (gameState.eventDial + 1) % 6}
							{@const pos = wedgeLabelPos(sec.index)}
							<path
								d={wedgePath(sec.index)}
								fill={isCur ? "rgba(224, 184, 92, 0.34)" : isNext ? "rgba(74, 163, 240, 0.16)" : "rgba(255,255,255,0.04)"}
								stroke={isCur ? "#f5d68a" : "rgba(216, 178, 98, 0.32)"}
								stroke-width={isCur ? "2.4" : "1.1"}
							/>
							<text
								x={pos.x}
								y={pos.y - 3}
								text-anchor="middle"
								fill={isCur ? "#f5d68a" : "var(--cnd-text)"}
								font-size="11"
								font-weight="800"
							>
								#{sec.index + 1}
							</text>
							<text
								x={pos.x}
								y={pos.y + 10}
								text-anchor="middle"
								fill="var(--cnd-text-muted)"
								font-size="7.2"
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

				<div class="cnd-stack">
					{#each EVENT_DIAL_SECTIONS as sec (sec.index)}
						{@const isCur = sec.index === gameState.eventDial}
						{@const isNext = sec.index === (gameState.eventDial + 1) % 6}
						<div class="cnd-card-box" class:highlight={isCur}>
							<div class="cnd-box-head">
								<strong class="cnd-num">Section {sec.index + 1}</strong>
								{#if isCur}
									<span class="cnd-badge-gold">Current</span>
								{:else if isNext}
									<span class="cnd-badge-info">Next End of Round</span>
								{/if}
							</div>
							{#each sec.icons as ic (ic)}
								{@const meta = EVENT_ICON_META[ic]}
								<div class="cnd-event-line">
									<span class="cnd-dot-sm" style={`background:${meta.color};`}></span>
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
					<span>Viewing progress for <strong>{viewedPlayer.name}</strong></span>
					<span class="cnd-badge-gold cnd-num">
						{getPlayerVictoryCardCount(gameState, viewedPlayer.seat)} / 4 Needed
					</span>
				</div>

				<div class="cnd-stack">
					{#each gameState.victoryCards as vc (vc.cardId)}
						{@const def = VICTORY_CARD_BY_ID[vc.cardId]}
						{#if def}
							{@const viewerDone = vc.completedBy.includes(viewedPlayer.seat)}
							<div class="cnd-card-box" class:highlight={viewerDone}>
								<div class="cnd-box-head">
									<span class="cnd-vc-kind" class:fort={vc.kind === "fort"}>
										{#if vc.kind === "fort"}
											<Shield size={11} /> Fort · Continuous
										{:else}
											<Trophy size={11} /> Standard · Permanent
										{/if}
									</span>
									{#if viewerDone}
										<span class="cnd-done-pill"><CheckCircle2 size={12} /> Claimed</span>
									{/if}
								</div>

								{#each def.agendas as ag (ag.id)}
									{@const prog = computeAgendaProgress(gameState, viewedPlayer.seat, ag.id)}
									<div class="cnd-agenda-row">
										<div class="cnd-agenda-top">
											<strong>{ag.name}</strong>
											<span class="cnd-num" class:met={prog.met}>
												{Math.min(prog.current, prog.target)} / {prog.target}
											</span>
										</div>
										<div class="cnd-agenda-desc">{ag.description}</div>
										<div class="cnd-prog-bar">
											<div
												class="cnd-prog-fill"
												class:met={prog.met}
												style={`width:${Math.min(100, Math.round((prog.current / prog.target) * 100))}%;`}
											></div>
										</div>
									</div>
								{/each}

								<!-- Completion markers per player -->
								<div class="cnd-vc-owners">
									<span class="cnd-vc-olbl">Markers:</span>
									{#if vc.completedBy.length === 0}
										<span class="cnd-dim">None yet</span>
									{:else}
										{#each vc.completedBy as seat (seat)}
											{@const owner = gameState.players[seat]}
											{#if owner}
												<span class="cnd-owner-chip">
													<span class="cnd-dot-sm" style={`background:${getPlayerColor(owner, preferences)};`}></span>
													{owner.name}
												</span>
											{/if}
										{/each}
									{/if}
								</div>
							</div>
						{/if}
					{/each}
				</div>

			<!-- WORLD WONDERS MARKET -->
			{:else if activeDrawer === "wonders"}
				<div class="cnd-stack">
					{#each ALL_WONDER_CATEGORIES as cat (cat)}
						{@const slot = gameState.wonderMarket[cat]}
						{@const wDef = slot.wonderId ? WONDER_BY_ID[slot.wonderId] : null}
						{@const cMeta = WONDER_CATEGORY_META[cat]}
						{@const deckLeft = gameState.wonderDecks[cat].length}
						<div class="cnd-card-box cnd-wonder-card" style={`--w-col:${cMeta.colorVar};`}>
							<div class="cnd-box-head">
								<span class="cnd-w-cat">{cMeta.label}</span>
								<span class="cnd-dim cnd-num">{deckLeft} left in deck</span>
							</div>
							{#if wDef}
								<div class="cnd-w-title-row">
									<strong class="cnd-serif">{wDef.name}</strong>
									<span class="cnd-era-pill">{wDef.era}</span>
								</div>
								<div class="cnd-w-meta">
									<span class="cnd-badge-gold cnd-num">Cost {wDef.cost}</span>
									{#if slot.discount > 0}
										<span class="cnd-done-pill cnd-num">Discount -{slot.discount}</span>
									{/if}
									{#each wDef.resources as res (res)}
										<span class="cnd-res-chip">
											<span class="cnd-dot-sm" style={`background:${RESOURCE_META[res].color};`}></span>
											{RESOURCE_META[res].label}
										</span>
									{/each}
								</div>
								<p class="cnd-w-desc">{wDef.description}</p>
							{:else}
								<p class="cnd-dim">No more {cMeta.label} Wonders remaining.</p>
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
						{@const pGov = p.government ? GOVERNMENTS[p.government] : null}
						<div class="cnd-card-box cnd-player-card" style={`--p-col:${pCol};`} class:highlight={p.seat === gameState.activePlayer}>
							<div class="cnd-box-head">
								<span class="cnd-dot-lg" style={`background:${pCol};`}></span>
								<div>
									<strong class="cnd-serif">{p.name}</strong>
									<span class="cnd-dim"> · {lDef.name}</span>
								</div>
								<span class="cnd-badge-gold cnd-num cnd-ml-auto">
									{getPlayerVictoryCardCount(gameState, p.seat)}/4 VC
								</span>
							</div>

							<div class="cnd-p-stats">
								<span>Tech <strong class="cnd-num">{p.techDial}</strong> ({TIER_ROMAN[p.techLevel]})</span>
								<span>Cities <strong class="cnd-num">{countPlayerCities(gameState, p.seat)}</strong></span>
								<span>Districts <strong class="cnd-num">{countPlayerDistricts(gameState, p.seat)}</strong></span>
								<span>Forts <strong class="cnd-num">{countPlayerForts(gameState, p.seat)}</strong></span>
								<span>Control <strong class="cnd-num">{countPlayerControlTokens(gameState, p.seat)}</strong></span>
							</div>

							<div class="cnd-p-ability">
								<strong>{lDef.abilityName}:</strong> {lDef.abilityDescription}
							</div>

							{#if pGov}
								<div class="cnd-p-line">
									<Crown size={12} /> Government: <strong>{pGov.name}</strong> (+{pGov.bonus} {pGov.focusType})
								</div>
							{/if}

							{#if pRes.length > 0 || pNw > 0}
								<div class="cnd-p-tags">
									{#each pRes as r, idx (`${r}-${idx}`)}
										<span class="cnd-res-chip">
											<span class="cnd-dot-sm" style={`background:${RESOURCE_META[r].color};`}></span>
											{RESOURCE_META[r].label}
										</span>
									{/each}
									{#if pNw > 0}
										<span class="cnd-badge-gold">★ {pNw} Natural Wonder{pNw > 1 ? "s" : ""}</span>
									{/if}
								</div>
							{/if}

							{#if p.wonders.length > 0}
								<div class="cnd-p-line">
									<Landmark size={12} /> Wonders: {p.wonders.map((id) => WONDER_BY_ID[id]?.name ?? id).join(", ")}
								</div>
							{/if}

							{#if p.diplomacy.length > 0}
								<div class="cnd-p-dip">
									<strong>Diplomacy ({p.diplomacy.length}):</strong>
									{#each p.diplomacy as dip (dip.id)}
										<div class="cnd-dip-item">
											<span class="cnd-dip-name">{dip.name}</span> — {dip.description}
										</div>
									{/each}
								</div>
							{/if}
						</div>
					{/each}
				</div>

			<!-- ACTION JOURNAL -->
			{:else if activeDrawer === "journal"}
				<div class="cnd-j-filters">
					<button
						type="button"
						class="cnd-btn cnd-btn-sm"
						class:cnd-btn-primary={journalFilter === "all"}
						onclick={() => (journalFilter = "all")}
					>
						All ({gameState.log.length})
					</button>
					<button
						type="button"
						class="cnd-btn cnd-btn-sm"
						class:cnd-btn-primary={journalFilter === "move"}
						onclick={() => (journalFilter = "move")}
					>
						Moves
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
					{#each filteredLog as { entry, idx } (idx)}
						<div class="cnd-log-item" class:is-event={entry.type === "event" || entry.type === "gameEnd"}>
							<div class="cnd-log-meta">
								{#if "round" in entry}
									<span class="cnd-log-round cnd-num">R{entry.round}</span>
								{:else}
									<span class="cnd-log-round">INIT</span>
								{/if}
								{#if entry.type === "move"}
									{@const pl = gameState.players[entry.player]}
									{#if pl}
										<span class="cnd-dot-sm" style={`background:${getPlayerColor(pl, preferences)};`}></span>
										<strong>{pl.name}</strong>
									{/if}
								{:else}
									<span class="cnd-log-type">{entry.type}</span>
								{/if}
							</div>
							<div class="cnd-log-text">
								{"summary" in entry ? entry.summary : (entry.simple ?? "Game started")}
							</div>
						</div>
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
		width: min(390px, 100%);
		display: flex;
		flex-direction: column;
		background: var(--cnd-bg-panel-solid);
		border-left: 1px solid var(--cnd-border-strong);
		box-shadow: var(--cnd-shadow-lg);
		z-index: 45;
		overflow: hidden;
	}

	.cnd-drawer-head {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 10px 12px;
		border-bottom: 1px solid var(--cnd-border);
		background: var(--cnd-bg-panel);
	}

	.cnd-drawer-head h3 {
		margin: 0;
		font-size: 15px;
	}

	.cnd-drawer-head :global(.cnd-ico-gold) {
		color: var(--cnd-gold-bright);
	}

	.cnd-ml-auto {
		margin-left: auto;
	}

	.cnd-drawer-body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 10px 12px 16px;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.cnd-stack {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.cnd-card-box {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 10px;
		border-radius: 10px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border);
		font-size: 12px;
	}

	.cnd-card-box.highlight {
		border-color: var(--cnd-gold-bright);
		background: var(--cnd-gold-soft);
	}

	.cnd-box-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 6px;
	}

	.cnd-dial-visual {
		display: flex;
		justify-content: center;
		padding: 4px 0;
	}

	.cnd-event-line {
		display: flex;
		align-items: flex-start;
		gap: 7px;
		line-height: 1.35;
		color: var(--cnd-text-muted);
	}

	.cnd-event-line strong {
		color: var(--cnd-text);
	}

	.cnd-vc-summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: 12.5px;
		color: var(--cnd-text-muted);
	}

	.cnd-vc-kind {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-size: 10.5px;
		font-weight: 800;
		text-transform: uppercase;
		color: var(--cnd-gold-bright);
	}

	.cnd-vc-kind.fort {
		color: var(--cnd-focus-military);
	}

	.cnd-badge-gold {
		padding: 2px 7px;
		border-radius: 999px;
		background: var(--cnd-gold-soft);
		border: 1px solid var(--cnd-gold);
		color: var(--cnd-gold-bright);
		font-size: 10.5px;
		font-weight: 800;
	}

	.cnd-badge-info {
		padding: 2px 7px;
		border-radius: 999px;
		background: rgba(74, 163, 240, 0.16);
		border: 1px solid var(--cnd-info);
		color: var(--cnd-info);
		font-size: 10.5px;
		font-weight: 700;
	}

	.cnd-done-pill {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 1px 7px;
		border-radius: 999px;
		background: rgba(69, 190, 123, 0.18);
		border: 1px solid var(--cnd-success);
		color: var(--cnd-success);
		font-size: 10.5px;
		font-weight: 800;
	}

	.cnd-agenda-row {
		display: flex;
		flex-direction: column;
		gap: 3px;
		padding-top: 4px;
		border-top: 1px solid var(--cnd-border-subtle);
	}

	.cnd-agenda-top {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
	}

	.cnd-agenda-top .met {
		color: var(--cnd-success);
		font-weight: 800;
	}

	.cnd-agenda-desc {
		font-size: 11.5px;
		color: var(--cnd-text-muted);
	}

	.cnd-prog-bar {
		width: 100%;
		height: 5px;
		border-radius: 999px;
		background: rgba(255, 255, 255, 0.1);
		overflow: hidden;
	}

	.cnd-prog-fill {
		height: 100%;
		background: var(--cnd-gold);
		border-radius: 999px;
	}

	.cnd-prog-fill.met {
		background: var(--cnd-success);
	}

	.cnd-vc-owners {
		display: flex;
		align-items: center;
		gap: 5px;
		flex-wrap: wrap;
		padding-top: 4px;
		font-size: 11px;
	}

	.cnd-vc-olbl {
		color: var(--cnd-text-dim);
	}

	.cnd-owner-chip,
	.cnd-res-chip {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 1px 6px;
		border-radius: 999px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border-subtle);
		font-size: 11px;
		font-weight: 600;
	}

	.cnd-wonder-card {
		border-left: 4px solid var(--w-col);
	}

	.cnd-w-cat {
		font-size: 10.5px;
		font-weight: 800;
		text-transform: uppercase;
		color: var(--w-col);
	}

	.cnd-w-title-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 6px;
		font-size: 14px;
	}

	.cnd-era-pill {
		padding: 1px 6px;
		border-radius: 4px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border-subtle);
		font-size: 10px;
		text-transform: uppercase;
		color: var(--cnd-text-muted);
	}

	.cnd-w-meta {
		display: flex;
		align-items: center;
		gap: 5px;
		flex-wrap: wrap;
	}

	.cnd-w-desc {
		margin: 0;
		font-size: 11.5px;
		color: var(--cnd-text-muted);
		line-height: 1.38;
	}

	.cnd-player-card {
		border-left: 4px solid var(--p-col);
	}

	.cnd-p-stats {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		font-size: 11.5px;
		color: var(--cnd-text-muted);
		padding: 4px 0;
		border-top: 1px solid var(--cnd-border-subtle);
		border-bottom: 1px solid var(--cnd-border-subtle);
	}

	.cnd-p-stats strong {
		color: var(--cnd-text);
	}

	.cnd-p-ability {
		font-size: 11.5px;
		color: var(--cnd-text-muted);
		line-height: 1.35;
	}

	.cnd-p-ability strong {
		color: var(--cnd-text);
	}

	.cnd-p-line {
		display: flex;
		align-items: center;
		gap: 5px;
		font-size: 11.5px;
		color: var(--cnd-text-muted);
	}

	.cnd-p-tags {
		display: flex;
		flex-wrap: wrap;
		gap: 5px;
	}

	.cnd-p-dip {
		display: flex;
		flex-direction: column;
		gap: 3px;
		font-size: 11.5px;
		color: var(--cnd-text-muted);
	}

	.cnd-dip-item {
		padding-left: 8px;
		border-left: 2px solid var(--cnd-border);
	}

	.cnd-dip-name {
		color: var(--cnd-text);
		font-weight: 700;
	}

	.cnd-j-filters {
		display: flex;
		gap: 6px;
	}

	.cnd-journal-list {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.cnd-log-item {
		padding: 7px 9px;
		border-radius: 8px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border-subtle);
		font-size: 12px;
	}

	.cnd-log-item.is-event {
		border-left: 3px solid var(--cnd-gold);
	}

	.cnd-log-meta {
		display: flex;
		align-items: center;
		gap: 5px;
		font-size: 11px;
		margin-bottom: 2px;
	}

	.cnd-log-round {
		padding: 0 5px;
		border-radius: 4px;
		background: var(--cnd-bg-panel);
		color: var(--cnd-gold-bright);
		font-weight: 800;
	}

	.cnd-log-type {
		text-transform: uppercase;
		font-size: 10px;
		font-weight: 700;
		color: var(--cnd-text-dim);
	}

	.cnd-log-text {
		color: var(--cnd-text-muted);
		line-height: 1.35;
	}

	.cnd-dim {
		color: var(--cnd-text-dim);
	}

	.cnd-dot-sm {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		flex-shrink: 0;
		margin-top: 3px;
	}

	.cnd-dot-lg {
		width: 11px;
		height: 11px;
		border-radius: 50%;
		flex-shrink: 0;
	}
</style>
