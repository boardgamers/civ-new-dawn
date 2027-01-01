<script lang="ts">
	import { LEADER_BY_ID, type GameState, type HexCoord } from "civ-new-dawn-engine";
	import { AlertTriangle, ChevronDown, Swords, X } from "lucide-svelte";
	import { BARBARIAN_DIRECTION_KEY, type BarbarianForecast } from "../lib/barbarian-forecast.js";

	interface Props {
		state: GameState;
		forecast: BarbarianForecast;
		viewerSeat: number | undefined;
		onFocusCoord: (coord: HexCoord) => void;
		onClose: () => void;
	}

	let { state: gameState, forecast, viewerSeat, onFocusCoord, onClose }: Props = $props();

	const vulnerableThreats = $derived(
		forecast.threats.filter((t) => t.impact !== "empty" && t.impact !== "protected")
	);
	const myThreats = $derived(
		viewerSeat !== undefined ? vulnerableThreats.filter((t) => t.ownerSeat === viewerSeat) : vulnerableThreats
	);
	const displayThreats = $derived((myThreats.length > 0 ? myThreats : vulnerableThreats).slice(0, 4));
</script>

<aside class="cnd-barb-guide cnd-atlas-frame" data-barbarian-guide aria-label="Barbarian forecast guide">
	<details open>
		<summary class="cnd-bg-head">
			<span class="cnd-bg-title">
				<Swords size={14} class="cnd-bg-ico" />
				<strong class="cnd-serif">Barbarian Forecast</strong>
			</span>
			<span class="cnd-bg-head-right">
				<ChevronDown size={13} class="cnd-bg-caret" />
				<button
					type="button"
					class="cnd-bg-close"
					aria-label="Close Barbarian forecast"
					onclick={(e) => {
						e.preventDefault();
						onClose();
					}}
				>
					<X size={13} />
				</button>
			</span>
		</summary>

		<div class="cnd-bg-body">
			<div class="cnd-bg-section">
				<div class="cnd-bg-row">
					<span class="cnd-bg-k">Next Spawn</span>
					{#if forecast.nextSpawn}
						<button
							type="button"
							class="cnd-bg-loc"
							title="Focus camera on next Barbarian spawn hex"
							onclick={() => onFocusCoord(forecast.nextSpawn!.coord)}
						>
							Letter <strong>{forecast.nextSpawn.letter}</strong> ({forecast.nextSpawn.key})
						</button>
					{:else}
						<span class="cnd-bg-muted">All blocked</span>
					{/if}
					<span class="cnd-bg-when cnd-num">
						{forecast.roundsUntilSpawn === 1 ? "This round" : `In ${forecast.roundsUntilSpawn} rds`}
					</span>
				</div>
				{#if forecast.nextSpawn?.willDestroyControlOwner !== null && forecast.nextSpawn?.willDestroyControlOwner !== undefined}
					<div class="cnd-bg-warn">
						<AlertTriangle size={12} />
						<span>
							Will clear {LEADER_BY_ID[gameState.players[forecast.nextSpawn.willDestroyControlOwner]!.leader].civilization}'s Control Token!
						</span>
					</div>
				{/if}
			</div>

			<div class="cnd-bg-section">
				<div class="cnd-bg-row">
					<span class="cnd-bg-k">1d6 March</span>
					<span class="cnd-bg-when cnd-num">
						{forecast.roundsUntilMove === 1 ? "This round" : `In ${forecast.roundsUntilMove} rds`}
					</span>
				</div>
				<div class="cnd-bg-dirs" title="All Barbarians move 1 land hex in the rolled direction (skipping Water, bouncing opposite if edge-blocked).">
					{#each BARBARIAN_DIRECTION_KEY as d (d.roll)}
						<span class="cnd-bg-dir cnd-num">
							<strong>{d.roll}</strong>
							{d.arrow}
							{d.short}
						</span>
					{/each}
				</div>
			</div>

			<div class="cnd-bg-section">
				<div class="cnd-bg-row">
					<span class="cnd-bg-k">
						{myThreats.length > 0 ? "Your Threatened Hexes" : "Threatened Hexes"}
					</span>
					<span class="cnd-bg-when cnd-num">{vulnerableThreats.length} total</span>
				</div>
				{#if displayThreats.length === 0}
					<p class="cnd-bg-safe">No vulnerable cities, districts, or control tokens in immediate range.</p>
				{:else}
					<ul class="cnd-bg-threats">
						{#each displayThreats as t (t.key)}
							<li>
								<button
									type="button"
									class="cnd-bg-threat-btn"
									onclick={() => onFocusCoord(t.coord)}
								>
									<span class="cnd-bg-odds cnd-num">{t.rolls.length}/6</span>
									<span class="cnd-bg-ttext">
										{#if t.ownerSeat !== null && gameState.players[t.ownerSeat]}
											<strong>{LEADER_BY_ID[gameState.players[t.ownerSeat]!.leader].civilization}:</strong>
										{/if}
										{t.summary}
									</span>
								</button>
							</li>
						{/each}
					</ul>
				{/if}
			</div>

			<div class="cnd-bg-legend">
				<span class="cnd-bg-dot is-next">Next Spawn</span>
				<span class="cnd-bg-dot is-spawn">Spawn A–K</span>
				<span class="cnd-bg-dot is-risk">Raid Risk</span>
			</div>
		</div>
	</details>
</aside>

<style>
	.cnd-barb-guide {
		position: absolute;
		top: 58px;
		right: 66px;
		width: min(304px, calc(100% - 82px));
		border-radius: 7px;
		border: 1px solid var(--cnd-border-strong);
		background: var(--cnd-bg-panel);
		backdrop-filter: blur(12px);
		box-shadow: var(--cnd-shadow-md);
		z-index: 26;
		overflow: hidden;
		font-size: 12px;
	}

	.cnd-barb-guide details > summary {
		list-style: none;
	}

	.cnd-barb-guide details > summary::-webkit-details-marker {
		display: none;
	}

	.cnd-bg-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 8px 10px;
		cursor: pointer;
		color: var(--cnd-text);
		user-select: none;
	}

	.cnd-bg-title {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 13px;
	}

	.cnd-bg-title :global(.cnd-bg-ico) {
		color: var(--cnd-danger);
	}

	.cnd-bg-head-right {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--cnd-text-dim);
	}

	.cnd-barb-guide details:not([open]) :global(.cnd-bg-caret) {
		transform: rotate(-90deg);
	}

	.cnd-bg-close {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 22px;
		height: 22px;
		padding: 0;
		border: 0;
		border-radius: 4px;
		background: transparent;
		color: var(--cnd-text-dim);
	}

	.cnd-bg-close:hover {
		background: var(--cnd-bg-subtle-hover);
		color: var(--cnd-text);
	}

	.cnd-bg-body {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 8px 10px 10px;
		border-top: 1px solid var(--cnd-border-subtle);
	}

	.cnd-bg-section {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.cnd-bg-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 6px;
		flex-wrap: wrap;
	}

	.cnd-bg-k {
		font-size: 10px;
		font-weight: 750;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--cnd-gold-bright);
	}

	.cnd-bg-when {
		font-size: 10.5px;
		font-weight: 600;
		color: var(--cnd-text-dim);
	}

	.cnd-bg-loc {
		padding: 2px 6px;
		border-radius: 4px;
		border: 1px solid var(--cnd-border);
		background: var(--cnd-bg-subtle);
		color: var(--cnd-text);
		font-size: 11.5px;
	}

	.cnd-bg-loc:hover {
		border-color: var(--cnd-gold);
		background: var(--cnd-bg-subtle-hover);
	}

	.cnd-bg-muted {
		color: var(--cnd-text-dim);
		font-size: 11.5px;
	}

	.cnd-bg-warn {
		display: flex;
		align-items: center;
		gap: 5px;
		padding: 4px 7px;
		border-radius: 4px;
		background: color-mix(in srgb, var(--cnd-danger) 14%, transparent);
		color: var(--cnd-danger);
		font-size: 11px;
		font-weight: 600;
	}

	.cnd-bg-dirs {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 4px;
	}

	.cnd-bg-dir {
		padding: 2px 5px;
		border-radius: 4px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border-subtle);
		color: var(--cnd-text-muted);
		font-size: 11px;
		text-align: center;
	}

	.cnd-bg-dir strong {
		color: var(--cnd-text);
	}

	.cnd-bg-safe {
		margin: 0;
		font-size: 11.5px;
		color: var(--cnd-success);
	}

	.cnd-bg-threats {
		margin: 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.cnd-bg-threat-btn {
		width: 100%;
		display: flex;
		align-items: baseline;
		gap: 6px;
		padding: 4px 6px;
		border-radius: 4px;
		border: 1px solid var(--cnd-border-subtle);
		background: var(--cnd-bg-subtle);
		color: var(--cnd-text-muted);
		text-align: left;
		font-size: 11.5px;
		line-height: 1.35;
	}

	.cnd-bg-threat-btn:hover {
		border-color: var(--cnd-danger);
		color: var(--cnd-text);
	}

	.cnd-bg-odds {
		flex-shrink: 0;
		padding: 1px 5px;
		border-radius: 999px;
		background: color-mix(in srgb, var(--cnd-danger) 20%, transparent);
		color: var(--cnd-danger);
		font-size: 10px;
		font-weight: 800;
	}

	.cnd-bg-ttext strong {
		color: var(--cnd-text);
	}

	.cnd-bg-legend {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
		padding-top: 6px;
		border-top: 1px solid var(--cnd-border-subtle);
		font-size: 10.5px;
		color: var(--cnd-text-dim);
	}

	.cnd-bg-dot {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}

	.cnd-bg-dot::before {
		content: "";
		width: 8px;
		height: 8px;
		border-radius: 999px;
	}

	.cnd-bg-dot.is-next::before {
		background: var(--cnd-gold-bright);
	}

	.cnd-bg-dot.is-spawn::before {
		background: var(--cnd-success);
	}

	.cnd-bg-dot.is-risk::before {
		background: var(--cnd-danger);
	}

	@media (max-width: 640px) {
		.cnd-barb-guide {
			top: 52px;
			right: 10px;
			width: min(296px, calc(100% - 20px));
		}
	}
</style>
