<script lang="ts">
	import type { ViewerPreferences } from "@boardgamers/protocol/contracts";
	import {
		compareRankingTuples,
		countPlayerControlTokens,
		DISTRICTS,
		getExpectedActor,
		getFocusCard,
		getFocusSlot,
		getLegalExplorePlacements,
		getPlayerRankingTuple,
		getPlayerUnits,
		getStandardFocusCard,
		getTerrainDifficulty,
		governmentForFocus,
		GOVERNMENTS,
		hasBarbarianAt,
		hexKey,
		hexNeighbors,
		LEADER_BY_ID,
		type GameState,
		type Move,
		type TileSide,
	} from "civ-new-dawn-engine";
	import {
		Check,
		FlipHorizontal2,
		MapPin,
		Compass,
		Crown,
		Dices,
		Minus,
		RotateCcw,
		RotateCw,
		Sparkles,
		X,
		Star,
		Swords,
	} from "lucide-svelte";
	import { FOCUS_META, getPlayerColor, TIER_ROMAN } from "../lib/ui-helpers.js";
	import { getExplorationControls, type ExplorationSelection } from "../lib/exploration-controls.js";
	import { getTradeTokenReward, type TradeTokenPicker } from "../lib/trade-token-picker.js";
	import DistrictIcon from "./DistrictIcon.svelte";
	import GameIcon from "./GameIcon.svelte";

	interface Props {
		state: GameState;
		viewerSeat: number | undefined;
		preferences: ViewerPreferences | null;
		exploreIndex: number;
		exploreSide: TileSide;
		minimized?: boolean;
		canUndoStep?: boolean;
		onUndoStep?: () => void;
		onActivate: () => void;
		onMinimize: () => void;
		onExploreChange: (nextIndex: number, nextSide: TileSide) => void;
		onSubmit: (move: Move) => void;
		tokenPicker?: TradeTokenPicker | null;
		onConfirmTradeTokens?: () => void;
		onUndoTradeToken?: () => void;
		onResetTradeTokens?: () => void;
	}

	let {
		state: gameState,
		viewerSeat,
		preferences,
		exploreIndex,
		exploreSide,
		minimized = false,
		canUndoStep = false,
		onUndoStep,
		onActivate,
		onMinimize,
		onExploreChange,
		onSubmit,
		tokenPicker = null,
		onConfirmTradeTokens,
		onUndoTradeToken,
		onResetTradeTokens,
	}: Props = $props();

	const expectedSeat = $derived(getExpectedActor(gameState));
	const isMyPrompt = $derived(viewerSeat !== undefined && expectedSeat === viewerSeat);
	const pending = $derived(gameState.pending);
	const tokenReward = $derived(getTradeTokenReward(gameState));
	const rewardPicker = $derived(tokenPicker?.kind === tokenReward?.kind && tokenPicker?.player === tokenReward?.player ? tokenPicker : null);
	const canPickTokens = $derived(isMyPrompt && !minimized && rewardPicker?.enabled === true);

	function confirmTradeTokens(): void {
		if (canPickTokens && rewardPicker?.complete) {
			onConfirmTradeTokens?.();
		}
	}

	function undoTradeToken(reset = false): void {
		if (canPickTokens) {
			if (reset) {
				onResetTradeTokens?.();
			} else {
				onUndoTradeToken?.();
			}
		}
	}

	const allExplorePlacements = $derived(
		pending?.kind === "exploreTile" ? getLegalExplorePlacements(gameState) : []
	);
	const exploreControls = $derived(getExplorationControls(allExplorePlacements, exploreIndex, exploreSide));
	const chosenExplore = $derived(exploreControls.chosen);

	function changeExploration(selection: ExplorationSelection | null): void {
		if (isMyPrompt && selection) {
			onExploreChange(selection.index, selection.side);
		}
	}

	// District Activation legal options
	const districtContext = $derived.by(() => {
		if (pending?.kind !== "districtActivation") {
			return null;
		}
		const item = pending.queue[0];
		if (!item) {
			return null;
		}
		const player = gameState.players[item.player]!;
		const space = gameState.map[item.districtKey];
		const def = DISTRICTS[item.districtType];

		const theaterPlaceHexes =
			item.districtType === "theaterSquare" && space
				? hexNeighbors(space.coord)
						.map((c) => gameState.map[hexKey(c)])
						.filter(
							(adj): adj is NonNullable<typeof adj> =>
								adj !== undefined &&
								adj.terrain !== "water" &&
								getTerrainDifficulty(player, adj.terrain) <= 3 &&
								!adj.city &&
								!adj.cityState &&
								!adj.district &&
								!adj.fort &&
								!adj.control &&
								!hasBarbarianAt(gameState, adj.coord) &&
								countPlayerControlTokens(gameState, item.player) < player.maxControlTokens
						)
				: [];

		const theaterReinforceHexes =
			item.districtType === "theaterSquare" && space
				? hexNeighbors(space.coord)
						.map((c) => gameState.map[hexKey(c)])
						.filter(
							(adj): adj is NonNullable<typeof adj> =>
								adj !== undefined && adj.control?.owner === item.player && !adj.control.reinforced
						)
				: [];

		const encampmentMoves =
			item.districtType === "encampment"
				? getPlayerUnits(gameState, item.player, "army").flatMap((army) =>
						hexNeighbors(army.pos)
							.map((n) => gameState.map[hexKey(n)])
							.filter(
								(adj): adj is NonNullable<typeof adj> =>
									adj !== undefined &&
									adj.terrain !== "water" &&
									!hasBarbarianAt(gameState, adj.coord) &&
									!(adj.city && adj.city.owner !== item.player)
							)
							.map((adj) => ({ armyId: army.id, from: army.pos, to: adj.coord, key: adj.key }))
					)
				: [];

		return { item, player, space, def, theaterPlaceHexes, theaterReinforceHexes, encampmentMoves };
	});

	// Final Standings for Game Over
	const rankedPlayers = $derived.by(() => {
		if (!gameState.ended) {
			return [];
		}
		return [...gameState.players]
			.map((p) => ({
				player: p,
				tuple: getPlayerRankingTuple(gameState, p.seat),
			}))
			.sort((a, b) => compareRankingTuples(a.tuple, b.tuple));
	});
</script>

{#snippet minimizeControl()}
	{#if canUndoStep && onUndoStep && isMyPrompt && pending?.kind !== "combat"}
		<button
			type="button"
			class="cnd-btn cnd-btn-sm cnd-ml-auto cnd-prompt-undo"
			data-same-turn-undo
			aria-label="Undo previous action"
			title="Undo previous non-final action"
			onclick={onUndoStep}
		>
			<RotateCcw size={13} />
			<span>Undo</span>
		</button>
	{/if}
	<button
		type="button"
		class="cnd-btn cnd-btn-sm cnd-btn-icon cnd-ml-auto"
		data-prompt-minimize
		aria-label="Minimize prompt"
		title="Minimize to inspect the map — your choice stays pending"
		onclick={onMinimize}
	>
		<Minus size={16} />
	</button>
{/snippet}

{#snippet tradeTokenControls()}
	{#if tokenReward}
		<div class="cnd-reward-controls">
			<div class="cnd-reward-summary" aria-live="polite" aria-atomic="true" data-token-selection>
				<p class="cnd-dock-sub">
					{#if tokenReward.kind === "commercialHub"}
						{#if rewardPicker?.targets[0]}
							<strong>{FOCUS_META[rewardPicker.targets[0]].label} selected.</strong> Click another card to change.
						{:else}
							Choose <strong>one Focus card below</strong> for +{tokenReward.amount} Trade Token{tokenReward.amount === 1 ? "" : "s"}.
						{/if}
					{:else if !rewardPicker?.targets.length}
						Choose cards below for <strong>2 Trade Tokens</strong>, one at a time. The same card is allowed.
					{:else if rewardPicker.targets.length === 1}
						Token 1: <strong>{FOCUS_META[rewardPicker.targets[0]!].label}</strong>. Choose a card below for token 2 (the same card is allowed).
					{:else}
						<strong>{FOCUS_META[rewardPicker.targets[0]!].label} + {FOCUS_META[rewardPicker.targets[1]!].label}</strong> selected. Click a card to change token 2, or Undo to choose again.
					{/if}
				</p>
				<p class="cnd-reward-note">
					3 tokens per card.
					{#if tokenReward.kind === "commercialHub"}
						{#if rewardPicker?.spill}
							{rewardPicker.spill} will spill automatically to other cards (shown below).
						{:else}
							Overflow goes automatically to other cards; tokens that cannot fit are lost.
						{/if}
					{:else}
						Tokens that do not fit are lost, not moved to another card.
					{/if}
					{#if rewardPicker?.lost}
						<strong class="cnd-reward-loss">{rewardPicker.lost} token{rewardPicker.lost === 1 ? "" : "s"} will be lost.</strong>
					{:else if rewardPicker?.cards.every((card) => card.before === 3)}
						<strong class="cnd-reward-loss">All cards are full: this reward cannot add tokens. Choose any card to continue.</strong>
					{/if}
				</p>
			</div>
			<div class="cnd-dock-controls">
				{#if rewardPicker?.targets.length}
					<button type="button" class="cnd-btn cnd-btn-sm" data-token-undo disabled={!canPickTokens} onclick={() => undoTradeToken()}>
						<RotateCcw size={13} /> {tokenReward.kind === "bonusSlotOne" ? "Undo pick" : "Clear pick"}
					</button>
					{#if tokenReward.kind === "bonusSlotOne" && rewardPicker.targets.length > 1}
						<button type="button" class="cnd-btn cnd-btn-sm" data-token-reset disabled={!canPickTokens} onclick={() => undoTradeToken(true)}>Reset picks</button>
					{/if}
				{/if}
				<button type="button" class="cnd-btn cnd-btn-sm cnd-btn-primary cnd-reward-confirm" data-token-confirm disabled={!canPickTokens || !rewardPicker?.complete} onclick={confirmTradeTokens}>
					<Check size={14} />
					{#if rewardPicker?.complete && rewardPicker.lost > 0}
						Confirm · {rewardPicker.received} gained, {rewardPicker.lost} lost
					{:else}
						Collect +{tokenReward.amount} Trade Token{tokenReward.amount === 1 ? "" : "s"}
					{/if}
				</button>
			</div>
		</div>
	{/if}
{/snippet}

<!-- Keep the prompt DOM mounted: minimizing must not discard a choice, form
     selection, exploration preview, or scroll position. Only presentation changes. -->
{#if pending || gameState.ended}
<div
	class="cnd-prompt-layer"
	class:minimized
	inert={minimized}
	data-prompt-panel
	data-minimized={minimized}
	role="region"
	aria-label={gameState.cancelled ? "Game cancelled" : gameState.ended ? "Final standings" : "Pending game choice"}
	onpointerdown={onActivate}
	onfocusin={onActivate}
>
<!-- 1. COMBAT MODAL -->
{#if pending?.kind === "combat"}
	{@const c = pending.combat}
	{@const att = gameState.players[c.attacker]!}
	{@const def = c.defender !== null ? gameState.players[c.defender]! : null}
	{@const attTotal = c.attackerDie + c.attackerBaseBonus + c.attackerTokensSpent}
	{@const defTotal = c.defenderDie + c.defenderBaseBonus + c.defenderTokensSpent}
	{@const actor = expectedSeat !== undefined ? gameState.players[expectedSeat] : undefined}
	{@const actorMilTokens = actor ? getFocusSlot(actor, "military").tradeTokens : 0}
	<div class="cnd-modal-backdrop" data-prompt-modal="combat">
		<div class="cnd-modal cnd-combat-modal">
			<div class="cnd-modal-head">
				<Swords size={18} class="cnd-ico-danger" />
				<h2 class="cnd-serif">Battle at ({c.target.q}, {c.target.r})</h2>
				<span class="cnd-target-badge">{c.targetKind}</span>
				{@render minimizeControl()}
			</div>

			<div class="cnd-combat-grid">
				<!-- Attacker Column -->
				<div class="cnd-combat-side" style={`--side-col:${getPlayerColor(att, preferences)};`}>
					<div class="cnd-side-head">
						<span class="cnd-side-role">Attacker</span>
						<strong class="cnd-serif">{att.name}</strong>
						<span class="cnd-side-sub">{LEADER_BY_ID[att.leader].name}</span>
					</div>
					<div class="cnd-die-box">
						<Dices size={16} />
						<span class="cnd-die-num cnd-num">{c.attackerDie}</span>
					</div>
					<div class="cnd-cv-lines">
						<div>Base Bonus <strong class="cnd-num">+{c.attackerBaseBonus}</strong></div>
						<div><GameIcon kind="trade" size={12} /> Trade Tokens <strong class="cnd-num">+{c.attackerTokensSpent}</strong></div>
					</div>
					<div class="cnd-cv-total" class:winning={attTotal > defTotal}>
						<span><GameIcon kind="combat" size={13} /> Attack</span>
						<strong class="cnd-num">{attTotal}</strong>
					</div>
				</div>

				<div class="cnd-vs-col">
					<span class="cnd-vs">VS</span>
					<span class="cnd-tie-note">Defender wins ties</span>
				</div>

				<!-- Defender Column -->
				<div
					class="cnd-combat-side"
					style={`--side-col:${def ? getPlayerColor(def, preferences) : "#9b3333"};`}
				>
					<div class="cnd-side-head">
						<span class="cnd-side-role">Defender</span>
						<strong class="cnd-serif">{def ? def.name : "Neutral / Barbarians"}</strong>
						<span class="cnd-side-sub">{def ? LEADER_BY_ID[def.leader].name : c.targetKind}</span>
					</div>
					<div class="cnd-die-box">
						<Dices size={16} />
						<span class="cnd-die-num cnd-num">{c.defenderDie}</span>
					</div>
					<div class="cnd-cv-lines">
						<div>Base Defense <strong class="cnd-num">+{c.defenderBaseBonus}</strong></div>
						<div><GameIcon kind="trade" size={12} /> Trade Tokens <strong class="cnd-num">+{c.defenderTokensSpent}</strong></div>
					</div>
					<div class="cnd-cv-total" class:winning={defTotal >= attTotal}>
						<span>Defense</span>
						<strong class="cnd-num">{defTotal}</strong>
					</div>
				</div>
			</div>

			<div class="cnd-modal-foot">
				{#if isMyPrompt}
					<span class="cnd-foot-info">
						Military <GameIcon kind="trade" size={13} /> Trade Tokens available: <strong class="cnd-num">{actorMilTokens}</strong>
					</span>
					<div class="cnd-foot-btns">
						{#if onUndoStep}
							<button
								type="button"
								class="cnd-btn"
								data-same-turn-undo
								aria-label="Undo +1 Combat"
								title="Undo the last +1 Combat token boost (not available after Reroll Die)"
								disabled={!canUndoStep}
								onclick={onUndoStep}
							>
								<RotateCcw size={14} /> Undo +1
							</button>
						{/if}
						<button
							type="button"
							class="cnd-btn"
							disabled={actorMilTokens <= 0}
							onclick={() => onSubmit({ type: "combatBoost", mode: "addStrength" })}
						>
							<GameIcon kind="combat" size={14} /> +1 Combat (1 <GameIcon kind="trade" size={13} />)
						</button>
						<button
							type="button"
							class="cnd-btn"
							disabled={actorMilTokens <= 0}
							onclick={() => onSubmit({ type: "combatBoost", mode: "reroll" })}
						>
							<RotateCcw size={14} /> Reroll Die (1 <GameIcon kind="trade" size={13} />)
						</button>
						<button
							type="button"
							class="cnd-btn cnd-btn-primary"
							onclick={() => onSubmit({ type: "combatBoost", mode: "confirm" })}
						>
							Done / Resolve
						</button>
					</div>
				{:else}
					<span class="cnd-foot-info">Waiting on {actor?.name ?? "opponent"} to resolve Combat...</span>
				{/if}
			</div>
		</div>
	</div>

<!-- 2. TECH UPGRADE MODAL -->
{:else if pending?.kind === "techUpgrade"}
	{@const p = gameState.players[pending.player]!}
	{@const leaderDef = LEADER_BY_ID[p.leader]}
	{@const uniqueDef = getFocusCard(leaderDef.uniqueCardId)}
	<div class="cnd-modal-backdrop" data-prompt-modal="techUpgrade">
		<div class="cnd-modal">
			<div class="cnd-modal-head">
				<GameIcon kind="tech" size={18} />
				<h2 class="cnd-serif">Technology Upgrade: Tier {TIER_ROMAN[pending.unlockedTier]}</h2>
				{@render minimizeControl()}
			</div>
			<p class="cnd-modal-sub">
				{#if isMyPrompt}
					Choose any Focus Card below Tier {TIER_ROMAN[pending.unlockedTier]} to upgrade.
				{:else}
					Waiting for {p.name} to choose a Tier {TIER_ROMAN[pending.unlockedTier]} Focus Card...
				{/if}
			</p>

			<div class="cnd-upgrade-grid cnd-scroll">
				{#each p.focusRow as slot (slot.focusType)}
					{#if slot.tier < pending.unlockedTier}
						{@const curCard = getFocusCard(slot.cardId)}
						{@const stdNext = getStandardFocusCard(slot.focusType, pending.unlockedTier)}
						{@const meta = FOCUS_META[slot.focusType]}
						{@const canPickUnique =
							uniqueDef.focusType === slot.focusType &&
							uniqueDef.tier <= pending.unlockedTier &&
							slot.cardId !== uniqueDef.id}

						<div class="cnd-upgrade-card" style={`--u-accent:${meta.colorVar};`}>
							<div class="cnd-uc-head">
								<span class="cnd-uc-type">{meta.label}</span>
								<span class="cnd-uc-from">{curCard.name} ({TIER_ROMAN[slot.tier]})</span>
							</div>
							<button
								type="button"
								class="cnd-upgrade-opt"
								disabled={!isMyPrompt}
								onclick={() =>
									onSubmit({ type: "upgradeFocusCard", focusType: slot.focusType, useUnique: false })}
							>
								<strong class="cnd-serif">{stdNext.name} ({TIER_ROMAN[stdNext.tier]})</strong>
								<span>{stdNext.description}</span>
							</button>

							{#if canPickUnique}
								<button
									type="button"
									class="cnd-upgrade-opt unique"
									disabled={!isMyPrompt}
									onclick={() =>
										onSubmit({ type: "upgradeFocusCard", focusType: slot.focusType, useUnique: true })}
								>
									<strong class="cnd-serif">
										<Star size={12} /> {uniqueDef.name} ({TIER_ROMAN[uniqueDef.tier]} Unique)
									</strong>
									<span>{uniqueDef.description}</span>
								</button>
							{/if}
						</div>
					{/if}
				{/each}
			</div>
		</div>
	</div>

<!-- 3. EXPLORATION PLACEMENT PICKER (Non-blocking docked panel so map ghost preview stays visible!) -->
{:else if pending?.kind === "exploreTile"}
	{@const p = gameState.players[pending.player]!}
	<div class="cnd-dock-prompt cnd-explore-prompt" data-prompt-modal="exploreTile">
		<div class="cnd-dock-head">
			<Compass size={16} class="cnd-ico-gold" />
			<strong class="cnd-serif">Explore tile</strong>
			{@render minimizeControl()}
		</div>
		<p class="cnd-dock-sub cnd-explore-hint">
			{#if !isMyPrompt}
				Waiting for {p.name} to place the tile…
			{:else if !chosenExplore}
				There’s no room for this tile at this edge.
			{:else if !exploreControls.rotateLeft}
				Only one orientation fits here.{exploreControls.move ? " Try another spot." : exploreControls.flip ? " You can still flip the tile." : " Ready to place."}
			{:else}
				Flip or rotate the tile. The map shows where it will go.
			{/if}
		</p>

		{#if isMyPrompt}
			<div class="cnd-dock-controls cnd-explore-controls">
				{#if chosenExplore}
					<div class="cnd-explore-transform" role="group" aria-label="Tile orientation">
						<button
							type="button"
							class="cnd-btn cnd-btn-sm cnd-explore-rotate"
							data-explore-action="rotate-left"
							aria-label="Rotate tile left"
							title={exploreControls.rotateLeft ? "Rotate left to the next orientation that fits here. Keeps the tile in the same spot." : "No other orientation fits in this spot."}
							disabled={!exploreControls.rotateLeft}
							onclick={() => changeExploration(exploreControls.rotateLeft)}
						>
							<RotateCcw size={19} aria-hidden="true" />
						</button>
						<button
							type="button"
							class="cnd-btn cnd-btn-sm"
							data-explore-action="flip"
							title={exploreControls.flip ? "Flip the tile over without moving or rotating it." : "The other side does not fit here."}
							disabled={!exploreControls.flip}
							onclick={() => changeExploration(exploreControls.flip)}
						>
							<FlipHorizontal2 size={18} aria-hidden="true" /> Flip
						</button>
						<button
							type="button"
							class="cnd-btn cnd-btn-sm cnd-explore-rotate"
							data-explore-action="rotate-right"
							aria-label="Rotate tile right"
							title={exploreControls.rotateRight ? "Rotate right to the next orientation that fits here. Keeps the tile in the same spot." : "No other orientation fits in this spot."}
							disabled={!exploreControls.rotateRight}
							onclick={() => changeExploration(exploreControls.rotateRight)}
						>
							<RotateCw size={19} aria-hidden="true" />
						</button>
					</div>
					<button
						type="button"
						class="cnd-btn cnd-btn-sm"
						data-explore-action="move"
						title={exploreControls.move ? "Move to the next spot where this tile fits. Keeps its orientation when possible." : "This is the only spot where the tile fits."}
						disabled={!exploreControls.move}
						onclick={() => changeExploration(exploreControls.move)}
					>
						<MapPin size={16} aria-hidden="true" /> Move tile
					</button>

					<button
						type="button"
						class="cnd-btn cnd-btn-sm cnd-btn-primary cnd-explore-place"
						data-explore-action="place"
						title="Confirm the tile exactly as shown on the map."
						onclick={() =>
							onSubmit({
								type: "placeExploredTile",
								anchor: { q: chosenExplore.anchor.q, r: chosenExplore.anchor.r },
								rotation: chosenExplore.rotation,
								side: chosenExplore.side,
							})}
					>
						<Check size={17} aria-hidden="true" /> Place tile
					</button>
				{:else}
					<button
						type="button"
						class="cnd-btn cnd-btn-sm cnd-btn-primary"
						data-explore-action="skip"
						onclick={() => onSubmit({ type: "skipExplore" })}
					>
						Skip exploration
					</button>
				{/if}
			</div>
		{/if}
	</div>

<!-- 4. DISTRICT ACTIVATION PANEL (Non-blocking docked panel so map hexes stay visible!) -->
{:else if pending?.kind === "districtActivation" && districtContext}
	{@const ctx = districtContext}
	<div class="cnd-dock-prompt" class:cnd-reward-prompt={ctx.item.districtType === "commercialHub"} data-prompt-modal="districtActivation">
		<div class="cnd-dock-head">
			<DistrictIcon district={ctx.item.districtType} size={15} />
			<strong class="cnd-serif">Activate {ctx.def.name} ({ctx.item.districtKey})</strong>
			{@render minimizeControl()}
			{#if ctx.item.districtType === "commercialHub" && tokenReward}
				<span class="cnd-dock-sub">+{tokenReward.amount} Trade Token{tokenReward.amount === 1 ? "" : "s"}{tokenReward.adjacencyBonus ? " · adjacent to water or a City-State" : ""}</span>
			{:else}
				<span class="cnd-dock-sub">{ctx.player.name}: {ctx.def.description}</span>
			{/if}
		</div>

		{#if isMyPrompt}
			<div class="cnd-dock-controls">
				{#if ctx.item.districtType === "campus" || ctx.item.districtType === "industrialZone"}
					<button
						type="button"
						class="cnd-btn cnd-btn-sm cnd-btn-primary"
						onclick={() => onSubmit({ type: "resolveDistrict" })}
					>
						Activate {ctx.def.name}
					</button>
				{:else if ctx.item.districtType === "commercialHub"}
					{@render tradeTokenControls()}
				{:else if ctx.item.districtType === "encampment"}
					<button
						type="button"
						class="cnd-btn cnd-btn-sm cnd-btn-primary"
						onclick={() => onSubmit({ type: "resolveDistrict", targetFocus: "military" })}
					>
						+1 Token on Military
					</button>
					{#each ctx.encampmentMoves.slice(0, 5) as mv (`${mv.armyId}:${mv.key}`)}
						<button
							type="button"
							class="cnd-btn cnd-btn-sm"
							onclick={() =>
								onSubmit({
									type: "resolveDistrict",
									moveArmyId: mv.armyId,
									moveArmyTo: { q: mv.to.q, r: mv.to.r },
								})}
						>
							Move Army → ({mv.to.q},{mv.to.r})
						</button>
					{/each}
				{:else if ctx.item.districtType === "theaterSquare"}
					{#if ctx.theaterPlaceHexes.length === 0 && ctx.theaterReinforceHexes.length === 0}
						<button
							type="button"
							class="cnd-btn cnd-btn-sm cnd-btn-primary"
							onclick={() => onSubmit({ type: "resolveDistrict", skip: true })}
						>
							No Legal Adjacent Hex (Skip)
						</button>
					{:else}
						{#each ctx.theaterPlaceHexes as sp (sp.key)}
							<button
								type="button"
								class="cnd-btn cnd-btn-sm cnd-btn-primary"
								onclick={() =>
									onSubmit({ type: "resolveDistrict", targetHex: { q: sp.coord.q, r: sp.coord.r } })}
							>
								Place Control ({sp.coord.q},{sp.coord.r})
							</button>
						{/each}
						{#each ctx.theaterReinforceHexes as sp (sp.key)}
							<button
								type="button"
								class="cnd-btn cnd-btn-sm"
								onclick={() =>
									onSubmit({ type: "resolveDistrict", reinforceHex: { q: sp.coord.q, r: sp.coord.r } })}
							>
								Reinforce ({sp.coord.q},{sp.coord.r})
							</button>
						{/each}
					{/if}
				{/if}
			</div>
		{:else}
			<div class="cnd-dock-sub">Waiting on {ctx.player.name} to resolve {ctx.def.name}...</div>
		{/if}
	</div>

<!-- 5. GOVERNMENT ADOPTION MODAL -->
{:else if pending?.kind === "governmentAdoption"}
	{@const seat = pending.queue[0]!}
	{@const p = gameState.players[seat]!}
	{@const slot0 = p.focusRow[0]!}
	{@const slot1 = p.focusRow[1]!}
	{@const gov0 = governmentForFocus(slot0.focusType)}
	{@const gov1 = governmentForFocus(slot1.focusType)}
	{@const curGov = p.government ? GOVERNMENTS[p.government] : null}
	<div class="cnd-modal-backdrop" data-prompt-modal="governmentAdoption">
		<div class="cnd-modal">
			<div class="cnd-modal-head">
				<GameIcon kind="government" size={18} />
				<h2 class="cnd-serif">Government Adoption</h2>
				{@render minimizeControl()}
			</div>
			<p class="cnd-modal-sub">
				{#if isMyPrompt}
					Adopt the Government tied to either of your two Slot-1 Focus Cards, or keep your current Government ({curGov?.name ?? "None"}).
				{:else}
					Waiting for {p.name} to choose a Government...
				{/if}
			</p>

			<div class="cnd-gov-choices">
				{#each [
					{ idx: 0 as const, slot: slot0, gov: gov0 },
					{ idx: 1 as const, slot: slot1, gov: gov1 },
				] as item (item.idx)}
					{@const fMeta = FOCUS_META[item.slot.focusType]}
					<button
						type="button"
						class="cnd-gov-card"
						style={`--g-accent:${fMeta.colorVar};`}
						disabled={!isMyPrompt}
						onclick={() => onSubmit({ type: "adoptGovernment", slotIndex: item.idx })}
					>
						<span class="cnd-gov-slot">Slot 1 · {fMeta.label}</span>
						<strong class="cnd-serif">{item.gov.name} (+{item.gov.bonus})</strong>
						<span>{item.gov.description}</span>
					</button>
				{/each}
			</div>

			<div class="cnd-modal-foot">
				<button
					type="button"
					class="cnd-btn"
					disabled={!isMyPrompt}
					onclick={() => onSubmit({ type: "adoptGovernment", slotIndex: null })}
				>
					Keep Current ({curGov?.name ?? "None"})
				</button>
			</div>
		</div>
	</div>

<!-- 6. CAPITALISM BONUS: the existing Focus Row remains available for token picks. -->
{:else if pending?.kind === "bonusSlotOne"}
	{@const p = gameState.players[pending.player]!}
	<div class="cnd-dock-prompt cnd-reward-prompt" data-prompt-modal="bonusSlotOne">
		<div class="cnd-dock-head">
			<Sparkles size={16} class="cnd-ico-gold" />
			<strong class="cnd-serif">Capitalism: Bonus Slot-1 Action</strong>
			{@render minimizeControl()}
		</div>
		{#if isMyPrompt}
			<div class="cnd-bonus-opts">
				{#each [0, 1] as idx (idx)}
					{@const s = p.focusRow[idx]}
					{#if s && s.focusType !== "economy"}
						<button
							type="button"
							class="cnd-btn cnd-btn-sm"
							disabled={!canPickTokens}
							onclick={() => {
								if (canPickTokens) {
									onSubmit({ type: "resolveBonusSlotOne", choice: s.focusType });
								}
							}}
						>
							Resolve Slot-1 {FOCUS_META[s.focusType].label} ({getFocusCard(s.cardId).name})
						</button>
					{/if}
				{/each}
			</div>
			<p class="cnd-reward-note">Resolve a bonus effect above without resetting its card, or take Trade Tokens below.</p>
			{@render tradeTokenControls()}
		{:else}
			<p class="cnd-dock-sub">Waiting on {p.name} to resolve Capitalism bonus...</p>
		{/if}
	</div>

<!-- 7. LEADER DRAFT MODAL -->
{:else if pending?.kind === "leaderDraft"}
	{@const seat = pending.queue[0]!}
	{@const p = gameState.players[seat]!}
	<div class="cnd-modal-backdrop" data-prompt-modal="leaderDraft">
		<div class="cnd-modal cnd-draft-modal">
			<div class="cnd-modal-head">
				<Crown size={18} class="cnd-ico-gold" />
				<h2 class="cnd-serif">Draft Your Civilization Leader</h2>
				{@render minimizeControl()}
			</div>
			<p class="cnd-modal-sub">
				{#if isMyPrompt}
					Select a Leader for {p.name} ({pending.availableLeaders.length} available).
				{:else}
					Waiting for {p.name} to draft a Leader...
				{/if}
			</p>

			<div class="cnd-leader-grid cnd-scroll">
				{#each pending.availableLeaders as lid (lid)}
					{@const l = LEADER_BY_ID[lid]}
					{@const uCard = getFocusCard(l.uniqueCardId)}
					<button
						type="button"
						class="cnd-leader-card"
						style={`--l-col:${l.color};`}
						disabled={!isMyPrompt}
						onclick={() => onSubmit({ type: "draftLeader", leader: lid })}
					>
						<div class="cnd-lc-head">
							<span class="cnd-lc-name">
								<span class="cnd-lc-dot" style={`background:${l.color};`}></span>
								<strong class="cnd-serif">{l.name}</strong>
							</span>
							<span>{l.civilization}</span>
						</div>
						<div class="cnd-lc-ab">
							<strong>{l.abilityName}:</strong> {l.abilityDescription}
						</div>
						<div class="cnd-lc-uniq">
							<Star size={11} /> Unique: {uCard.name} ({FOCUS_META[uCard.focusType].label} {TIER_ROMAN[uCard.tier]})
						</div>
					</button>
				{/each}
			</div>
		</div>
	</div>

<!-- 8. GAME OVER MODAL -->
{:else if gameState.ended}
	<div class="cnd-modal-backdrop" data-prompt-modal="gameOver">
		<div class="cnd-modal">
			<div class="cnd-modal-head">
				{#if gameState.cancelled}
					<X size={18} />
					<h2 class="cnd-serif">Game Cancelled</h2>
				{:else}
					<GameIcon kind="victory" size={18} />
					<h2 class="cnd-serif">A New Dawn: Victory!</h2>
				{/if}
				{@render minimizeControl()}
			</div>
			<p class="cnd-modal-sub">
				{#if gameState.cancelled}
					A player dropped during setup or Round {gameState.round}. No winner was declared.
				{:else}
					Winner:
					<strong>{gameState.winners.map((s) => gameState.players[s]?.name).join(", ")}</strong>
					after Round {gameState.round}.
				{/if}
			</p>

			{#if !gameState.cancelled}
				<table class="cnd-standings">
					<thead>
						<tr>
							<th>#</th>
							<th>Civilization</th>
							<th>Victory</th>
							<th>Wonders</th>
							<th>Hexes</th>
							<th>Tech</th>
						</tr>
					</thead>
					<tbody>
						{#each rankedPlayers as row, i (row.player.seat)}
							<tr class:winner={gameState.winners.includes(row.player.seat)}>
								<td class="cnd-num">{i + 1}</td>
								<td>
									<span class="cnd-dot-sm" style={`background:${getPlayerColor(row.player, preferences)};`}></span>
									<strong>{row.player.name}</strong>
								</td>
								<td class="cnd-num"><strong>{row.tuple[0]}/4</strong></td>
								<td class="cnd-num">{row.tuple[1]}</td>
								<td class="cnd-num">{row.tuple[2]}</td>
								<td class="cnd-num">{row.tuple[3]}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}

			<div class="cnd-modal-foot">
				<button type="button" class="cnd-btn cnd-btn-primary" onclick={onMinimize}>
					{gameState.cancelled ? "Inspect Map" : "Inspect Final Map"}
				</button>
			</div>
		</div>
	</div>
{/if}
</div>
{/if}

<style>
	.cnd-prompt-layer {
		position: absolute;
		inset: 0;
		z-index: 60;
		pointer-events: none;
	}

	.cnd-prompt-layer.minimized {
		visibility: hidden;
	}

	.cnd-modal-backdrop {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 24px 24px calc(24px + var(--cnd-panel-shelf-height, 0px));
		pointer-events: auto;
		background: var(--cnd-bg-backdrop);
		backdrop-filter: blur(7px);
		z-index: 60;
		animation: prompt-arrive 160ms ease-out;
	}

	.cnd-modal {
		width: min(620px, 100%);
		max-height: min(86vh, 100%, 760px);
		display: flex;
		flex-direction: column;
		gap: 20px;
		padding: 28px;
		border-radius: 8px;
		background: var(--cnd-bg-panel-solid);
		border: 1px solid var(--cnd-border);
		box-shadow: var(--cnd-shadow-lg);
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: thin;
		scrollbar-color: var(--cnd-border) transparent;
		animation: modal-arrive 200ms ease-out;
	}

	.cnd-modal > * {
		flex-shrink: 0;
	}

	.cnd-modal .cnd-upgrade-grid,
	.cnd-modal .cnd-leader-grid {
		min-height: 0;
		flex-shrink: 1;
	}

	.cnd-combat-modal {
		width: min(680px, 100%);
	}

	.cnd-draft-modal {
		width: min(860px, 100%);
	}

	.cnd-modal-head {
		display: flex;
		align-items: center;
		gap: 12px;
		padding-bottom: 18px;
		border-bottom: 1px solid var(--cnd-border-subtle);
		flex-wrap: wrap;
	}

	.cnd-modal-head h2 {
		margin: 0;
		font-size: clamp(22px, 2.6vw, 28px);
		font-weight: 400;
		line-height: 1.25;
		flex: 1;
		min-width: 0;
	}

	.cnd-ml-auto {
		margin-left: auto;
	}

	.cnd-prompt-undo {
		flex-shrink: 0;
	}

	.cnd-prompt-undo + .cnd-ml-auto {
		margin-left: 0;
	}

	.cnd-modal-sub {
		margin: 0;
		font-size: 14px;
		color: var(--cnd-text-muted);
		line-height: 1.6;
	}

	.cnd-modal-head :global(.cnd-ico-gold) {
		color: var(--cnd-gold-bright);
	}

	.cnd-modal-head :global(.cnd-ico-danger) {
		color: var(--cnd-danger);
	}

	.cnd-target-badge {
		margin-left: auto;
		padding: 3px 9px;
		border-radius: 5px;
		background: color-mix(in srgb, var(--cnd-danger) 9%, transparent);
		border: 1px solid color-mix(in srgb, var(--cnd-danger) 30%, transparent);
		color: var(--cnd-danger);
		font-size: 10px;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.1em;
	}

	.cnd-combat-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
		gap: 14px;
		align-items: stretch;
	}

	.cnd-combat-side {
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding: 16px;
		border-radius: 6px;
		background: var(--cnd-bg-elevated);
		border: 1px solid var(--cnd-border);
		border-top: 2px solid color-mix(in srgb, var(--side-col) 60%, var(--cnd-border));
	}

	.cnd-side-head {
		display: flex;
		flex-direction: column;
		gap: 5px;
	}

	.cnd-side-role {
		font-size: 10px;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.13em;
		color: var(--cnd-text-dim);
	}

	.cnd-side-sub {
		font-size: 13px;
		color: var(--cnd-text-muted);
	}

	.cnd-die-box {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		padding: 14px;
		border-radius: 6px;
		background: var(--cnd-bg-panel-solid);
		border: 1px solid var(--cnd-border-subtle);
		color: var(--cnd-gold-bright);
	}

	.cnd-die-num {
		font-size: 36px;
		font-weight: 400;
		font-family: var(--cnd-font-display);
		line-height: 1;
	}

	.cnd-cv-lines {
		display: flex;
		flex-direction: column;
		gap: 7px;
		font-size: 13px;
		color: var(--cnd-text-muted);
	}

	.cnd-cv-lines > div {
		display: flex;
		justify-content: space-between;
		gap: 8px;
	}

	.cnd-cv-total {
		margin-top: auto;
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 10px;
		border-radius: 5px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border);
		font-size: 14.5px;
		gap: 10px;
	}

	.cnd-cv-total.winning {
		background: color-mix(in srgb, var(--cnd-success) 10%, transparent);
		border-color: color-mix(in srgb, var(--cnd-success) 45%, transparent);
		color: var(--cnd-success);
	}

	.cnd-vs-col {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 5px;
		padding: 0 5px;
	}

	.cnd-vs {
		font-weight: 400;
		font-size: 20px;
		color: var(--cnd-gold-bright);
		font-family: var(--cnd-font-display);
	}

	.cnd-tie-note {
		font-size: 11px;
		color: var(--cnd-text-dim);
		text-align: center;
		max-width: 78px;
		line-height: 1.5;
	}

	.cnd-modal-foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		flex-wrap: wrap;
		padding-top: 18px;
		border-top: 1px solid var(--cnd-border-subtle);
	}

	.cnd-foot-info {
		font-size: 13.5px;
		color: var(--cnd-text-muted);
	}

	.cnd-foot-btns {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
		margin-left: auto;
	}

	.cnd-upgrade-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(244px, 100%), 1fr));
		gap: 22px 16px;
		overflow-y: auto;
		padding: 4px 5px 8px;
		overscroll-behavior: contain;
	}

	.cnd-upgrade-card {
		display: flex;
		flex-direction: column;
		gap: 10px;
		min-width: 0;
	}

	.cnd-uc-head {
		display: flex;
		justify-content: space-between;
		font-size: 11px;
		color: var(--cnd-text-muted);
		gap: 8px;
		flex-wrap: wrap;
		padding-bottom: 9px;
		border-bottom: 1px solid var(--cnd-border-subtle);
	}

	.cnd-uc-type {
		font-weight: 600;
		text-transform: uppercase;
		color: color-mix(in srgb, var(--u-accent) 78%, var(--cnd-text));
		letter-spacing: 0.1em;
	}

	.cnd-upgrade-opt {
		display: flex;
		flex-direction: column;
		gap: 9px;
		padding: 16px;
		border-radius: 7px;
		border: 1px solid var(--cnd-border);
		background: var(--cnd-bg-elevated);
		text-align: left;
		font-size: 13px;
		color: var(--cnd-text-muted);
		line-height: 1.55;
		transition: border-color 150ms ease, background 150ms ease;
		flex: 1;
	}

	.cnd-upgrade-opt strong {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		color: var(--cnd-text);
		font-size: 18px;
		font-weight: 400;
		line-height: 1.3;
	}

	.cnd-upgrade-opt:hover:not(:disabled) {
		border-color: var(--cnd-gold-bright);
		background: var(--cnd-bg-subtle-hover);
	}

	.cnd-upgrade-opt.unique {
		border-color: var(--cnd-border-strong);
		background: var(--cnd-gold-soft);
	}

	.cnd-upgrade-opt.unique strong {
		color: var(--cnd-gold-bright);
	}

	/* Floating Non-blocking Prompts (Explore & District Activation) — zero map shift */
	.cnd-dock-prompt {
		position: absolute;
		pointer-events: auto;
		left: 50%;
		bottom: calc(12px + var(--cnd-panel-shelf-height, 0px));
		transform: translateX(-50%);
		width: max-content;
		min-width: min(540px, calc(100% - 24px));
		max-width: calc(100% - 24px);
		max-height: calc(100% - 24px - var(--cnd-panel-shelf-height, 0px));
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding: 18px 20px;
		border-radius: 8px;
		background: var(--cnd-bg-panel);
		border: 1px solid var(--cnd-border);
		border-top-color: var(--cnd-gold);
		box-shadow: var(--cnd-shadow-md);
		backdrop-filter: blur(12px);
		overflow-y: auto;
		overscroll-behavior: contain;
		animation: prompt-arrive 180ms ease-out;
		z-index: 35;
	}

	.cnd-dock-head {
		display: flex;
		align-items: center;
		gap: 9px;
		flex-wrap: wrap;
		font-size: 18px;
		padding-bottom: 12px;
		border-bottom: 1px solid var(--cnd-border-subtle);
	}

	.cnd-dock-head strong {
		font-weight: 400;
	}

	.cnd-dock-head :global(.cnd-ico-gold) {
		color: var(--cnd-gold-bright);
	}

	.cnd-dock-sub {
		font-size: 13px;
		color: var(--cnd-text-muted);
		line-height: 1.5;
	}

	.cnd-dock-controls {
		display: flex;
		align-items: center;
		gap: 10px;
		flex-wrap: wrap;
		flex-shrink: 0;
	}

	.cnd-explore-prompt {
		min-width: min(460px, calc(100% - 24px));
	}
	.cnd-explore-hint {
		margin: 0;
	}
	.cnd-explore-controls {
		gap: 10px;
	}
	.cnd-explore-transform {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.cnd-explore-prompt .cnd-explore-controls .cnd-btn {
		min-height: 44px;
		white-space: nowrap;
	}
	.cnd-explore-rotate {
		width: 44px;
		padding-inline: 0;
	}
	.cnd-explore-place {
		margin-left: auto;
	}

	.cnd-reward-prompt {
		width: min(660px, calc(100% - 24px));
		min-width: 0;
		gap: 10px;
		padding: 12px 16px;
	}

	.cnd-reward-prompt .cnd-dock-head {
		padding-bottom: 8px;
		font-size: 16px;
	}

	.cnd-reward-prompt .cnd-dock-sub {
		margin: 0;
	}

	.cnd-reward-controls {
		display: flex;
		flex-direction: column;
		gap: 10px;
		width: 100%;
	}

	.cnd-reward-note {
		margin: 4px 0 0;
		font-size: 12px;
		line-height: 1.4;
		color: var(--cnd-text-muted);
	}

	.cnd-reward-loss {
		color: var(--cnd-danger);
	}

	.cnd-reward-confirm {
		margin-left: auto;
	}

	.cnd-gov-choices {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 14px;
	}

	.cnd-gov-card {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 20px;
		border-radius: 7px;
		border: 1px solid var(--cnd-border);
		border-top: 2px solid color-mix(in srgb, var(--g-accent) 60%, var(--cnd-border));
		background: var(--cnd-bg-elevated);
		text-align: left;
		font-size: 13px;
		line-height: 1.55;
		color: var(--cnd-text-muted);
		transition: background 150ms ease, border-color 150ms ease;
	}

	.cnd-gov-card strong {
		font-size: 22px;
		color: var(--cnd-text);
		font-weight: 400;
		line-height: 1.25;
	}

	.cnd-gov-card:hover:not(:disabled) {
		border-color: var(--cnd-gold-bright);
		background: var(--cnd-bg-subtle-hover);
	}

	.cnd-gov-slot {
		font-size: 10px;
		font-weight: 600;
		text-transform: uppercase;
		color: color-mix(in srgb, var(--g-accent) 78%, var(--cnd-text));
		letter-spacing: 0.12em;
	}

	.cnd-bonus-opts {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}

	.cnd-leader-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(285px, 100%), 1fr));
		gap: 14px;
		overflow-y: auto;
		padding: 4px 5px 8px;
		overscroll-behavior: contain;
	}

	.cnd-leader-card {
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding: 20px;
		border-radius: 7px;
		border: 1px solid var(--cnd-border);
		border-top: 2px solid color-mix(in srgb, var(--l-col) 60%, var(--cnd-border));
		background: var(--cnd-bg-elevated);
		text-align: left;
		font-size: 13px;
		color: var(--cnd-text-muted);
		transition: background 150ms ease, border-color 150ms ease;
	}

	.cnd-leader-card:hover:not(:disabled) {
		border-color: var(--cnd-gold-bright);
		background: var(--cnd-bg-subtle-hover);
	}

	.cnd-lc-head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}

	.cnd-lc-name {
		display: inline-flex;
		align-items: center;
		gap: 9px;
	}

	.cnd-lc-dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		flex-shrink: 0;
	}

	.cnd-lc-head strong {
		color: var(--cnd-text);
		font-size: 21px;
		font-weight: 400;
	}

	.cnd-lc-ab {
		line-height: 1.6;
	}

	.cnd-lc-uniq {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		color: var(--cnd-gold-bright);
		font-weight: 600;
		font-size: 12px;
		margin-top: auto;
		padding-top: 12px;
		border-top: 1px solid var(--cnd-border-subtle);
		line-height: 1.5;
	}

	.cnd-standings {
		width: 100%;
		border-collapse: collapse;
		font-size: 14px;
	}

	.cnd-standings th,
	.cnd-standings td {
		padding: 13px 10px;
		text-align: left;
		border-bottom: 1px solid var(--cnd-border-subtle);
	}

	.cnd-standings th {
		font-size: 10px;
		text-transform: uppercase;
		color: var(--cnd-text-dim);
		letter-spacing: 0.1em;
		font-weight: 500;
	}

	.cnd-standings tr.winner td {
		background: var(--cnd-gold-soft);
		color: var(--cnd-gold-bright);
	}

	.cnd-dot-sm {
		display: inline-block;
		width: 9px;
		height: 9px;
		border-radius: 50%;
		margin-right: 6px;
	}

	.cnd-modal .cnd-btn,
	.cnd-dock-prompt .cnd-btn {
		min-height: 34px;
	}

	.cnd-upgrade-opt:focus-visible,
	.cnd-leader-card:focus-visible {
		outline-offset: 2px;
	}

	@keyframes prompt-arrive {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes modal-arrive {
		from {
			opacity: 0;
			transform: translateY(8px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.cnd-modal-backdrop,
		.cnd-modal,
		.cnd-dock-prompt {
			animation: none;
		}
		.cnd-upgrade-opt,
		.cnd-gov-card,
		.cnd-leader-card {
			transition: none;
		}
	}

	@media (min-width: 820px) {
		:global(.cnd-main.has-drawer) .cnd-dock-prompt {
			left: calc((100% - 410px) / 2);
			min-width: 0;
			max-width: calc(100% - 434px);
		}
	}

	@media (max-width: 600px) {
		.cnd-modal-backdrop {
			padding: 12px 12px calc(12px + var(--cnd-panel-shelf-height, 0px));
		}
		.cnd-modal {
			padding: 20px 16px;
			gap: 16px;
			max-height: 100%;
		}
		.cnd-modal-head {
			padding-bottom: 14px;
		}
		.cnd-dock-prompt {
			padding: 14px;
		}
		.cnd-explore-place {
			flex-basis: 100%;
			margin-left: 0;
		}
		.cnd-standings {
			font-size: 12px;
		}
		.cnd-standings th,
		.cnd-standings td {
			padding: 10px 6px;
		}
		.cnd-combat-grid,
		.cnd-gov-choices {
			grid-template-columns: 1fr;
		}
		.cnd-vs-col {
			flex-direction: row;
		}
	}
</style>
