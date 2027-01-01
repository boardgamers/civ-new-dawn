<script lang="ts">
	import type { ViewerPreferences } from "@boardgamers/protocol/contracts";
	import {
		ALL_WONDER_CATEGORIES,
		CITY_STATE_BY_ID,
		computeDefenderBaseBonus,
		DISTRICTS,
		hexKey,
		isFriendlySpace,
		isMapEdge,
		isMatureCity,
		LEADER_BY_ID,
		TERRAIN_DIFFICULTY,
		WONDER_BY_ID,
		type FocusType,
		type GameState,
		type MapSpace,
		type Terrain,
		type WonderCategory,
		type WorldWonderDef,
	} from "civ-new-dawn-engine";
	import {
		AlertCircle,
		ArrowRight,
		Coins,
		Compass,
		Crown,
		Flag,
		FlaskConical,
		Hammer,
		Mountain,
		Palette,
		Shield,
		Sprout,
		Swords,
		Waves,
		X,
	} from "lucide-svelte";
	import { computeBarbarianForecast } from "../lib/barbarian-forecast.js";
	import {
		canAffordMarketWonder,
		type HexContextualAction,
		type WonderAffordability,
	} from "../lib/action-draft.svelte.js";
	import {
		FOCUS_META,
		getPlayerColor,
		RESOURCE_META,
		TERRAIN_LABELS,
		WONDER_CATEGORY_META,
	} from "../lib/ui-helpers.js";
	import { isColorBlindMode } from "../lib/ui-helpers.js";
	import CivEmblem from "./CivEmblem.svelte";
	import DistrictIcon from "./DistrictIcon.svelte";
	import GameIcon from "./GameIcon.svelte";
	import PlayerSymbolBadge from "./PlayerSymbolBadge.svelte";
	import ResourceIcon from "./ResourceIcon.svelte";
	import WonderArt from "./WonderArt.svelte";

	interface Props {
		state: GameState;
		space: MapSpace;
		preferences: ViewerPreferences | null;
		pinned?: boolean;
		viewerSeat?: number;
		canAct?: boolean;
		contextualActions?: HexContextualAction[];
		blockerReason?: string | null;
		onClose?: () => void;
		onContextualAction?: (action: HexContextualAction) => void;
		onSelectMatchingWonder?: (category: WonderCategory, affordable: boolean) => void;
	}

	let {
		state: gameState,
		space: sp,
		preferences,
		pinned = false,
		viewerSeat,
		canAct = false,
		contextualActions = [],
		blockerReason = null,
		onClose,
		onContextualAction,
		onSelectMatchingWonder,
	}: Props = $props();

	const spUnits = $derived(gameState.units.filter((u) => hexKey(u.pos) === sp.key));
	const colorBlind = $derived(isColorBlindMode(preferences));
	const hasBarb = $derived(gameState.barbarians.some((b) => hexKey(b.pos) === sp.key));
	const barbForecast = $derived(
		sp.barbarianSpawnLetter || hasBarb ? computeBarbarianForecast(gameState) : null
	);
	const isNextBarbSpawn = $derived(barbForecast?.nextSpawn?.key === sp.key);
	const isWater = $derived(sp.terrain === "water");
	const isExploreEdge = $derived(
		!isWater && gameState.unexploredTileStack.length > 0 && isMapEdge(gameState.map, sp.coord)
	);
	const viewerControlsHex = $derived(viewerSeat !== undefined && isFriendlySpace(sp, viewerSeat));

	const resourceType = $derived(sp.resource ?? sp.naturalWonderResource);
	const matchingWonders = $derived.by(
		(): {
			category: WonderCategory;
			wonder: WorldWonderDef;
			discount: number;
			afford: WonderAffordability | null;
		}[] => {
			if (!resourceType) {
				return [];
			}
			const list: {
				category: WonderCategory;
				wonder: WorldWonderDef;
				discount: number;
				afford: WonderAffordability | null;
			}[] = [];
			for (const cat of ALL_WONDER_CATEGORIES) {
				const slot = gameState.wonderMarket[cat];
				if (!slot?.wonderId) {
					continue;
				}
				const wDef = WONDER_BY_ID[slot.wonderId];
				if (!wDef || !wDef.resources.includes(resourceType)) {
					continue;
				}
				const afford =
					viewerSeat !== undefined ? canAffordMarketWonder(gameState, viewerSeat, cat) : null;
				list.push({ category: cat, wonder: wDef, discount: slot.discount, afford });
			}
			return list;
		}
	);

	const showActions = $derived(pinned && canAct && contextualActions.length > 0);

	const hasDetails = $derived(
		isWater ||
			Boolean(sp.naturalWonder) ||
			Boolean(sp.resource) ||
			Boolean(sp.city) ||
			Boolean(sp.district) ||
			Boolean(sp.control) ||
			Boolean(sp.fort) ||
			Boolean(sp.cityState) ||
			hasBarb ||
			spUnits.length > 0 ||
			(pinned && isExploreEdge)
	);

	const hasBodyContent = $derived(hasDetails || showActions || Boolean(blockerReason));

	function terrainFill(terrain: Terrain): string {
		return `var(--cnd-terrain-${terrain})`;
	}

	function seatColor(seat: number): string {
		const p = gameState.players[seat];
		return p ? getPlayerColor(p, preferences) : "#8899aa";
	}

	function focusIconName(focus: FocusType): FocusType {
		return focus;
	}
</script>

<div
	class="cnd-inspector cnd-atlas-frame"
	class:pinned
	data-hex-inspector={sp.key}
	data-hex-inspector-pinned={pinned ? "true" : "false"}
	aria-live="polite"
>
	<div class="cnd-inspector-head" class:has-body={hasBodyContent}>
		<span class="cnd-terrain-dot" style={`background:${terrainFill(sp.terrain)};`}></span>
		<strong class="cnd-serif cnd-inspector-title">{TERRAIN_LABELS[sp.terrain]}</strong>
		{#if isWater}
			<span
				class="cnd-inspector-diff cnd-diff-water"
				title="Water is impassable until Tier III–IV cards or Indonesia’s Jongs."
			>
				Impassable
			</span>
		{:else}
			<span
				class="cnd-inspector-diff cnd-num"
				title={`Terrain Difficulty ${TERRAIN_DIFFICULTY[sp.terrain]}: requires a Focus Card at Slot ${TERRAIN_DIFFICULTY[sp.terrain]}+ to build, control, or enter.`}
			>
				<GameIcon kind="difficulty" size={12} color="currentColor" />
				Difficulty {TERRAIN_DIFFICULTY[sp.terrain]}
			</span>
		{/if}
		<span class="cnd-inspector-coord cnd-num">({sp.coord.q}, {sp.coord.r})</span>
		{#if pinned && onClose}
			<button
				type="button"
				class="cnd-insp-close"
				aria-label="Close hex details"
				title="Close (Esc)"
				onclick={onClose}
			>
				<X size={13} />
			</button>
		{/if}
	</div>

	{#if hasBodyContent}
		<div class="cnd-inspector-body cnd-scroll">
			{#if blockerReason}
				<div class="cnd-insp-blocker" data-hex-blocker role="status">
					<AlertCircle size={13} class="cnd-blocker-ico" />
					<span>{blockerReason}</span>
				</div>
			{/if}

			{#if isWater}
				<div class="cnd-insp-row cnd-insp-water" data-water-note>
					<Waves size={13} class="cnd-insp-ico-info" />
					<span>Impassable until Tier III–IV cards or Indonesia’s Jongs.</span>
				</div>
			{/if}

			{#if sp.naturalWonder}
				<div class="cnd-insp-block">
					<div class="cnd-insp-row cnd-insp-gold">
						<Mountain size={13} />
						<strong>{sp.naturalWonder}</strong>
						<span class="cnd-insp-dim">(reusable {sp.naturalWonderResource ? RESOURCE_META[sp.naturalWonderResource].label : "resource"})</span>
					</div>
					{#if pinned}
						<div class="cnd-insp-sub">
							Its printed resource type is reusable while controlled, never consumed. Only matching World Wonders benefit (+2 Production; +3 for Wilhelmina).
						</div>
						{#if !viewerControlsHex}
							<div class="cnd-insp-tip">Place a Control Token or District here to claim.</div>
						{/if}
					{/if}
				</div>
			{/if}

			{#if resourceType}
				{@const rMeta = RESOURCE_META[resourceType]}
				<div class="cnd-insp-block" data-resource-detail={resourceType}>
					<div class="cnd-insp-row">
						<ResourceIcon resource={resourceType} size={13} />
						<strong>{rMeta.label}</strong>
						<span class="cnd-insp-dim">({sp.resource ? "collect, then spend" : "reusable"} · matching Wonders)</span>
					</div>
					{#if pinned}
						<div class="cnd-insp-sub">
							{#if sp.resource}
								Collect this token into your owned Resources by claiming the hex. Spend it for <strong>+2 Production</strong> (+3 for Wilhelmina) toward a matching World Wonder, then return it to supply. It is not a recurring map bonus.
							{:else}
								Reusable <strong>{rMeta.label}</strong> while controlled: +2 Production (+3 for Wilhelmina) toward matching Wonders; never consumed or returned to supply.
							{/if}
						</div>

						<div class="cnd-insp-wonders" data-matching-wonders={resourceType}>
							<div class="cnd-insp-sec-lbl">Face-up matching Wonders</div>
							{#if matchingWonders.length > 0}
								{#each matchingWonders as item (item.wonder.id)}
									{@const cMeta = WONDER_CATEGORY_META[item.category]}
									{@const isReady = canAct && Boolean(item.afford?.affordable)}
									<button
										type="button"
										class="cnd-insp-wonder-btn"
										class:ready={isReady}
										data-matching-wonder={item.wonder.id}
										style={`--w-col:${cMeta.colorVar};`}
										title={isReady
											? `Click to build ${item.wonder.name} with Industry right now`
											: `Click to view ${item.wonder.name} in the World Wonders market`}
										onclick={() => onSelectMatchingWonder?.(item.category, isReady)}
									>
										<WonderArt wonderId={item.wonder.id} category={item.category} size="xs" />
										<div class="cnd-iw-info">
											<span class="cnd-iw-name cnd-serif">{item.wonder.name}</span>
											<div class="cnd-iw-meta">
												<span class="cnd-iw-cat">{cMeta.label}</span>
												<span class="cnd-iw-cost cnd-num" title={`Printed cost ${item.wonder.cost} − discount ${item.afford?.discount ?? item.discount}`}>
													<Hammer size={10} />
													Cost {item.afford?.cost ?? Math.max(0, item.wonder.cost - item.discount)}
												</span>
												{#if isReady}
													<span class="cnd-iw-ready">Build</span>
												{/if}
											</div>
										</div>
										<ArrowRight size={12} class="cnd-iw-arrow" />
									</button>
								{/each}
							{:else}
								<div class="cnd-insp-sub cnd-insp-muted">
									No currently face-up Wonders use {rMeta.label}; future Era decks may.
								</div>
							{/if}
						</div>

						{#if !viewerControlsHex}
							<div class="cnd-insp-tip">Place a Control Token or District here to claim.</div>
						{/if}
					{/if}
				</div>
			{/if}

			{#if sp.city}
				{@const owner = gameState.players[sp.city.owner]}
				{@const mature = isMatureCity(gameState, sp, sp.city.owner)}
				{@const cityDef = computeDefenderBaseBonus(
					gameState,
					sp,
					sp.city.isCapital ? "capital" : "city",
					sp.city.owner
				)}
				<div class="cnd-insp-block">
					<div class="cnd-insp-row">
						{#if owner}
							<CivEmblem leader={owner.leader} color={seatColor(sp.city.owner)} size={16} />
							{#if colorBlind}
								<PlayerSymbolBadge seat={sp.city.owner} {preferences} color={seatColor(sp.city.owner)} size={14} />
							{/if}
						{/if}
						{#if sp.city.isCapital}
							<Crown size={13} class="cnd-insp-gold" />
						{:else}
							<GameIcon kind="city" size={15} />
						{/if}
						<span>{owner?.name}</span>
						<strong>{sp.city.isCapital ? "Capital" : "City"}</strong>
						{#if mature}<span class="cnd-tag-gold">Mature</span>{/if}
						<span class="cnd-def-pill cnd-num" title="City base Defense value (terrain + fortifications + bonuses)">
							Def +{cityDef}
						</span>
					</div>
					{#if pinned}
						<div class="cnd-insp-sub">
							{#if mature}
								<strong>Mature</strong> · deploys Armies &amp; Caravans.
							{:else}
								<strong>Unmature</strong> · add an adjacent friendly District or a World Wonder to mature &amp; deploy units.
							{/if}
						</div>
					{/if}
					{#if sp.city.wonders.length > 0}
						{#if pinned}
							<div class="cnd-insp-city-wonders">
								{#each sp.city.wonders as wId (wId)}
									{@const wDef = WONDER_BY_ID[wId]}
									{#if wDef}
										<div class="cnd-insp-city-wonder">
											<WonderArt wonderId={wDef.id} category={wDef.category} size="xs" />
											<div class="cnd-iw-info">
												<strong class="cnd-iw-name cnd-serif">{wDef.name}</strong>
												<span class="cnd-insp-sub">{wDef.description}</span>
											</div>
										</div>
									{/if}
								{/each}
							</div>
						{:else}
							<div class="cnd-insp-sub cnd-insp-row">
								<GameIcon kind="wonder" size={13} />
								{sp.city.wonders.map((id) => WONDER_BY_ID[id]?.name ?? id).join(", ")}
							</div>
						{/if}
					{/if}
				</div>
			{/if}

			{#if sp.district}
				{@const owner = gameState.players[sp.district.owner]}
				{@const dDef = DISTRICTS[sp.district.type]}
				{@const distDef = computeDefenderBaseBonus(gameState, sp, "district", sp.district.owner)}
				<div class="cnd-insp-block">
					<div class="cnd-insp-row">
						{#if owner}
							<CivEmblem leader={owner.leader} color={seatColor(sp.district.owner)} size={16} />
							{#if colorBlind}
								<PlayerSymbolBadge seat={sp.district.owner} {preferences} color={seatColor(sp.district.owner)} size={14} />
							{/if}
						{/if}
						<DistrictIcon district={sp.district.type} size={13} />
						<span>{owner?.name}</span>
						<strong>{dDef.name}</strong>
						{#if pinned}
							<span class="cnd-def-pill cnd-num">Def +{distDef}</span>
						{/if}
					</div>
					{#if pinned}
						<div class="cnd-insp-sub">{dDef.description}</div>
					{/if}
				</div>
			{/if}

			{#if sp.control}
				{@const owner = gameState.players[sp.control.owner]}
				{@const ctrlDef = computeDefenderBaseBonus(gameState, sp, "control", sp.control.owner)}
				<div class="cnd-insp-row">
					{#if owner}
						<CivEmblem leader={owner.leader} color={seatColor(sp.control.owner)} size={16} />
						{#if colorBlind}
							<PlayerSymbolBadge seat={sp.control.owner} {preferences} color={seatColor(sp.control.owner)} size={14} />
						{/if}
					{/if}
					<GameIcon kind="control" size={14} />
					<span>{owner?.name} Control</span>
					{#if sp.control.reinforced}
						<span class="cnd-tag-gold"><Shield size={10} /> Reinforced</span>
					{/if}
					{#if pinned}
						<span class="cnd-def-pill cnd-num">Def +{ctrlDef}</span>
					{/if}
				</div>
			{/if}

			{#if sp.fort}
				{@const fortDef = computeDefenderBaseBonus(gameState, sp, "fort", sp.fort.owner)}
				{@const fortOwner = sp.fort.owner !== null ? gameState.players[sp.fort.owner] : null}
				<div class="cnd-insp-block" data-fort-detail>
					<div class="cnd-insp-row">
						{#if fortOwner}
							<CivEmblem leader={fortOwner.leader} color={seatColor(fortOwner.seat)} size={16} />
							{#if colorBlind}
								<PlayerSymbolBadge seat={fortOwner.seat} {preferences} color={seatColor(fortOwner.seat)} size={14} />
							{/if}
						{/if}
						<GameIcon kind="fort" size={15} />
						<strong>Fort</strong>
						<span class="cnd-insp-dim">
							· {fortOwner ? fortOwner.name : "Neutral"}
						</span>
						<span class="cnd-def-pill cnd-num">Def +{fortDef}</span>
					</div>
					{#if pinned}
						<div class="cnd-insp-sub">
							Fort · {TERRAIN_LABELS[sp.terrain]} (Difficulty {TERRAIN_DIFFICULTY[sp.terrain]}) · Defense +{fortDef}. Attack with an Army to claim. Controls Fortified (1+) &amp; Expeditionary (2+) Victory Cards.
						</div>
					{/if}
				</div>
			{/if}

			{#if sp.cityState}
				{@const cs = CITY_STATE_BY_ID[sp.cityState.id]}
				{@const csFocus = FOCUS_META[cs.focusType]}
				{@const csOwner = sp.cityState.conqueredBy !== null ? gameState.players[sp.cityState.conqueredBy] : null}
				<div class="cnd-insp-block" data-city-state-detail={cs.id}>
					<div class="cnd-insp-row">
						{#if csOwner}
							<CivEmblem leader={csOwner.leader} color={seatColor(csOwner.seat)} size={16} />
						{/if}
						<Flag size={13} style={`color:${csFocus.colorVar};`} />
						<strong>{cs.name}</strong>
						<span class="cnd-cs-badge" style={`--cs-col:${csFocus.colorVar};`}>
							City-State · {csFocus.label}
						</span>
						{#if !csOwner}
							<span class="cnd-def-pill cnd-num">Def +{cs.defense}</span>
						{/if}
					</div>
					<div class="cnd-insp-callout">
						<strong>Diplomacy Card:</strong> {cs.diplomacyBonus}
					</div>
					{#if pinned}
						{#if csOwner}
							<div class="cnd-insp-sub">
								Conquered by <strong>{csOwner.name}</strong>. Defeat with an Army to conquer or liberate it.
							</div>
						{:else}
							<div class="cnd-insp-guide">
								<div>
									<strong>Trade (Economy):</strong> Send a Caravan → +2 Trade Tokens (+3 at Tier II+) &amp; take {cs.name}’s {csFocus.label} Diplomacy Card.
								</div>
								<div>
									<strong>Conquer (Military):</strong> Defeat +{cs.defense} defense with an Army → claim {cs.name} as friendly territory &amp; place its bonus on {csFocus.label}.
								</div>
							</div>
						{/if}
					{/if}
				</div>
			{/if}

			{#if hasBarb}
				{@const barbDef = computeDefenderBaseBonus(gameState, sp, "barbarian", null)}
				<div class="cnd-insp-block">
					<div class="cnd-insp-row cnd-insp-danger">
						<Swords size={13} />
						<strong>Barbarian</strong>
						<span class="cnd-def-pill cnd-num">Def +{barbDef}</span>
					</div>
					<div class="cnd-insp-sub">
						Marches 1 land hex on Barbarian Move (1d6 direction; skips Water, bounces off map edge).
						{#if pinned}
							Defeat with an Army for +1 Trade Token on any Focus Card.
						{/if}
					</div>
				</div>
			{/if}

			{#if sp.barbarianSpawnLetter}
				<div class="cnd-insp-row">
					<Swords size={12} style="color: var(--cnd-danger);" />
					<span>
						Barbarian Spawn <strong>{sp.barbarianSpawnLetter}</strong>
						{#if isNextBarbSpawn}
							· <strong style="color: var(--cnd-gold-bright);">Next spawn!</strong>
						{/if}
					</span>
				</div>
			{/if}

			{#each spUnits as u (u.id)}
				{@const owner = gameState.players[u.owner]}
				<div class="cnd-insp-row">
					{#if owner}
						<CivEmblem leader={owner.leader} color={seatColor(u.owner)} size={16} />
						{#if colorBlind}
							<PlayerSymbolBadge seat={u.owner} {preferences} color={seatColor(u.owner)} size={14} />
						{/if}
					{/if}
					<GameIcon kind={u.kind} size={15} />
					<span>{owner ? LEADER_BY_ID[owner.leader].civilization : `P${u.owner + 1}`}</span>
					<strong>{u.kind === "army" ? "Army" : "Caravan"}</strong>
				</div>
			{/each}

			{#if pinned && isExploreEdge}
				<div class="cnd-insp-row cnd-insp-explore">
					<Compass size={13} />
					<span>Exploration edge: <GameIcon kind="caravan" size={13} /> Caravans or <GameIcon kind="army" size={13} /> Armies here can spend 1 move to reveal a new map tile.</span>
				</div>
			{/if}

			{#if showActions}
				<div class="cnd-insp-actions" class:has-divider={hasDetails} data-hex-actions>
					<div class="cnd-insp-sec-lbl">Actions here</div>
					<div class="cnd-insp-action-list">
						{#each contextualActions as act (act.id)}
							{@const fMeta = FOCUS_META[act.focusType]}
							{@const fName = focusIconName(act.focusType)}
							<button
								type="button"
								class="cnd-insp-action-btn"
								class:is-attack={act.isAttack}
								data-hex-action={act.id}
								data-hex-action-focus={act.focusType}
								style={`--act-col:${fMeta.colorVar};`}
								onclick={() => onContextualAction?.(act)}
							>
								<span class="cnd-act-ico">
									{#if fName === "culture"}
										<Palette size={13} />
									{:else if fName === "economy"}
										<Coins size={13} />
									{:else if fName === "growth"}
										<Sprout size={13} />
									{:else if fName === "industry"}
										<Hammer size={13} />
									{:else if fName === "military"}
										<Swords size={13} />
									{:else}
										<FlaskConical size={13} />
									{/if}
								</span>
								<span class="cnd-act-label">
									<strong>{act.label}</strong>
									{#if act.spendTokens > 0}
										<span class="cnd-act-tok">+{act.spendTokens} token{act.spendTokens > 1 ? "s" : ""}</span>
									{/if}
								</span>
								<span class="cnd-act-slot cnd-num">Slot {act.slotValue}</span>
							</button>
						{/each}
					</div>
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	/* Anchored bottom-left so it never overlaps top-left PlayerRoster, top-right Controls, or centered ActionTray */
	.cnd-inspector {
		position: absolute;
		bottom: 12px;
		left: 12px;
		max-width: min(320px, calc(100% - 24px));
		max-height: calc(100% - 86px);
		padding: 14px 16px;
		border-radius: 7px;
		border: 1px solid var(--cnd-border);
		background: var(--cnd-bg-panel);
		box-shadow: var(--cnd-shadow-md);
		backdrop-filter: blur(10px);
		font-size: 13px;
		pointer-events: none;
		z-index: 22;
		display: flex;
		flex-direction: column;
		animation: inspector-arrive 140ms ease-out;
	}

	.cnd-inspector.pinned {
		width: min(356px, calc(100% - 24px));
		max-width: min(356px, calc(100% - 24px));
		max-height: min(480px, calc(100% - 86px));
		border-top-color: var(--cnd-gold);
		background: var(--cnd-bg-panel-solid);
		pointer-events: auto;
		z-index: 28;
	}

	.cnd-inspector-head {
		display: grid;
		grid-template-columns: 11px minmax(0, 1fr) auto;
		align-items: center;
		gap: 7px 8px;
		flex-shrink: 0;
	}

	/* Horizontal divider renders ONLY when there is actual content below the header! */
	.cnd-inspector-head.has-body {
		padding-bottom: 12px;
		border-bottom: 1px solid var(--cnd-border-subtle);
	}

	.cnd-inspector-title {
		color: var(--cnd-text);
		line-height: 1.25;
		grid-column: 2;
		grid-row: 1;
		font-size: 19px;
		font-weight: 400;
	}

	.cnd-terrain-dot {
		width: 11px;
		height: 11px;
		border-radius: 3px;
		border: 1px solid var(--cnd-border);
		flex-shrink: 0;
		grid-column: 1;
		grid-row: 1;
	}

	.cnd-inspector-diff {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 3px 6px;
		border-radius: 4px;
		background: var(--cnd-bg-subtle);
		font-size: 11px;
		font-weight: 500;
		color: var(--cnd-text-muted);
		grid-column: 2;
		grid-row: 2;
		width: max-content;
	}

	.cnd-insp-blocker {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		padding: 10px 12px;
		border-radius: 6px;
		background: color-mix(in srgb, var(--cnd-danger) 8%, var(--cnd-bg-subtle));
		border: 1px solid color-mix(in srgb, var(--cnd-danger) 32%, var(--cnd-border));
		color: color-mix(in srgb, var(--cnd-danger) 40%, var(--cnd-text));
		font-size: 12.5px;
		font-weight: 500;
		line-height: 1.5;
	}

	.cnd-insp-blocker :global(.cnd-blocker-ico) {
		color: var(--cnd-danger);
		flex-shrink: 0;
		margin-top: 2px;
	}

	.cnd-diff-water {
		color: color-mix(in srgb, var(--cnd-info) 82%, var(--cnd-text));
	}

	.cnd-inspector-coord {
		margin-left: 0;
		font-size: 11px;
		color: var(--cnd-text-dim);
		grid-column: 3;
		grid-row: 2;
		white-space: nowrap;
	}

	.cnd-insp-close {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		border-radius: 5px;
		border: 1px solid transparent;
		background: transparent;
		color: var(--cnd-text-muted);
		padding: 0;
		flex-shrink: 0;
		transition:
			background 120ms ease,
			color 120ms ease,
			border-color 120ms ease;
		grid-column: 3;
		grid-row: 1;
		justify-self: end;
	}

	.cnd-insp-close:hover {
		background: var(--cnd-bg-subtle-hover);
		border-color: var(--cnd-border-strong);
		color: var(--cnd-text);
	}

	.cnd-inspector-body {
		display: flex;
		flex-direction: column;
		gap: 12px;
		margin-top: 12px;
		overflow-y: auto;
		min-height: 0;
		overscroll-behavior: contain;
		padding: 4px;
	}

	.cnd-insp-block {
		display: flex;
		flex-direction: column;
		gap: 7px;
		flex-shrink: 0;
	}

	.cnd-insp-block + .cnd-insp-block {
		padding-top: 12px;
		border-top: 1px solid var(--cnd-border-subtle);
	}

	.cnd-insp-row {
		display: flex;
		align-items: center;
		gap: 6px;
		flex-wrap: wrap;
		color: var(--cnd-text);
		line-height: 1.5;
	}

	.cnd-insp-water {
		color: var(--cnd-text-muted);
		font-size: 12.5px;
	}

	.cnd-insp-water :global(.cnd-insp-ico-info) {
		color: var(--cnd-info);
		flex-shrink: 0;
	}

	.cnd-insp-sub {
		font-size: 12.5px;
		color: var(--cnd-text-muted);
		line-height: 1.55;
	}

	.cnd-insp-sub strong {
		color: var(--cnd-text);
	}

	.cnd-insp-muted {
		color: var(--cnd-text-dim);
	}

	.cnd-insp-tip {
		font-size: 12px;
		color: var(--cnd-gold-bright);
		line-height: 1.5;
	}

	.cnd-insp-callout {
		padding: 10px 12px;
		border-radius: 6px;
		background: var(--cnd-bg-subtle);
		border: 0;
		font-size: 12.5px;
		color: var(--cnd-text);
		line-height: 1.5;
	}

	.cnd-insp-guide {
		display: flex;
		flex-direction: column;
		gap: 7px;
		padding: 10px 12px;
		border-radius: 6px;
		background: var(--cnd-bg-subtle);
		border: 0;
		font-size: 12.5px;
		color: var(--cnd-text-muted);
		line-height: 1.55;
	}

	.cnd-insp-guide strong {
		color: var(--cnd-text);
	}

	.cnd-insp-explore {
		padding: 10px 12px;
		border-radius: 6px;
		background: var(--cnd-accent-sea-soft);
		border: 1px solid color-mix(in srgb, var(--cnd-accent-sea) 25%, transparent);
		font-size: 12px;
		color: var(--cnd-text-muted);
		flex-wrap: nowrap;
		align-items: flex-start;
	}

	.cnd-insp-explore :global(svg) {
		color: var(--cnd-focus-growth);
		flex-shrink: 0;
		margin-top: 2px;
	}

	.cnd-insp-sec-lbl {
		font-size: 10px;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.12em;
		color: var(--cnd-text-dim);
		margin: 3px 0;
	}

	/* Matching Wonders inside Resource Hex Detail */
	.cnd-insp-wonders {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-top: 6px;
	}

	.cnd-insp-wonder-btn {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		padding: 9px 10px;
		border-radius: 6px;
		border: 1px solid var(--cnd-border);
		background: var(--cnd-bg-elevated);
		text-align: left;
		color: var(--cnd-text);
		transition:
			border-color 130ms ease,
			background 130ms ease;
	}

	.cnd-insp-wonder-btn:hover {
		border-color: var(--cnd-border-strong);
		background: var(--cnd-bg-subtle-hover);
	}

	.cnd-insp-wonder-btn.ready {
		border-color: color-mix(in srgb, var(--cnd-success) 40%, var(--cnd-border));
	}

	.cnd-iw-info {
		display: flex;
		flex-direction: column;
		gap: 5px;
		min-width: 0;
		flex: 1;
	}

	.cnd-iw-name {
		font-size: 16px;
		font-weight: 400;
		color: var(--cnd-text);
		line-height: 1.3;
		white-space: normal;
	}

	.cnd-iw-meta {
		display: flex;
		align-items: center;
		gap: 5px;
		flex-wrap: wrap;
		font-size: 11.5px;
	}

	.cnd-iw-cat {
		padding: 0 5px;
		border-radius: 4px;
		background: color-mix(in srgb, var(--w-col) 10%, transparent);
		border: 1px solid color-mix(in srgb, var(--w-col) 22%, transparent);
		color: color-mix(in srgb, var(--w-col) 78%, var(--cnd-text));
		font-weight: 500;
	}

	.cnd-iw-cost {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		color: var(--cnd-gold-bright);
		font-weight: 600;
	}

	.cnd-iw-ready {
		padding: 0 6px;
		border-radius: 5px;
		background: color-mix(in srgb, var(--cnd-success) 10%, transparent);
		border: 1px solid color-mix(in srgb, var(--cnd-success) 30%, transparent);
		color: var(--cnd-success);
		font-weight: 600;
		text-transform: uppercase;
		font-size: 10px;
	}

	.cnd-insp-wonder-btn :global(.cnd-iw-arrow) {
		color: var(--cnd-text-dim);
		flex-shrink: 0;
	}

	.cnd-insp-city-wonders {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-top: 2px;
	}

	.cnd-insp-city-wonder {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		padding: 10px;
		border-radius: 6px;
		background: var(--cnd-bg-subtle);
		border: 0;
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
		font-size: 12px;
		color: var(--cnd-text-dim);
	}

	.cnd-tag-gold {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 1px 6px;
		border-radius: 4px;
		background: var(--cnd-gold-soft);
		border: 1px solid color-mix(in srgb, var(--cnd-gold) 30%, transparent);
		color: var(--cnd-gold-bright);
		font-size: 11.5px;
		font-weight: 700;
	}

	.cnd-def-pill {
		padding: 1px 6px;
		border-radius: 4px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border-subtle);
		color: var(--cnd-text-muted);
		font-size: 11.5px;
		font-weight: 700;
	}

	.cnd-cs-badge {
		padding: 1px 6px;
		border-radius: 4px;
		background: color-mix(in srgb, var(--cs-col) 10%, transparent);
		border: 1px solid color-mix(in srgb, var(--cs-col) 25%, transparent);
		color: color-mix(in srgb, var(--cs-col) 78%, var(--cnd-text));
		font-size: 11.5px;
		font-weight: 700;
	}

	/* Contextual "Actions Here" Section */
	.cnd-insp-actions {
		display: flex;
		flex-direction: column;
		gap: 8px;
		flex-shrink: 0;
	}

	.cnd-insp-actions.has-divider {
		padding-top: 12px;
		border-top: 1px solid var(--cnd-border-subtle);
	}

	.cnd-insp-action-list {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.cnd-insp-action-btn {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		padding: 10px 12px;
		border-radius: 6px;
		border: 1px solid var(--cnd-border);
		border-left: 2px solid color-mix(in srgb, var(--act-col) 60%, var(--cnd-border));
		background: var(--cnd-bg-elevated);
		color: var(--cnd-text);
		font-size: 13px;
		text-align: left;
		line-height: 1.4;
		transition: border-color 140ms ease, background 140ms ease;
	}

	.cnd-insp-action-btn:hover {
		border-color: var(--cnd-border-strong);
		background: var(--cnd-bg-subtle-hover);
	}

	.cnd-insp-action-btn.is-attack {
		border-left-color: var(--cnd-danger);
	}

	.cnd-act-ico {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 26px;
		border-radius: 5px;
		background: color-mix(in srgb, var(--act-col) 12%, transparent);
		color: color-mix(in srgb, var(--act-col) 82%, var(--cnd-text));
		flex-shrink: 0;
	}

	.cnd-act-label {
		display: flex;
		align-items: baseline;
		gap: 6px;
		flex: 1;
		min-width: 0;
		flex-wrap: wrap;
	}

	.cnd-act-label strong {
		font-weight: 600;
		color: var(--cnd-text);
	}

	.cnd-act-tok {
		font-size: 11px;
		font-weight: 700;
		color: var(--cnd-gold-bright);
	}

	.cnd-act-slot {
		padding: 2px 7px;
		border-radius: 5px;
		background: var(--cnd-gold-soft);
		border: 1px solid color-mix(in srgb, var(--cnd-gold) 25%, transparent);
		color: var(--cnd-gold-bright);
		font-size: 11.5px;
		font-weight: 600;
		flex-shrink: 0;
	}

	.cnd-insp-wonder-btn:focus-visible,
	.cnd-insp-action-btn:focus-visible {
		outline-offset: 1px;
	}

	@keyframes inspector-arrive {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.cnd-inspector {
			animation: none;
		}
		.cnd-insp-close,
		.cnd-insp-wonder-btn,
		.cnd-insp-action-btn {
			transition: none;
		}
	}

	@media (max-width: 640px) {
		.cnd-inspector {
			bottom: 50px;
			font-size: 12px;
			padding: 12px;
			max-width: min(260px, calc(100% - 24px));
		}
		.cnd-inspector.pinned {
			width: calc(100% - 24px);
			max-width: calc(100% - 24px);
			max-height: min(360px, calc(100% - 110px));
		}
	}
</style>
