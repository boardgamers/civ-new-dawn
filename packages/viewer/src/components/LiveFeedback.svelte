<script lang="ts">
	import type { ViewerPreferences } from "@boardgamers/protocol/contracts";
	import type { PlayerState } from "civ-new-dawn-engine";
	import type { LiveFeedbackBatch } from "../lib/live-feedback-types.js";
	import { getPlayerColor } from "../lib/ui-helpers.js";
	import GameIcon from "./GameIcon.svelte";

	interface Props {
		feedback: LiveFeedbackBatch | null;
		players: readonly PlayerState[];
		preferences: ViewerPreferences | null;
	}
	let { feedback, players, preferences }: Props = $props();
	const visible = $derived(feedback?.callouts.slice(0, 5) ?? []);
	const extra = $derived(feedback?.callouts.slice(5) ?? []);
</script>

<!-- One persistent polite region. Map-anchored copies are decorative only. -->
<div class="cnd-live-feedback" role="status" aria-live="polite" aria-atomic="true" aria-label="Live game updates">
	{#if feedback && visible.length > 0}
		{#key feedback.id}
			<div class="cnd-live-notice cnd-atlas-frame" data-live-feedback={feedback.id}>
				{#each visible as callout (callout.id)}
					{@const player = callout.seat === null ? null : players.find((p) => p.seat === callout.seat)}
					<div
						class="cnd-live-update"
						class:loss={callout.tone === "loss"}
						data-live-callout={callout.id}
						style={`--feedback-owner: ${player ? getPlayerColor(player, preferences) : "var(--cnd-gold)"};`}
					>
						<span class="cnd-live-owner">{player?.name ?? "World"}</span>
						<GameIcon kind={callout.icon} size={16} />
						<span class="cnd-live-label">{callout.label}</span>
					</div>
				{/each}
				{#if extra.length > 0}
					<span class="cnd-live-extra">+{extra.length} more updates in the Journal</span>
					<span class="cnd-live-sr-only">
						{extra.map((c) => `${players.find((p) => p.seat === c.seat)?.name ?? "World"}: ${c.label}`).join(". ")}
					</span>
				{/if}
			</div>
		{/key}
	{/if}
</div>

<style>
	.cnd-live-feedback {
		position: absolute;
		z-index: 28;
		top: 14px;
		left: 50%;
		transform: translateX(-50%);
		width: min(440px, calc(100% - 150px));
		pointer-events: none;
	}
	.cnd-live-notice {
		padding: 10px 12px;
		border-radius: 9px;
		background: var(--cnd-bg-panel);
		box-shadow: 0 5px 20px #0003;
		animation: feedback-enter 180ms ease-out;
	}
	.cnd-live-update {
		display: grid;
		grid-template-columns: minmax(0, 80px) 16px minmax(0, 1fr);
		align-items: center;
		gap: 8px;
		padding: 4px 0;
		font-size: 12px;
		line-height: 1.4;
		color: var(--cnd-text);
	}
	.cnd-live-owner {
		padding-left: 7px;
		border-left: 3px solid var(--feedback-owner);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 11px;
		color: var(--cnd-text-muted);
	}
	.cnd-live-label {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.loss .cnd-live-label {
		color: var(--cnd-focus-military);
	}
	.cnd-live-extra {
		display: block;
		margin-top: 5px;
		font-size: 11px;
		color: var(--cnd-text-muted);
	}
	.cnd-live-sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	@keyframes feedback-enter {
		from { opacity: 0; transform: translateY(-5px); }
		to { opacity: 1; transform: translateY(0); }
	}
	@media (max-width: 700px) {
		.cnd-live-feedback {
			top: 56px;
			width: min(380px, calc(100% - 100px));
		}
		.cnd-live-update {
			grid-template-columns: minmax(0, 56px) 14px minmax(0, 1fr);
			gap: 6px;
			font-size: 11px;
		}
		:global(.cnd-tutorial-session) .cnd-live-feedback {
			top: auto;
			bottom: 12px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.cnd-live-notice { animation: none; }
	}
</style>
