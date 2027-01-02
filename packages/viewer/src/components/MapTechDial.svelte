<script lang="ts">
	import { TECH_BREAKPOINTS, type PlayerState } from "civ-new-dawn-engine";
	import type { ScienceHoverPreview } from "../lib/action-draft.svelte.js";
	import { getNextTechUpgrade } from "../lib/tech-progress.js";
	import { TIER_ROMAN } from "../lib/ui-helpers.js";

	interface Props {
		player: PlayerState;
		preview?: ScienceHoverPreview | null;
		open?: boolean;
		onOpen: () => void;
	}

	let { player, preview = null, open = false, onOpen }: Props = $props();
	const zero = point(0, 71);
	const next = $derived(getNextTechUpgrade(player));
	const actualPoint = $derived(point(player.techDial, 59));
	const previewPoint = $derived(preview ? point(preview.toDial, 59) : null);
	const label = $derived.by(() => {
		const nextText = `Next upgrade at ${next.step} Tech${next.wrapped ? " (after looping)" : ""}: one Tier ${TIER_ROMAN[next.tier]} Focus Card upgrade in ${next.distance} Tech advance${next.distance === 1 ? "" : "s"}.`;
		const loopText = next.wrapped || player.techLoopCount > 0 || (preview && player.techDial + preview.steps > 24)
			? " The dial loops from 24 to 15, then advances to 16 on the same step."
			: "";
		const previewText = preview
			? ` Science preview: ${preview.fromDial} → ${preview.toDial} (+${preview.steps} Tech).${preview.unlockTiers.length ? ` Unlocks ${preview.unlockTiers.map((tier) => `one Tier ${TIER_ROMAN[tier]} Focus Card upgrade`).join(" and ")}.` : ""} Preview only; current progress is unchanged.`
			: "";
		return `${player.name}'s Tech Dial: ${player.techDial}/24, Tier ${TIER_ROMAN[player.techLevel]}. ${nextText}${loopText}${previewText} Open Tech Dial details.`;
	});

	// A 270-degree arc leaves separate endpoints for 0 and 24, not a false 24 → 0 loop.
	function point(step: number, radius: number): { x: number; y: number } {
		const angle = ((135 + (step / 24) * 270) * Math.PI) / 180;
		return { x: 80 + radius * Math.cos(angle), y: 80 + radius * Math.sin(angle) };
	}

	function arc(step: number): string {
		const start = point(0, 59);
		const end = point(step, 59);
		return `M ${start.x} ${start.y} A 59 59 0 ${step > 16 ? 1 : 0} 1 ${end.x} ${end.y}`;
	}
</script>

<!-- One reference control: Science and the engine, never this button, advance Tech. -->
<div class="cnd-map-tech-dial">
	<button
		type="button"
		class="cnd-map-tech-button"
		class:open
		data-map-tech-dial-button
		data-tutorial="tech-dial"
		aria-label={label}
		aria-expanded={open}
		title={label}
		onclick={onOpen}
	>
		<svg viewBox="0 0 160 160" width="160" height="160" aria-hidden="true">
			<circle class="cnd-tech-rim" cx="80" cy="80" r="79" />
			<path class="cnd-tech-track" d={arc(24)} />
			{#if player.techDial > 0}
				<path class="cnd-tech-progress" data-tech-progress={player.techDial} d={arc(player.techDial)} />
			{/if}
			{#each Array.from({ length: 25 }, (_, step) => step) as step (step)}
				{@const milestone = TECH_BREAKPOINTS.find((entry) => entry.step === step)}
				{@const start = point(step, milestone ? 53 : 56)}
				{@const end = point(step, milestone ? 65 : 62)}
				<line
					class="cnd-tech-tick"
					class:milestone={milestone !== undefined}
					x1={start.x}
					y1={start.y}
					x2={end.x}
					y2={end.y}
				/>
			{/each}
			<text class="cnd-tech-step" x={zero.x} y={zero.y} text-anchor="middle" dominant-baseline="central">0</text>
			{#each TECH_BREAKPOINTS as milestone (milestone.step)}
				{@const at = point(milestone.step, 71)}
				<text
					class="cnd-tech-step milestone"
					data-tech-milestone={milestone.step}
					x={at.x}
					y={at.y}
					text-anchor="middle"
					dominant-baseline="central"
				><title>{milestone.step} Tech: one Tier {TIER_ROMAN[milestone.tier]} Focus Card upgrade</title>{milestone.step}</text>
			{/each}
			<circle class="cnd-tech-pointer" data-tech-actual={player.techDial} cx={actualPoint.x} cy={actualPoint.y} r="4.5" />
			{#if previewPoint && preview}
				<circle class="cnd-tech-ghost" data-tech-preview={preview.toDial} cx={previewPoint.x} cy={previewPoint.y} r="7" />
			{/if}
			<text class="cnd-tech-label" x="80" y="52" text-anchor="middle">TECH</text>
			<text class="cnd-tech-count cnd-num" x="80" y="77" text-anchor="middle">{player.techDial}<tspan class="cnd-tech-total"> / 24</tspan></text>
			<text class="cnd-tech-tier" x="80" y="93" text-anchor="middle">Tier {TIER_ROMAN[player.techLevel]}</text>
			<text class="cnd-tech-next" data-tech-next={next.step} x="80" y="109" text-anchor="middle">Next {next.step} · {TIER_ROMAN[next.tier]}</text>
			<text class="cnd-tech-distance" x="80" y="122" text-anchor="middle">in {next.distance}{next.wrapped ? " · loops" : ""}</text>
			{#if preview}
				<text class="cnd-tech-preview-label" x="80" y="142" text-anchor="middle">Preview → {preview.toDial} (+{preview.steps})</text>
			{:else if next.wrapped}
				<text class="cnd-tech-loop" x="80" y="142" text-anchor="middle">24 → 15 ↻</text>
			{/if}
		</svg>
	</button>
</div>

<style>
	.cnd-map-tech-dial {
		display: none;
		position: absolute;
		right: 188px;
		bottom: calc(12px + var(--cnd-panel-shelf-height, 0px));
		width: 160px;
		height: 160px;
		z-index: 20;
		pointer-events: none;
	}

	/* Match the map Event Dial: compact header controls remain on small/short layouts. */
	@media (min-width: 1200px) and (min-height: 760px) {
		.cnd-map-tech-dial {
			display: block;
		}
	}

	.cnd-map-tech-button {
		display: block;
		width: 160px;
		height: 160px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: var(--cnd-bg-panel-solid);
		color: var(--cnd-text-muted);
		box-shadow: var(--cnd-shadow-md);
		cursor: pointer;
		pointer-events: auto;
		transition: box-shadow 140ms ease;
	}

	.cnd-map-tech-button:hover,
	.cnd-map-tech-button.open {
		box-shadow: 0 0 0 1px var(--cnd-gold), var(--cnd-shadow-md);
	}

	.cnd-map-tech-button:focus-visible {
		outline: 2px solid var(--cnd-gold-bright);
		outline-offset: 4px;
	}

	.cnd-tech-rim {
		fill: var(--cnd-bg-panel-solid);
		stroke: var(--cnd-border-strong);
	}

	.cnd-tech-track,
	.cnd-tech-progress {
		fill: none;
		stroke: var(--cnd-border-strong);
		stroke-width: 5;
		stroke-linecap: round;
	}

	.cnd-tech-progress {
		stroke: var(--cnd-gold);
	}

	.cnd-tech-tick {
		stroke: var(--cnd-text-muted);
		stroke-width: 1;
	}

	.cnd-tech-tick.milestone {
		stroke: var(--cnd-gold-bright);
		stroke-width: 1.5;
	}

	.cnd-tech-step {
		fill: var(--cnd-text-muted);
		font-size: 10px;
	}

	.cnd-tech-step.milestone {
		fill: var(--cnd-text);
		font-weight: 600;
	}

	.cnd-tech-pointer {
		fill: var(--cnd-gold-bright);
		stroke: var(--cnd-bg-panel-solid);
		stroke-width: 1.5;
	}

	.cnd-tech-ghost {
		fill: none;
		stroke: var(--cnd-focus-science);
		stroke-width: 2;
		stroke-dasharray: 3 2;
	}

	.cnd-tech-label {
		fill: var(--cnd-text-muted);
		font-size: 9px;
		font-weight: 600;
		letter-spacing: 0.08em;
	}

	.cnd-tech-count {
		fill: var(--cnd-text);
		font-size: 24px;
		font-weight: 700;
	}

	.cnd-tech-total {
		fill: var(--cnd-text-muted);
		font-size: 12px;
		font-weight: 500;
	}

	.cnd-tech-tier,
	.cnd-tech-next {
		fill: var(--cnd-text);
		font-size: 10px;
		font-weight: 600;
	}

	.cnd-tech-next {
		fill: var(--cnd-gold-bright);
	}

	.cnd-tech-distance,
	.cnd-tech-loop {
		fill: var(--cnd-text-muted);
		font-size: 9px;
	}

	.cnd-tech-preview-label {
		fill: var(--cnd-focus-science);
		font-size: 9px;
		font-weight: 600;
	}

	@media (prefers-reduced-motion: reduce) {
		.cnd-map-tech-button {
			transition: none;
		}
	}
</style>
