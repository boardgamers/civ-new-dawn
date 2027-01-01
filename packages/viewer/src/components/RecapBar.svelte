<script lang="ts">
	import type { ViewerPreferences } from "@boardgamers/protocol/contracts";
	import type { GameState } from "civ-new-dawn-engine";
	import { ChevronLeft, ChevronRight, Compass, Pause, Play, RotateCcw, X } from "lucide-svelte";
	import type { RecapFrame } from "../lib/recap.js";
	import { getPlayerColor } from "../lib/ui-helpers.js";
	import CivEmblem from "./CivEmblem.svelte";

	interface Props {
		state: GameState;
		preferences: ViewerPreferences | null;
		frames: readonly RecapFrame[];
		index: number;
		playing: boolean;
		liveAuto?: boolean;
		onStep: (delta: number) => void;
		onTogglePlay: () => void;
		onClose: () => void;
	}

	let {
		state: gameState,
		preferences,
		frames,
		index,
		playing,
		liveAuto = false,
		onStep,
		onTogglePlay,
		onClose,
	}: Props = $props();

	const frame = $derived(frames[index] ?? null);
	const actor = $derived(frame && frame.actorSeat !== null ? (gameState.players[frame.actorSeat] ?? null) : null);
	const actorColor = $derived(actor ? getPlayerColor(actor, preferences) : "var(--cnd-gold)");
	const atEnd = $derived(index >= frames.length - 1);
</script>

{#if frame}
	<aside class="cnd-recap-bar cnd-atlas-frame" data-recap-bar aria-label="Turn recap">
		<div class="cnd-recap-head">
			<div class="cnd-recap-who">
				{#if actor}
					<CivEmblem leader={actor.leader} color={actorColor} size={22} />
				{:else}
					<span class="cnd-recap-ico"><Compass size={15} /></span>
				{/if}
				<strong class="cnd-serif">{frame.title}</strong>
			</div>
			<span class="cnd-recap-step cnd-num">
				{#if liveAuto}Live · {/if}{index + 1} / {frames.length}
			</span>
		</div>

		<ul class="cnd-recap-lines">
			{#each frame.summaries as line, i (`${frame.id}-${i}`)}
				<li>{line}</li>
			{/each}
		</ul>

		<div class="cnd-recap-controls">
			<div class="cnd-recap-nav">
				<button
					type="button"
					class="cnd-btn cnd-btn-sm"
					disabled={index <= 0}
					aria-label="Previous recap step"
					onclick={() => onStep(-1)}
				>
					<ChevronLeft size={14} />
					<span>Back</span>
				</button>
				<button
					type="button"
					class="cnd-btn cnd-btn-sm"
					aria-label={playing ? "Pause recap" : atEnd ? "Replay recap" : "Play recap"}
					onclick={onTogglePlay}
				>
					{#if playing}
						<Pause size={13} />
						<span>Pause</span>
					{:else if atEnd}
						<RotateCcw size={13} />
						<span>Replay</span>
					{:else}
						<Play size={13} />
						<span>Play</span>
					{/if}
				</button>
				<button
					type="button"
					class="cnd-btn cnd-btn-sm"
					disabled={atEnd}
					aria-label="Next recap step"
					onclick={() => onStep(1)}
				>
					<span>Next</span>
					<ChevronRight size={14} />
				</button>
			</div>
			<button type="button" class="cnd-btn cnd-btn-sm cnd-btn-primary" onclick={onClose}>
				<X size={13} />
				<span>{liveAuto ? "Skip" : "Done"}</span>
			</button>
		</div>
	</aside>
{/if}

<style>
	.cnd-recap-bar {
		position: absolute;
		top: 14px;
		left: 50%;
		transform: translateX(-50%);
		width: min(440px, calc(100% - 28px));
		padding: 10px 13px;
		border-radius: 8px;
		border: 1px solid var(--cnd-border-strong);
		background: var(--cnd-bg-panel);
		backdrop-filter: blur(12px);
		box-shadow: var(--cnd-shadow-md);
		z-index: 34;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.cnd-recap-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
	}

	.cnd-recap-who {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		font-size: 14px;
		color: var(--cnd-text);
	}

	.cnd-recap-ico {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 22px;
		height: 22px;
		border-radius: 999px;
		background: var(--cnd-accent-sea-soft);
		color: var(--cnd-accent-sea-bright);
		flex-shrink: 0;
	}

	.cnd-recap-step {
		padding: 2px 7px;
		border-radius: 999px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border);
		font-size: 11px;
		font-weight: 700;
		color: var(--cnd-text-dim);
		white-space: nowrap;
	}

	.cnd-recap-lines {
		margin: 0;
		padding-left: 16px;
		display: flex;
		flex-direction: column;
		gap: 3px;
		font-size: 12.5px;
		line-height: 1.42;
		color: var(--cnd-text-muted);
	}

	.cnd-recap-lines li::marker {
		color: var(--cnd-gold);
	}

	.cnd-recap-controls {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding-top: 6px;
		border-top: 1px solid var(--cnd-border-subtle);
	}

	.cnd-recap-nav {
		display: inline-flex;
		align-items: center;
		gap: 5px;
	}

	@media (max-width: 640px) {
		.cnd-recap-bar {
			top: 8px;
			padding: 8px 10px;
		}
		.cnd-recap-nav .cnd-btn span {
			display: none;
		}
	}
</style>
