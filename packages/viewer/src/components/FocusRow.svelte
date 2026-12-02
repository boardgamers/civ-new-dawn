<script lang="ts">
	import {
		CITY_STATE_BY_ID,
		FOCUS_BAR_SLOT_VALUES,
		getEffectiveSlotValue,
		getFocusCard,
		getPlayerUnits,
		GOVERNMENTS,
		type FocusType,
		type GameState,
		type PlayerState,
	} from "civ-new-dawn-engine";
	import {
		Coins,
		Crown,
		FlaskConical,
		Hammer,
		Landmark,
		Mountain,
		MountainSnow,
		Palette,
		Shield,
		Sprout,
		Star,
		Sun,
		Swords,
		Trees,
		Truck,
	} from "lucide-svelte";
	import { FOCUS_META, SLOT_TERRAIN_LABELS, TIER_ROMAN } from "../lib/ui-helpers.js";

	interface Props {
		state: GameState;
		player: PlayerState;
		canAct: boolean;
		selectedFocus: FocusType | null;
		onSelectFocus: (focus: FocusType) => void;
	}

	let { state: gameState, player, canAct, selectedFocus, onSelectFocus }: Props = $props();

	const deployedArmies = $derived(getPlayerUnits(gameState, player.seat, "army").length);
	const restingArmies = $derived(Math.max(0, player.maxArmies - deployedArmies));
	const deployedCaravans = $derived(getPlayerUnits(gameState, player.seat, "caravan").length);
	const restingCaravans = $derived(Math.max(0, player.maxCaravans - deployedCaravans));

	const conqueredCityStatesByFocus = $derived.by(() => {
		const counts: Record<FocusType, string[]> = {
			culture: [],
			economy: [],
			growth: [],
			industry: [],
			military: [],
			science: [],
		};
		for (const sp of Object.values(gameState.map)) {
			if (sp.cityState?.conqueredBy === player.seat) {
				const def = CITY_STATE_BY_ID[sp.cityState.id];
				if (def) {
					counts[def.focusType].push(def.name);
				}
			}
		}
		return counts;
	});

	const activeGov = $derived(player.government ? GOVERNMENTS[player.government] : null);
</script>

<section class="cnd-focus-dock" aria-label="6-Slot Focus Row">
	<div class="cnd-focus-scroll cnd-scroll">
		<div class="cnd-focus-grid">
			{#each player.focusRow as slot, idx (slot.focusType)}
				{@const rawSlotVal = FOCUS_BAR_SLOT_VALUES[idx] ?? 1}
				{@const effSlotVal = getEffectiveSlotValue(gameState, player.seat, slot.focusType)}
				{@const terrainSlot = SLOT_TERRAIN_LABELS[idx]!}
				{@const card = getFocusCard(slot.cardId)}
				{@const meta = FOCUS_META[slot.focusType]}
				{@const isSelected = selectedFocus === slot.focusType}
				{@const hasGov = activeGov?.focusType === slot.focusType}
				{@const conqueredCs = conqueredCityStatesByFocus[slot.focusType]}
				<button
					type="button"
					class="cnd-focus-card"
					class:selected={isSelected}
					class:playable={canAct}
					data-focus-card={slot.focusType}
					style={`--card-accent: ${meta.colorVar};`}
					disabled={!canAct}
					onclick={() => onSelectFocus(slot.focusType)}
				>
					<!-- Slot Header Rail [1 | 1 | 2 | 3 | 4 | 5] + Terrain Icon -->
					<div class="cnd-slot-rail">
						<span class="cnd-slot-badge cnd-num">{rawSlotVal}</span>
						<span class="cnd-slot-terrain">
							{#if terrainSlot.terrain === "grassland"}
								<Sprout size={11} />
							{:else if terrainSlot.terrain === "hills"}
								<Mountain size={11} />
							{:else if terrainSlot.terrain === "forest"}
								<Trees size={11} />
							{:else if terrainSlot.terrain === "desert"}
								<Sun size={11} />
							{:else}
								<MountainSnow size={11} />
							{/if}
							<span>{terrainSlot.label}</span>
						</span>
						{#if effSlotVal > rawSlotVal}
							<span class="cnd-eff-badge cnd-num" title={`Effective Slot ${effSlotVal} (shifted right)`}>
								→ {effSlotVal}
							</span>
						{/if}
					</div>

					<!-- Card Title Row -->
					<div class="cnd-card-head">
						<span class="cnd-focus-icon">
							{#if slot.focusType === "culture"}
								<Palette size={14} />
							{:else if slot.focusType === "economy"}
								<Coins size={14} />
							{:else if slot.focusType === "growth"}
								<Sprout size={14} />
							{:else if slot.focusType === "industry"}
								<Hammer size={14} />
							{:else if slot.focusType === "military"}
								<Swords size={14} />
							{:else}
								<FlaskConical size={14} />
							{/if}
						</span>
						<div class="cnd-card-titles">
							<span class="cnd-card-focus-label">{meta.label}</span>
							<span class="cnd-card-name cnd-serif">{card.name}</span>
						</div>
						<span class="cnd-tier-badge" class:unique={card.uniqueForLeader !== undefined}>
							{#if card.uniqueForLeader}
								<Star size={10} />
							{/if}
							{TIER_ROMAN[slot.tier]}
						</span>
					</div>

					<!-- Concise Rules Summary -->
					<p class="cnd-card-desc">{card.description}</p>

					<!-- Footer Badges: Trade Tokens, Resting Units, Conquered CS, Government -->
					<div class="cnd-card-foot">
						<!-- Trade Tokens (0..3) -->
						<div class="cnd-token-stack" title={`${slot.tradeTokens} / 3 Trade Tokens`}>
							{#each [0, 1, 2] as pipIdx (pipIdx)}
								<span class="cnd-token-pip" class:filled={pipIdx < slot.tradeTokens}></span>
							{/each}
							{#if slot.tradeTokens > 0}
								<span class="cnd-token-num cnd-num">{slot.tradeTokens}</span>
							{/if}
						</div>

						<!-- Resting Caravans / Armies -->
						{#if slot.focusType === "economy" && restingCaravans > 0}
							<span class="cnd-mini-chip" title={`${restingCaravans} Caravan(s) resting in supply`}>
								<Truck size={11} />
								<span class="cnd-num">{restingCaravans}</span>
							</span>
						{/if}
						{#if slot.focusType === "military" && restingArmies > 0}
							<span class="cnd-mini-chip" title={`${restingArmies} Army/Armies resting in supply`}>
								<Shield size={11} />
								<span class="cnd-num">{restingArmies}</span>
							</span>
						{/if}

						<!-- Conquered City-States -->
						{#if conqueredCs.length > 0}
							<span class="cnd-mini-chip cnd-chip-cs" title={`Conquered City-States: ${conqueredCs.join(", ")}`}>
								<Landmark size={11} />
								<span class="cnd-num">{conqueredCs.length}</span>
							</span>
						{/if}

						<!-- Active Government Badge -->
						{#if hasGov && activeGov}
							<span class="cnd-gov-badge" title={activeGov.description}>
								<Crown size={10} />
								<span>{activeGov.name} +{activeGov.bonus}</span>
							</span>
						{/if}
					</div>
				</button>
			{/each}
		</div>
	</div>
</section>

<style>
	.cnd-focus-dock {
		flex-shrink: 0;
		width: 100%;
		background: var(--cnd-bg-panel);
		border-top: 1px solid var(--cnd-border);
		box-shadow: 0 -6px 24px rgba(0, 0, 0, 0.35);
		backdrop-filter: blur(12px);
		z-index: 25;
	}

	.cnd-focus-scroll {
		width: 100%;
		overflow-x: auto;
		overflow-y: hidden;
		padding: 7px 10px 8px;
	}

	.cnd-focus-grid {
		display: grid;
		grid-template-columns: repeat(6, minmax(156px, 1fr));
		gap: 7px;
		width: 100%;
		min-width: 0;
	}

	.cnd-focus-card {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 5px;
		padding: 6px 8px 7px;
		border-radius: 9px;
		border: 1px solid var(--cnd-border);
		border-top: 3px solid var(--card-accent);
		background: var(--cnd-bg-card);
		text-align: left;
		color: var(--cnd-text);
		transition:
			transform 150ms ease,
			border-color 150ms ease,
			box-shadow 150ms ease,
			background 150ms ease;
		min-width: 0;
	}

	.cnd-focus-card.playable:hover:not(:disabled) {
		transform: translateY(-3px);
		border-color: var(--card-accent);
		background: var(--cnd-bg-card-hover);
		box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
	}

	.cnd-focus-card.selected {
		transform: translateY(-4px);
		border-color: var(--cnd-gold-bright);
		box-shadow:
			0 0 0 1.5px var(--cnd-gold-bright),
			0 8px 22px var(--cnd-gold-glow);
	}

	.cnd-focus-card:disabled {
		opacity: 0.78;
		cursor: default;
	}

	.cnd-slot-rail {
		display: flex;
		align-items: center;
		gap: 5px;
		font-size: 10.5px;
		color: var(--cnd-text-muted);
	}

	.cnd-slot-badge {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 18px;
		height: 18px;
		border-radius: 5px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border);
		font-size: 11px;
		font-weight: 800;
		color: var(--cnd-gold-bright);
		flex-shrink: 0;
	}

	.cnd-slot-terrain {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		font-weight: 600;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.cnd-eff-badge {
		margin-left: auto;
		padding: 1px 5px;
		border-radius: 999px;
		background: var(--cnd-gold-soft);
		border: 1px solid var(--cnd-gold);
		color: var(--cnd-gold-bright);
		font-size: 10px;
		font-weight: 800;
		flex-shrink: 0;
	}

	.cnd-card-head {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}

	.cnd-focus-icon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 24px;
		height: 24px;
		border-radius: 6px;
		background: color-mix(in srgb, var(--card-accent) 20%, transparent);
		color: var(--card-accent);
		flex-shrink: 0;
	}

	.cnd-card-titles {
		display: flex;
		flex-direction: column;
		min-width: 0;
		flex: 1;
	}

	.cnd-card-focus-label {
		font-size: 9.5px;
		font-weight: 800;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--card-accent);
		line-height: 1.1;
	}

	.cnd-card-name {
		font-size: 12.5px;
		font-weight: 700;
		line-height: 1.2;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.cnd-tier-badge {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		padding: 1px 6px;
		border-radius: 5px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border);
		font-size: 10.5px;
		font-weight: 800;
		color: var(--cnd-text-muted);
		flex-shrink: 0;
	}

	.cnd-tier-badge.unique {
		background: var(--cnd-gold-soft);
		border-color: var(--cnd-gold);
		color: var(--cnd-gold-bright);
	}

	.cnd-card-desc {
		margin: 0;
		font-size: 10.5px;
		line-height: 1.32;
		color: var(--cnd-text-muted);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		min-height: 28px;
	}

	.cnd-card-foot {
		display: flex;
		align-items: center;
		gap: 5px;
		margin-top: auto;
		padding-top: 4px;
		border-top: 1px solid var(--cnd-border-subtle);
		flex-wrap: wrap;
		min-height: 22px;
	}

	.cnd-token-stack {
		display: inline-flex;
		align-items: center;
		gap: 3px;
	}

	.cnd-token-pip {
		width: 9px;
		height: 9px;
		border-radius: 50%;
		border: 1px solid var(--cnd-border);
		background: rgba(255, 255, 255, 0.04);
	}

	.cnd-token-pip.filled {
		background: radial-gradient(circle at 35% 35%, #fff2b2 0%, #e0a832 70%, #9b6a0c 100%);
		border-color: #ffe28c;
		box-shadow: 0 0 5px rgba(245, 214, 138, 0.55);
	}

	.cnd-token-num {
		font-size: 10.5px;
		font-weight: 800;
		color: var(--cnd-gold-bright);
		margin-left: 1px;
	}

	.cnd-mini-chip {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 1px 5px;
		border-radius: 4px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border-subtle);
		font-size: 10px;
		font-weight: 700;
		color: var(--cnd-text-muted);
	}

	.cnd-chip-cs {
		color: var(--cnd-gold-bright);
		border-color: var(--cnd-border);
	}

	.cnd-gov-badge {
		margin-left: auto;
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 1px 6px;
		border-radius: 999px;
		background: var(--cnd-gold-soft);
		border: 1px solid var(--cnd-gold);
		color: var(--cnd-gold-bright);
		font-size: 9.5px;
		font-weight: 800;
		white-space: nowrap;
	}

	@media (max-width: 760px) {
		.cnd-focus-scroll {
			padding: 6px 8px;
			scroll-snap-type: x proximity;
		}

		.cnd-focus-grid {
			grid-template-columns: repeat(6, 178px);
		}

		.cnd-focus-card {
			scroll-snap-align: start;
		}

		.cnd-card-desc {
			-webkit-line-clamp: 2;
			line-clamp: 2;
		}
	}
</style>
