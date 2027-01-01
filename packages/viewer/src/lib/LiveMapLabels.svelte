<script lang="ts">
	import type { HexCoord } from "civ-new-dawn-engine";
	import GameIcon from "../components/GameIcon.svelte";
	import { MAP_LABEL_LIFETIME, type MapLiveLabel } from "./map-live-labels.js";

	interface Props {
		labels: MapLiveLabel[];
		reducedMotion: boolean;
		project: (coord: HexCoord) => { x: number; y: number } | null;
	}

	let { labels, reducedMotion, project }: Props = $props();
	const elements = new Map<string, HTMLElement>();

	function register(node: HTMLElement, key: string) {
		elements.set(key, node);
		refresh();
		return { destroy: () => elements.delete(key) };
	}

	/** Called only when the camera renders, not by an additional animation loop. */
	export function refresh(): void {
		for (const label of labels) {
			const node = elements.get(label.key);
			if (!node) {
				continue;
			}
			const point = project(label.coord);
			node.style.visibility = point ? "visible" : "hidden";
			if (point) {
				node.style.transform = `translate(${point.x.toFixed(1)}px, ${(point.y - 30 - label.slot * 50).toFixed(1)}px) translate(-50%, -100%)`;
			}
		}
	}

	// Synchronous reads inside project() also track the SVG map's pan/zoom state.
	$effect(() => refresh());
</script>

<!-- Global feedback is announced elsewhere; these board-local labels are visual only. -->
<div class="cnd-live-map-labels" aria-hidden="true" class:reduced-motion={reducedMotion}>
	{#each labels as label (label.key)}
		<div class="cnd-live-map-anchor" use:register={label.key} data-live-callout={label.id} data-live-callout-hex={label.location}>
			<div
				class="cnd-live-map-label"
				class:loss={label.tone === "loss"}
				style={`animation-duration:${MAP_LABEL_LIFETIME}ms;animation-delay:-${Math.max(0, Date.now() - label.createdAt)}ms`}
			>
				<GameIcon kind={label.icon} size={15} color="currentColor" />
				<span>{label.label}</span>
			</div>
		</div>
	{/each}
</div>

<style>
	.cnd-live-map-labels {
		position: absolute;
		inset: 0;
		pointer-events: none;
		overflow: hidden;
		z-index: 15;
	}

	.cnd-live-map-anchor {
		position: absolute;
		left: 0;
		top: 0;
		visibility: hidden;
	}

	.cnd-live-map-label {
		display: flex;
		align-items: center;
		gap: 5px;
		padding: 5px 8px;
		border: 1px solid #d6bd7e;
		border-radius: 6px;
		background: rgba(18, 38, 40, 0.96);
		color: #fff1c8;
		box-shadow: 0 2px 9px rgba(0, 0, 0, 0.3);
		font: 700 12px/1.2 var(--cnd-font-body, system-ui, sans-serif);
		white-space: nowrap;
		animation: map-gain-rise 2400ms both linear;
	}

	.cnd-live-map-label.loss {
		border-color: #e8a698;
		color: #ffe0d8;
	}

	@keyframes map-gain-rise {
		0% { opacity: 0; transform: translateY(4px); }
		10% { opacity: 1; }
		75% { opacity: 1; }
		100% { opacity: 0; transform: translateY(-18px); }
	}

	.reduced-motion .cnd-live-map-label { animation: none; }
	@media (prefers-reduced-motion: reduce) {
		.cnd-live-map-label { animation: none; }
	}
</style>
