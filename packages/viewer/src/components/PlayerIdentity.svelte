<script lang="ts">
	import type { ViewerPreferences } from "@boardgamers/protocol/contracts";
	import { playerBadges } from "@boardgamers/protocol/player-badges";
	import { onDestroy } from "svelte";
	import type { PlayerProfiles } from "../lib/viewer-state.svelte.js";

	interface Props {
		seat: number;
		name: string;
		avatar?: string;
		preferences: ViewerPreferences | null;
		profiles?: PlayerProfiles | null;
	}

	let { seat, name, avatar = "", preferences, profiles = null }: Props = $props();
	const displayName = $derived(name.trim() || `Player ${seat + 1}`);
	// The host chooses and orders these; the helper also supports older Pro-only hosts.
	const badges = $derived(playerBadges(preferences?.bgs, seat));
	let failedImages = $state<string[]>([]);
	let hovering = false;

	function imageFailed(event: Event) {
		if (event.currentTarget instanceof HTMLImageElement) {
			failedImages.push(event.currentTarget.getAttribute("src") ?? "");
		}
	}

	function showProfile(event: PointerEvent & { currentTarget: HTMLSpanElement }) {
		if (event.pointerType === "touch" || !profiles) {
			return;
		}
		const { x, y, width, height } = event.currentTarget.getBoundingClientRect();
		hovering = true;
		profiles.hoverPlayer(seat, { x, y, width, height });
	}

	function leaveProfile() {
		if (hovering) {
			profiles?.leavePlayer();
		}
		hovering = false;
	}

	onDestroy(leaveProfile);
</script>

<span
	class="cnd-player-identity"
	role="group"
	aria-label="Player account"
	data-player-identity={seat}
	onpointerenter={showProfile}
	onpointerleave={leaveProfile}
>
	{#if avatar && !failedImages.includes(avatar)}
		<img class="cnd-player-avatar" data-player-avatar={seat} src={avatar} alt="" referrerpolicy="no-referrer" onerror={imageFailed} />
	{/if}
	<span class="cnd-player-username" title={displayName}>{displayName}</span>
	{#each badges as badge (badge.id)}
		{@const mainImage = badge.boardgameIconUrl ?? badge.url}
		{#if !failedImages.includes(mainImage)}
			<span class="cnd-player-badge" data-player-badge={badge.id} title={badge.description ? `${badge.label} · ${badge.description}` : badge.label}>
				<img src={mainImage} alt={badge.label} referrerpolicy="no-referrer" onerror={imageFailed} />
				{#if badge.boardgameIconUrl && !failedImages.includes(badge.url)}
					<img class="cnd-badge-marker" src={badge.url} alt="" referrerpolicy="no-referrer" onerror={imageFailed} />
				{/if}
			</span>
		{/if}
	{/each}
</span>

<style>
	.cnd-player-identity {
		display: inline-flex;
		align-items: center;
		align-self: flex-start;
		gap: 4px;
		min-width: 0;
		max-width: 100%;
		color: var(--cnd-text-muted);
		font-family: var(--cnd-font-sans);
		font-size: 11px;
		line-height: 18px;
		white-space: nowrap;
	}
	.cnd-player-username {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.cnd-player-avatar {
		width: 16px;
		height: 16px;
		flex-shrink: 0;
		object-fit: cover;
		border-radius: 50%;
	}
	.cnd-player-badge {
		position: relative;
		display: inline-flex;
		width: 16px;
		height: 16px;
		flex-shrink: 0;
	}
	.cnd-player-badge img {
		width: 100%;
		height: 100%;
		object-fit: contain;
	}
	.cnd-player-badge .cnd-badge-marker {
		position: absolute;
		right: -2px;
		bottom: -2px;
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: var(--cnd-bg-panel-solid);
	}
</style>
