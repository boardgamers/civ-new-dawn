<script lang="ts">
	import type { ViewerPreferences } from "@boardgamers/protocol/contracts";
	import {
		ALL_FOCUS_TYPES,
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
		type FocusType,
		type GameState,
		type Move,
		type TileSide,
	} from "civ-new-dawn-engine";
	import {
		ChevronLeft,
		ChevronRight,
		Compass,
		Crown,
		Dices,
		RotateCcw,
		Shield,
		Sparkles,
		Star,
		Swords,
		Trophy,
		X,
	} from "lucide-svelte";
	import { FOCUS_META, getPlayerColor, TIER_ROMAN } from "../lib/ui-helpers.js";
	import DistrictIcon from "./DistrictIcon.svelte";

	interface Props {
		state: GameState;
		viewerSeat: number | undefined;
		preferences: ViewerPreferences | null;
		exploreIndex: number;
		exploreSide: TileSide;
		onExploreChange: (nextIndex: number, nextSide: TileSide) => void;
		onSubmit: (move: Move) => void;
	}

	let {
		state: gameState,
		viewerSeat,
		preferences,
		exploreIndex,
		exploreSide,
		onExploreChange,
		onSubmit,
	}: Props = $props();

	let dismissedGameOver = $state(false);
	let bonusTokA = $state<FocusType>("military");
	let bonusTokB = $state<FocusType>("industry");
	let commercialFocus = $state<FocusType>("economy");

	const expectedSeat = $derived(getExpectedActor(gameState));
	const isMyPrompt = $derived(viewerSeat !== undefined && expectedSeat === viewerSeat);
	const pending = $derived(gameState.pending);

	// Explore placements filtered by selected side
	const allExplorePlacements = $derived(
		pending?.kind === "exploreTile" ? getLegalExplorePlacements(gameState) : []
	);
	const sideExplorePlacements = $derived(allExplorePlacements.filter((p) => p.side === exploreSide));
	const activeExploreList = $derived(
		sideExplorePlacements.length > 0 ? sideExplorePlacements : allExplorePlacements
	);
	const safeExploreIdx = $derived(
		activeExploreList.length > 0 ? ((exploreIndex % activeExploreList.length) + activeExploreList.length) % activeExploreList.length : 0
	);
	const chosenExplore = $derived(activeExploreList[safeExploreIdx] ?? null);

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
						<div>Trade Tokens <strong class="cnd-num">+{c.attackerTokensSpent}</strong></div>
					</div>
					<div class="cnd-cv-total" class:winning={attTotal > defTotal}>
						<span>Total CV</span>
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
						<div>Trade Tokens <strong class="cnd-num">+{c.defenderTokensSpent}</strong></div>
					</div>
					<div class="cnd-cv-total" class:winning={defTotal >= attTotal}>
						<span>Total Def</span>
						<strong class="cnd-num">{defTotal}</strong>
					</div>
				</div>
			</div>

			<div class="cnd-modal-foot">
				{#if isMyPrompt}
					<span class="cnd-foot-info">
						Military Trade Tokens available: <strong class="cnd-num">{actorMilTokens}</strong>
					</span>
					<div class="cnd-foot-btns">
						<button
							type="button"
							class="cnd-btn"
							disabled={actorMilTokens <= 0}
							onclick={() => onSubmit({ type: "combatBoost", mode: "addStrength" })}
						>
							<Shield size={14} /> +1 CV (1 Token)
						</button>
						<button
							type="button"
							class="cnd-btn"
							disabled={actorMilTokens <= 0}
							onclick={() => onSubmit({ type: "combatBoost", mode: "reroll" })}
						>
							<RotateCcw size={14} /> Reroll Die (1 Token)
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
				<Sparkles size={18} class="cnd-ico-gold" />
				<h2 class="cnd-serif">Technology Upgrade — Tier {TIER_ROMAN[pending.unlockedTier]}</h2>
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
	<div class="cnd-dock-prompt" data-prompt-modal="exploreTile">
		<div class="cnd-dock-head">
			<Compass size={16} class="cnd-ico-gold" />
			<strong class="cnd-serif">Explore Uncharted Tile ({pending.drawnTileId})</strong>
			<span class="cnd-dock-sub">
				{#if isMyPrompt}
					Previewing placement {safeExploreIdx + 1}/{activeExploreList.length} on map
				{:else}
					Waiting for {p.name} to place explored tile...
				{/if}
			</span>
		</div>

		{#if isMyPrompt}
			<div class="cnd-dock-controls">
				{#if activeExploreList.length > 0 && chosenExplore}
					<div class="cnd-seg-inline">
						<button
							type="button"
							class="cnd-btn cnd-btn-sm"
							class:cnd-btn-primary={exploreSide === "A"}
							onclick={() => onExploreChange(0, "A")}
						>
							Side A
						</button>
						<button
							type="button"
							class="cnd-btn cnd-btn-sm"
							class:cnd-btn-primary={exploreSide === "B"}
							onclick={() => onExploreChange(0, "B")}
						>
							Side B
						</button>
					</div>

					<div class="cnd-seg-inline">
						<button
							type="button"
							class="cnd-btn cnd-btn-sm"
							onclick={() => onExploreChange(safeExploreIdx - 1, exploreSide)}
						>
							<ChevronLeft size={14} /> Prev
						</button>
						<span class="cnd-num cnd-dock-meta">
							#{safeExploreIdx + 1} · Rot {chosenExplore.rotation * 60}° · {chosenExplore.contactCount} contacts
						</span>
						<button
							type="button"
							class="cnd-btn cnd-btn-sm"
							onclick={() => onExploreChange(safeExploreIdx + 1, exploreSide)}
						>
							Next <ChevronRight size={14} />
						</button>
					</div>

					<button
						type="button"
						class="cnd-btn cnd-btn-sm cnd-btn-primary"
						onclick={() =>
							onSubmit({
								type: "placeExploredTile",
								anchor: chosenExplore.anchor,
								rotation: chosenExplore.rotation,
								side: chosenExplore.side,
							})}
					>
						Place Tile Here
					</button>
				{:else}
					<button
						type="button"
						class="cnd-btn cnd-btn-sm cnd-btn-primary"
						onclick={() => onSubmit({ type: "skipExplore" })}
					>
						No Valid Fit — Skip Exploration
					</button>
				{/if}
			</div>
		{/if}
	</div>

<!-- 4. DISTRICT ACTIVATION PANEL (Non-blocking docked panel so map hexes stay visible!) -->
{:else if pending?.kind === "districtActivation" && districtContext}
	{@const ctx = districtContext}
	<div class="cnd-dock-prompt" data-prompt-modal="districtActivation">
		<div class="cnd-dock-head">
			<DistrictIcon district={ctx.item.districtType} size={15} />
			<strong class="cnd-serif">Activate {ctx.def.name} ({ctx.item.districtKey})</strong>
			<span class="cnd-dock-sub">{ctx.player.name} — {ctx.def.description}</span>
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
					<label class="cnd-inline-lbl">
						Place Trade Token(s) on:
						<select bind:value={commercialFocus}>
							{#each ALL_FOCUS_TYPES as ft (ft)}
								<option value={ft}>{FOCUS_META[ft].label}</option>
							{/each}
						</select>
					</label>
					<button
						type="button"
						class="cnd-btn cnd-btn-sm cnd-btn-primary"
						onclick={() => onSubmit({ type: "resolveDistrict", targetFocus: commercialFocus })}
					>
						Collect Trade Tokens
					</button>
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
								onSubmit({ type: "resolveDistrict", moveArmyId: mv.armyId, moveArmyTo: mv.to })}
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
							No Legal Adjacent Hex — Skip
						</button>
					{:else}
						{#each ctx.theaterPlaceHexes as sp (sp.key)}
							<button
								type="button"
								class="cnd-btn cnd-btn-sm cnd-btn-primary"
								onclick={() => onSubmit({ type: "resolveDistrict", targetHex: sp.coord })}
							>
								Place Control ({sp.coord.q},{sp.coord.r})
							</button>
						{/each}
						{#each ctx.theaterReinforceHexes as sp (sp.key)}
							<button
								type="button"
								class="cnd-btn cnd-btn-sm"
								onclick={() => onSubmit({ type: "resolveDistrict", reinforceHex: sp.coord })}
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
				<Crown size={18} class="cnd-ico-gold" />
				<h2 class="cnd-serif">Government Adoption</h2>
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

<!-- 6. CAPITALISM BONUS SLOT-1 MODAL -->
{:else if pending?.kind === "bonusSlotOne"}
	{@const p = gameState.players[pending.player]!}
	<div class="cnd-modal-backdrop" data-prompt-modal="bonusSlotOne">
		<div class="cnd-modal">
			<div class="cnd-modal-head">
				<Sparkles size={18} class="cnd-ico-gold" />
				<h2 class="cnd-serif">Capitalism — Bonus Slot-1 Action</h2>
			</div>
			<p class="cnd-modal-sub">
				{#if isMyPrompt}
					Trigger a bonus Slot-1 Focus effect without resetting the card, or gain +2 Trade Tokens.
				{:else}
					Waiting on {p.name} to resolve Capitalism bonus...
				{/if}
			</p>

			<div class="cnd-bonus-opts">
				{#each [0, 1] as idx (idx)}
					{@const s = p.focusRow[idx]}
					{#if s && s.focusType !== "economy"}
						<button
							type="button"
							class="cnd-btn cnd-btn-primary"
							disabled={!isMyPrompt}
							onclick={() => onSubmit({ type: "resolveBonusSlotOne", choice: s.focusType })}
						>
							Resolve Slot-1 {FOCUS_META[s.focusType].label} ({getFocusCard(s.cardId).name})
						</button>
					{/if}
				{/each}
			</div>

			<div class="cnd-bonus-tokens">
				<span>Or gain +2 Trade Tokens on:</span>
				<select bind:value={bonusTokA}>
					{#each ALL_FOCUS_TYPES as ft (ft)}
						<option value={ft}>{FOCUS_META[ft].label}</option>
					{/each}
				</select>
				<span>+</span>
				<select bind:value={bonusTokB}>
					{#each ALL_FOCUS_TYPES as ft (ft)}
						<option value={ft}>{FOCUS_META[ft].label}</option>
					{/each}
				</select>
				<button
					type="button"
					class="cnd-btn"
					disabled={!isMyPrompt}
					onclick={() =>
						onSubmit({ type: "resolveBonusSlotOne", choice: "tokens", tokenTargets: [bonusTokA, bonusTokB] })}
				>
					Take +2 Tokens
				</button>
			</div>
		</div>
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
{:else if gameState.ended && !dismissedGameOver}
	<div class="cnd-modal-backdrop" data-prompt-modal="gameOver">
		<div class="cnd-modal">
			<div class="cnd-modal-head">
				<Trophy size={18} class="cnd-ico-gold" />
				<h2 class="cnd-serif">A New Dawn — Victory!</h2>
				<button
					type="button"
					class="cnd-btn cnd-btn-sm cnd-btn-icon cnd-ml-auto"
					aria-label="Close"
					onclick={() => (dismissedGameOver = true)}
				>
					<X size={14} />
				</button>
			</div>
			<p class="cnd-modal-sub">
				Winner:
				<strong>{gameState.winners.map((s) => gameState.players[s]?.name).join(", ")}</strong>
				after Round {gameState.round}.
			</p>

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

			<div class="cnd-modal-foot">
				<button type="button" class="cnd-btn cnd-btn-primary" onclick={() => (dismissedGameOver = true)}>
					Inspect Final Map
				</button>
			</div>
		</div>
	</div>
{/if}

<style>
	.cnd-modal-backdrop {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 16px;
		background: var(--cnd-bg-backdrop);
		backdrop-filter: blur(5px);
		z-index: 60;
	}

	.cnd-modal {
		width: min(560px, 100%);
		max-height: min(86vh, 680px);
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 16px 18px;
		border-radius: 14px;
		background: var(--cnd-bg-panel-solid);
		border: 1px solid var(--cnd-border-strong);
		box-shadow: var(--cnd-shadow-lg);
		overflow: hidden;
	}

	.cnd-draft-modal {
		width: min(760px, 100%);
	}

	.cnd-modal-head {
		display: flex;
		align-items: center;
		gap: 9px;
	}

	.cnd-modal-head h2 {
		margin: 0;
		font-size: 18px;
	}

	.cnd-ml-auto {
		margin-left: auto;
	}

	.cnd-modal-sub {
		margin: 0;
		font-size: 13px;
		color: var(--cnd-text-muted);
		line-height: 1.4;
	}

	.cnd-modal-head :global(.cnd-ico-gold) {
		color: var(--cnd-gold-bright);
	}

	.cnd-modal-head :global(.cnd-ico-danger) {
		color: var(--cnd-danger);
	}

	.cnd-target-badge {
		margin-left: auto;
		padding: 2px 8px;
		border-radius: 999px;
		background: rgba(226, 85, 85, 0.18);
		border: 1px solid rgba(226, 85, 85, 0.5);
		color: var(--cnd-danger);
		font-size: 11px;
		font-weight: 800;
		text-transform: uppercase;
	}

	.cnd-combat-grid {
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		gap: 10px;
		align-items: stretch;
	}

	.cnd-combat-side {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 12px;
		border-radius: 10px;
		background:
			radial-gradient(
				ellipse 100% 58% at 50% 0%,
				color-mix(in srgb, var(--side-col) 22%, transparent) 0%,
				transparent 74%
			),
			var(--cnd-card-surface);
		border: 1px solid color-mix(in srgb, var(--side-col) 48%, var(--cnd-border));
		box-shadow:
			inset 0 0 0 1px color-mix(in srgb, var(--side-col) 16%, var(--cnd-card-inset)),
			var(--cnd-card-shadow);
	}

	.cnd-side-head {
		display: flex;
		flex-direction: column;
		gap: 1px;
	}

	.cnd-side-role {
		font-size: 10px;
		font-weight: 800;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--cnd-text-dim);
	}

	.cnd-side-sub {
		font-size: 11.5px;
		color: var(--cnd-text-muted);
	}

	.cnd-die-box {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 7px;
		padding: 8px;
		border-radius: 9px;
		background: rgba(0, 0, 0, 0.25);
		border: 1px solid var(--cnd-border);
		color: var(--cnd-gold-bright);
	}

	.cnd-die-num {
		font-size: 26px;
		font-weight: 900;
	}

	.cnd-cv-lines {
		display: flex;
		flex-direction: column;
		gap: 3px;
		font-size: 12px;
		color: var(--cnd-text-muted);
	}

	.cnd-cv-lines > div {
		display: flex;
		justify-content: space-between;
	}

	.cnd-cv-total {
		margin-top: auto;
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 6px 9px;
		border-radius: 7px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border);
		font-size: 13px;
	}

	.cnd-cv-total.winning {
		background: rgba(69, 190, 123, 0.18);
		border-color: var(--cnd-success);
		color: var(--cnd-success);
	}

	.cnd-vs-col {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 4px;
		padding: 0 4px;
	}

	.cnd-vs {
		font-weight: 900;
		font-size: 15px;
		color: var(--cnd-gold-bright);
	}

	.cnd-tie-note {
		font-size: 10px;
		color: var(--cnd-text-dim);
		text-align: center;
		max-width: 68px;
	}

	.cnd-modal-foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		flex-wrap: wrap;
		padding-top: 8px;
		border-top: 1px solid var(--cnd-border-subtle);
	}

	.cnd-foot-info {
		font-size: 12.5px;
		color: var(--cnd-text-muted);
	}

	.cnd-foot-btns {
		display: flex;
		align-items: center;
		gap: 7px;
		flex-wrap: wrap;
		margin-left: auto;
	}

	.cnd-upgrade-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
		gap: 9px;
		overflow-y: auto;
		padding-right: 4px;
	}

	.cnd-upgrade-card {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 10px;
		border-radius: 10px;
		background:
			radial-gradient(
				ellipse 105% 58% at 50% 0%,
				color-mix(in srgb, var(--u-accent) 20%, transparent) 0%,
				transparent 74%
			),
			var(--cnd-card-surface);
		border: 1px solid color-mix(in srgb, var(--u-accent) 44%, var(--cnd-border));
		box-shadow:
			inset 0 0 0 1px color-mix(in srgb, var(--u-accent) 16%, var(--cnd-card-inset)),
			var(--cnd-card-shadow);
	}

	.cnd-uc-head {
		display: flex;
		justify-content: space-between;
		font-size: 11px;
		color: var(--cnd-text-muted);
	}

	.cnd-uc-type {
		font-weight: 800;
		text-transform: uppercase;
		color: var(--u-accent);
	}

	.cnd-upgrade-opt {
		display: flex;
		flex-direction: column;
		gap: 3px;
		padding: 8px;
		border-radius: 7px;
		border: 1px solid var(--cnd-border);
		background: var(--cnd-bg-card);
		text-align: left;
		font-size: 11.5px;
		color: var(--cnd-text-muted);
		transition: border-color 140ms ease;
	}

	.cnd-upgrade-opt strong {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--cnd-text);
		font-size: 12.5px;
	}

	.cnd-upgrade-opt:hover:not(:disabled) {
		border-color: var(--cnd-gold-bright);
	}

	.cnd-upgrade-opt.unique {
		border-color: var(--cnd-gold);
		background: linear-gradient(165deg, rgba(224, 184, 92, 0.16) 0%, rgba(16, 26, 44, 0.85) 100%);
	}

	.cnd-upgrade-opt.unique strong {
		color: var(--cnd-gold-bright);
	}

	/* Floating Non-blocking Prompts (Explore & District Activation) — zero map shift */
	.cnd-dock-prompt {
		position: absolute;
		left: 50%;
		bottom: 12px;
		transform: translateX(-50%);
		width: max-content;
		min-width: min(520px, calc(100% - 24px));
		max-width: calc(100% - 24px);
		display: flex;
		flex-direction: column;
		gap: 7px;
		padding: 9px 12px;
		border-radius: 12px;
		background:
			radial-gradient(ellipse 65% 85% at 15% 0%, var(--cnd-gold-soft) 0%, transparent 72%),
			var(--cnd-bg-elevated);
		border: 1px solid var(--cnd-gold);
		box-shadow:
			inset 0 0 0 1px color-mix(in srgb, var(--cnd-gold-bright) 22%, var(--cnd-card-inset)),
			var(--cnd-shadow-lg);
		backdrop-filter: blur(12px);
		z-index: 35;
	}

	.cnd-dock-head {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
		font-size: 13px;
	}

	.cnd-dock-head :global(.cnd-ico-gold) {
		color: var(--cnd-gold-bright);
	}

	.cnd-dock-sub {
		font-size: 12px;
		color: var(--cnd-text-muted);
	}

	.cnd-dock-controls {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}

	.cnd-seg-inline {
		display: inline-flex;
		align-items: center;
		gap: 5px;
	}

	.cnd-dock-meta {
		font-size: 11.5px;
		color: var(--cnd-gold-bright);
		font-weight: 700;
	}

	.cnd-inline-lbl {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 12px;
		color: var(--cnd-text-muted);
	}

	.cnd-inline-lbl select,
	.cnd-bonus-tokens select {
		background: var(--cnd-bg-panel-solid);
		border: 1px solid var(--cnd-border);
		border-radius: 6px;
		padding: 4px 8px;
		font-size: 12px;
		color: var(--cnd-text);
	}

	.cnd-gov-choices {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 10px;
	}

	.cnd-gov-card {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 12px;
		border-radius: 10px;
		border: 1px solid color-mix(in srgb, var(--g-accent) 46%, var(--cnd-border));
		background:
			radial-gradient(
				ellipse 100% 60% at 50% 0%,
				color-mix(in srgb, var(--g-accent) 22%, transparent) 0%,
				transparent 74%
			),
			var(--cnd-card-surface);
		box-shadow:
			inset 0 0 0 1px color-mix(in srgb, var(--g-accent) 16%, var(--cnd-card-inset)),
			var(--cnd-card-shadow);
		text-align: left;
		font-size: 12px;
		color: var(--cnd-text-muted);
	}

	.cnd-gov-card strong {
		font-size: 15px;
		color: var(--cnd-text);
	}

	.cnd-gov-card:hover:not(:disabled) {
		border-color: var(--cnd-gold-bright);
	}

	.cnd-gov-slot {
		font-size: 10.5px;
		font-weight: 800;
		text-transform: uppercase;
		color: var(--g-accent);
	}

	.cnd-bonus-opts {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}

	.cnd-bonus-tokens {
		display: flex;
		align-items: center;
		gap: 7px;
		flex-wrap: wrap;
		font-size: 12.5px;
		color: var(--cnd-text-muted);
		padding-top: 8px;
		border-top: 1px solid var(--cnd-border-subtle);
	}

	.cnd-leader-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
		gap: 8px;
		overflow-y: auto;
		padding-right: 4px;
	}

	.cnd-leader-card {
		display: flex;
		flex-direction: column;
		gap: 5px;
		padding: 10px;
		border-radius: 10px;
		border: 1px solid color-mix(in srgb, var(--l-col) 46%, var(--cnd-border));
		background:
			radial-gradient(
				ellipse 90% 58% at 14% 0%,
				color-mix(in srgb, var(--l-col) 20%, transparent) 0%,
				transparent 72%
			),
			var(--cnd-card-surface);
		box-shadow:
			inset 0 0 0 1px color-mix(in srgb, var(--l-col) 15%, var(--cnd-card-inset)),
			var(--cnd-card-shadow);
		text-align: left;
		font-size: 11.5px;
		color: var(--cnd-text-muted);
	}

	.cnd-leader-card:hover:not(:disabled) {
		border-color: var(--cnd-gold-bright);
	}

	.cnd-lc-head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 6px;
	}

	.cnd-lc-name {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}

	.cnd-lc-dot {
		width: 9px;
		height: 9px;
		border-radius: 50%;
		flex-shrink: 0;
		box-shadow: 0 0 6px var(--l-col);
	}

	.cnd-lc-head strong {
		color: var(--cnd-text);
		font-size: 13px;
	}

	.cnd-lc-ab {
		line-height: 1.32;
	}

	.cnd-lc-uniq {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--cnd-gold-bright);
		font-weight: 600;
		font-size: 11px;
		margin-top: auto;
	}

	.cnd-standings {
		width: 100%;
		border-collapse: collapse;
		font-size: 12.5px;
	}

	.cnd-standings th,
	.cnd-standings td {
		padding: 7px 8px;
		text-align: left;
		border-bottom: 1px solid var(--cnd-border-subtle);
	}

	.cnd-standings th {
		font-size: 11px;
		text-transform: uppercase;
		color: var(--cnd-text-dim);
	}

	.cnd-standings tr.winner td {
		background: var(--cnd-gold-soft);
		color: var(--cnd-gold-bright);
	}

	.cnd-dot-sm {
		display: inline-block;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		margin-right: 6px;
	}

	@media (min-width: 820px) {
		:global(.cnd-main.has-drawer) .cnd-dock-prompt {
			left: calc((100% - 392px) / 2);
			min-width: 0;
			max-width: calc(100% - 416px);
		}
	}

	@media (max-width: 600px) {
		.cnd-combat-grid,
		.cnd-gov-choices {
			grid-template-columns: 1fr;
		}
		.cnd-vs-col {
			flex-direction: row;
		}
	}
</style>
