<script lang="ts">
	import type { ViewerPreferences } from "@boardgamers/protocol/contracts";
	import { getPlayerSymbol } from "../lib/ui-helpers.js";

	interface Props {
		seat: number;
		preferences: ViewerPreferences | null;
		color?: string;
		size?: number;
	}

	let { seat, preferences, color = "currentColor", size = 14 }: Props = $props();

	const sym = $derived(getPlayerSymbol(seat, preferences));
</script>

<span
	class="cnd-cb-symbol"
	data-player-symbol={sym.id}
	title={`Player symbol: ${sym.id}`}
	style={`--cb-col:${color};width:${size}px;height:${size}px;`}
>
	<svg viewBox="0 0 16 16" width={size - 2} height={size - 2} aria-hidden="true">
		<path d={sym.path} fill="currentColor" />
	</svg>
</span>

<style>
	.cnd-cb-symbol {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border-radius: 3px;
		background: color-mix(in srgb, var(--cb-col) 22%, rgba(10, 24, 28, 0.85));
		border: 1px solid color-mix(in srgb, var(--cb-col) 75%, #fff);
		color: #fffdf5;
		flex-shrink: 0;
		line-height: 1;
	}
</style>
