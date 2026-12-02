<script lang="ts">
	import {
		GAME_ICON_COLORS,
		GAME_ICON_SHAPES,
		resolveIconPaint,
		type GameIconKind,
	} from "../lib/game-icons.js";

	export type { GameIconKind };

	interface Props {
		kind?: GameIconKind;
		name?: GameIconKind;
		size?: number;
		color?: string;
		class?: string;
	}

	let { kind, name, size = 16, color, class: className = "" }: Props = $props();

	const resolvedKind = $derived<GameIconKind>(kind ?? name ?? "difficulty");
	const fillColor = $derived(color ?? GAME_ICON_COLORS[resolvedKind]);
	const shapes = $derived(GAME_ICON_SHAPES[resolvedKind]);
</script>

<svg
	class={`cnd-game-icon ${className}`.trim()}
	data-game-icon={resolvedKind}
	viewBox="0 0 20 20"
	width={size}
	height={size}
	fill="none"
	aria-hidden="true"
>
	{#each shapes as shape, idx (idx)}
		{#if shape.tag === "path"}
			<path
				d={shape.d}
				fill={resolveIconPaint(shape.fill, fillColor)}
				stroke={resolveIconPaint(shape.stroke, fillColor)}
				stroke-width={shape.strokeWidth}
				stroke-linecap={shape.strokeLinecap}
				stroke-linejoin={shape.strokeLinejoin}
				opacity={shape.opacity}
			/>
		{:else if shape.tag === "rect"}
			<rect
				x={shape.x}
				y={shape.y}
				width={shape.width}
				height={shape.height}
				rx={shape.rx}
				fill={resolveIconPaint(shape.fill, fillColor)}
			/>
		{:else if shape.tag === "circle"}
			<circle
				cx={shape.cx}
				cy={shape.cy}
				r={shape.r}
				fill={resolveIconPaint(shape.fill, fillColor)}
				stroke={resolveIconPaint(shape.stroke, fillColor)}
				stroke-width={shape.strokeWidth}
			/>
		{:else if shape.tag === "polygon"}
			<polygon
				points={shape.points}
				fill={resolveIconPaint(shape.fill, fillColor)}
				stroke={resolveIconPaint(shape.stroke, fillColor)}
				stroke-width={shape.strokeWidth}
			/>
		{/if}
	{/each}
</svg>

<style>
	.cnd-game-icon {
		display: inline-block;
		flex-shrink: 0;
		vertical-align: middle;
	}
</style>
