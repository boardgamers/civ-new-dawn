<script lang="ts">
	import type { ChatController } from "@boardgamers/protocol/chat";
	import { mountChat } from "@boardgamers/protocol/chat/dom";
	import { MessageSquare, Minus, X } from "lucide-svelte";
	import { onDestroy } from "svelte";

	interface Props {
		chat: ChatController;
		minimized?: boolean;
		layer?: number;
		onActivate?: () => void;
		onMinimize?: () => void;
		onClose: () => void;
		onOpenPlayer?: (seat: number) => void;
	}

	let {
		chat,
		minimized = false,
		layer = 65,
		onActivate,
		onMinimize,
		onClose,
		onOpenPlayer,
	}: Props = $props();

	let hostEl = $state<HTMLDivElement | null>(null);
	let mounted: ReturnType<typeof mountChat> | null = null;

	$effect(() => {
		if (!hostEl) {
			return;
		}
		if (!mounted) {
			mounted = mountChat(hostEl, {
				chat,
				...(onOpenPlayer ? { openPlayer: onOpenPlayer } : {}),
				labels: {
					title: "Table Chat",
					placeholder: "Write a message…",
				},
			});
			mounted.open();
		}
	});

	$effect(() => {
		chat.setOpen(!minimized);
		if (!minimized) {
			mounted?.open();
			mounted?.refresh();
		}
	});

	onDestroy(() => {
		chat.setOpen(false);
		mounted?.destroy();
		mounted = null;
	});
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<aside
	class="cnd-chat-drawer cnd-atlas-frame"
	class:minimized
	data-drawer="chat"
	aria-label="Table chat"
	aria-hidden={minimized ? "true" : undefined}
	style={`z-index:${layer};`}
	onpointerdown={() => onActivate?.()}
>
	<div class="cnd-chat-head">
		<div class="cnd-chat-title">
			<MessageSquare size={15} />
			<strong class="cnd-serif">Chat</strong>
		</div>
		<div class="cnd-chat-head-actions">
			{#if onMinimize}
				<button
					type="button"
					class="cnd-btn cnd-btn-sm cnd-btn-icon"
					data-drawer-minimize
					aria-label="Minimize drawer"
					title="Minimize"
					onclick={onMinimize}
				>
					<Minus size={14} />
				</button>
			{/if}
			<button
				type="button"
				class="cnd-btn cnd-btn-sm cnd-btn-icon"
				aria-label="Close drawer"
				title="Close"
				onclick={onClose}
			>
				<X size={14} />
			</button>
		</div>
	</div>
	<div bind:this={hostEl} class="cnd-chat-host"></div>
</aside>

<style>
	.cnd-chat-drawer {
		position: absolute;
		top: 0;
		right: 0;
		bottom: var(--cnd-panel-shelf-height, 0px);
		width: min(390px, 100%);
		display: flex;
		flex-direction: column;
		background: var(--cnd-bg-panel-solid);
		border-left: 1px solid var(--cnd-border-strong);
		box-shadow: var(--cnd-shadow-lg);
		overflow: hidden;
	}

	.cnd-chat-drawer.minimized {
		display: none;
	}

	.cnd-chat-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 10px 14px;
		border-bottom: 1px solid var(--cnd-border);
		flex-shrink: 0;
	}

	.cnd-chat-title {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		font-size: 15px;
		color: var(--cnd-text);
	}

	.cnd-chat-head-actions {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}

	.cnd-chat-host {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		overflow: hidden;
		padding: 8px 10px 10px;
	}

	.cnd-chat-host :global(.bgs-chat) {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		width: 100%;
		border: 0;
		background: transparent;
		color: var(--cnd-text);
		box-shadow: none;
	}

	.cnd-chat-host :global(.bgs-chat > summary) {
		display: none;
	}
</style>
