<script lang="ts">
	import {
		CITY_STATE_BY_ID,
		FOCUS_BAR_SLOT_VALUES,
		getFocusCard,
		getPlayerUnits,
		GOVERNMENTS,
		type FocusType,
		type GameState,
		type PlayerState,
	} from "civ-new-dawn-engine";
	import {
		ArrowRight,
		CornerUpLeft,
		Crown,
		Flag,
		Mountain,
		MountainSnow,
		Sprout,
		Star,
		Sun,
		Trees,
	} from "lucide-svelte";
	import { onMount, tick } from "svelte";
	import { FOCUS_ROW_SLIDE_MS, FocusRowMotionGate, type FocusRowMotion } from "../lib/focus-row-motion.js";
	import type { FocusHoverPreview } from "../lib/action-draft.svelte.js";
	import type { TradeTokenPicker } from "../lib/trade-token-picker.js";
	import { FOCUS_META, getFocusCardPreview, SLOT_TERRAIN_LABELS, TIER_ROMAN } from "../lib/ui-helpers.js";
	import FocusCardArt from "./FocusCardArt.svelte";
	import GameIcon from "./GameIcon.svelte";

	interface Props {
		state: GameState;
		player: PlayerState;
		canAct: boolean;
		selectedFocus: FocusType | null;
		spendTokens?: number;
		hoveredFocus?: FocusType | null;
		hoverPreview?: FocusHoverPreview | null;
		onSelectFocus: (focus: FocusType) => void;
		onHoverFocus?: (focus: FocusType | null) => void;
		tokenPicker?: TradeTokenPicker | null;
		onPickTradeToken?: (focus: FocusType) => void;
		animateChanges?: boolean;
	}

	let {
		state: gameState,
		player,
		canAct,
		selectedFocus,
		spendTokens = 0,
		hoveredFocus = null,
		hoverPreview = null,
		onSelectFocus,
		onHoverFocus,
		tokenPicker = null,
		onPickTradeToken,
		animateChanges = true,
	}: Props = $props();

	let gridEl = $state<HTMLDivElement | null>(null);
	let reducedMotion = $state(true);
	const motionGate = new FocusRowMotionGate();
	let lastMotion: FocusRowMotion | null = null;
	let motionVersion = 0;
	let motionRaf = 0;
	let movingNodes: HTMLElement[] = [];
	let slidingScroller: HTMLElement | null = null;
	let previousSnap = "";

	function settleSlide(): void {
		motionVersion += 1;
		cancelAnimationFrame(motionRaf);
		motionRaf = 0;
		for (const node of movingNodes) {
			node.style.removeProperty("transform");
			node.style.removeProperty("z-index");
			node.style.removeProperty("will-change");
		}
		movingNodes = [];
		if (slidingScroller) {
			slidingScroller.style.scrollSnapType = previousSnap;
			slidingScroller = null;
		}
	}

	onMount(() => {
		const media = window.matchMedia("(prefers-reduced-motion: reduce)");
		const sync = () => { reducedMotion = media.matches; };
		const hide = () => { if (document.hidden) { settleSlide(); } };
		sync();
		media.addEventListener("change", sync);
		document.addEventListener("visibilitychange", hide);
		const scroller = gridEl?.parentElement;
		// Direct scrolling wins over the brief automatic follow.
		scroller?.addEventListener("wheel", settleSlide, { passive: true });
		scroller?.addEventListener("touchmove", settleSlide, { passive: true });
		window.addEventListener("resize", settleSlide);
		return () => {
			media.removeEventListener("change", sync);
			document.removeEventListener("visibilitychange", hide);
			scroller?.removeEventListener("wheel", settleSlide);
			scroller?.removeEventListener("touchmove", settleSlide);
			window.removeEventListener("resize", settleSlide);
			settleSlide();
		};
	});

	// Capture the original cards before Svelte moves the keyed nodes. Own the
	// short RAF ourselves: navigation can cancel even before the next DOM tick.
	$effect.pre(() => {
		const motion = motionGate.observe(gameState, player.seat, animateChanges && !reducedMotion);
		const grid = gridEl;
		if (!motion) {
			lastMotion = null;
			settleSlide();
			return;
		}
		if (!grid || motion === lastMotion) {
			return;
		}
		lastMotion = motion;
		const scroller = grid.parentElement!;
		const scrollFrom = scroller.scrollLeft;
		const origin = grid.getBoundingClientRect().left;
		const from = new Map([...grid.querySelectorAll<HTMLElement>("[data-focus-slot]")]
			.map((node) => [node, node.getBoundingClientRect().left - origin]));
		settleSlide();
		const version = motionVersion;
		slidingScroller = scroller;
		previousSnap = scroller.style.scrollSnapType;
		// A snapped card changes slots: don't let the browser teleport the viewport.
		scroller.style.scrollSnapType = "none";
		void tick().then(() => {
			if (version !== motionVersion || !grid.isConnected) {
				return;
			}
			scroller.scrollLeft = scrollFrom;
			const targetOrigin = grid.getBoundingClientRect().left;
			const offsets = [...from].map(([node, x]) => ({ node, dx: x - (node.getBoundingClientRect().left - targetOrigin) }))
				.filter(({ dx }) => Math.abs(dx) > 0.5);
			movingNodes = offsets.map(({ node }) => node);
			for (const node of movingNodes) {
				node.style.willChange = "transform";
				node.style.zIndex = node.dataset.focusSlot === motion.played ? "2" : "1";
			}
			for (const { node, dx } of offsets) {
				node.style.transform = `translateX(${dx}px)`;
			}
			let started: number | null = null;
			const frame = (now: number) => {
				if (version !== motionVersion) { return; }
				started ??= now;
				const t = Math.min(1, (now - started) / FOCUS_ROW_SLIDE_MS);
				const remaining = (1 - t) ** 3;
				// On narrow screens follow the reset smoothly, rather than snapping to it.
				scroller.scrollLeft = scrollFrom * remaining;
				for (const { node, dx } of offsets) {
					node.style.transform = `translateX(${dx * remaining}px)`;
				}
				if (t < 1 && !document.hidden) {
					motionRaf = requestAnimationFrame(frame);
				} else {
					settleSlide();
				}
			};
			// Paint the inverted positions/layers before starting the clock; expensive
			// board updates must not consume the entire visible card-slide duration.
			motionRaf = requestAnimationFrame(() => {
				if (version === motionVersion) {
					motionRaf = requestAnimationFrame(frame);
				}
			});
		});
	});

	const rewardPicker = $derived(tokenPicker?.player === player.seat ? tokenPicker : null);
	const pickingTokens = $derived(rewardPicker !== null);

	function selectCard(focus: FocusType): void {
		if (pickingTokens) {
			if (rewardPicker?.enabled) {
				onPickTradeToken?.(focus);
			}
			return;
		}
		if (canAct) {
			onSelectFocus(focus);
		}
	}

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

	const hoveredIdx = $derived.by(() => {
		if (pickingTokens || !hoveredFocus || !canAct || selectedFocus !== null) {
			return -1;
		}
		return player.focusRow.findIndex((s) => s.focusType === hoveredFocus);
	});
</script>

<section class="cnd-focus-dock" class:token-picking={pickingTokens} data-token-picker={pickingTokens || undefined} data-tutorial="focus-row" aria-label={pickingTokens ? "Choose Trade Token recipients in the Focus Row" : "6-Slot Focus Row"}>

	<div class="cnd-focus-scroll cnd-scroll">
		<div class="cnd-focus-grid" bind:this={gridEl}>
			{#each player.focusRow as slot, idx (slot.focusType)}
				{@const rawSlotVal = FOCUS_BAR_SLOT_VALUES[idx] ?? 1}
				{@const cardPreview = getFocusCardPreview(gameState, player, slot, pickingTokens ? null : selectedFocus, pickingTokens ? 0 : spendTokens)}
				{@const effSlotVal = cardPreview.effectiveSlot}
				{@const terrainSlot = SLOT_TERRAIN_LABELS[idx]!}
				{@const card = getFocusCard(slot.cardId)}
				{@const meta = FOCUS_META[slot.focusType]}
				{@const tokenPreview = rewardPicker?.cards.find((preview) => preview.focus === slot.focusType)}
				{@const tokenSelected = rewardPicker?.targets.includes(slot.focusType) ?? false}
				{@const isSelected = pickingTokens ? tokenSelected : selectedFocus === slot.focusType}
				{@const isHovered = !pickingTokens && hoveredFocus === slot.focusType && canAct && selectedFocus === null}
				{@const willShiftRight = hoveredIdx > 0 && idx < hoveredIdx}
				{@const hasGov = activeGov?.focusType === slot.focusType}
				{@const conqueredCs = conqueredCityStatesByFocus[slot.focusType]}
				{@const descSegments = cardPreview.segments}
				<div class="cnd-focus-slot" data-focus-slot={slot.focusType}>
				<button
					type="button"
					class="cnd-focus-card cnd-atlas-frame"
					class:selected={isSelected}
					class:hovered={isHovered}
					class:will-shift={willShiftRight}
					class:playable={canAct && !pickingTokens}
					class:token-recipient={pickingTokens}
					data-focus-card={slot.focusType}
					data-tutorial={`focus-card-${slot.focusType}`}
					style={`--card-accent: ${meta.colorVar};`}
					disabled={pickingTokens ? !rewardPicker?.enabled : !canAct}
					aria-pressed={pickingTokens ? tokenSelected : undefined}
					aria-label={pickingTokens ? `${meta.label}: ${slot.tradeTokens}/3 Trade Tokens${tokenPreview?.incoming ? `, incoming +${tokenPreview.incoming}, becomes ${tokenPreview.after}/3` : ""}${tokenSelected ? ", selected recipient" : ""}. Choose for this reward, not a Focus action.` : undefined}
					onclick={() => selectCard(slot.focusType)}
					onmouseenter={() => {
						if (!pickingTokens && canAct && selectedFocus === null) {
							onHoverFocus?.(slot.focusType);
						}
					}}
					onmouseleave={() => {
						if (!pickingTokens && hoveredFocus === slot.focusType) {
							onHoverFocus?.(null);
						}
					}}
					onfocus={() => {
						if (!pickingTokens && canAct && selectedFocus === null) {
							onHoverFocus?.(slot.focusType);
						}
					}}
					onblur={() => {
						if (!pickingTokens && hoveredFocus === slot.focusType) {
							onHoverFocus?.(null);
						}
					}}
				>
					<!-- Slot Header Rail [1 | 1 | 2 | 3 | 4 | 5] + Terrain Ceiling + Slide Hint -->
					<div class="cnd-slot-rail">
						<span
							class="cnd-slot-badge cnd-num"
							title={`Focus Slot ${rawSlotVal} (${terrainSlot.label}): resolves at strength ${rawSlotVal} (up to Difficulty ${rawSlotVal} terrain). Playing a Focus Card slides it to Slot 1 and shifts earlier cards right.`}
						>
							<GameIcon kind="difficulty" size={12} color="currentColor" />
							{rawSlotVal}
						</span>
						<span
							class="cnd-slot-terrain"
							title={`Terrain ceiling: ${terrainSlot.label} (Difficulty ${rawSlotVal})`}
						>
							{#if terrainSlot.terrain === "grassland"}
								<Sprout size={13} />
							{:else if terrainSlot.terrain === "hills"}
								<Mountain size={13} />
							{:else if terrainSlot.terrain === "forest"}
								<Trees size={13} />
							{:else if terrainSlot.terrain === "desert"}
								<Sun size={13} />
							{:else}
								<MountainSnow size={13} />
							{/if}
							<span>{terrainSlot.label}</span>
						</span>

						{#if willShiftRight}
							<span class="cnd-shift-badge" title="Shifts one slot right when the hovered card is played">
								<ArrowRight size={11} />
							</span>
						{:else if isHovered && idx > 0}
							<span class="cnd-reset-badge" title="Resets to Slot 1 after resolving">
								<CornerUpLeft size={10} />
								1
							</span>
						{:else if effSlotVal > rawSlotVal}
							<span
								class="cnd-eff-badge cnd-num"
								title={`Effective Slot ${effSlotVal}: shifted right from Slot ${rawSlotVal} by Government, Wonder, Diplomacy, Leader bonuses, or selected Trade Tokens.`}
							>
								→ {effSlotVal}
							</span>
						{/if}
					</div>

					<!-- Illustrated Woodcut Vignette Banner + Wax/Brass Tier Seal + Live Hover Impact Badge -->
					<div class="cnd-card-banner">
						<FocusCardArt focusType={slot.focusType} />
						<span
							class="cnd-tier-seal"
							class:unique={card.uniqueForLeader !== undefined}
							title={card.uniqueForLeader
								? `Unique Leader Focus Card (Tier ${TIER_ROMAN[slot.tier]}), unlocked via the Tech Dial.`
								: `Tier ${TIER_ROMAN[slot.tier]} Focus Card: advance the Science Tech Dial to unlock higher tiers (II-IV).`}
						>
							{#if card.uniqueForLeader}
								<Star size={10} />
							{/if}
							{TIER_ROMAN[slot.tier]}
						</span>
						{#if isHovered && hoverPreview && hoverPreview.badgeText}
							<span class="cnd-impact-badge cnd-num" data-hover-impact={slot.focusType}>
								{hoverPreview.badgeText}
							</span>
						{/if}
					</div>

					<!-- Card Discipline & Classical Serif Title -->
					<div class="cnd-card-head">
						<span class="cnd-card-focus-label">{meta.label}</span>
						<span class="cnd-card-name cnd-serif">{card.name}</span>
					</div>

					<!-- Live Slot-Aware Rules Summary with Inline GameIcons -->
					<p class="cnd-card-desc" title={card.description}>
						{#each descSegments as seg, sIdx (sIdx)}
							{#if seg.kind === "icon"}
								<GameIcon kind={seg.icon} size={12} class="cnd-desc-ico" />
							{:else if seg.kind === "num"}
								<strong class="cnd-desc-num cnd-num">{seg.text}</strong>
							{:else}
								{seg.text}
							{/if}
						{/each}
					</p>

					<!-- Footer: Trade Token Coins, Resting Units, Conquered CS, Government Ribbon Seal -->
					<div class="cnd-card-foot">
						<div
							class="cnd-token-stack"
							title={`${slot.tradeTokens} / 3 Trade Tokens on ${meta.label}. Each token shifts Culture, Economy, Military, or Science one slot right (maximum strength 5); Economy/Military movement follows that strength. Industry gains +1 Wonder Production and Growth gains +1 reinforcement instead, without raising terrain strength.`}
						>
							{#each [0, 1, 2] as pipIdx (pipIdx)}
								<span
									class="cnd-token-pip"
									class:filled={pipIdx < slot.tradeTokens}
									class:incoming={!!tokenPreview && pipIdx >= slot.tradeTokens && pipIdx < tokenPreview.after}
									aria-hidden="true"
								></span>
							{/each}
							{#if pickingTokens || slot.tradeTokens > 0}
								<span class="cnd-token-num cnd-num">{slot.tradeTokens}{pickingTokens ? "/3" : ""}</span>
							{/if}
						</div>

						{#if slot.focusType === "economy" && restingCaravans > 0}
							<span
								class="cnd-mini-chip"
								title={`${restingCaravans} Caravan(s) in supply: deploy from a City when resolving Economy to trade or explore.`}
							>
								<GameIcon kind="caravan" size={14} />
								<span class="cnd-num">{restingCaravans}</span>
							</span>
						{/if}
						{#if slot.focusType === "military" && restingArmies > 0}
							<span
								class="cnd-mini-chip"
								title={`${restingArmies} Army/Armies in supply: deploy from a City when resolving Military to march, explore, or attack.`}
							>
								<GameIcon kind="army" size={14} />
								<span class="cnd-num">{restingArmies}</span>
							</span>
						{/if}

						{#if conqueredCs.length > 0}
							<span
								class="cnd-mini-chip cnd-chip-cs"
								title={`Conquered City-States (${conqueredCs.join(", ")}): grants a permanent bonus to ${meta.label}.`}
							>
								<Flag size={12} />
								<span class="cnd-num">{conqueredCs.length}</span>
							</span>
						{/if}

						{#if hasGov && activeGov}
							<span
								class="cnd-gov-badge"
								title={`Active Government: ${activeGov.name} (${activeGov.description})`}
							>
								<Crown size={11} />
								<span>{activeGov.name} +{activeGov.bonus}</span>
							</span>
						{/if}

						{#if slot.tradeTokens === 0 && !(slot.focusType === "economy" && restingCaravans > 0) && !(slot.focusType === "military" && restingArmies > 0) && conqueredCs.length === 0 && !hasGov}
							<span class="cnd-token-empty-hint" title="Trade Tokens accumulate here from Caravan trades and Districts">
								<GameIcon kind="trade" size={13} color="currentColor" />
							</span>
						{/if}
					</div>
					{#if tokenPreview}
						<div class="cnd-token-preview" data-token-preview={slot.focusType}>
							{#if tokenSelected}<strong>Chosen</strong>{/if}
							{#if tokenPreview.incoming > 0}
								<span>{tokenPreview.spill > 0 ? "Auto " : ""}+{tokenPreview.incoming} → {tokenPreview.after}/3</span>
							{:else if slot.tradeTokens === 3}
								<span>Full</span>
							{:else if !tokenSelected}
								<span>Choose recipient</span>
							{/if}
						</div>
					{/if}
				</button>
				</div>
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
		box-shadow: 0 -10px 40px #00000014;
		z-index: 25;
	}


	.cnd-focus-scroll {
		width: 100%;
		overflow-x: auto;
		overflow-y: hidden;
		padding: 12px 24px 18px;
	}

	.cnd-focus-grid {
		display: grid;
		grid-template-columns: repeat(6, minmax(174px, 1fr));
		gap: 12px;
		width: 100%;
		min-width: 0;
	}

	.cnd-focus-slot {
		position: relative;
		display: flex;
		min-width: 0;
		/* JS owns these transforms. The global reduced-motion duration must not
		   create an implicit `all` transition when a running slide is cancelled. */
		transition-property: none;
	}

	.cnd-focus-card {
		width: 100%;
		/* Ivory stock stays ivory in both table themes. */
		--cnd-text: #263c36;
		--cnd-icon-cutout: #f3efe3;
		--cnd-text-muted: #526056;
		--cnd-text-dim: #70766a;
		--cnd-gold: #9c8050;
		--cnd-gold-bright: #806334;
		--cnd-gold-soft: #a68b5912;
		--cnd-border: #b7b6a4;
		--cnd-border-strong: #a8ad97;
		--cnd-border-subtle: #c9cbbb80;
		--cnd-bg-subtle: #5b715c0a;
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 7px;
		padding: 9px 12px 10px;
		border-radius: 5px;
		border: 1px solid #eeeddb;
		border-bottom: 3px solid var(--card-accent);
		background: linear-gradient(120deg, #faf7ed, #eae8db);
		box-shadow: 0 2px 0 #9b9f8c, 0 5px 12px #00000028;
		text-align: left;
		color: var(--cnd-text);
		transition:
			transform 150ms ease,
			border-color 150ms ease,
			box-shadow 150ms ease,
			background-color 150ms ease;
		min-width: 0;
		overflow: hidden;
	}

	.cnd-focus-card.playable:hover:not(:disabled),
	.cnd-focus-card.hovered {
		transform: translateY(-5px);
		border-color: var(--card-accent);
		box-shadow: 0 2px 0 var(--card-accent), 0 10px 24px #00000040;
	}

	.cnd-focus-card.will-shift {
		border-color: color-mix(in srgb, var(--cnd-gold) 65%, var(--cnd-border));
	}

	.cnd-focus-card.selected {
		transform: translateY(-5px);
		border-color: var(--card-accent);
		box-shadow: 0 0 0 2px var(--card-accent), 0 10px 24px #00000040;
	}

	.cnd-focus-card:disabled {
		opacity: 0.78;
		cursor: default;
	}

	.cnd-focus-card.token-recipient.selected {
		transform: none;
		border-color: #9c7435;
		box-shadow: 0 0 0 2px #9c7435, 0 5px 12px #00000028;
	}

	.cnd-focus-card.token-recipient:not(:disabled):hover {
		border-color: #9c7435;
	}

	.cnd-focus-card:focus-visible {
		outline: 3px solid var(--card-accent);
		outline-offset: 3px;
	}

	.cnd-token-preview {
		display: flex;
		gap: 6px;
		align-items: center;
		flex-wrap: wrap;
		min-height: 23px;
		padding-top: 4px;
		border-top: 1px solid var(--cnd-border-subtle);
		font-size: 11px;
		color: var(--cnd-text-muted);
	}

	.cnd-token-preview strong {
		color: #72531e;
	}

	.cnd-token-pip.incoming {
		border: 2px dashed #87611f;
		background: #f7e2a455;
	}

	.cnd-slot-rail {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 12px;
		color: var(--cnd-text-muted);
	}

	.cnd-slot-badge {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 3px;
		min-width: 24px;
		height: 20px;
		padding: 0;
		border-radius: 0;
		background: transparent;
		border: none;
		font-size: 16px;
		font-weight: 500;
		color: var(--cnd-text);
		flex-shrink: 0;
	}

	.cnd-slot-terrain {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-weight: 600;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.cnd-eff-badge,
	.cnd-shift-badge,
	.cnd-reset-badge {
		margin-left: auto;
		display: inline-flex;
		align-items: center;
		gap: 2px;
		padding: 1px 6px;
		border-radius: 999px;
		background: var(--cnd-gold-soft);
		border: 1px solid var(--cnd-gold);
		color: var(--cnd-gold-bright);
		font-size: 11.5px;
		font-weight: 800;
		flex-shrink: 0;
	}

	.cnd-shift-badge {
		padding: 2px 5px;
	}

	.cnd-card-banner {
		position: relative;
		width: calc(100% + 24px);
		margin: 0 -12px;
		height: 66px;
		overflow: hidden;
	}
	.cnd-card-banner :global(.cnd-focus-art) { height: 66px; border: 0; border-radius: 0; }
	.cnd-slot-terrain { font-size: 10px; font-weight: 500; }
	.cnd-slot-terrain :global(svg) { opacity: 0.6; }

	.cnd-tier-seal {
		position: absolute;
		top: 4px;
		right: 4px;
		display: inline-flex;
		align-items: center;
		gap: 2px;
		padding: 1px 7px;
		border-radius: 999px;
		background: rgba(28, 21, 15, 0.88);
		border: 1px solid color-mix(in srgb, var(--cnd-gold) 78%, transparent);
		color: #ecd08c;
		font-family: var(--cnd-font-display);
		font-size: 11.5px;
		font-weight: 800;
		line-height: 1.25;
		box-shadow: 0 1px 4px rgba(0, 0, 0, 0.45);
	}

	.cnd-tier-seal.unique {
		background: linear-gradient(180deg, #b8832c 0%, #875a16 100%);
		border-color: #f3d78e;
		color: #fbf3de;
	}

	.cnd-impact-badge {
		position: absolute;
		left: 4px;
		bottom: 4px;
		padding: 1px 7px;
		border-radius: 999px;
		background: rgba(24, 18, 12, 0.92);
		border: 1px solid var(--cnd-gold-bright);
		color: #f4d88f;
		font-size: 11.5px;
		font-weight: 800;
		line-height: 1.3;
		box-shadow: 0 2px 6px rgba(0, 0, 0, 0.5);
		max-width: calc(100% - 8px);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.cnd-card-head {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}

	.cnd-card-focus-label {
		font-size: 9px;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.14em;
		color: color-mix(in srgb, var(--card-accent) 78%, var(--cnd-text));
		line-height: 1.15;
	}

	.cnd-card-name {
		font-size: 17px;
		font-weight: 400;
		line-height: 1.25;
		color: var(--cnd-text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.cnd-card-desc {
		margin: 0;
		font-size: 12px;
		line-height: 1.38;
		color: var(--cnd-text-muted);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		min-height: 33px;
	}

	.cnd-card-desc :global(.cnd-desc-ico) {
		vertical-align: -2px;
		margin: 0 1px;
	}

	.cnd-desc-num {
		color: var(--cnd-gold-bright);
		font-weight: 700;
	}

	.cnd-card-foot {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: auto;
		padding-top: 5px;
		border-top: 1px solid var(--cnd-border-subtle);
		flex-wrap: wrap;
		min-height: 24px;
	}

	.cnd-token-stack {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}

	.cnd-token-pip {
		width: 11px;
		height: 11px;
		border-radius: 50%;
		border: 1px solid var(--cnd-border-strong);
		background: var(--cnd-bg-subtle);
	}

	.cnd-token-pip.filled {
		background: radial-gradient(circle at 35% 32%, #f7e2a4 0%, #c9933b 68%, #855a14 100%);
		border-color: #f0d284;
		box-shadow: 0 0 4px rgba(212, 165, 76, 0.5);
	}

	.cnd-token-num {
		font-size: 12px;
		font-weight: 800;
		color: var(--cnd-gold-bright);
		margin-left: 1px;
	}

	.cnd-token-empty-hint {
		margin-left: auto;
		display: inline-flex;
		color: var(--cnd-text-dim);
		opacity: 0.5;
	}

	.cnd-mini-chip {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 1px 6px;
		border-radius: 5px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border-subtle);
		font-size: 12px;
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
		gap: 4px;
		padding: 1px 7px;
		border-radius: 999px;
		background: var(--cnd-gold-soft);
		border: 1px solid var(--cnd-gold);
		color: var(--cnd-gold-bright);
		font-size: 11.5px;
		font-weight: 800;
		white-space: nowrap;
	}

	@media (max-width: 1200px) {
		.cnd-focus-grid {
			grid-template-columns: repeat(6, minmax(170px, 1fr));
		}
	}

	@media (max-height: 850px) {

		.cnd-focus-scroll { padding-top: 10px; padding-bottom: 14px; }
		.cnd-focus-card { gap: 5px; padding-top: 7px; padding-bottom: 8px; }
		.cnd-card-banner, .cnd-card-banner :global(.cnd-focus-art) { height: 56px; }
	}
	@media (max-height: 640px) {

		.cnd-card-banner, .cnd-card-banner :global(.cnd-focus-art) { height: 36px; }
		.cnd-card-desc { min-height: 30px; font-size: 11px; }
	}
	@media (max-width: 760px) {

		.cnd-focus-scroll {
			padding: 10px 12px 14px;
			scroll-snap-type: x proximity;
			scroll-padding-inline: 12px;
		}

		.cnd-focus-grid {
			grid-template-columns: repeat(6, 204px);
		}

		.cnd-focus-card {
			scroll-snap-align: start;
		}

		.cnd-card-name {
			font-size: 14.5px;
		}
	}
</style>
