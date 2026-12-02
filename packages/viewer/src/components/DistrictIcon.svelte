<script lang="ts">
	import type { DistrictType } from "civ-new-dawn-engine";
	import { Coins, Drama, FlaskConical, Hammer, Swords } from "lucide-svelte";

	interface Props {
		district: DistrictType;
		size?: number;
	}

	let { district, size = 12 }: Props = $props();
</script>

<span class={`cnd-dist-ico cnd-dist-${district}`} aria-hidden="true">
	{#if district === "campus"}
		<FlaskConical {size} />
	{:else if district === "commercialHub"}
		<Coins {size} />
	{:else if district === "industrialZone"}
		<Hammer {size} />
	{:else if district === "encampment"}
		<Swords {size} />
	{:else}
		<Drama {size} />
	{/if}
</span>

<style>
	.cnd-dist-ico {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
	}

	.cnd-dist-campus {
		color: var(--cnd-focus-science);
	}

	.cnd-dist-commercialHub {
		color: var(--cnd-focus-economy);
	}

	.cnd-dist-industrialZone {
		color: var(--cnd-focus-industry);
	}

	.cnd-dist-encampment {
		color: var(--cnd-focus-military);
	}

	.cnd-dist-theaterSquare {
		color: var(--cnd-focus-culture);
	}
</style>
