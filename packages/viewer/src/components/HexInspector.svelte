<script lang="ts">
	import type { ViewerPreferences } from "@boardgamers/protocol/contracts";
	import {
		CITY_STATE_BY_ID,
		DISTRICTS,
		hexKey,
		isMatureCity,
		LEADER_BY_ID,
		TERRAIN_DIFFICULTY,
		WONDER_BY_ID,
		type GameState,
		type MapSpace,
		type Terrain,
	} from "civ-new-dawn-engine";
	import {
		Building2,
		Castle,
		Crown,
		Flag,
		Hexagon,
		Landmark,
		Mountain,
		Shield,
		Swords,
		Truck,
	} from "lucide-svelte";
	import { getPlayerColor, RESOURCE_META, TERRAIN_LABELS } from "../lib/ui-helpers.js";
	import CivEmblem from "./CivEmblem.svelte";
	import DistrictIcon from "./DistrictIcon.svelte";
	import ResourceIcon from "./ResourceIcon.svelte";

	interface Props {
		state: GameState;
		space: MapSpace;
		preferences: ViewerPreferences | null;
	}

	let { state: gameState, space: sp, preferences }: Props = $props();

	const spUnits = $derived(gameState.units.filter((u) => hexKey(u.pos) === sp.key));
	const hasBarb = $derived(gameState.barbarians.some((b) => hexKey(b.pos) === sp.key));

	function terrainFill(terrain: Terrain): string {
		return `var(--cnd-terrain-${terrain})`;
	}

	function seatColor(seat: number): string {
		const p = gameState.players[seat];
		return p ? getPlayerColor(p, preferences) : "#8899aa";
	}
</script>

<div class="cnd-inspector" data-hex-inspector={sp.key} aria-live="polite">
	<div class="cnd-inspector-head">
		<span class="cnd-terrain-dot" style={`background:${terrainFill(sp.terrain)};`}></span>
		<strong>{TERRAIN_LABELS[sp.terrain]}</strong>
		<span
			class="cnd-inspector-diff"
			title={`Terrain Difficulty ${TERRAIN_DIFFICULTY[sp.terrain]}: requires a Focus Card at slot ${TERRAIN_DIFFICULTY[sp.terrain]}+ to build, control, or enter.`}
		>
			Diff {TERRAIN_DIFFICULTY[sp.terrain]}
		</span>
		<span class="cnd-inspector-coord">({sp.coord.q}, {sp.coord.r})</span>
	</div>
	<div class="cnd-inspector-body">
		{#if sp.naturalWonder}
			<div class="cnd-insp-row cnd-insp-gold">
				<Mountain size={12} />
				<strong>{sp.naturalWonder}</strong>
				<span class="cnd-insp-dim">(+2 Wonder Prod)</span>
			</div>
		{/if}
		{#if sp.resource}
			<div class="cnd-insp-row">
				<ResourceIcon resource={sp.resource} size={12} />
				<strong>{RESOURCE_META[sp.resource].label}</strong>
				<span class="cnd-insp-dim">(+2 matching Wonder)</span>
			</div>
		{/if}
		{#if sp.city}
			{@const owner = gameState.players[sp.city.owner]}
			{@const mature = isMatureCity(gameState, sp, sp.city.owner)}
			<div class="cnd-insp-row">
				{#if owner}
					<CivEmblem leader={owner.leader} color={seatColor(sp.city.owner)} size={15} />
				{/if}
				{#if sp.city.isCapital}
					<Crown size={12} class="cnd-insp-gold" />
				{:else}
					<Building2 size={12} />
				{/if}
				<span>{owner?.name}</span>
				<strong>{sp.city.isCapital ? "Capital" : "City"}</strong>
				{#if mature}<span class="cnd-tag-gold">Mature</span>{/if}
			</div>
			{#if sp.city.wonders.length > 0}
				<div class="cnd-insp-sub cnd-insp-row">
					<Landmark size={11} class="cnd-insp-gold" />
					{sp.city.wonders.map((id) => WONDER_BY_ID[id]?.name ?? id).join(", ")}
				</div>
			{/if}
		{/if}
		{#if sp.district}
			{@const owner = gameState.players[sp.district.owner]}
			<div class="cnd-insp-row">
				{#if owner}
					<CivEmblem leader={owner.leader} color={seatColor(sp.district.owner)} size={15} />
				{/if}
				<DistrictIcon district={sp.district.type} size={12} />
				<span>{owner?.name}</span>
				<strong>{DISTRICTS[sp.district.type].name}</strong>
			</div>
		{/if}
		{#if sp.control}
			{@const owner = gameState.players[sp.control.owner]}
			<div class="cnd-insp-row">
				{#if owner}
					<CivEmblem leader={owner.leader} color={seatColor(sp.control.owner)} size={15} />
				{/if}
				<Hexagon size={12} />
				<span>{owner?.name} Control</span>
				{#if sp.control.reinforced}
					<span class="cnd-tag-gold"><Shield size={9} /> Reinforced</span>
				{/if}
			</div>
		{/if}
		{#if sp.fort}
			<div class="cnd-insp-row">
				<Castle size={12} />
				<span>Fort</span>
				<strong>
					{sp.fort.owner !== null ? gameState.players[sp.fort.owner]?.name : "Neutral"}
				</strong>
			</div>
		{/if}
		{#if sp.cityState}
			{@const cs = CITY_STATE_BY_ID[sp.cityState.id]}
			<div class="cnd-insp-row">
				<Flag size={12} />
				<strong>{cs.name}</strong>
				<span class="cnd-insp-dim">(Def {cs.defense})</span>
			</div>
			<div class="cnd-insp-sub">{cs.diplomacyBonus}</div>
		{/if}
		{#if hasBarb}
			<div class="cnd-insp-row cnd-insp-danger">
				<Swords size={12} /> Barbarian
			</div>
		{/if}
		{#each spUnits as u (u.id)}
			{@const owner = gameState.players[u.owner]}
			<div class="cnd-insp-row">
				{#if owner}
					<CivEmblem leader={owner.leader} color={seatColor(u.owner)} size={15} />
				{/if}
				{#if u.kind === "army"}
					<Swords size={12} />
				{:else}
					<Truck size={12} />
				{/if}
				<span>{owner ? LEADER_BY_ID[owner.leader].civilization : `P${u.owner + 1}`}</span>
				<strong>{u.kind === "army" ? "Army" : "Caravan"}</strong>
			</div>
		{/each}
	</div>
</div>

<style>
	/* Anchored bottom-left so it never overlaps top-left PlayerRoster, top-right Controls, or centered ActionTray */
	.cnd-inspector {
		position: absolute;
		bottom: 10px;
		left: 10px;
		max-width: min(264px, calc(100% - 20px));
		padding: 8px 10px;
		border-radius: 10px;
		background: var(--cnd-bg-panel);
		border: 1px solid var(--cnd-border);
		box-shadow:
			inset 0 0 0 1px var(--cnd-card-inset),
			var(--cnd-shadow-md);
		backdrop-filter: blur(10px);
		font-size: 12px;
		pointer-events: none;
		z-index: 20;
	}

	.cnd-inspector-head {
		display: flex;
		align-items: center;
		gap: 6px;
		padding-bottom: 5px;
		border-bottom: 1px solid var(--cnd-border-subtle);
	}

	.cnd-terrain-dot {
		width: 10px;
		height: 10px;
		border-radius: 3px;
		border: 1px solid rgba(255, 255, 255, 0.35);
		flex-shrink: 0;
	}

	.cnd-inspector-diff {
		padding: 1px 5px;
		border-radius: 4px;
		background: var(--cnd-bg-subtle);
		font-size: 10.5px;
		font-weight: 700;
		color: var(--cnd-gold-bright);
	}

	.cnd-inspector-coord {
		margin-left: auto;
		font-size: 10.5px;
		color: var(--cnd-text-dim);
		font-variant-numeric: tabular-nums;
	}

	.cnd-inspector-body {
		display: flex;
		flex-direction: column;
		gap: 3px;
		margin-top: 5px;
	}

	.cnd-insp-row {
		display: flex;
		align-items: center;
		gap: 5px;
		flex-wrap: wrap;
		color: var(--cnd-text);
		line-height: 1.3;
	}

	.cnd-insp-sub {
		font-size: 11px;
		color: var(--cnd-text-muted);
		line-height: 1.3;
	}

	.cnd-insp-gold {
		color: var(--cnd-gold-bright);
		font-weight: 600;
	}

	.cnd-insp-danger {
		color: var(--cnd-danger);
		font-weight: 700;
	}

	.cnd-insp-dim {
		font-size: 11px;
		color: var(--cnd-text-dim);
	}

	.cnd-tag-gold {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 0 5px;
		border-radius: 4px;
		background: var(--cnd-gold-soft);
		border: 1px solid var(--cnd-gold);
		color: var(--cnd-gold-bright);
		font-size: 10px;
		font-weight: 700;
	}

	@media (max-width: 640px) {
		.cnd-inspector {
			font-size: 11px;
			padding: 6px 8px;
			max-width: min(230px, calc(100% - 20px));
		}
	}
</style>
