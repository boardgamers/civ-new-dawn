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
		getPlayerUnits,
		hexKey,
		PLAYER_DIPLOMACY_CARDS,
		TECH_BREAKPOINTS,
		WONDER_BY_ID,
		type GameState,
		type Move,
		type PlayerState,
	} from "civ-new-dawn-engine";
	import { Check, Coins, Minus, Plus, RotateCcw, Sparkles, X } from "lucide-svelte";
	import type { ActionDraft } from "../lib/action-draft.svelte.js";
	import { DISTRICT_META, FOCUS_META, RESOURCE_META, TIER_ROMAN } from "../lib/ui-helpers.js";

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

	const controlledResources = $derived(getPlayerControlledResources(gameState, player.seat));
	const playerCities = $derived(getPlayerCities(gameState, player.seat));
	const deployCities = $derived(getLegalDeployCities(gameState, player.seat));
	const existingCaravans = $derived(getPlayerUnits(gameState, player.seat, "caravan"));
	const existingArmies = $derived(getPlayerUnits(gameState, player.seat, "army"));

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
	<div class="cnd-tray" data-action-tray={focus} style={`--tray-accent: ${fMeta.colorVar};`}>
		<!-- Tray Header: Card identity + Trade Token Spend + Confirm/Cancel -->
		<div class="cnd-tray-top">
			<div class="cnd-tray-title">
				<span class="cnd-tray-badge">{fMeta.label} {TIER_ROMAN[card.tier]}</span>
				<strong class="cnd-serif">{card.name}</strong>
				<span class="cnd-tray-slot cnd-num">Eff. Slot {effSlot}</span>
			</div>

			<!-- Trade Token Spend Control -->
			{#if slot.tradeTokens > 0}
				<div class="cnd-token-ctrl" title="Spend Trade Tokens from this Focus Card">
					<Coins size={13} />
					<span>Tokens:</span>
					<button
						type="button"
						class="cnd-btn cnd-btn-sm cnd-btn-icon"
						disabled={draft.spendTokens <= 0}
						aria-label="Spend fewer trade tokens"
						onclick={() => draft.setSpendTokens(gameState, player.seat, draft.spendTokens - 1)}
					>
						<Minus size={12} />
					</button>
					<span class="cnd-num cnd-tok-val">{draft.spendTokens}/{slot.tradeTokens}</span>
					<button
						type="button"
						class="cnd-btn cnd-btn-sm cnd-btn-icon"
						disabled={draft.spendTokens >= slot.tradeTokens}
						aria-label="Spend more trade tokens"
						onclick={() => draft.setSpendTokens(gameState, player.seat, draft.spendTokens + 1)}
					>
						<Plus size={12} />
					</button>
				</div>
			{/if}

			<div class="cnd-tray-actions">
				<button type="button" class="cnd-btn cnd-btn-sm" onclick={() => onClose()}>
					<X size={13} />
					<span>Cancel</span>
				</button>
				<button
					type="button"
					class="cnd-btn cnd-btn-sm cnd-btn-primary"
					data-confirm-action
					disabled={!canSubmit}
					onclick={confirm}
				>
					<Check size={13} />
					<span>Confirm {fMeta.label}</span>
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
							onclick={() => (draft.cultureMode = "place")}
						>
							Place Control ({draft.cultureTargets.length}/{caps.maxPlacements})
						</button>
						{#if card.tier >= 2}
							<button
								type="button"
								class="cnd-seg"
								class:active={draft.cultureMode === "move"}
								onclick={() => (draft.cultureMode = "move")}
							>
								Move Token {draft.cultureMoveTo ? "✓" : ""}
							</button>
						{/if}
						{#if card.tier >= 4}
							<button
								type="button"
								class="cnd-seg"
								class:active={draft.cultureMode === "replace"}
								onclick={() => (draft.cultureMode = "replace")}
							>
								Mass Media {draft.cultureReplaceTarget ? "✓" : ""}
							</button>
						{/if}
					</div>
					<span class="cnd-hint">
						{#if draft.cultureMode === "place"}
							Click glowing map hexes (range {caps.maxRange}, difficulty ≤ {effSlot}) to place control tokens.
						{:else if draft.cultureMode === "move"}
							{draft.cultureMoveFrom
								? "Now click a highlighted destination hex."
								: "Click one of your control tokens on the map to relocate it."}
						{:else}
							Click a highlighted rival control token to unreinforce or replace it.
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
					<span class="cnd-label">Caravans ({draft.caravanActions.length}/{maxCaravans}):</span>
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
								Caravan #{i + 1} ({car.pos.q},{car.pos.r}){used ? " ✓" : ""}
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
									onclick={() => (draft.activeCaravanSource = { kind: "deploy", coord: city.coord })}
								>
									Deploy @ {city.city?.isCapital ? "Capital" : `City ${i + 1}`}
								</button>
							{/each}
						{/if}
					</div>
					<label class="cnd-inline-select">
						<span>Rival Trade:</span>
						<select bind:value={draft.tradeDiplomacyType}>
							{#each ALL_PLAYER_DIPLOMACY_TYPES as dType (dType)}
								<option value={dType}>{PLAYER_DIPLOMACY_CARDS[dType].name}</option>
							{/each}
						</select>
					</label>
					{#if card.tier >= 3 && player.resources.length > 0}
						<label class="cnd-inline-select">
							<span>Swap:</span>
							<select bind:value={draft.swapGive}>
								<option value="">None</option>
								{#each player.resources as r, idx (`${r}-${idx}`)}
									<option value={r}>{RESOURCE_META[r].label}</option>
								{/each}
							</select>
							<span>→</span>
							<select bind:value={draft.swapTake}>
								<option value="">—</option>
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
						<span class="cnd-hint">Click a highlighted map hex to move, trade, or explore at map edge.</span>
					{/if}
				</div>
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
							onclick={() => (draft.growthMode = "district")}
						>
							Place District ({draft.growthDistricts.length}/{caps.maxDistricts})
						</button>
						<button
							type="button"
							class="cnd-seg"
							class:active={draft.growthMode === "reinforce"}
							onclick={() => (draft.growthMode = "reinforce")}
						>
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
									title={DISTRICTS[distType].description}
									onclick={() => (draft.selectedDistrictType = distType)}
								>
									<span class="cnd-dot" style={`background:${dMeta.color};`}></span>
									{dMeta.label}{isUsed ? " ✓" : ""}
								</button>
							{/each}
						</div>
					{:else}
						<span class="cnd-hint">
							Click highlighted friendly control tokens (diff ≤ {caps.maxReinfDiff}). Trade Tokens grant extra reinforces.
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
							onclick={() => (draft.industryMode = "city")}
						>
							Build City {draft.cityTarget ? "✓" : ""}
						</button>
						<button
							type="button"
							class="cnd-seg"
							class:active={draft.industryMode === "wonder"}
							onclick={() => (draft.industryMode = "wonder")}
						>
							Build Wonder {draft.wonderCategory ? "✓" : ""}
						</button>
					</div>

					{#if draft.industryMode === "city"}
						<span class="cnd-hint">
							{draft.cityTarget
								? `City site selected at (${draft.cityTarget.q}, ${draft.cityTarget.r}).`
								: `Click a highlighted map hex (difficulty ≤ ${effSlot}, distance ≥ 2 from Cities/City-States).`}
						</span>
					{:else}
						<div class="cnd-wonder-strip">
							{#each ALL_WONDER_CATEGORIES as cat (cat)}
								{@const mSlot = gameState.wonderMarket[cat]}
								{@const wDef = mSlot.wonderId ? WONDER_BY_ID[mSlot.wonderId] : null}
								{#if wDef}
									{@const prod = computeWonderProduction(
										gameState,
										player.seat,
										cat,
										effSlot,
										slot.cardId,
										draft.wonderCategory === cat
											? draft.wonderResources
											: controlledResources.filter((r) => wDef.resources.includes(r)),
										draft.spendTokens
									)}
									<button
										type="button"
										class="cnd-wonder-mini"
										class:active={draft.wonderCategory === cat}
										class:affordable={prod.affordable}
										title={wDef.description}
										onclick={() => draft.selectWonderCategory(gameState, player.seat, cat)}
									>
										<span class="cnd-w-name">{wDef.name}</span>
										<span class="cnd-w-cost cnd-num">
											{prod.production}/{prod.cost}
											{#if mSlot.discount > 0}<em class="cnd-w-disc">-{mSlot.discount}</em>{/if}
										</span>
									</button>
								{/if}
							{/each}
						</div>

						{#if draft.wonderCategory}
							{@const wId = gameState.wonderMarket[draft.wonderCategory].wonderId}
							{@const wDef = wId ? WONDER_BY_ID[wId] : null}
							{#if wDef}
								<div class="cnd-chip-group">
									{#each wDef.resources as res (res)}
										{@const owned = controlledResources.filter((r) => r === res).length}
										{@const picked = draft.wonderResources.filter((r) => r === res).length}
										<button
											type="button"
											class="cnd-seg"
											class:active={picked > 0}
											disabled={owned === 0}
											onclick={() => draft.toggleWonderResource(gameState, player.seat, res)}
										>
											{RESOURCE_META[res].label} ({picked}/{owned})
										</button>
									{/each}
									{#if playerCities.length > 1}
										<span class="cnd-hint">City: {draft.wonderCityAt ? `(${draft.wonderCityAt.q},${draft.wonderCityAt.r})` : "Pick on map"}</span>
									{/if}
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
					<span class="cnd-label">Armies ({draft.armyActions.length}/{maxArmies}):</span>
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
								Army #{i + 1} ({army.pos.q},{army.pos.r}){used ? " ✓" : ""}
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
									onclick={() => (draft.activeArmySource = { kind: "deploy", coord: city.coord })}
								>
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
						<span class="cnd-hint">Click a highlighted hex to march, explore at edge, or attack crimson hostile hexes.</span>
					{/if}
				</div>
			{:else if focus === "science"}
				<div class="cnd-tray-row">
					<div class="cnd-sci-preview">
						<Sparkles size={14} />
						<span>
							Tech Dial <strong class="cnd-num">+{scienceDialPreview.steps}</strong>
							({player.techDial} → <strong class="cnd-num">{scienceDialPreview.nextDial}</strong>)
						</span>
						{#if scienceDialPreview.triggers.length > 0}
							<span class="cnd-upgrade-tag">
								Triggers Tier {scienceDialPreview.triggers.map((t) => TIER_ROMAN[t as 2 | 3 | 4]).join(", ")} Upgrade!
							</span>
						{/if}
					</div>

					{#if card.tier === 2}
						<label class="cnd-inline-select">
							<span>Mathematics +1 Token on:</span>
							<select bind:value={draft.scienceBonusTokenCard}>
								{#each ALL_FOCUS_TYPES as ft (ft)}
									<option value={ft}>{FOCUS_META[ft].label}</option>
								{/each}
							</select>
						</label>
					{:else if card.tier === 3}
						<label class="cnd-inline-select">
							<span>Gain Resource:</span>
							<select bind:value={draft.scienceBonusResource}>
								{#each ALL_RESOURCES as r (r)}
									{#if gameState.resourceSupply[r] > 0}
										<option value={r}>{RESOURCE_META[r].label} ({gameState.resourceSupply[r]} left)</option>
									{/if}
								{/each}
							</select>
						</label>
					{:else if card.tier >= 4}
						<button
							type="button"
							class="cnd-seg"
							class:active={draft.scienceNukeMode}
							onclick={() => (draft.scienceNukeMode = !draft.scienceNukeMode)}
						>
							Nuclear Strike {draft.scienceNukeTarget ? `(${draft.scienceNukeTarget.q},${draft.scienceNukeTarget.r})` : "(Optional)"}
						</button>
					{/if}
				</div>
			{/if}
		</div>
	</div>
{/if}

<style>
	.cnd-tray {
		flex-shrink: 0;
		width: 100%;
		background: var(--cnd-bg-elevated);
		border-top: 2px solid var(--tray-accent);
		box-shadow: 0 -8px 28px rgba(0, 0, 0, 0.42);
		backdrop-filter: blur(12px);
		z-index: 28;
	}

	.cnd-tray-top {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 7px 12px;
		border-bottom: 1px solid var(--cnd-border-subtle);
		flex-wrap: wrap;
	}

	.cnd-tray-title {
		display: flex;
		align-items: center;
		gap: 7px;
		font-size: 13px;
	}

	.cnd-tray-badge {
		padding: 2px 7px;
		border-radius: 5px;
		background: color-mix(in srgb, var(--tray-accent) 22%, transparent);
		border: 1px solid var(--tray-accent);
		color: var(--tray-accent);
		font-size: 10.5px;
		font-weight: 800;
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}

	.cnd-tray-slot {
		padding: 2px 7px;
		border-radius: 999px;
		background: var(--cnd-gold-soft);
		color: var(--cnd-gold-bright);
		font-size: 11px;
		font-weight: 700;
	}

	.cnd-token-ctrl {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 2px 7px;
		border-radius: 7px;
		background: var(--cnd-bg-subtle);
		border: 1px solid var(--cnd-border);
		font-size: 11.5px;
		font-weight: 600;
		color: var(--cnd-gold-bright);
	}

	.cnd-tok-val {
		min-width: 24px;
		text-align: center;
		font-weight: 800;
	}

	.cnd-tray-actions {
		margin-left: auto;
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.cnd-tray-body {
		padding: 7px 12px 8px;
		overflow-x: auto;
	}

	.cnd-tray-row {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
		font-size: 12px;
	}

	.cnd-seg-group,
	.cnd-chip-group {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		flex-wrap: wrap;
	}

	.cnd-seg {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 4px 9px;
		border-radius: 6px;
		border: 1px solid var(--cnd-border);
		background: var(--cnd-bg-subtle);
		font-size: 11.5px;
		font-weight: 600;
		transition: all 130ms ease;
	}

	.cnd-seg:hover:not(:disabled) {
		border-color: var(--cnd-border-strong);
		background: var(--cnd-bg-subtle-hover);
	}

	.cnd-seg.active {
		background: var(--cnd-gold-soft);
		border-color: var(--cnd-gold-bright);
		color: var(--cnd-gold-bright);
	}

	.cnd-dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
	}

	.cnd-label {
		font-weight: 700;
		color: var(--cnd-text-muted);
		font-size: 11.5px;
	}

	.cnd-hint {
		color: var(--cnd-text-muted);
		font-size: 11.5px;
	}

	.cnd-inline-select {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		font-size: 11.5px;
		color: var(--cnd-text-muted);
	}

	.cnd-inline-select select {
		background: var(--cnd-bg-panel-solid);
		border: 1px solid var(--cnd-border);
		border-radius: 6px;
		padding: 3px 7px;
		font-size: 11.5px;
		color: var(--cnd-text);
	}

	.cnd-wonder-strip {
		display: flex;
		align-items: center;
		gap: 6px;
		flex-wrap: wrap;
	}

	.cnd-wonder-mini {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 4px 8px;
		border-radius: 7px;
		border: 1px solid var(--cnd-border);
		background: var(--cnd-bg-subtle);
		font-size: 11.5px;
		font-weight: 600;
	}

	.cnd-wonder-mini.affordable {
		border-color: rgba(69, 190, 123, 0.55);
	}

	.cnd-wonder-mini.active {
		background: var(--cnd-gold-soft);
		border-color: var(--cnd-gold-bright);
		color: var(--cnd-gold-bright);
	}

	.cnd-w-cost {
		padding: 1px 5px;
		border-radius: 4px;
		background: rgba(0, 0, 0, 0.25);
		font-size: 10.5px;
		font-weight: 800;
	}

	.cnd-w-disc {
		font-style: normal;
		color: var(--cnd-success);
		margin-left: 2px;
	}

	.cnd-sci-preview {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		color: var(--cnd-focus-science);
		font-size: 12px;
	}

	.cnd-upgrade-tag {
		padding: 2px 7px;
		border-radius: 999px;
		background: var(--cnd-gold-soft);
		border: 1px solid var(--cnd-gold);
		color: var(--cnd-gold-bright);
		font-size: 11px;
		font-weight: 700;
	}
</style>
