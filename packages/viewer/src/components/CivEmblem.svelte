<script lang="ts">
	import type { LeaderId } from "civ-new-dawn-engine";
	import { CIV_EMBLEMS } from "../lib/civ-emblems.js";

	interface Props {
		leader: LeaderId;
		color: string;
		size?: number;
		variant?: "medallion" | "glyph";
		active?: boolean;
	}

	let { leader, color, size = 24, variant = "medallion", active = false }: Props = $props();

	const emblem = $derived(CIV_EMBLEMS[leader]);
	// Spend the badge's area on the mark, not concentric decorative rings.
	const glyphSize = $derived(size * 0.9);
</script>

{#if variant === "medallion"}
	<span
		class="cnd-emblem-medallion"
		class:active
		data-civ-emblem={leader}
		style={`--emblem-col:${color}; width:${size}px; height:${size}px;`}
		aria-hidden="true"
	>
		<svg viewBox="0 0 24 24" width={glyphSize} height={glyphSize} fill="none">
			{#each emblem.paths as p, idx (idx)}
				{#if p.mode === "fill"}
					<path
						d={p.d}
						fill="#f4ead6"
						fill-rule="evenodd"
						opacity={p.opacity ?? 1}
					/>
				{:else}
					<path
						d={p.d}
						stroke="#f4ead6"
						stroke-width={p.strokeWidth ?? 1.8}
						stroke-linecap="round"
						stroke-linejoin="round"
						opacity={p.opacity ?? 1}
					/>
				{/if}
			{/each}
		</svg>
	</span>
{:else}
	<span
		class="cnd-emblem-glyph"
		data-civ-emblem={leader}
		style={`color:${color}; width:${size}px; height:${size}px;`}
		aria-hidden="true"
	>
		<svg viewBox="0 0 24 24" width={size} height={size} fill="none">
			{#each emblem.paths as p, idx (idx)}
				{#if p.mode === "fill"}
					<path
						d={p.d}
						fill="currentColor"
						fill-rule="evenodd"
						opacity={p.opacity ?? 1}
					/>
				{:else}
					<path
						d={p.d}
						stroke="currentColor"
						stroke-width={p.strokeWidth ?? 2}
						stroke-linecap="round"
						stroke-linejoin="round"
						opacity={p.opacity ?? 1}
					/>
				{/if}
			{/each}
		</svg>
	</span>
{/if}

<style>
	.cnd-emblem-medallion {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		/* A softly squared heraldic tile: one contour, no coin rim or halo. */
		border-radius: 22% 22% 34% 34%;
		background: color-mix(in srgb, var(--emblem-col) 82%, #183b39);
		border: 1px solid color-mix(in srgb, var(--emblem-col) 64%, #f4ead6);
		flex-shrink: 0;
	}

	.cnd-emblem-medallion.active {
		border-color: var(--cnd-gold, #b99b6c);
		background: color-mix(in srgb, var(--emblem-col) 90%, #183b39);
	}

	.cnd-emblem-medallion svg,
	.cnd-emblem-glyph svg {
		display: block;
	}

	.cnd-emblem-glyph {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
	}
</style>
