<script lang="ts">
	import type { ResourceType } from "civ-new-dawn-engine";
	import { Columns3, Droplet, Flame, Gem } from "lucide-svelte";

	interface Props {
		resource: ResourceType;
		size?: number;
	}

	let { resource, size = 12 }: Props = $props();
</script>

<span class={`cnd-res-ico cnd-res-${resource}`} aria-hidden="true">
	{#if resource === "marble"}
		<Columns3 {size} />
	{:else if resource === "mercury"}
		<Droplet {size} />
	{:else if resource === "oil"}
		<Flame {size} />
	{:else}
		<Gem {size} />
	{/if}
</span>

<style>
	.cnd-res-ico {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
	}

	.cnd-res-marble {
		color: #e9dfc9;
	}

	.cnd-res-mercury {
		color: #6cd6ee;
	}

	.cnd-res-oil {
		color: #e08d4f;
	}

	.cnd-res-diamond {
		color: #93e8ff;
	}

	:global(.cnd-root[data-theme="light"]) .cnd-res-marble {
		color: #7d6746;
	}

	:global(.cnd-root[data-theme="light"]) .cnd-res-mercury {
		color: #167b96;
	}

	:global(.cnd-root[data-theme="light"]) .cnd-res-oil {
		color: #9b4f18;
	}

	:global(.cnd-root[data-theme="light"]) .cnd-res-diamond {
		color: #1879a8;
	}
</style>
