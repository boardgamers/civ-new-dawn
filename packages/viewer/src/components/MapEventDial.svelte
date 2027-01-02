<script lang="ts">
	import { EVENT_DIAL_SECTIONS } from "civ-new-dawn-engine";
	import { ArrowRight, Plus, Swords } from "lucide-svelte";
	import { EVENT_ICON_META } from "../lib/ui-helpers.js";
	import GameIcon from "./GameIcon.svelte";

	interface Props {
		section: number;
		onOpen: () => void;
	}

	let { section, onOpen }: Props = $props();
	const current = $derived(EVENT_DIAL_SECTIONS[section] ?? EVENT_DIAL_SECTIONS[0]!);
	const summary = $derived(current.icons.map((icon) => EVENT_ICON_META[icon].label).join(" and "));
	const sectionAngle = 360 / EVENT_DIAL_SECTIONS.length;

	function point(index: number, radius: number, offset = 0): { x: number; y: number } {
		const angle = ((index * sectionAngle - 90 + offset) * Math.PI) / 180;
		return { x: 80 + radius * Math.cos(angle), y: 80 + radius * Math.sin(angle) };
	}

	function wedge(index: number): string {
		const start = point(index, 76, -sectionAngle / 2);
		const end = point(index, 76, sectionAngle / 2);
		const innerEnd = point(index, 30, sectionAngle / 2);
		const innerStart = point(index, 30, -sectionAngle / 2);
		return `M ${start.x} ${start.y} A 76 76 0 0 1 ${end.x} ${end.y} L ${innerEnd.x} ${innerEnd.y} A 30 30 0 0 0 ${innerStart.x} ${innerStart.y} Z`;
	}
</script>

<!-- One reference control, not six actions: the dial advances only in the engine. -->
<div class="cnd-map-event-dial">
	<button
		type="button"
		class="cnd-map-dial-button"
		data-map-event-dial-button
		data-tutorial="event-dial"
		aria-label={`Event Dial, section ${current.index + 1} of ${EVENT_DIAL_SECTIONS.length}: ${summary}. Open event details.`}
		title={`Event Dial · Section ${current.index + 1}/${EVENT_DIAL_SECTIONS.length}: ${summary}. Advances at the end of every round. Open event details.`}
		onclick={onOpen}
	>
		<svg viewBox="0 0 160 160" width="160" height="160" aria-hidden="true">
			<circle class="cnd-dial-rim" cx="80" cy="80" r="79" />
			{#each EVENT_DIAL_SECTIONS as entry (entry.index)}
				{@const iconsAt = point(entry.index, entry.icons.length > 1 ? 49 : 51)}
				{@const numberAt = point(entry.index, 68, entry.icons.length > 1 ? -10 : 0)}
				<g class="cnd-dial-section" class:current={entry.index === current.index} data-dial-section={entry.index} data-current={entry.index === current.index}>
					<path class="cnd-dial-wedge" d={wedge(entry.index)} />
					<text class="cnd-dial-number" x={numberAt.x} y={numberAt.y} text-anchor="middle" dominant-baseline="central">{entry.index + 1}</text>
					{#each entry.icons as icon, index (icon)}
						{@const meta = EVENT_ICON_META[icon]}
						<g
							data-event-icon={icon}
							transform={`translate(${iconsAt.x - (entry.icons.length * 22 - 4) / 2 + index * 22} ${iconsAt.y - 9})`}
						>
							<title>{meta.label}: {meta.description}</title>
							{#if icon === "barbarianSpawn" || icon === "barbarianMove"}
								<Swords size={16} aria-hidden="true" />
								<g transform="translate(10 10)">
									{#if icon === "barbarianSpawn"}
										<Plus size={9} aria-hidden="true" />
									{:else}
										<ArrowRight size={9} aria-hidden="true" />
									{/if}
								</g>
							{:else}
								<GameIcon kind={icon} size={18} color="currentColor" />
							{/if}
						</g>
					{/each}
				</g>
			{/each}
			<polygon class="cnd-dial-pointer" points="80,43 76,50 84,50" transform={`rotate(${current.index * sectionAngle} 80 80)`} />
			<circle class="cnd-dial-hub" cx="80" cy="80" r="27" />
			<text class="cnd-dial-label" x="80" y="76" text-anchor="middle">EVENT</text>
			<text class="cnd-dial-count cnd-num" x="80" y="92" text-anchor="middle">{current.index + 1} / {EVENT_DIAL_SECTIONS.length}</text>
		</svg>
	</button>
</div>

<style>
	.cnd-map-event-dial {
		display: none;
		position: absolute;
		right: 16px;
		bottom: calc(12px + var(--cnd-panel-shelf-height, 0px));
		width: 160px;
		height: 160px;
		z-index: 20;
		pointer-events: none;
	}

	/* Keep the compact TopBar control on smaller or short viewports. */
	@media (min-width: 1200px) and (min-height: 760px) {
		.cnd-map-event-dial {
			display: block;
		}
	}

	.cnd-map-dial-button {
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

	.cnd-map-dial-button:hover {
		box-shadow: 0 0 0 1px var(--cnd-gold), var(--cnd-shadow-md);
	}

	.cnd-map-dial-button:focus-visible {
		outline: 2px solid var(--cnd-gold-bright);
		outline-offset: 4px;
	}

	.cnd-dial-rim,
	.cnd-dial-hub {
		fill: var(--cnd-bg-panel-solid);
		stroke: var(--cnd-border-strong);
	}

	.cnd-dial-wedge {
		fill: var(--cnd-bg-subtle);
		stroke: var(--cnd-border);
		stroke-width: 1;
	}

	.current {
		color: var(--cnd-gold-bright);
	}

	.current .cnd-dial-wedge {
		fill: var(--cnd-gold-soft);
		stroke: var(--cnd-gold);
		stroke-width: 2;
	}

	.cnd-dial-number {
		fill: currentColor;
		font-size: 10px;
		font-weight: 600;
	}

	.cnd-dial-pointer {
		fill: var(--cnd-gold-bright);
	}

	.cnd-dial-label {
		fill: var(--cnd-text-muted);
		font-size: 8px;
		font-weight: 600;
		letter-spacing: 0.08em;
	}

	.cnd-dial-count {
		fill: var(--cnd-text);
		font-size: 13px;
		font-weight: 700;
	}

	@media (prefers-reduced-motion: reduce) {
		.cnd-map-dial-button {
			transition: none;
		}
	}
</style>
