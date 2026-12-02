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
	const glyphSize = $derived(Math.max(12, Math.round(size * 0.84)));
</script>

{#if variant === "medallion"}
	<span
		class="cnd-emblem-medallion"
		class:active
		data-civ-emblem={leader}
		style={`--emblem-col:${color}; width:${size}px; height:${size}px;`}
		aria-hidden="true"
	>
		<svg viewBox="1.5 1.5 21 21" width={glyphSize} height={glyphSize} fill="none">
			{#each emblem.paths as p, idx (idx)}
				{#if p.mode === "fill"}
					<path
						d={p.d}
						fill="#fff7e2"
						fill-rule="evenodd"
						opacity={p.opacity ?? 1}
					/>
				{:else}
					<path
						d={p.d}
						stroke="#fff7e2"
						stroke-width={Math.max(2.1, p.strokeWidth ?? 2.1)}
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
		<svg viewBox="1.5 1.5 21 21" width={size} height={size} fill="none">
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
		border-radius: 50%;
		background: radial-gradient(
			circle at 35% 28%,
			color-mix(in srgb, var(--emblem-col) 78%, #ffffff) 0%,
			var(--emblem-col) 66%,
			color-mix(in srgb, var(--emblem-col) 68%, #000000) 100%
		);
		border: 1.5px solid color-mix(in srgb, var(--emblem-col) 40%, var(--cnd-gold-bright));
		box-shadow:
			inset 0 1px 2px rgba(255, 255, 255, 0.35),
			0 1px 4px rgba(0, 0, 0, 0.35);
		flex-shrink: 0;
	}

	.cnd-emblem-medallion.active::after {
		content: "";
		position: absolute;
		inset: -3.5px;
		border-radius: 50%;
		border: 1.5px solid var(--cnd-gold-bright);
		animation: cnd-emblem-pulse 1.8s ease-in-out infinite;
		pointer-events: none;
	}

	.cnd-emblem-medallion svg,
	.cnd-emblem-glyph svg {
		display: block;
		filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.38));
	}

	.cnd-emblem-glyph {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
	}

	@keyframes cnd-emblem-pulse {
		0%,
		100% {
			opacity: 0.95;
			transform: scale(1);
			box-shadow: 0 0 8px var(--cnd-gold-glow);
		}
		50% {
			opacity: 0.45;
			transform: scale(1.08);
			box-shadow: 0 0 14px var(--cnd-gold-glow);
		}
	}
</style>
