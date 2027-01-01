<script lang="ts">
	import {
		ALL_FOCUS_TYPES,
		ALL_PLAYER_DIPLOMACY_TYPES,
		ALL_RESOURCES,
		ALL_WONDER_CATEGORIES,
		CITY_STATE_BY_ID,
		computeWonderProduction,
		DISTRICTS,
		getFocusCard,
		getFocusSlot,
		getLegalDeployCities,
		getPlayerCities,
		getPlayerControlledResources,
		getPlayerNaturalWonderResources,
		getPlayerUnits,
		hexKey,
		PLAYER_DIPLOMACY_CARDS,
		TECH_BREAKPOINTS,
		WONDER_BY_ID,
		type GameState,
		type Move,
		type PlayerState,
	} from "civ-new-dawn-engine";
	import {
		Atom,
		Check,
		Coins,
		FlaskConical,
		Hammer,
		Minus,
		Move as MoveIcon,
		Palette,
		Plus,
		RefreshCw,
		RotateCcw,
		ShieldPlus,
		Sparkles,
		Sprout,
		Swords,
		X,
	} from "lucide-svelte";
	import type { ActionDraft } from "../lib/action-draft.svelte.js";
	import {
		DISTRICT_META,
		FOCUS_META,
		RESOURCE_META,
		TIER_ROMAN,
		WONDER_CATEGORY_META,
	} from "../lib/ui-helpers.js";
	import DistrictIcon from "./DistrictIcon.svelte";
	import GameIcon from "./GameIcon.svelte";
	import ResourceIcon from "./ResourceIcon.svelte";
	import WonderArt from "./WonderArt.svelte";

	interface Props {
		state: GameState;
		player: PlayerState;
		draft: ActionDraft;
		onSubmit: (move: Move) => void;
		onClose: () => void;
	}

	let { state: gameState, player, draft, onSubmit, onClose }: Props = $props();

	const focus = $derived(draft.selectedFocus);
	const slot = $derived(focus ? getFocusSlot(player, focus) : null);
	const card = $derived(slot ? getFocusCard(slot.cardId) : null);
	const effSlot = $derived(focus ? draft.getEffectiveSlot(gameState, player.seat) : 1);
	const canSubmit = $derived(draft.canConfirm(gameState, player.seat));
	const industryCityOnly = $derived(
		focus === "industry" && draft.industryMode === "city" && draft.wonderCategory === null
	);
	const tokenEffectLabel = $derived.by(() => {
		if (focus === "industry") {
			return "+1 Prod";
		}
		if (focus === "growth") {
			return "+1 Reinf";
		}
		return "+1 Slot";
	});
	const tokenEffectTitle = $derived.by(() => {
		if (focus === "industry") {
			return "Spend Industry Trade Tokens for +1 World Wonder Production each (does not boost City terrain difficulty).";
		}
		if (focus === "growth") {
			return "Spend Growth Trade Tokens for +1 extra Control Token reinforcement each (does not boost terrain difficulty).";
		}
		return "Spend Trade Tokens on this Focus Card to boost its effective Slot by +1 each.";
	});

	const ownedResources = $derived(getPlayerControlledResources(gameState, player.seat));
	const naturalResources = $derived(getPlayerNaturalWonderResources(gameState, player.seat));
	const resourceProduction = $derived(player.leader === "wilhelmina" ? 3 : 2);
	const playerCities = $derived(getPlayerCities(gameState, player.seat));
	const freeWonderCities = $derived(playerCities.filter((c) => (c.city?.wonders.length ?? 0) === 0));
	const selectedWonderCity = $derived(
		draft.wonderCityAt
			? (freeWonderCities.find((c) => c.key === hexKey(draft.wonderCityAt!)) ?? null)
			: null
	);
	const deployCities = $derived(getLegalDeployCities(gameState, player.seat));
	const existingCaravans = $derived(getPlayerUnits(gameState, player.seat, "caravan"));
	const existingArmies = $derived(getPlayerUnits(gameState, player.seat, "army"));
	const hasQueuedRivalTrade = $derived(
		focus === "economy" &&
			draft.caravanActions.some((act) => {
				const end = act.path[act.path.length - 1];
				const sp = end ? gameState.map[hexKey(end)] : undefined;
				return sp?.city !== undefined && sp.city.owner !== player.seat;
			})
	);
	const queuedCityStateTrades = $derived.by(() => {
		if (focus !== "economy") {
			return [];
		}
		const seen = new Set<string>();
		const out: (typeof CITY_STATE_BY_ID)[keyof typeof CITY_STATE_BY_ID][] = [];
		for (const act of draft.caravanActions) {
			const end = act.path[act.path.length - 1];
			const sp = end ? gameState.map[hexKey(end)] : undefined;
			if (sp?.cityState && sp.cityState.conqueredBy === null && !seen.has(sp.cityState.id)) {
				seen.add(sp.cityState.id);
				out.push(CITY_STATE_BY_ID[sp.cityState.id]);
			}
		}
		return out;
	});
	const hoveredCityStateTrade = $derived.by(() => {
		if (focus !== "economy" || !draft.hoveredHexKey) {
			return null;
		}
		const sp = gameState.map[draft.hoveredHexKey];
		if (!sp?.cityState || sp.cityState.conqueredBy !== null) {
			return null;
		}
		if (queuedCityStateTrades.some((cs) => cs.id === sp.cityState!.id)) {
			return null;
		}
		return CITY_STATE_BY_ID[sp.cityState.id];
	});

	const scienceDialPreview = $derived.by(() => {
		if (focus !== "science" || !card) {
			return { steps: 0, nextDial: player.techDial, triggers: [] as number[] };
		}
		let steps = effSlot;
		if (card.tier >= 3) {
			steps += 1;
		}
		if (card.id === "unique_qin_shi_huang" || card.id === "unique_jadwiga") {
			steps += 1;
		}
		for (const dip of player.diplomacy) {
			if (dip.kind === "cityState") {
				const cs = CITY_STATE_BY_ID[dip.type as keyof typeof CITY_STATE_BY_ID];
				if (cs?.bonusType === "science_dial") {
					steps += cs.bonusValue;
				}
			}
		}
		let dial = player.techDial;
		const triggers: number[] = [];
		for (let i = 0; i < steps; i += 1) {
			if (dial >= 24) {
				dial = 15;
			}
			dial += 1;
			for (const bp of TECH_BREAKPOINTS) {
				if (dial === bp.step) {
					triggers.push(bp.tier);
				}
			}
		}
		return { steps, nextDial: dial, triggers };
	});

	function confirm(): void {
		const mv = draft.buildMove(gameState, player.seat);
		if (mv) {
			onSubmit(mv);
			draft.reset();
		}
	}
</script>

{#if focus && slot && card}
	{@const fMeta = FOCUS_META[focus]}
	<div
		class="cnd-tray cnd-atlas-frame"
		data-action-tray={focus}
		data-tutorial="action-tray"
		style={`--tray-accent: ${fMeta.colorVar};`}
	>
		<!-- Floating Tray Header: Card identity + Trade Token Spend + Confirm/Cancel -->
		<div class="cnd-tray-top">
			<div class="cnd-tray-title">
				<span class="cnd-tray-badge" title={`${fMeta.label} Focus Card (Tier ${TIER_ROMAN[card.tier]})`}>
					{#if focus === "culture"}
						<Palette size={12} />
					{:else if focus === "economy"}
						<Coins size={12} />
					{:else if focus === "growth"}
						<Sprout size={12} />
					{:else if focus === "industry"}
						<Hammer size={12} />
					{:else if focus === "military"}
						<Swords size={12} />
					{:else}
						<FlaskConical size={12} />
					{/if}
					<span>{fMeta.label} {TIER_ROMAN[card.tier]}</span>
				</span>
				<strong class="cnd-serif">{card.name}</strong>
				<span
					class="cnd-tray-slot cnd-num"
					title={`Effective Slot ${effSlot}: targets terrain with Difficulty ≤ ${effSlot}, sets movement range, Tech steps, and base Wonder Production.`}
				>
					<GameIcon kind="difficulty" size={12} color="currentColor" />
					Slot {effSlot}
				</span>
			</div>

			<!-- Trade Token Spend Control -->
			{#if slot.tradeTokens > 0}
				{#if industryCityOnly}
					<div
						class="cnd-token-ctrl cnd-token-readonly"
						title="Industry Trade Tokens add +1 Production for World Wonders only. They do not raise terrain difficulty for founding Cities."
					>
						<GameIcon kind="trade" size={14} />
						<span class="cnd-num cnd-tok-val">{slot.tradeTokens}</span>
						<span class="cnd-tok-hint">Wonders only</span>
					</div>
				{:else}
					<div class="cnd-token-ctrl" title={tokenEffectTitle}>
						<GameIcon kind="trade" size={14} />
						<button
							type="button"
							class="cnd-btn cnd-btn-sm cnd-btn-icon"
							disabled={draft.spendTokens <= 0}
							aria-label="Spend fewer trade tokens"
							onclick={() => draft.setSpendTokens(gameState, player.seat, draft.spendTokens - 1)}
						>
							<Minus size={11} />
						</button>
						<span class="cnd-num cnd-tok-val">{draft.spendTokens}/{slot.tradeTokens}</span>
						<button
							type="button"
							class="cnd-btn cnd-btn-sm cnd-btn-icon"
							disabled={draft.spendTokens >= slot.tradeTokens}
							aria-label="Spend more trade tokens"
							onclick={() => draft.setSpendTokens(gameState, player.seat, draft.spendTokens + 1)}
						>
							<Plus size={11} />
						</button>
						<span class="cnd-tok-hint cnd-hide-xs">{tokenEffectLabel}</span>
					</div>
				{/if}
			{/if}

			<div class="cnd-tray-actions">
				<button type="button" class="cnd-btn cnd-btn-sm" title="Cancel action selection" onclick={() => onClose()}>
					<X size={13} />
					<span class="cnd-hide-xs">Cancel</span>
				</button>
				<button
					type="button"
					class="cnd-btn cnd-btn-sm cnd-btn-primary"
					data-confirm-action
					disabled={!canSubmit}
					onclick={confirm}
				>
					<Check size={13} />
					<span>Confirm</span>
				</button>
			</div>
		</div>

		<!-- Contextual Controls per Focus Card -->
		<div class="cnd-tray-body cnd-scroll">
			{#if focus === "culture"}
				{@const caps = draft.getCultureCaps(gameState, player.seat)}
				<div class="cnd-tray-row">
					<div class="cnd-seg-group">
						<button
							type="button"
							class="cnd-seg"
							class:active={draft.cultureMode === "place"}
							title={`Place up to ${caps.maxPlacements} control token(s) within range ${caps.maxRange} on terrain difficulty ≤ ${effSlot}.`}
							onclick={() => (draft.cultureMode = "place")}
						>
							<GameIcon kind="control" size={14} />
							Place Control ({draft.cultureTargets.length}/{caps.maxPlacements})
						</button>
						{#if card.tier >= 2}
							<button
								type="button"
								class="cnd-seg"
								class:active={draft.cultureMode === "move"}
								title="Relocate 1 of your existing control tokens to a legal destination hex."
								onclick={() => (draft.cultureMode = "move")}
							>
								<MoveIcon size={12} />
								Move {draft.cultureMoveTo ? "✓" : ""}
							</button>
						{/if}
						{#if card.tier >= 4}
							<button
								type="button"
								class="cnd-seg"
								class:active={draft.cultureMode === "replace"}
								title="Mass Media: unreinforce a rival reinforced token or replace a rival unreinforced control token."
								onclick={() => (draft.cultureMode = "replace")}
							>
								<Sparkles size={12} />
								Mass Media {draft.cultureReplaceTarget ? "✓" : ""}
							</button>
						{/if}
					</div>
					<span class="cnd-hint cnd-hint-inline">
						{#if draft.cultureMode === "place"}
							Pick glowing hexes (range {caps.maxRange}, ≤ <GameIcon kind="difficulty" size={12} /> {effSlot}).
						{:else if draft.cultureMode === "move"}
							{draft.cultureMoveFrom ? "Pick destination hex." : "Pick a friendly token to relocate."}
						{:else}
							Pick a highlighted rival token.
						{/if}
					</span>
					{#if draft.cultureTargets.length > 0 || draft.cultureMoveFrom || draft.cultureReplaceTarget}
						<button
							type="button"
							class="cnd-btn cnd-btn-sm"
							onclick={() => {
								draft.cultureTargets = [];
								draft.cultureMoveFrom = null;
								draft.cultureMoveTo = null;
								draft.cultureReplaceTarget = null;
							}}
						>
							<RotateCcw size={12} /> Clear
						</button>
					{/if}
				</div>
			{:else if focus === "economy"}
				{@const maxCaravans = card.tier >= 2 ? 2 : 1}
				{@const usedIds = new Set(draft.caravanActions.map((a) => a.unitId).filter(Boolean))}
				{@const queuedDeploys = draft.caravanActions.filter((a) => a.deployAt).length}
				<div class="cnd-tray-row">
					<span class="cnd-label" title="Move or deploy Caravans to trade with City-States/Cities or explore map edges">
						<GameIcon kind="caravan" size={15} /> {draft.caravanActions.length}/{maxCaravans}
					</span>
					<div class="cnd-chip-group">
						{#each existingCaravans as car, i (car.id)}
							{@const used = usedIds.has(car.id)}
							{@const active = draft.activeCaravanSource?.kind === "unit" && draft.activeCaravanSource.id === car.id}
							<button
								type="button"
								class="cnd-seg"
								class:active
								disabled={used || draft.caravanActions.length >= maxCaravans}
								onclick={() => (draft.activeCaravanSource = { kind: "unit", id: car.id })}
							>
								<GameIcon kind="caravan" size={14} /> #{i + 1} ({car.pos.q},{car.pos.r}){used ? " ✓" : ""}
							</button>
						{/each}
						{#if existingCaravans.length + queuedDeploys < player.maxCaravans}
							{#each deployCities as city, i (city.key)}
								{@const active =
									draft.activeCaravanSource?.kind === "deploy" &&
									hexKey(draft.activeCaravanSource.coord) === city.key}
								<button
									type="button"
									class="cnd-seg"
									class:active
									disabled={draft.caravanActions.length >= maxCaravans}
									title="Deploy a fresh Caravan from this City and move it onto a highlighted hex."
									onclick={() => (draft.activeCaravanSource = { kind: "deploy", coord: city.coord })}
								>
									<GameIcon kind="city" size={14} />
									Deploy @ {city.city?.isCapital ? "Capital" : `City ${i + 1}`}
								</button>
							{/each}
						{/if}
					</div>
					{#if card.tier >= 3 && player.resources.length > 0}
						<label class="cnd-inline-select" title="Economy III+: optionally swap 1 owned Resource with the supply">
							<span>Swap:</span>
							<select bind:value={draft.swapGive}>
								<option value="">None</option>
								{#each player.resources as r, idx (`${r}-${idx}`)}
									<option value={r}>{RESOURCE_META[r].label}</option>
								{/each}
							</select>
							<span>→</span>
							<select bind:value={draft.swapTake}>
								<option value="">None</option>
								{#each ALL_RESOURCES as r (r)}
									{#if gameState.resourceSupply[r] > 0}
										<option value={r}>{RESOURCE_META[r].label}</option>
									{/if}
								{/each}
							</select>
						</label>
					{/if}
					{#if draft.caravanActions.length > 0}
						<button
							type="button"
							class="cnd-btn cnd-btn-sm"
							onclick={() => {
								draft.caravanActions = [];
							}}
						>
							<RotateCcw size={12} /> Clear
						</button>
					{:else}
						<span class="cnd-hint">Pick a glowing hex to move, trade, or explore.</span>
					{/if}
				</div>
				{#if queuedCityStateTrades.length > 0 || hoveredCityStateTrade}
					{@const csTokens =
						2 + (card.tier >= 2 ? 1 : 0) + (player.leader === "cleopatra" ? 1 : 0) + (player.leader === "tamar" ? 1 : 0)}
					<div class="cnd-tray-row cnd-rival-dip-row" data-cs-trade-preview>
						{#each queuedCityStateTrades as cs (cs.id)}
							<span class="cnd-cs-trade-chip">
								<strong>{cs.name}</strong>
								<span class="cnd-cs-trade-focus" style={`--cs-col:${FOCUS_META[cs.focusType].colorVar};`}>
									+{csTokens} <GameIcon kind="trade" size={11} /> → {FOCUS_META[cs.focusType].label}
								</span>
								<span class="cnd-rival-dip-desc">{cs.diplomacyBonus}</span>
							</span>
						{/each}
						{#if hoveredCityStateTrade}
							{@const cs = hoveredCityStateTrade}
							<span class="cnd-cs-trade-chip is-hover-preview">
								<span class="cnd-cs-preview-tag">Preview</span>
								<strong>{cs.name}</strong>
								<span class="cnd-cs-trade-focus" style={`--cs-col:${FOCUS_META[cs.focusType].colorVar};`}>
									+{csTokens} <GameIcon kind="trade" size={11} /> → {FOCUS_META[cs.focusType].label}
								</span>
								<span class="cnd-rival-dip-desc">{cs.diplomacyBonus}</span>
							</span>
						{/if}
					</div>
				{/if}
				{#if hasQueuedRivalTrade}
					{@const dipDef = PLAYER_DIPLOMACY_CARDS[draft.tradeDiplomacyType]}
					{@const rivalTokens = 2 + (card.tier >= 2 ? 1 : 0) + (player.leader === "cleopatra" ? 1 : 0)}
					<div class="cnd-tray-row cnd-rival-dip-row">
						<label class="cnd-inline-select" title="Choose the Diplomacy Card gained from trading with this rival City.">
							<span>Rival Diplomacy:</span>
							<select bind:value={draft.tradeDiplomacyType}>
								{#each ALL_PLAYER_DIPLOMACY_TYPES as dType (dType)}
									<option value={dType}>
										{PLAYER_DIPLOMACY_CARDS[dType].name} · {PLAYER_DIPLOMACY_CARDS[dType].description}
									</option>
								{/each}
							</select>
						</label>
						<span class="cnd-hint cnd-rival-dip-desc">{dipDef.description}</span>
						<div class="cnd-inline-select" title="Choose which Focus Card(s) receive your earned Trade Tokens (max 3 per card).">
							<span>Place {rivalTokens} <GameIcon kind="trade" size={12} />:</span>
							{#each Array.from({ length: rivalTokens }, (_, idx) => idx) as idx (idx)}
								<select
									aria-label={`Trade token ${idx + 1} target card`}
									value={draft.tradeTokenTargets[idx] ?? "military"}
									onchange={(e) => {
										const next = [...draft.tradeTokenTargets];
										next[idx] = (e.currentTarget as HTMLSelectElement).value as typeof next[number];
										draft.tradeTokenTargets = next;
									}}
								>
									{#each ALL_FOCUS_TYPES as fType (fType)}
										<option value={fType}>{FOCUS_META[fType].label}</option>
									{/each}
								</select>
							{/each}
						</div>
					</div>
				{/if}
			{:else if focus === "growth"}
				{@const caps = draft.getGrowthCaps(gameState, player.seat)}
				{@const usedTypes = new Set(draft.growthDistricts.map((d) => d.type))}
				<div class="cnd-tray-row">
					<div class="cnd-seg-group">
						<button
							type="button"
							class="cnd-seg"
							class:active={draft.growthMode === "district"}
							disabled={player.availableDistricts.length === 0}
							title="Build a District adjacent to one of your Cities. Districts activate during District Event Dial sections."
							onclick={() => (draft.growthMode = "district")}
						>
							<GameIcon kind="district" size={14} />
							District ({draft.growthDistricts.length}/{caps.maxDistricts})
						</button>
						<button
							type="button"
							class="cnd-seg"
							class:active={draft.growthMode === "reinforce"}
							title={`Flip unreinforced Control Tokens to Reinforced (+1 Defense, immune to Barbarian raids). Diff ≤ ${caps.maxReinfDiff}.`}
							onclick={() => (draft.growthMode = "reinforce")}
						>
							<ShieldPlus size={12} />
							Reinforce ({draft.growthReinforce.length}/{caps.maxReinforces})
						</button>
					</div>

					{#if draft.growthMode === "district"}
						<div class="cnd-chip-group">
							{#each player.availableDistricts as distType (distType)}
								{@const dMeta = DISTRICT_META[distType]}
								{@const isUsed = usedTypes.has(distType)}
								<button
									type="button"
									class="cnd-seg"
									class:active={draft.selectedDistrictType === distType}
									disabled={isUsed}
									title={`${dMeta.label}: ${DISTRICTS[distType].description} (Triggers on District Event Dial sections.)`}
									onclick={() => (draft.selectedDistrictType = distType)}
								>
									<DistrictIcon district={distType} size={13} />
									<span>{dMeta.label}{isUsed ? " ✓" : ""}</span>
								</button>
							{/each}
						</div>
					{:else}
						<span class="cnd-hint cnd-hint-inline">
							Pick friendly <GameIcon kind="control" size={12} /> tokens (≤ <GameIcon kind="difficulty" size={12} /> {caps.maxReinfDiff}). Spend <GameIcon kind="trade" size={12} /> Trade Tokens for extra reinforces.
						</span>
					{/if}

					{#if draft.growthDistricts.length > 0 || draft.growthReinforce.length > 0}
						<button
							type="button"
							class="cnd-btn cnd-btn-sm"
							onclick={() => {
								draft.growthDistricts = [];
								draft.growthReinforce = [];
							}}
						>
							<RotateCcw size={12} /> Clear
						</button>
					{/if}
				</div>
			{:else if focus === "industry"}
				<div class="cnd-tray-row">
					<div class="cnd-seg-group">
						<button
							type="button"
							class="cnd-seg"
							class:active={draft.industryMode === "city"}
							title={`Found a new City on a highlighted hex (Difficulty ≤ ${effSlot}, dist ≥ 2 from Cities, City-States & Forts; paths around Water, high terrain & Barbarians).`}
							onclick={() => (draft.industryMode = "city")}
						>
							<GameIcon kind="city" size={14} />
							Build City {draft.cityTarget ? "✓" : ""}
						</button>
						<button
							type="button"
							class="cnd-seg"
							class:active={draft.industryMode === "wonder"}
							title="Construct a face-up World Wonder: Industry slot Production, spent matching Resources (+2 each; +3 for Wilhelmina), reusable matching Natural Wonder resources, and spent Trade Tokens (+1 each)."
							onclick={() => (draft.industryMode = "wonder")}
						>
							<GameIcon kind="wonder" size={14} />
							Build Wonder {draft.wonderCategory ? "✓" : ""}
						</button>
					</div>

					{#if draft.industryMode === "city"}
						<span class="cnd-hint cnd-hint-inline">
							{#if draft.cityTarget}
								City site at ({draft.cityTarget.q}, {draft.cityTarget.r}).
							{:else}
								Pick a glowing hex (≤ <GameIcon kind="difficulty" size={12} /> {effSlot}, dist ≥ 2 from <GameIcon kind="city" size={12} /> Cities, City-States &amp; <GameIcon kind="fort" size={12} /> Forts; paths around Water, high terrain &amp; Barbarians).
							{/if}
						</span>
					{:else}
						<div class="cnd-wonder-strip">
							{#each ALL_WONDER_CATEGORIES as cat (cat)}
								{@const mSlot = gameState.wonderMarket[cat]}
								{@const wDef = mSlot.wonderId ? WONDER_BY_ID[mSlot.wonderId] : null}
								{@const cMeta = WONDER_CATEGORY_META[cat]}
								{#if wDef}
									{@const prod = computeWonderProduction(
										gameState,
										player.seat,
										cat,
										effSlot,
										slot.cardId,
										draft.wonderCategory === cat
											? draft.wonderResources
											: ownedResources.filter((r) => wDef.resources.includes(r)),
										draft.wonderCategory === cat ? draft.spendTokens : slot.tradeTokens
									)}
									<button
										type="button"
										class="cnd-wonder-mini"
										class:active={draft.wonderCategory === cat}
										class:affordable={prod.affordable}
										style={`--w-col:${cMeta.colorVar};`}
										data-wonder-choice={cat}
										title={`${wDef.name} (${cMeta.label} · ${wDef.era}): ${wDef.description} [${draft.wonderCategory === cat ? "Selected payment" : "All available"} Production ${prod.production} / Cost ${prod.cost}; printed cost ${prod.printedCost} − discount ${prod.discount}]`}
										onclick={() => draft.selectWonderCategory(gameState, player.seat, cat)}
									>
										<WonderArt wonderId={wDef.id} category={cat} size="sm" />
										<span class="cnd-w-mini-text">
											<span class="cnd-w-name">{wDef.name}</span>
											<span class="cnd-w-cost cnd-num">
												<Hammer size={10} />
												{draft.wonderCategory === cat ? "Payment" : "Available"} {prod.production}/{prod.cost}
												{#if prod.discount > 0}<em class="cnd-w-disc" title={`Printed ${prod.printedCost} − discount ${prod.discount} = cost ${prod.cost}`}>-{prod.discount}</em>{/if}
											</span>
										</span>
									</button>
								{/if}
							{/each}
						</div>

						{#if draft.wonderCategory}
							{@const wId = gameState.wonderMarket[draft.wonderCategory].wonderId}
							{@const wDef = wId ? WONDER_BY_ID[wId] : null}
							{#if wDef}
								{@const payment = computeWonderProduction(gameState, player.seat, draft.wonderCategory, effSlot, slot.cardId, draft.wonderResources, draft.spendTokens)}
								{@const matchingNatural = naturalResources.filter((r) => wDef.resources.includes(r))}
								{@const otherProduction = payment.production - effSlot - draft.wonderResources.length * resourceProduction - draft.spendTokens - matchingNatural.length * resourceProduction}
								<div class="cnd-wonder-selection">
									<p class="cnd-wonder-effect" data-wonder-effect aria-label={`${wDef.name} effect`}>{wDef.description}</p>
									<div class="cnd-wonder-payment" role="group" aria-label="Wonder payment" data-wonder-payment data-production={payment.production} data-cost={payment.cost} data-resource-count={draft.wonderResources.length} data-trade-spend={draft.spendTokens}>
										<span class="cnd-payment-total cnd-num" role="img" aria-label={`${payment.production} Production / ${payment.cost} Cost`} data-payment-total title={`Production ${payment.production}: slot ${effSlot} + ${draft.wonderResources.length * resourceProduction} spent Resources + ${draft.spendTokens} Trade + ${matchingNatural.length * resourceProduction} reusable Natural resources${otherProduction !== 0 ? ` + ${otherProduction} other bonuses` : ""}. Printed cost ${payment.printedCost} − discount ${payment.discount} = cost ${payment.cost}.`}>
											<Hammer size={13} /> {payment.production}/{payment.cost}
										</span>
										<span class="cnd-payment-label">Spend</span>
										{#each wDef.resources as res (res)}
											{@const owned = ownedResources.filter((r) => r === res).length}
											{@const picked = draft.wonderResources.filter((r) => r === res).length}
											<button
												type="button"
												class="cnd-seg cnd-payment-resource"
												class:active={picked > 0}
												disabled={owned === 0}
												data-wonder-resource={res}
												aria-pressed={picked > 0}
												aria-label={`${RESOURCE_META[res].label}: spend ${picked} of ${owned} owned`}
												title={`${RESOURCE_META[res].label}: ${picked} to spend / ${owned} owned. +${resourceProduction} Production per token spent; returned to supply. Click to add one; after all are selected, click to clear.`}
												onclick={() => draft.toggleWonderResource(gameState, player.seat, res)}
											>
												<ResourceIcon resource={res} size={13} />
												<span class="cnd-num">{picked}<span class="cnd-payment-label">/{owned}</span></span>
											</button>
										{/each}
										<span class="cnd-payment-item cnd-num" role="img" aria-label={`Spend ${draft.spendTokens} Industry Trade Tokens`} title={`${draft.spendTokens} Industry Trade Tokens spent for +${draft.spendTokens} Production. Adjust with the +/− controls above.`}>
											<GameIcon kind="trade" size={14} /> {draft.spendTokens}
										</span>
										{#if matchingNatural.length > 0}
											<span class="cnd-payment-item cnd-payment-natural" role="img" aria-label={`Reusable Natural resources: ${matchingNatural.map((r) => RESOURCE_META[r].label).join(", ")}. Not consumed.`} title={`Reusable Natural Wonders: ${matchingNatural.length * resourceProduction} Production; not consumed.`}>
												<RefreshCw size={12} />
												{#each ALL_RESOURCES.filter((r) => matchingNatural.includes(r)) as res (res)}
													<ResourceIcon resource={res} size={12} /><span class="cnd-num">{matchingNatural.filter((r) => r === res).length}</span>
												{/each}
											</span>
										{/if}
										{#if freeWonderCities.length > 1}
											<button
												type="button"
												class="cnd-seg cnd-payment-city"
												title="City housing this World Wonder. Click to switch City or click any highlighted City on the map."
												onclick={() => draft.cycleWonderCity(gameState, player.seat)}
											>
												<GameIcon kind="city" size={13} />
												<span>
													{selectedWonderCity?.city?.isCapital
														? "Capital"
														: draft.wonderCityAt
															? `City (${draft.wonderCityAt.q},${draft.wonderCityAt.r})`
															: "Pick city"}
												</span>
											</button>
										{:else if playerCities.length > 1 && selectedWonderCity}
											<span class="cnd-payment-item" title="Only free friendly City available to house this World Wonder.">
												<GameIcon kind="city" size={13} />
												{selectedWonderCity.city?.isCapital
													? "Capital"
													: `City (${selectedWonderCity.coord.q},${selectedWonderCity.coord.r})`}
											</span>
										{/if}
									</div>
								</div>
							{/if}
						{/if}
					{/if}
				</div>
			{:else if focus === "military"}
				{@const maxArmies = card.tier >= 2 ? 2 : 1}
				{@const usedIds = new Set(draft.armyActions.map((a) => a.unitId).filter(Boolean))}
				{@const queuedDeploys = draft.armyActions.filter((a) => a.deployAt).length}
				<div class="cnd-tray-row">
					<span class="cnd-label" title="Move or deploy Armies to march, explore map edges, or attack hostile hexes">
						<GameIcon kind="army" size={15} /> {draft.armyActions.length}/{maxArmies}
					</span>
					<div class="cnd-chip-group">
						{#each existingArmies as army, i (army.id)}
							{@const used = usedIds.has(army.id)}
							{@const active = draft.activeArmySource?.kind === "unit" && draft.activeArmySource.id === army.id}
							<button
								type="button"
								class="cnd-seg"
								class:active
								disabled={used || draft.armyActions.length >= maxArmies}
								onclick={() => (draft.activeArmySource = { kind: "unit", id: army.id })}
							>
								<GameIcon kind="army" size={14} /> #{i + 1} ({army.pos.q},{army.pos.r}){used ? " ✓" : ""}
							</button>
						{/each}
						{#if existingArmies.length + queuedDeploys < player.maxArmies}
							{#each deployCities as city, i (city.key)}
								{@const active =
									draft.activeArmySource?.kind === "deploy" && hexKey(draft.activeArmySource.coord) === city.key}
								<button
									type="button"
									class="cnd-seg"
									class:active
									disabled={draft.armyActions.length >= maxArmies}
									title="Deploy a fresh Army from this City and move or attack a highlighted hex."
									onclick={() => (draft.activeArmySource = { kind: "deploy", coord: city.coord })}
								>
									<GameIcon kind="city" size={14} />
									Deploy @ {city.city?.isCapital ? "Capital" : `City ${i + 1}`}
								</button>
							{/each}
						{/if}
					</div>
					{#if draft.armyActions.length > 0}
						<button
							type="button"
							class="cnd-btn cnd-btn-sm"
							onclick={() => {
								draft.armyActions = [];
							}}
						>
							<RotateCcw size={12} /> Clear
						</button>
					{:else}
						<span class="cnd-hint">Pick a glowing hex to march, explore, or attack.</span>
					{/if}
				</div>
			{:else if focus === "science"}
				<div class="cnd-tray-row">
					<div
						class="cnd-sci-preview"
						title="Advancing your Tech Dial unlocks Focus Card upgrades at milestones 3, 6 (Tier II), 10, 14 (Tier III), and 19, 24 (Tier IV). After 24, the dial loops back to 15."
					>
						<GameIcon kind="tech" size={16} />
						<span>
							Tech Dial <strong class="cnd-num">+{scienceDialPreview.steps}</strong>
							({player.techDial} → <strong class="cnd-num">{scienceDialPreview.nextDial}</strong>)
						</span>
						{#if scienceDialPreview.triggers.length > 0}
							<span class="cnd-upgrade-tag">
								<Sparkles size={11} />
								Tier {scienceDialPreview.triggers.map((t) => TIER_ROMAN[t as 2 | 3 | 4]).join(", ")} Upgrade
							</span>
						{/if}
					</div>

					{#if card.tier === 2}
						<label class="cnd-inline-select" title="Mathematics (Tier II): place +1 Trade Token on any Focus Card">
							<span>+1 Token:</span>
							<select bind:value={draft.scienceBonusTokenCard}>
								{#each ALL_FOCUS_TYPES as ft (ft)}
									<option value={ft}>{FOCUS_META[ft].label}</option>
								{/each}
							</select>
						</label>
					{:else if card.tier === 3}
						<label class="cnd-inline-select" title="Scientific Theory (Tier III): take 1 Resource type you do not already own from supply">
							<span>Resource:</span>
							<select bind:value={draft.scienceBonusResource}>
								<option value="">No Resource</option>
								{#each ALL_RESOURCES as r (r)}
									{#if gameState.resourceSupply[r] > 0 && !ownedResources.includes(r)}
										<option value={r}>{RESOURCE_META[r].label} ({gameState.resourceSupply[r]})</option>
									{/if}
								{/each}
							</select>
						</label>
					{:else if card.tier >= 4}
						<button
							type="button"
							class="cnd-seg"
							class:active={draft.scienceNukeMode}
							title="Nuclear Fission (Tier IV): optionally remove all units & control tokens in a target hex and its adjacent hexes."
							onclick={() => (draft.scienceNukeMode = !draft.scienceNukeMode)}
						>
							<Atom size={12} />
							Nuclear Strike {draft.scienceNukeTarget ? `(${draft.scienceNukeTarget.q},${draft.scienceNukeTarget.r})` : ""}
						</button>
					{/if}
				</div>
			{/if}
		</div>
	</div>
{/if}

<style>
	.cnd-wonder-selection {
		flex-basis: 100%;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.cnd-wonder-effect {
		margin: 0;
		font-size: 14px;
		line-height: 1.5;
		color: var(--cnd-text);
	}

	.cnd-wonder-payment {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px;
		font-size: 12px;
		color: var(--cnd-text-muted);
	}

	.cnd-payment-total, .cnd-payment-item {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		white-space: nowrap;
	}
	.cnd-payment-total { color: var(--cnd-text); font-weight: 600; margin-right: 4px; }
	.cnd-payment-label { color: var(--cnd-text-dim); font-weight: 400; }
	.cnd-payment-resource.cnd-seg { padding: 3px 7px; min-height: 30px; gap: 4px; font-size: 12px; }
	.cnd-payment-natural { border-left: 1px solid var(--cnd-border); padding-left: 8px; margin-left: 2px; color: var(--cnd-gold-bright); }

	/* Floating work surface: keeps the map stable while the action is composed. */
	.cnd-tray {
		position: absolute;
		left: 50%;
		bottom: calc(12px + var(--cnd-panel-shelf-height, 0px));
		transform: translateX(-50%);
		width: max-content;
		min-width: min(580px, calc(100% - 24px));
		max-width: calc(100% - 24px);
		max-height: calc(100% - 24px - var(--cnd-panel-shelf-height, 0px));
		display: flex;
		flex-direction: column;
		border-radius: 8px;
		border: 1px solid var(--cnd-border);
		border-top: 2px solid color-mix(in srgb, var(--tray-accent) 65%, var(--cnd-border));
		background: var(--cnd-bg-panel);
		box-shadow: var(--cnd-shadow-md);
		backdrop-filter: blur(12px);
		animation: tray-arrive 180ms ease-out;
		z-index: 32;
		overflow: hidden;
	}

	.cnd-tray-top {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 14px 18px;
		border-bottom: 1px solid var(--cnd-border-subtle);
		flex-wrap: wrap;
		flex-shrink: 0;
	}

	.cnd-tray-title {
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: 19px;
		flex-wrap: wrap;
		min-width: 0;
		line-height: 1.3;
	}

	.cnd-tray-title strong {
		font-weight: 400;
	}

	.cnd-tray-badge {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 5px 8px;
		border-radius: 5px;
		background: color-mix(in srgb, var(--tray-accent) 12%, transparent);
		border: 1px solid color-mix(in srgb, var(--tray-accent) 28%, transparent);
		color: color-mix(in srgb, var(--tray-accent) 75%, var(--cnd-text));
		font-size: 10px;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.1em;
	}

	.cnd-tray-slot {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 4px 8px;
		border-radius: 5px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border-subtle);
		color: var(--cnd-text-muted);
		font-size: 11px;
		font-weight: 600;
	}

	.cnd-token-ctrl {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 4px 8px;
		border-radius: 6px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border-subtle);
		font-size: 12.5px;
		font-weight: 600;
		color: var(--cnd-gold-bright);
	}

	.cnd-tok-val {
		min-width: 32px;
		text-align: center;
		font-weight: 600;
	}

	.cnd-token-readonly {
		opacity: 0.82;
		padding: 4px 9px;
	}

	.cnd-token-readonly .cnd-tok-val {
		min-width: auto;
	}

	.cnd-tok-hint {
		font-size: 11px;
		font-weight: 600;
		color: var(--cnd-text-dim);
		padding-left: 2px;
		white-space: nowrap;
	}

	.cnd-tray-actions {
		margin-left: auto;
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.cnd-tray-body {
		padding: 14px 18px 16px;
		overflow-x: auto;
		max-height: 184px;
		overflow-y: auto;
		min-height: 0;
		overscroll-behavior: contain;
	}

	.cnd-tray-row {
		display: flex;
		align-items: center;
		gap: 12px;
		flex-wrap: wrap;
		font-size: 13px;
	}

	.cnd-rival-dip-row {
		margin-top: 8px;
		padding-top: 8px;
		border-top: 1px solid var(--cnd-border-subtle);
	}

	.cnd-rival-dip-row select {
		max-width: 240px;
	}

	.cnd-rival-dip-desc {
		color: var(--cnd-text-muted);
	}

	.cnd-cs-trade-chip {
		display: inline-flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px;
		font-size: 12.5px;
		color: var(--cnd-text);
	}

	.cnd-cs-trade-chip.is-hover-preview {
		opacity: 0.86;
	}

	.cnd-cs-preview-tag {
		font-size: 9.5px;
		font-weight: 750;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--cnd-text-dim);
	}

	.cnd-cs-trade-focus {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 1px 6px;
		border-radius: 999px;
		font-size: 10.5px;
		font-weight: 700;
		background: color-mix(in srgb, var(--cs-col) 18%, transparent);
		border: 1px solid color-mix(in srgb, var(--cs-col) 48%, transparent);
		color: var(--cnd-text);
	}

	.cnd-seg-group,
	.cnd-chip-group {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		flex-wrap: wrap;
	}

	.cnd-seg {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 8px 11px;
		border-radius: 5px;
		border: 1px solid var(--cnd-border);
		background: var(--cnd-bg-subtle);
		font-size: 13px;
		font-weight: 600;
		transition: background 150ms ease, border-color 150ms ease, color 150ms ease;
		min-height: 34px;
		text-align: left;
		line-height: 1.3;
	}

	.cnd-seg:hover:not(:disabled) {
		border-color: var(--cnd-border-strong);
		background: var(--cnd-bg-subtle-hover);
	}

	.cnd-seg.active {
		background: var(--cnd-accent-sea-soft);
		border-color: var(--cnd-accent-sea);
		color: var(--cnd-accent-sea-bright);
	}

	.cnd-label {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-weight: 600;
		color: var(--cnd-text-muted);
		font-size: 13px;
		padding-right: 10px;
		border-right: 1px solid var(--cnd-border-subtle);
	}

	.cnd-hint {
		color: var(--cnd-text-muted);
		font-size: 13px;
		line-height: 1.55;
		max-width: 62ch;
	}

	.cnd-hint-inline {
		display: inline;
		line-height: 1.55;
	}

	.cnd-hint-inline :global(.cnd-game-icon) {
		vertical-align: -2px;
	}

	.cnd-inline-select {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 13px;
		color: var(--cnd-text-muted);
		flex-wrap: wrap;
		max-width: 100%;
	}

	.cnd-inline-select select {
		background: var(--cnd-bg-panel-solid);
		border: 1px solid var(--cnd-border);
		border-radius: 6px;
		padding: 8px 10px;
		font-size: 13px;
		color: var(--cnd-text);
		max-width: 100%;
		min-height: 34px;
	}

	.cnd-wonder-strip {
		display: flex;
		align-items: center;
		gap: 10px;
		flex-wrap: wrap;
	}

	.cnd-wonder-mini {
		display: inline-flex;
		align-items: center;
		gap: 10px;
		padding: 8px 12px 8px 8px;
		border-radius: 6px;
		border: 1px solid var(--cnd-border);
		background: var(--cnd-bg-elevated);
		font-size: 13px;
		font-weight: 500;
		text-align: left;
		transition: border-color 150ms ease, background 150ms ease;
	}

	.cnd-wonder-mini:hover {
		border-color: var(--cnd-border-strong);
		background: var(--cnd-bg-subtle-hover);
	}

	.cnd-wonder-mini.affordable {
		border-color: color-mix(in srgb, var(--cnd-success) 45%, var(--cnd-border));
	}

	.cnd-wonder-mini.active {
		border-color: var(--cnd-gold);
		background: var(--cnd-gold-soft);
		color: var(--cnd-gold-bright);
	}

	.cnd-w-mini-text {
		display: flex;
		flex-direction: column;
		gap: 5px;
		line-height: 1.3;
	}

	.cnd-w-name {
		font-weight: 400;
		font-family: var(--cnd-font-display);
		font-size: 16px;
	}

	.cnd-w-cost {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		font-size: 11px;
		font-weight: 600;
		color: var(--cnd-text-muted);
	}

	.cnd-wonder-mini.affordable .cnd-w-cost {
		color: var(--cnd-success);
	}

	.cnd-w-disc {
		font-style: normal;
		color: var(--cnd-success);
		margin-left: 2px;
	}

	.cnd-sci-preview {
		display: inline-flex;
		align-items: center;
		gap: 10px;
		color: color-mix(in srgb, var(--cnd-focus-science) 72%, var(--cnd-text));
		font-size: 13px;
		flex-wrap: wrap;
		padding: 8px 10px;
		border-radius: 5px;
		background: var(--cnd-bg-subtle);
		line-height: 1.5;
	}

	.cnd-upgrade-tag {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 2px 8px;
		border-radius: 5px;
		background: var(--cnd-gold-soft);
		border: 1px solid color-mix(in srgb, var(--cnd-gold) 30%, transparent);
		color: var(--cnd-gold-bright);
		font-size: 11px;
		font-weight: 600;
	}

	.cnd-seg-group {
		padding: 4px;
		border: 1px solid var(--cnd-border-subtle);
		border-radius: 7px;
		background: var(--cnd-bg-subtle);
	}

	.cnd-seg-group .cnd-seg:not(.active) {
		background: transparent;
		border-color: transparent;
	}

	.cnd-seg-group .cnd-seg:hover:not(:disabled):not(.active) {
		background: var(--cnd-bg-subtle-hover);
		border-color: var(--cnd-border);
	}

	.cnd-tray-actions .cnd-btn {
		min-height: 34px;
		padding-inline: 12px;
	}

	@keyframes tray-arrive {
		from {
			opacity: 0;
			transform: translate(-50%, 6px);
		}
		to {
			opacity: 1;
			transform: translate(-50%, 0);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.cnd-tray {
			animation: none;
		}
		.cnd-seg,
		.cnd-wonder-mini {
			transition: none;
		}
	}

	@media (min-width: 820px) {
		:global(.cnd-main.has-drawer) .cnd-tray {
			left: calc((100% - 410px) / 2);
			min-width: 0;
			max-width: calc(100% - 434px);
		}
	}

	@media (max-width: 760px) {
		.cnd-tray {
			bottom: calc(8px + var(--cnd-panel-shelf-height, 0px));
			max-height: calc(100% - 16px - var(--cnd-panel-shelf-height, 0px));
			width: calc(100% - 16px);
			min-width: 0;
			max-width: calc(100% - 16px);
		}
		.cnd-tray-top {
			padding: 10px 12px;
			gap: 8px;
		}
		.cnd-tray-title {
			font-size: 17px;
			gap: 7px;
		}
		.cnd-tray-body {
			padding: 12px;
			max-height: 160px;
		}
		.cnd-tray-row {
			gap: 10px;
		}
		.cnd-hide-xs {
			display: none;
		}
	}
</style>
