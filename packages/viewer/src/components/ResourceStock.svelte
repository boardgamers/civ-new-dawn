<script lang="ts">
	import {
		ALL_RESOURCES,
		getPlayerNaturalWonderResources,
		LEADER_BY_ID,
		type GameState,
		type PlayerState,
	} from "civ-new-dawn-engine";
	import { RefreshCw, X } from "lucide-svelte";
	import { tick } from "svelte";
	import { RESOURCE_META } from "../lib/ui-helpers.js";
	import ResourceIcon from "./ResourceIcon.svelte";

	interface Props {
		state: GameState;
		player: PlayerState;
		open: boolean;
		onToggle: () => void;
		onClose: () => void;
	}

	let { state: gameState, player, open, onToggle, onClose }: Props = $props();
	const id = $props.id();
	let host = $state<HTMLDivElement>();
	let trigger = $state<HTMLButtonElement>();
	let closeButton = $state<HTMLButtonElement>();
	const civilization = $derived(LEADER_BY_ID[player.leader].civilization);
	const production = $derived(player.leader === "wilhelmina" ? 3 : 2);
	const natural = $derived(getPlayerNaturalWonderResources(gameState, player.seat));
	const resources = $derived(ALL_RESOURCES.map((type) => ({
		type,
		label: RESOURCE_META[type].label,
		owned: player.resources.filter((resource) => resource === type).length,
		reusable: natural.filter((resource) => resource === type).length,
	})));
	const reusable = $derived(resources.filter((resource) => resource.reusable > 0));
	const summary = $derived(resources.map((resource) => `${resource.label} ${resource.owned}`).join(", "));
	const naturalSummary = $derived(reusable.map((resource) => `${resource.label} ${resource.reusable}`).join(", "));

	function close(restoreFocus = false): void {
		onClose();
		if (restoreFocus) {
			trigger?.focus();
		}
	}

	function handlePointerDown(event: PointerEvent): void {
		if (open && event.target instanceof Node && !host?.contains(event.target)) {
			close();
		}
	}

	function handleKeydown(event: KeyboardEvent): void {
		if (open && event.key === "Escape") {
			event.preventDefault();
			close(true);
		}
	}

	async function toggle(): Promise<void> {
		const opening = !open;
		onToggle();
		if (opening) {
			await tick();
			closeButton?.focus();
		}
	}
</script>

<svelte:window onpointerdown={handlePointerDown} onkeydown={handleKeydown} />

<div class="cnd-resource-stock" bind:this={host} data-resource-stock data-resource-seat={player.seat}>
	<button
		bind:this={trigger}
		type="button"
		class="cnd-stock-button"
		class:active={open}
		data-resource-stock-button
		aria-label={`${civilization} resources. Owned: ${summary}.${naturalSummary ? ` Reusable from Natural Wonders: ${naturalSummary}.` : ""} View resource details.`}
		aria-expanded={open}
		aria-controls={`${id}-details`}
		aria-haspopup="dialog"
		title={`${civilization} · Owned resources: ${summary}. Click for names and spending rules.`}
		onclick={toggle}
	>
		<span class="cnd-stock-row">
			<span class="cnd-stock-caption">Stock</span>
			{#each resources as resource (resource.type)}
				<span class="cnd-stock-count" class:empty={resource.owned === 0} data-stock-resource={resource.type} data-count={resource.owned} title={`${resource.label}: ${resource.owned} owned. Spend each matching token for +${production} Production.`}>
					<ResourceIcon resource={resource.type} size={13} />
					<span class="cnd-num">{resource.owned}</span>
				</span>
			{/each}
		</span>
		{#if reusable.length > 0}
			<span class="cnd-stock-row cnd-stock-reusable" data-resource-reusable title="Reusable resources from controlled Natural Wonders. Not part of your consumable stock.">
				<span class="cnd-stock-caption"><RefreshCw size={10} /> Reuse</span>
				{#each reusable as resource (resource.type)}
					<span class="cnd-stock-count" data-reusable-resource={resource.type} data-count={resource.reusable} title={`${resource.label}: ${resource.reusable} reusable Natural Wonder resource${resource.reusable === 1 ? "" : "s"}. +${production} Production each toward matching Wonders; not consumed.`}>
						<ResourceIcon resource={resource.type} size={12} />
						<span class="cnd-num">{resource.reusable}</span>
					</span>
				{/each}
			</span>
		{/if}
	</button>

	{#if open}
		<div class="cnd-stock-details cnd-atlas-frame" id={`${id}-details`} role="dialog" aria-label={`${civilization} resources`} data-resource-details>
			<div class="cnd-stock-heading">
				<strong class="cnd-serif">{civilization} · Resources</strong>
				<button bind:this={closeButton} type="button" class="cnd-btn cnd-btn-sm cnd-btn-icon" aria-label="Close resources" onclick={() => close(true)}><X size={14} /></button>
			</div>
			<h3>Owned stock</h3>
			<div class="cnd-stock-list">
				{#each resources as resource (resource.type)}
					<div class:empty={resource.owned === 0}><ResourceIcon resource={resource.type} size={15} /><span>{resource.label}</span><strong class="cnd-num">{resource.owned}</strong></div>
				{/each}
			</div>
			<p>Spend a matching token for <strong>+{production} Production</strong> toward a World Wonder. Spent tokens return to supply.</p>
			{#if reusable.length > 0}
				<h3><RefreshCw size={12} /> Reusable · Natural Wonders</h3>
				<div class="cnd-stock-list">
					{#each reusable as resource (resource.type)}
						<div><ResourceIcon resource={resource.type} size={15} /><span>{resource.label}</span><strong class="cnd-num">{resource.reusable}</strong></div>
					{/each}
				</div>
				<p>Controlled Natural Wonders add <strong>+{production} Production</strong> each when their type matches. These resources are not consumed.</p>
			{/if}
			<p class="cnd-stock-note">Symbols on a Wonder show which resources it accepts—not what you own or must spend.</p>
		</div>
	{/if}
</div>

<style>
	.cnd-resource-stock { position: relative; flex-shrink: 0; }
	.cnd-stock-button {
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 2px;
		height: 36px;
		padding: 2px 8px;
		border: 1px solid var(--cnd-border-subtle);
		border-radius: 4px;
		background: transparent;
		color: var(--cnd-text);
		font: inherit;
		font-size: 11px;
		line-height: 1;
	}
	.cnd-stock-button:hover, .cnd-stock-button.active { background: var(--cnd-bg-subtle-hover); border-color: var(--cnd-border-strong); }
	.cnd-stock-button:focus-visible { outline: 2px solid var(--cnd-gold-bright); outline-offset: 2px; }
	.cnd-stock-row { display: flex; align-items: center; gap: 8px; min-height: 13px; }
	.cnd-stock-caption { display: inline-flex; align-items: center; gap: 3px; width: 40px; font-size: 10px; color: var(--cnd-text-muted); }
	.cnd-stock-count { display: inline-flex; align-items: center; gap: 3px; white-space: nowrap; }
	.cnd-stock-count .cnd-num { min-width: 1ch; }
	.empty { opacity: 0.55; }
	.cnd-stock-reusable { color: var(--cnd-gold-bright); }
	.cnd-stock-details {
		position: absolute;
		top: calc(100% + 10px);
		right: 0;
		width: min(328px, calc(100vw - 24px));
		max-height: calc(100dvh - 110px);
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 14px;
		border: 1px solid var(--cnd-border-strong);
		border-radius: 8px;
		background: var(--cnd-bg-panel-solid);
		box-shadow: var(--cnd-shadow-lg);
		font-size: 12px;
		z-index: 60;
	}
	.cnd-stock-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 16px; }
	.cnd-stock-heading button { flex-shrink: 0; }
	h3 { display: flex; align-items: center; gap: 5px; margin: 12px 0 7px; color: var(--cnd-text-muted); font-size: 11px; font-weight: 600; }
	.cnd-stock-list { display: grid; grid-template-columns: 1fr 1fr; gap: 7px 16px; }
	.cnd-stock-list > div { display: flex; align-items: center; gap: 6px; }
	.cnd-stock-list strong { margin-left: auto; }
	p { margin: 10px 0 0; line-height: 1.5; color: var(--cnd-text-muted); }
	.cnd-stock-note { padding-top: 10px; border-top: 1px solid var(--cnd-border-subtle); }
	@media (max-width: 760px) {
		.cnd-stock-button { padding-inline: 5px; }
		.cnd-stock-row { gap: 6px; }
		.cnd-stock-caption { width: 38px; }
		.cnd-stock-details { left: 0; right: auto; }
	}
</style>
