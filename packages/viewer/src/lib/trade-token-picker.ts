import {
	addTradeTokens,
	getExpectedActor,
	hexKey,
	hexNeighbors,
	MAX_TRADE_TOKENS_PER_CARD,
	type FocusType,
	type GameState,
	type Move,
} from "civ-new-dawn-engine";

export interface TradeTokenReward {
	kind: "commercialHub" | "bonusSlotOne";
	player: number;
	amount: number;
	adjacencyBonus: boolean;
}

export interface TradeTokenCardPreview {
	focus: FocusType;
	before: number;
	after: number;
	incoming: number;
	/** Tokens directed here by the selection, including any that cannot fit. */
	allocated: number;
	/** Tokens arriving here automatically, not a second player-chosen recipient. */
	spill: number;
}

export interface TradeTokenPicker extends TradeTokenReward {
	enabled: boolean;
	targets: readonly FocusType[];
	complete: boolean;
	cards: TradeTokenCardPreview[];
	received: number;
	lost: number;
	spill: number;
}

/** Read the CURRENT queue item and its actual neighbours, not the district's generic description. */
export function getTradeTokenReward(state: GameState | null): TradeTokenReward | null {
	if (!state || state.ended || state.cancelled) {
		return null;
	}
	const pending = state.pending;
	if (pending?.kind === "bonusSlotOne") {
		return { kind: "bonusSlotOne", player: pending.player, amount: 2, adjacencyBonus: false };
	}
	if (pending?.kind !== "districtActivation") {
		return null;
	}
	const item = pending.queue[0];
	if (item?.districtType !== "commercialHub") {
		return null;
	}
	const space = state.map[item.districtKey];
	const valid = space?.district?.owner === item.player;
	const adjacencyBonus =
		!!space &&
		hexNeighbors(space.coord).some((coord) => {
			const adjacent = state.map[hexKey(coord)];
			return adjacent?.terrain === "water" || adjacent?.cityState !== undefined;
		});
	return {
		kind: "commercialHub",
		player: item.player,
		// The engine resolves a missing/lost district without granting tokens.
		amount: valid ? (adjacencyBonus ? 2 : 1) : 0,
		adjacencyBonus: valid && adjacencyBonus,
	};
}

/** Scope a draft to the pending choice, seat and history position. Never retain a previous district's pick. */
export function tradeTokenPickerKey(
	state: GameState | null,
	viewerSeat: number | undefined,
	historyKey = "live"
): string {
	const reward = getTradeTokenReward(state);
	return JSON.stringify([
		viewerSeat ?? "spectator",
		historyKey,
		reward,
		state?.round,
		state?.log.length,
		state?.activePlayer,
		state?.pending,
		reward ? state?.players[reward.player]?.focusRow : null,
	]);
}

/** Selection only: no mutation, move, card reset, token spend or action forecast. */
export function pickTradeTokenTarget(picker: TradeTokenPicker, focus: FocusType): FocusType[] {
	if (!picker.enabled || !picker.cards.some((card) => card.focus === focus)) {
		return [...picker.targets];
	}
	if (picker.amount <= 1) {
		return [focus];
	}
	// After both choices, another click edits the second. Undo allows editing the first.
	return [...picker.targets.slice(0, 1), focus];
}

export function getTradeTokenPicker(
	state: GameState | null,
	viewerSeat: number | undefined,
	selection: readonly FocusType[] = [],
	blocked = false
): TradeTokenPicker | null {
	const reward = getTradeTokenReward(state);
	if (!state || !reward) {
		return null;
	}
	const player = state.players[reward.player];
	if (!player) {
		return null;
	}
	const enabled = !blocked && viewerSeat === reward.player && getExpectedActor(state) === viewerSeat && !player.dropped;
	const requiredPicks = Math.max(1, reward.amount);
	const targets = selection
		.filter((focus) => player.focusRow.some((slot) => slot.focusType === focus))
		.slice(0, requiredPicks);
	// Official Terra Incognita rules: each token is placed on a chosen card (max 3 per card, no auto-spill).
	const previewPlayer = { ...player, focusRow: player.focusRow.map((slot) => ({ ...slot })) };
	const direct = new Map<FocusType, number>();
	const allocated = new Map<FocusType, number>();
	let lost = 0;
	for (const target of targets) {
		const amount = reward.amount === 0 ? 0 : 1;
		allocated.set(target, (allocated.get(target) ?? 0) + amount);
		const added = addTradeTokens(previewPlayer, target, amount);
		direct.set(target, (direct.get(target) ?? 0) + added);
		lost += amount - added;
	}
	const cards = player.focusRow.map((slot, index) => {
		const after = Math.min(MAX_TRADE_TOKENS_PER_CARD, previewPlayer.focusRow[index]!.tradeTokens);
		const incoming = after - slot.tradeTokens;
		return {
			focus: slot.focusType,
			before: slot.tradeTokens,
			after,
			incoming,
			allocated: allocated.get(slot.focusType) ?? 0,
			spill: 0,
		};
	});
	return {
		...reward,
		enabled,
		targets,
		complete: targets.length === requiredPicks,
		cards,
		received: cards.reduce((sum, card) => sum + card.incoming, 0),
		lost,
		spill: 0,
	};
}

/** The only path from selection to a gameplay move; called by an explicit confirmation. */
export function tradeTokenRewardMove(picker: TradeTokenPicker | null): Move | null {
	if (!picker?.enabled || !picker.complete) {
		return null;
	}
	if (picker.kind === "commercialHub") {
		if (picker.amount >= 2 && picker.targets.length >= 2) {
			return {
				type: "resolveDistrict",
				targetFocus: picker.targets[0]!,
				targetFocuses: [picker.targets[0]!, picker.targets[1]!],
			};
		}
		return { type: "resolveDistrict", targetFocus: picker.targets[0]! };
	}
	return { type: "resolveBonusSlotOne", choice: "tokens", tokenTargets: [picker.targets[0]!, picker.targets[1]!] };
}
