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
		color: #e6dcc6;
	}

	.cnd-res-mercury {
		color: #9cb6c2;
	}

	.cnd-res-oil {
		color: #c97b45;
	}

	.cnd-res-diamond {
		color: #cedadd;
	}

	:global(.cnd-root[data-theme="light"]) .cnd-res-marble {
		color: #756144;
	}

	:global(.cnd-root[data-theme="light"]) .cnd-res-mercury {
		color: #3b6375;
	}

	:global(.cnd-root[data-theme="light"]) .cnd-res-oil {
		color: #8f4a1d;
	}

	:global(.cnd-root[data-theme="light"]) .cnd-res-diamond {
		color: #3c6578;
	}
</style>
