import {
	ALL_RESOURCES,
	ALL_WONDER_CATEGORIES,
	CITY_STATE_BY_ID,
	chooseWonderPayment,
	computeWonderProduction,
	countPlayerCities,
	countPlayerControlTokens,
	distanceToNearestFriendlySpace,
	DISTRICTS,
	getEffectiveSlotValue,
	getFocusCard,
	getFocusSlot,
	getLegalArmyPaths,
	getLegalCaravanPaths,
	getLegalCityTargets,
	getLegalCultureReplaceTargets,
	getLegalCultureTargets,
	getLegalDeployCities,
	getLegalDistrictTargets,
	getLegalReinforceTargets,
	getMovementBonus,
	getPlayerCities,
	getPlayerControlledResources,
	getPlayerUnits,
	getTerrainDifficulty,
	getUnitsAt,
	hasBarbarianAt,
	hexDistance,
	hexKey,
	hexNeighbors,
	isFriendlySpace,
	isHostileSpace,
	isMapEdge,
	TECH_BREAKPOINTS,
	WONDER_BY_ID,
	type DistrictType,
	type FocusType,
	type GameState,
	type HexCoord,
	type HexKey,
	type MapSpace,
	type Move,
	type PlayerDiplomacyType,
	type ResourceType,
	type WonderCategory,
} from "civ-new-dawn-engine";
import { computeActionPiecePreviews, type ActionPiecePreview } from "./action-piece-preview.js";
import { TIER_ROMAN, type HexHighlight } from "./ui-helpers.js";

export interface ScienceHoverPreview {
	fromDial: number;
	toDial: number;
	steps: number;
	unlockTiers: (2 | 3 | 4)[];
}

export interface IndustryHoverPreview {
	cityCount: number;
	affordableWonders: { category: WonderCategory; name: string }[];
}

export interface FocusHoverPreview {
	focusType: FocusType;
	highlights: Map<HexKey, HexHighlight>;
	badgeText: string;
	detailText: string;
	science?: ScienceHoverPreview;
	industry?: IndustryHoverPreview;
}

/**
 * Pure helper that computes live board & HUD impact previews when hovering any Focus Card.
 * Uses the real civ-new-dawn-engine legal-target helpers so hovered tiles match actual legal plays.
 */
export function previewFocusCardHover(state: GameState, playerIndex: number, focusType: FocusType): FocusHoverPreview {
	const highlights = new Map<HexKey, HexHighlight>();
	const player = state.players[playerIndex];
	if (!player) {
		return { focusType, highlights, badgeText: "", detailText: "" };
	}

	const slot = getFocusSlot(player, focusType);
	const card = getFocusCard(slot.cardId);
	const slotValue = getEffectiveSlotValue(state, playerIndex, focusType);

	if (focusType === "culture") {
		const maxRange = card.tier >= 3 ? 2 : 1;
		let maxPlacements = card.tier >= 3 ? 3 : 2;
		if (card.id === "unique_catherine_de_medici" && player.wonders.length > 0) {
			maxPlacements += 1;
		}
		let placeCount = 0;
		if (countPlayerControlTokens(state, playerIndex) < player.maxControlTokens) {
			for (const sp of getLegalCultureTargets(state, playerIndex, slotValue, maxRange)) {
				highlights.set(sp.key, { kind: "preview" });
				placeCount += 1;
			}
		}
		let replaceCount = 0;
		if (card.tier >= 4) {
			for (const sp of getLegalCultureReplaceTargets(state, playerIndex, slotValue)) {
				if (!highlights.has(sp.key)) {
					highlights.set(sp.key, { kind: "previewAttack" });
					replaceCount += 1;
				}
			}
		}
		const badgeText =
			placeCount > 0
				? `${placeCount} ${placeCount === 1 ? "hex" : "hexes"}`
				: replaceCount > 0
					? `${replaceCount} rival ${replaceCount === 1 ? "token" : "tokens"}`
					: "No open hexes";
		const detailText =
			placeCount > 0
				? `Place up to ${maxPlacements} Control Tokens across ${placeCount} reachable hex${placeCount === 1 ? "" : "es"} (diff ≤ ${slotValue}).`
				: `No open hexes at diff ≤ ${slotValue}; play to cycle card or move a token.`;
		return { focusType, highlights, badgeText, detailText };
	}

	if (focusType === "economy") {
		const canWater =
			card.tier >= 3 || player.leader === "gitarja" || card.id === "unique_gitarja" || card.id === "unique_victoria";
		const maxSteps = slotValue + (card.tier >= 3 ? 2 : 1) + getMovementBonus(state, playerIndex, "caravan", card.id);
		const caravans = getPlayerUnits(state, playerIndex, "caravan");
		const starts: HexCoord[] = caravans.map((u) => u.pos);
		if (caravans.length < player.maxCaravans) {
			for (const city of getLegalDeployCities(state, playerIndex)) {
				starts.push(city.coord);
			}
		}
		let tradeCount = 0;
		let exploreCount = 0;
		for (const start of starts) {
			const paths = getLegalCaravanPaths(state, playerIndex, start, maxSteps, slotValue, canWater);
			for (const [k] of paths) {
				const sp = state.map[k];
				if (!sp) {
					continue;
				}
				const isTrade =
					(sp.city && sp.city.owner !== playerIndex) || (sp.cityState && sp.cityState.conqueredBy !== playerIndex);
				const isExplore = state.unexploredTileStack.length > 0 && isMapEdge(state.map, sp.coord);
				const existing = highlights.get(k);
				if (isTrade) {
					if (existing?.kind !== "previewTrade") {
						tradeCount += 1;
					}
					highlights.set(k, { kind: "previewTrade" });
				} else if (isExplore) {
					if (!existing) {
						exploreCount += 1;
						highlights.set(k, { kind: "previewExplore" });
					}
				} else if (!existing) {
					highlights.set(k, { kind: "preview" });
				}
			}
		}
		const total = highlights.size;
		const badgeText =
			tradeCount > 0
				? `${tradeCount} trade ${tradeCount === 1 ? "target" : "targets"}`
				: exploreCount > 0
					? `${exploreCount} explore ${exploreCount === 1 ? "edge" : "edges"}`
					: total > 0
						? `${total} ${total === 1 ? "hex" : "hexes"}`
						: "No routes";
		const parts: string[] = [];
		if (tradeCount > 0) {
			parts.push(`${tradeCount} trade target${tradeCount === 1 ? "" : "s"}`);
		}
		if (exploreCount > 0) {
			parts.push(`${exploreCount} explore edge${exploreCount === 1 ? "" : "s"}`);
		}
		const detailText =
			parts.length > 0
				? `Caravan reaches ${parts.join(" & ")} (${total} hexes, range ${maxSteps}).`
				: total > 0
					? `Caravan can move across ${total} hexes (range ${maxSteps}).`
					: "No reachable Caravan routes right now.";
		return { focusType, highlights, badgeText, detailText };
	}

	if (focusType === "growth") {
		const maxCityDist = card.tier >= 3 ? 2 : 1;
		const maxReinfDiff = card.tier >= 4 ? slotValue + 1 : slotValue;
		let districtCount = 0;
		if (player.availableDistricts.length > 0) {
			for (const sp of getLegalDistrictTargets(state, playerIndex, slotValue, maxCityDist)) {
				highlights.set(sp.key, { kind: "preview" });
				districtCount += 1;
			}
		}
		let reinforceCount = 0;
		for (const sp of getLegalReinforceTargets(state, playerIndex, maxReinfDiff)) {
			if (!highlights.has(sp.key)) {
				highlights.set(sp.key, { kind: "preview" });
			}
			reinforceCount += 1;
		}
		const badgeText =
			districtCount > 0 && reinforceCount > 0
				? `${districtCount} sites · ${reinforceCount} reinf`
				: districtCount > 0
					? `${districtCount} district ${districtCount === 1 ? "site" : "sites"}`
					: reinforceCount > 0
						? `${reinforceCount} reinforceable`
						: "No targets";
		const detailText =
			districtCount > 0 || reinforceCount > 0
				? `${districtCount} District site${districtCount === 1 ? "" : "s"} & ${reinforceCount} reinforceable Control Token${reinforceCount === 1 ? "" : "s"}.`
				: "No legal District sites or unreinforced tokens at this slot value.";
		return { focusType, highlights, badgeText, detailText };
	}

	if (focusType === "industry") {
		const cityTargets = getLegalCityTargets(state, playerIndex, slotValue, card.tier >= 2);
		for (const sp of cityTargets) {
			highlights.set(sp.key, { kind: "preview" });
		}
		const controlled = getPlayerControlledResources(state, playerIndex);
		const affordableWonders: { category: WonderCategory; name: string }[] = [];
		for (const cat of ALL_WONDER_CATEGORIES) {
			const wId = state.wonderMarket[cat].wonderId;
			if (!wId) {
				continue;
			}
			const wDef = WONDER_BY_ID[wId];
			if (!wDef) {
				continue;
			}
			const matchingRes = controlled.filter((r) => wDef.resources.includes(r));
			const prod = computeWonderProduction(
				state,
				playerIndex,
				cat,
				slotValue,
				slot.cardId,
				matchingRes,
				slot.tradeTokens
			);
			if (prod.affordable) {
				affordableWonders.push({ category: cat, name: wDef.name });
			}
		}
		const cityCount = cityTargets.length;
		const wonderCount = affordableWonders.length;
		const badgeText =
			cityCount > 0 && wonderCount > 0
				? `${cityCount} city · ${wonderCount} wonder`
				: cityCount > 0
					? `${cityCount} city ${cityCount === 1 ? "site" : "sites"}`
					: wonderCount > 0
						? `${wonderCount} ${wonderCount === 1 ? "wonder" : "wonders"} ready`
						: "No sites yet";
		const detailText =
			wonderCount > 0 && cityCount > 0
				? `Found a City on ${cityCount} site${cityCount === 1 ? "" : "s"} or build ${affordableWonders.map((w) => w.name).join(", ")}.`
				: wonderCount > 0
					? `Enough Production to build ${affordableWonders.map((w) => w.name).join(", ")}!`
					: cityCount > 0
						? `Found a new City on ${cityCount} legal site${cityCount === 1 ? "" : "s"} (diff ≤ ${slotValue}).`
						: "No legal City sites or affordable Wonders at current Production.";
		return {
			focusType,
			highlights,
			badgeText,
			detailText,
			industry: { cityCount, affordableWonders },
		};
	}

	if (focusType === "military") {
		const canWater = card.tier >= 3 || player.leader === "gitarja";
		const canMtn = card.tier >= 3;
		const maxSteps = slotValue + (card.tier >= 3 ? 2 : 1) + getMovementBonus(state, playerIndex, "army", card.id);
		const armies = getPlayerUnits(state, playerIndex, "army");
		const starts: HexCoord[] = armies.map((u) => u.pos);
		if (armies.length < player.maxArmies) {
			for (const city of getLegalDeployCities(state, playerIndex)) {
				starts.push(city.coord);
			}
		}
		let attackCount = 0;
		let exploreCount = 0;
		for (const start of starts) {
			const paths = getLegalArmyPaths(state, playerIndex, start, maxSteps, slotValue, canWater, canMtn);
			for (const [k] of paths) {
				const sp = state.map[k];
				if (!sp) {
					continue;
				}
				const hostile =
					isHostileSpace(state, sp, playerIndex) || getUnitsAt(state, sp.coord).some((u) => u.owner !== playerIndex);
				const isExplore = state.unexploredTileStack.length > 0 && isMapEdge(state.map, sp.coord);
				const existing = highlights.get(k);
				if (hostile) {
					if (existing?.kind !== "previewAttack") {
						attackCount += 1;
					}
					highlights.set(k, { kind: "previewAttack" });
				} else if (isExplore) {
					if (!existing) {
						exploreCount += 1;
						highlights.set(k, { kind: "previewExplore" });
					}
				} else if (!existing) {
					highlights.set(k, { kind: "preview" });
				}
			}
		}
		const total = highlights.size;
		const badgeText =
			attackCount > 0
				? `${attackCount} attack ${attackCount === 1 ? "target" : "targets"}`
				: exploreCount > 0
					? `${exploreCount} explore ${exploreCount === 1 ? "edge" : "edges"}`
					: total > 0
						? `${total} march ${total === 1 ? "hex" : "hexes"}`
						: "No moves";
		const detailText =
			attackCount > 0
				? `Army can attack ${attackCount} hostile target${attackCount === 1 ? "" : "s"} or march across ${total} hexes.`
				: total > 0
					? `Army can march across ${total} hexes${exploreCount > 0 ? ` (${exploreCount} explore edge${exploreCount === 1 ? "" : "s"})` : ""}.`
					: "No reachable Army moves right now.";
		return { focusType, highlights, badgeText, detailText };
	}

	// Science
	let steps = slotValue;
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
	const unlockTiers: (2 | 3 | 4)[] = [];
	for (let i = 0; i < steps; i += 1) {
		if (dial >= 24) {
			dial = 15;
		}
		dial += 1;
		for (const bp of TECH_BREAKPOINTS) {
			if (dial === bp.step) {
				unlockTiers.push(bp.tier);
			}
		}
	}
	const tierNote = unlockTiers.length > 0 ? ` (Tier ${unlockTiers.map((t) => TIER_ROMAN[t]).join(", ")}!)` : "";
	const badgeText = `Tech ${player.techDial} → ${dial}${tierNote}`;
	const detailText =
		unlockTiers.length > 0
			? `Advance Tech Dial +${steps} (${player.techDial} → ${dial}), unlocking a Tier ${unlockTiers.map((t) => TIER_ROMAN[t]).join(", ")} upgrade!`
			: `Advance Tech Dial +${steps} (${player.techDial} → ${dial}) toward your next Focus Card upgrade.`;

	return {
		focusType,
		highlights,
		badgeText,
		detailText,
		science: {
			fromDial: player.techDial,
			toDial: dial,
			steps,
			unlockTiers,
		},
	};
}

function cloneCoord(coord: HexCoord): HexCoord {
	return { q: coord.q, r: coord.r };
}

function clonePath(path: readonly HexCoord[]): HexCoord[] {
	return path.map(cloneCoord);
}

export interface DraftUnitAction {
	unitId?: string;
	deployAt?: HexCoord;
	path: HexCoord[];
	tradeDiplomacyType?: PlayerDiplomacyType;
}

export type HexContextualActionKind =
	| "culturePlace"
	| "cultureReplace"
	| "growthDistrict"
	| "growthReinforce"
	| "industryCity"
	| "economyCaravan"
	| "militaryArmy";

export interface HexContextualAction {
	id: string;
	kind: HexContextualActionKind;
	focusType: FocusType;
	label: string;
	slotValue: number;
	spendTokens: number;
	target: HexCoord;
	unitSource?: { kind: "unit"; id: string } | { kind: "deploy"; coord: HexCoord };
	path?: HexCoord[];
	isAttack?: boolean;
}

export interface WonderAffordability {
	affordable: boolean;
	production: number;
	cost: number;
	printedCost: number;
	discount: number;
	spendResources: ResourceType[];
	neededTokens: number;
	hasWonderlessCity: boolean;
	matchingResources: ResourceType[];
}

/**
 * Checks whether `seat` can currently afford the face-up World Wonder in `category`
 * using their Industry slot + eligible Resources/Natural Wonders + Trade Tokens + wonder discount,
 * and has at least one Wonder-less City to house it.
 */
export function canAffordMarketWonder(state: GameState, seat: number, category: WonderCategory): WonderAffordability {
	const player = state.players[seat];
	const wId = state.wonderMarket[category]?.wonderId;
	const wDef = wId ? WONDER_BY_ID[wId] : null;
	if (!player || !wDef) {
		return {
			affordable: false,
			production: 0,
			cost: 0,
			printedCost: 0,
			discount: 0,
			spendResources: [],
			neededTokens: 0,
			hasWonderlessCity: false,
			matchingResources: [],
		};
	}

	const cities = getPlayerCities(state, seat);
	const hasWonderlessCity = cities.some((c) => (c.city?.wonders.length ?? 0) === 0);
	const slot = getFocusSlot(player, "industry");
	const slotValue = getEffectiveSlotValue(state, seat, "industry");
	const controlled = getPlayerControlledResources(state, seat);
	const matchingResources = controlled.filter((r) => wDef.resources.includes(r));

	const payment = chooseWonderPayment(state, seat, category, slotValue, slot.cardId, slot.tradeTokens);
	const maxProd = computeWonderProduction(
		state,
		seat,
		category,
		slotValue,
		slot.cardId,
		matchingResources,
		slot.tradeTokens
	);
	const neededTokens = payment?.spendTokens ?? 0;

	return {
		affordable: maxProd.affordable && hasWonderlessCity,
		production: maxProd.production,
		cost: maxProd.cost,
		printedCost: maxProd.printedCost,
		discount: maxProd.discount,
		spendResources: payment?.spendResources ?? [],
		neededTokens,
		hasWonderlessCity,
		matchingResources,
	};
}

/**
 * Computes every legal Focus Card action that can directly target `space` right now
 * on `seat`'s turn, using the real civ-new-dawn-engine legal-move helpers and respecting
 * effective slot strength & available Trade Tokens.
 */
export function computeHexContextualActions(state: GameState, seat: number, space: MapSpace): HexContextualAction[] {
	const player = state.players[seat];
	if (!player) {
		return [];
	}

	const actions: HexContextualAction[] = [];

	// 1. Culture: Place Control Token (or Tier IV Mass Media Replace)
	{
		const slot = getFocusSlot(player, "culture");
		const card = getFocusCard(slot.cardId);
		const maxRange = card.tier >= 3 ? 2 : 1;
		if (countPlayerControlTokens(state, seat) < player.maxControlTokens) {
			for (let tokens = 0; tokens <= slot.tradeTokens; tokens += 1) {
				const slotVal = getEffectiveSlotValue(state, seat, "culture", tokens);
				if (getLegalCultureTargets(state, seat, slotVal, maxRange).some((sp) => sp.key === space.key)) {
					actions.push({
						id: "culture-place",
						kind: "culturePlace",
						focusType: "culture",
						label: "Place Control Token",
						slotValue: slotVal,
						spendTokens: tokens,
						target: cloneCoord(space.coord),
					});
					break;
				}
			}
		}
		if (card.tier >= 4) {
			for (let tokens = 0; tokens <= slot.tradeTokens; tokens += 1) {
				const slotVal = getEffectiveSlotValue(state, seat, "culture", tokens);
				if (getLegalCultureReplaceTargets(state, seat, slotVal).some((sp) => sp.key === space.key)) {
					actions.push({
						id: "culture-replace",
						kind: "cultureReplace",
						focusType: "culture",
						label: "Replace Rival Token",
						slotValue: slotVal,
						spendTokens: tokens,
						target: cloneCoord(space.coord),
					});
					break;
				}
			}
		}
	}

	// 2. Growth: Place District and/or Reinforce Token
	{
		const slot = getFocusSlot(player, "growth");
		const card = getFocusCard(slot.cardId);
		const slotVal = getEffectiveSlotValue(state, seat, "growth");
		const maxCityDist = card.tier >= 3 ? 2 : 1;
		const maxReinfDiff = card.tier >= 4 ? slotVal + 1 : slotVal;

		if (
			player.availableDistricts.length > 0 &&
			getLegalDistrictTargets(state, seat, slotVal, maxCityDist).some((sp) => sp.key === space.key)
		) {
			actions.push({
				id: "growth-district",
				kind: "growthDistrict",
				focusType: "growth",
				label: "Place District",
				slotValue: slotVal,
				spendTokens: 0,
				target: cloneCoord(space.coord),
			});
		}

		if (getLegalReinforceTargets(state, seat, maxReinfDiff).some((sp) => sp.key === space.key)) {
			actions.push({
				id: "growth-reinforce",
				kind: "growthReinforce",
				focusType: "growth",
				label: "Reinforce Token",
				slotValue: slotVal,
				spendTokens: 0,
				target: cloneCoord(space.coord),
			});
		}
	}

	// 3. Industry: Found City
	{
		const slot = getFocusSlot(player, "industry");
		const card = getFocusCard(slot.cardId);
		const slotVal = getEffectiveSlotValue(state, seat, "industry");
		if (getLegalCityTargets(state, seat, slotVal, card.tier >= 2).some((sp) => sp.key === space.key)) {
			actions.push({
				id: "industry-city",
				kind: "industryCity",
				focusType: "industry",
				label: "Found City",
				slotValue: slotVal,
				spendTokens: 0,
				target: cloneCoord(space.coord),
			});
		}
	}

	// 4. Economy: Send Caravan here / Trade with <City-State / City>
	{
		const slot = getFocusSlot(player, "economy");
		const card = getFocusCard(slot.cardId);
		const canWater =
			card.tier >= 3 || player.leader === "gitarja" || card.id === "unique_gitarja" || card.id === "unique_victoria";
		const caravans = getPlayerUnits(state, seat, "caravan");
		const sources: { src: { kind: "unit"; id: string } | { kind: "deploy"; coord: HexCoord }; start: HexCoord }[] =
			caravans.map((u) => ({ src: { kind: "unit" as const, id: u.id }, start: u.pos }));
		if (caravans.length < player.maxCaravans) {
			for (const city of getLegalDeployCities(state, seat)) {
				sources.push({ src: { kind: "deploy" as const, coord: cloneCoord(city.coord) }, start: city.coord });
			}
		}

		for (let tokens = 0; tokens <= slot.tradeTokens; tokens += 1) {
			const slotVal = getEffectiveSlotValue(state, seat, "economy", tokens);
			const maxSteps = slotVal + (card.tier >= 3 ? 2 : 1) + getMovementBonus(state, seat, "caravan", card.id);
			let bestSource: { kind: "unit"; id: string } | { kind: "deploy"; coord: HexCoord } | null = null;
			let bestPath: HexCoord[] | null = null;

			for (const candidate of sources) {
				const paths = getLegalCaravanPaths(state, seat, candidate.start, maxSteps, slotVal, canWater);
				const path = paths.get(space.key);
				if (!path) {
					continue;
				}
				if (
					!bestPath ||
					path.length < bestPath.length ||
					(path.length === bestPath.length && bestSource?.kind === "deploy" && candidate.src.kind === "unit")
				) {
					bestPath = path;
					bestSource = candidate.src;
				}
			}

			if (bestPath && bestSource) {
				let label = "Send Caravan here";
				if (space.cityState && space.cityState.conqueredBy !== seat) {
					label = `Trade with ${CITY_STATE_BY_ID[space.cityState.id].name}`;
				} else if (space.city && space.city.owner !== seat) {
					const rival = state.players[space.city.owner];
					label = `Trade with ${rival?.name ?? "Rival"}`;
				} else if (state.unexploredTileStack.length > 0 && isMapEdge(state.map, space.coord)) {
					label = "Explore with Caravan";
				}
				actions.push({
					id: "economy-caravan",
					kind: "economyCaravan",
					focusType: "economy",
					label,
					slotValue: slotVal,
					spendTokens: tokens,
					target: cloneCoord(space.coord),
					unitSource: bestSource,
					path: clonePath(bestPath),
				});
				break;
			}
		}
	}

	// 5. Military: Move Army here / Attack <target>
	{
		const slot = getFocusSlot(player, "military");
		const card = getFocusCard(slot.cardId);
		const canWater = card.tier >= 3 || player.leader === "gitarja";
		const canMtn = card.tier >= 3;
		const armies = getPlayerUnits(state, seat, "army");
		const sources: { src: { kind: "unit"; id: string } | { kind: "deploy"; coord: HexCoord }; start: HexCoord }[] =
			armies.map((u) => ({ src: { kind: "unit" as const, id: u.id }, start: u.pos }));
		if (armies.length < player.maxArmies) {
			for (const city of getLegalDeployCities(state, seat)) {
				sources.push({ src: { kind: "deploy" as const, coord: cloneCoord(city.coord) }, start: city.coord });
			}
		}

		for (let tokens = 0; tokens <= slot.tradeTokens; tokens += 1) {
			const slotVal = getEffectiveSlotValue(state, seat, "military", tokens);
			const maxSteps = slotVal + (card.tier >= 3 ? 2 : 1) + getMovementBonus(state, seat, "army", card.id);
			let bestSource: { kind: "unit"; id: string } | { kind: "deploy"; coord: HexCoord } | null = null;
			let bestPath: HexCoord[] | null = null;

			for (const candidate of sources) {
				const paths = getLegalArmyPaths(state, seat, candidate.start, maxSteps, slotVal, canWater, canMtn);
				const path = paths.get(space.key);
				if (!path) {
					continue;
				}
				if (
					!bestPath ||
					path.length < bestPath.length ||
					(path.length === bestPath.length && bestSource?.kind === "deploy" && candidate.src.kind === "unit")
				) {
					bestPath = path;
					bestSource = candidate.src;
				}
			}

			if (bestPath && bestSource) {
				const hostile =
					isHostileSpace(state, space, seat) || getUnitsAt(state, space.coord).some((u) => u.owner !== seat);
				let label = "Move Army here";
				if (hostile) {
					if (hasBarbarianAt(state, space.coord)) {
						label = "Attack Barbarian";
					} else if (space.cityState && space.cityState.conqueredBy !== seat) {
						label = `Attack ${CITY_STATE_BY_ID[space.cityState.id].name}`;
					} else if (space.fort && space.fort.owner !== seat) {
						label = "Attack Fort";
					} else if (space.city && space.city.owner !== seat) {
						const rival = state.players[space.city.owner];
						label = `Attack ${rival?.name ?? "Rival"} ${space.city.isCapital ? "Capital" : "City"}`;
					} else if (space.district && space.district.owner !== seat) {
						label = `Attack ${DISTRICTS[space.district.type].name}`;
					} else if (space.control && space.control.owner !== seat) {
						const rival = state.players[space.control.owner];
						label = `Attack ${rival?.name ?? "Rival"} Token`;
					} else {
						label = "Attack Enemy Unit";
					}
				} else if (state.unexploredTileStack.length > 0 && isMapEdge(state.map, space.coord)) {
					label = "Explore with Army";
				}
				actions.push({
					id: "military-army",
					kind: "militaryArmy",
					focusType: "military",
					label,
					slotValue: slotVal,
					spendTokens: tokens,
					target: cloneCoord(space.coord),
					unitSource: bestSource,
					path: clonePath(bestPath),
					isAttack: hostile,
				});
				break;
			}
		}
	}

	return actions;
}

export class ActionDraft {
	selectedFocus = $state<FocusType | null>(null);
	spendTokens = $state<number>(0);

	// Culture draft
	cultureMode = $state<"place" | "move" | "replace">("place");
	cultureTargets = $state<HexCoord[]>([]);
	cultureMoveFrom = $state<HexCoord | null>(null);
	cultureMoveTo = $state<HexCoord | null>(null);
	cultureReplaceTarget = $state<HexCoord | null>(null);

	// Economy draft
	caravanActions = $state<DraftUnitAction[]>([]);
	activeCaravanSource = $state<{ kind: "unit"; id: string } | { kind: "deploy"; coord: HexCoord } | null>(null);
	tradeDiplomacyType = $state<PlayerDiplomacyType>("embassy");
	tradeTokenTargets = $state<FocusType[]>(["military", "industry", "science", "culture"]);
	swapGive = $state<ResourceType | "">("");
	swapTake = $state<ResourceType | "">("");

	// Growth draft
	growthMode = $state<"district" | "reinforce">("district");
	selectedDistrictType = $state<DistrictType | null>(null);
	growthDistricts = $state<{ type: DistrictType; target: HexCoord }[]>([]);
	growthReinforce = $state<HexCoord[]>([]);

	// Industry draft
	industryMode = $state<"city" | "wonder">("city");
	cityTarget = $state<HexCoord | null>(null);
	wonderCategory = $state<WonderCategory | null>(null);
	wonderCityAt = $state<HexCoord | null>(null);
	wonderResources = $state<ResourceType[]>([]);

	// Military draft
	armyActions = $state<DraftUnitAction[]>([]);
	activeArmySource = $state<{ kind: "unit"; id: string } | { kind: "deploy"; coord: HexCoord } | null>(null);

	// Science draft
	scienceBonusTokenCard = $state<FocusType>("industry");
	scienceBonusResource = $state<ResourceType | "">("");
	scienceNukeMode = $state<boolean>(false);
	scienceNukeTarget = $state<HexCoord | null>(null);

	// Hover state for path preview
	hoveredHexKey = $state<HexKey | null>(null);

	reset(): void {
		this.selectedFocus = null;
		this.spendTokens = 0;
		this.clearDraftFields();
	}

	private clearDraftFields(): void {
		this.cultureMode = "place";
		this.cultureTargets = [];
		this.cultureMoveFrom = null;
		this.cultureMoveTo = null;
		this.cultureReplaceTarget = null;

		this.caravanActions = [];
		this.activeCaravanSource = null;
		this.tradeDiplomacyType = "embassy";
		this.tradeTokenTargets = ["military", "industry", "science", "culture"];
		this.swapGive = "";
		this.swapTake = "";

		this.growthMode = "district";
		this.selectedDistrictType = null;
		this.growthDistricts = [];
		this.growthReinforce = [];

		this.industryMode = "city";
		this.cityTarget = null;
		this.wonderCategory = null;
		this.wonderCityAt = null;
		this.wonderResources = [];

		this.armyActions = [];
		this.activeArmySource = null;

		this.scienceBonusTokenCard = "industry";
		this.scienceBonusResource = "";
		this.scienceNukeMode = false;
		this.scienceNukeTarget = null;
		this.hoveredHexKey = null;
	}

	selectFocus(state: GameState, seat: number, focus: FocusType): void {
		if (this.selectedFocus === focus) {
			this.reset();
			return;
		}
		this.selectedFocus = focus;
		this.spendTokens = 0;
		this.clearDraftFields();

		const player = state.players[seat];
		if (!player) {
			return;
		}

		// Smart defaults so the player sees glowing legal hexes immediately on click!
		if (focus === "growth") {
			if (player.availableDistricts.length > 0) {
				this.growthMode = "district";
				this.selectedDistrictType = player.availableDistricts[0] ?? null;
			} else {
				this.growthMode = "reinforce";
			}
		} else if (focus === "industry") {
			const slotVal = getEffectiveSlotValue(state, seat, "industry");
			const card = getFocusCard(getFocusSlot(player, "industry").cardId);
			const cityTargets = getLegalCityTargets(state, seat, slotVal, card.tier >= 2);
			this.industryMode = cityTargets.length > 0 ? "city" : "wonder";
			const freeCities = getPlayerCities(state, seat).filter((c) => (c.city?.wonders.length ?? 0) === 0);
			const preferred = freeCities.find((c) => !c.city?.isCapital) ?? freeCities[0];
			this.wonderCityAt = preferred?.coord ?? null;
		} else if (focus === "economy") {
			const caravans = getPlayerUnits(state, seat, "caravan");
			if (caravans.length > 0) {
				this.activeCaravanSource = { kind: "unit", id: caravans[0]!.id };
			} else {
				const dep = getLegalDeployCities(state, seat)[0];
				if (dep && caravans.length < player.maxCaravans) {
					this.activeCaravanSource = { kind: "deploy", coord: dep.coord };
				}
			}
		} else if (focus === "military") {
			const armies = getPlayerUnits(state, seat, "army");
			if (armies.length > 0) {
				this.activeArmySource = { kind: "unit", id: armies[0]!.id };
			} else {
				const dep = getLegalDeployCities(state, seat)[0];
				if (dep && armies.length < player.maxArmies) {
					this.activeArmySource = { kind: "deploy", coord: dep.coord };
				}
			}
		} else if (focus === "science") {
			const owned = player.resources;
			const availRes = ALL_RESOURCES.find((r) => state.resourceSupply[r] > 0 && !owned.includes(r));
			this.scienceBonusResource = availRes ?? "";
		}
	}

	setSpendTokens(state: GameState, seat: number, next: number): void {
		const focus = this.selectedFocus;
		if (!focus) {
			return;
		}
		const player = state.players[seat];
		if (!player) {
			return;
		}
		const max = getFocusSlot(player, focus).tradeTokens;
		const clamped = Math.max(0, Math.min(max, next));
		if (clamped !== this.spendTokens) {
			this.spendTokens = clamped;
			// Clear selected paths/targets that may no longer be valid when decreasing tokens
			if (focus === "culture") {
				this.cultureTargets = [];
				this.cultureMoveFrom = null;
				this.cultureMoveTo = null;
				this.cultureReplaceTarget = null;
			} else if (focus === "economy") {
				this.caravanActions = [];
			} else if (focus === "military") {
				this.armyActions = [];
			} else if (focus === "growth") {
				this.growthReinforce = [];
			}
		}
	}

	getEffectiveSlot(state: GameState, seat: number): number {
		const focus = this.selectedFocus;
		if (!focus) {
			return 1;
		}
		// Growth & Industry trade tokens don't shift slot value; Culture, Economy, Military, Science do
		const shift = focus === "growth" || focus === "industry" ? 0 : this.spendTokens;
		return getEffectiveSlotValue(state, seat, focus, shift);
	}

	getCultureCaps(state: GameState, seat: number): { maxRange: number; maxPlacements: number } {
		const player = state.players[seat]!;
		const card = getFocusCard(getFocusSlot(player, "culture").cardId);
		const maxRange = card.tier >= 3 ? 2 : 1;
		let maxPlacements = card.tier >= 3 ? 3 : 2;
		if (card.id === "unique_catherine_de_medici" && player.wonders.length > 0) {
			maxPlacements += 1;
		}
		return { maxRange, maxPlacements };
	}

	getGrowthCaps(
		state: GameState,
		seat: number
	): {
		maxDistricts: number;
		maxCityDist: number;
		maxReinforces: number;
		maxReinfDiff: number;
	} {
		const player = state.players[seat]!;
		const card = getFocusCard(getFocusSlot(player, "growth").cardId);
		const slotValue = getEffectiveSlotValue(state, seat, "growth");
		const maxDistricts = card.tier >= 4 ? 2 : 1;
		const maxCityDist = card.tier >= 3 ? 2 : 1;
		let csReinforceBonus = 0;
		for (const dip of player.diplomacy) {
			if (
				dip.kind === "cityState" &&
				CITY_STATE_BY_ID[dip.type as keyof typeof CITY_STATE_BY_ID]?.bonusType === "growth_reinforce"
			) {
				csReinforceBonus += 1;
			}
		}
		const baseReinforceCap =
			card.tier === 1
				? this.growthDistricts.length > 0
					? this.spendTokens
					: 1 + this.spendTokens
				: card.tier === 2
					? (this.growthDistricts.length > 0 ? 1 : 2) + this.spendTokens
					: 2 + this.spendTokens;
		return {
			maxDistricts,
			maxCityDist,
			maxReinforces: baseReinforceCap + csReinforceBonus,
			maxReinfDiff: card.tier >= 4 ? slotValue + 1 : slotValue,
		};
	}

	getCaravanReachable(state: GameState, seat: number): Map<HexKey, HexCoord[]> {
		const src = this.activeCaravanSource;
		if (!src) {
			return new Map();
		}
		const player = state.players[seat]!;
		const card = getFocusCard(getFocusSlot(player, "economy").cardId);
		const slotValue = this.getEffectiveSlot(state, seat);
		const canWater =
			card.tier >= 3 || player.leader === "gitarja" || card.id === "unique_gitarja" || card.id === "unique_victoria";
		const maxSteps = slotValue + (card.tier >= 3 ? 2 : 1) + getMovementBonus(state, seat, "caravan", card.id);
		const start = src.kind === "unit" ? state.units.find((u) => u.id === src.id)?.pos : src.coord;
		if (!start) {
			return new Map();
		}
		return getLegalCaravanPaths(state, seat, start, maxSteps, slotValue, canWater);
	}

	getArmyReachable(state: GameState, seat: number): Map<HexKey, HexCoord[]> {
		const src = this.activeArmySource;
		if (!src) {
			return new Map();
		}
		const player = state.players[seat]!;
		const card = getFocusCard(getFocusSlot(player, "military").cardId);
		const slotValue = this.getEffectiveSlot(state, seat);
		const canWater = card.tier >= 3 || player.leader === "gitarja";
		const canMtn = card.tier >= 3;
		const maxSteps = slotValue + (card.tier >= 3 ? 2 : 1) + getMovementBonus(state, seat, "army", card.id);
		const start = src.kind === "unit" ? state.units.find((u) => u.id === src.id)?.pos : src.coord;
		if (!start) {
			return new Map();
		}
		return getLegalArmyPaths(state, seat, start, maxSteps, slotValue, canWater, canMtn);
	}

	computeHighlights(state: GameState, seat: number): Map<HexKey, HexHighlight> {
		const map = new Map<HexKey, HexHighlight>();
		const focus = this.selectedFocus;
		const player = state.players[seat];
		if (!focus || !player) {
			return map;
		}
		const slotValue = this.getEffectiveSlot(state, seat);
		const card = getFocusCard(getFocusSlot(player, focus).cardId);

		if (focus === "culture") {
			if (this.cultureMode === "place") {
				const { maxRange, maxPlacements } = this.getCultureCaps(state, seat);
				const placedKeys = new Set(this.cultureTargets.map(hexKey));
				for (const t of this.cultureTargets) {
					map.set(hexKey(t), { kind: "selected", label: "PLACE" });
				}
				if (
					this.cultureTargets.length < maxPlacements &&
					countPlayerControlTokens(state, seat) + this.cultureTargets.length < player.maxControlTokens
				) {
					const legal = getLegalCultureTargets(state, seat, slotValue, maxRange, placedKeys);
					for (const sp of legal) {
						if (!map.has(sp.key)) {
							map.set(sp.key, { kind: "target" });
						}
					}
				}
			} else if (this.cultureMode === "move" && card.tier >= 2) {
				if (!this.cultureMoveFrom) {
					for (const sp of Object.values(state.map)) {
						if (sp.control?.owner === seat) {
							map.set(sp.key, { kind: "target", label: "PICK" });
						}
					}
				} else {
					map.set(hexKey(this.cultureMoveFrom), { kind: "selected", label: "FROM" });
					if (this.cultureMoveTo) {
						map.set(hexKey(this.cultureMoveTo), { kind: "selected", label: "TO" });
					}
					for (const sp of Object.values(state.map)) {
						if (
							sp.terrain !== "water" &&
							!sp.city &&
							!sp.cityState &&
							!sp.district &&
							!sp.fort &&
							!sp.control &&
							!hasBarbarianAt(state, sp.coord) &&
							getTerrainDifficulty(player, sp.terrain) <= slotValue
						) {
							if (!map.has(sp.key)) {
								map.set(sp.key, { kind: "move" });
							}
						}
					}
				}
			} else if (this.cultureMode === "replace" && card.tier >= 4) {
				if (this.cultureReplaceTarget) {
					map.set(hexKey(this.cultureReplaceTarget), { kind: "selected", label: "REPLACE" });
				}
				for (const sp of getLegalCultureReplaceTargets(state, seat, slotValue)) {
					if (!map.has(sp.key)) {
						map.set(sp.key, { kind: "replace", label: "RIVAL" });
					}
				}
			}
		} else if (focus === "economy") {
			for (const act of this.caravanActions) {
				const end = act.path[act.path.length - 1];
				if (end) {
					map.set(hexKey(end), { kind: "selected", label: "DEST" });
				}
			}
			const maxCaravans = card.tier >= 2 ? 2 : 1;
			if (this.caravanActions.length < maxCaravans) {
				const paths = this.getCaravanReachable(state, seat);
				for (const [k] of paths) {
					const sp = state.map[k];
					if (!sp || map.has(k)) {
						continue;
					}
					if ((sp.city && sp.city.owner !== seat) || (sp.cityState && sp.cityState.conqueredBy !== seat)) {
						map.set(k, { kind: "trade", label: "TRADE" });
					} else if (state.unexploredTileStack.length > 0 && isMapEdge(state.map, sp.coord)) {
						map.set(k, { kind: "explore", label: "EXPLORE" });
					} else {
						map.set(k, { kind: "move" });
					}
				}
			}
		} else if (focus === "growth") {
			const caps = this.getGrowthCaps(state, seat);
			for (const d of this.growthDistricts) {
				map.set(hexKey(d.target), { kind: "selected", label: d.type.slice(0, 4).toUpperCase() });
			}
			for (const r of this.growthReinforce) {
				map.set(hexKey(r), { kind: "selected", label: "SHIELD" });
			}
			if (this.growthMode === "district") {
				if (this.growthDistricts.length < caps.maxDistricts && this.selectedDistrictType) {
					const legal = getLegalDistrictTargets(state, seat, slotValue, caps.maxCityDist);
					for (const sp of legal) {
						if (!map.has(sp.key)) {
							map.set(sp.key, { kind: "target", label: "BUILD" });
						}
					}
				}
			} else {
				if (this.growthReinforce.length < caps.maxReinforces) {
					const legal = getLegalReinforceTargets(state, seat, caps.maxReinfDiff);
					for (const sp of legal) {
						if (!map.has(sp.key)) {
							map.set(sp.key, { kind: "target", label: "REINF" });
						}
					}
				}
			}
		} else if (focus === "industry") {
			if (this.cityTarget) {
				map.set(hexKey(this.cityTarget), { kind: "selected", label: "CITY" });
			}
			if (this.industryMode === "city") {
				for (const sp of getLegalCityTargets(state, seat, slotValue, card.tier >= 2)) {
					if (!map.has(sp.key)) {
						map.set(sp.key, { kind: "target", label: "CITY" });
					}
				}
			} else if (this.wonderCategory) {
				for (const sp of getPlayerCities(state, seat)) {
					if ((sp.city?.wonders.length ?? 0) > 0) {
						continue;
					}
					const isSel = this.wonderCityAt && hexKey(this.wonderCityAt) === sp.key;
					map.set(sp.key, { kind: isSel ? "selected" : "target", label: isSel ? "WONDER" : "HOUSE" });
				}
			}
		} else if (focus === "military") {
			for (const act of this.armyActions) {
				const end = act.path[act.path.length - 1];
				if (end) {
					map.set(hexKey(end), { kind: "selected", label: "ORDER" });
				}
			}
			const maxArmies = card.tier >= 2 ? 2 : 1;
			const hasCombatQueued = this.armyActions.some((act) => {
				const end = act.path[act.path.length - 1];
				const sp = end ? state.map[hexKey(end)] : undefined;
				return sp
					? isHostileSpace(state, sp, seat) || getUnitsAt(state, sp.coord).some((u) => u.owner !== seat)
					: false;
			});
			if (this.armyActions.length < maxArmies) {
				const paths = this.getArmyReachable(state, seat);
				for (const [k] of paths) {
					const sp = state.map[k];
					if (!sp || map.has(k)) {
						continue;
					}
					const hostile = isHostileSpace(state, sp, seat) || getUnitsAt(state, sp.coord).some((u) => u.owner !== seat);
					if (hostile) {
						if (!hasCombatQueued) {
							map.set(k, { kind: "attack", label: "ATTACK" });
						}
					} else if (state.unexploredTileStack.length > 0 && isMapEdge(state.map, sp.coord)) {
						map.set(k, { kind: "explore", label: "EXPLORE" });
					} else {
						map.set(k, { kind: "move" });
					}
				}
			}
		} else if (focus === "science" && card.tier >= 4 && this.scienceNukeMode) {
			if (this.scienceNukeTarget) {
				map.set(hexKey(this.scienceNukeTarget), { kind: "selected", label: "STRIKE" });
			}
			const friendly = Object.values(state.map).filter((sp) => isFriendlySpace(sp, seat));
			for (const sp of Object.values(state.map)) {
				if (sp.city?.isCapital) {
					continue;
				}
				if (friendly.some((f) => hexDistance(f.coord, sp.coord) <= 3)) {
					if (!map.has(sp.key)) {
						map.set(sp.key, { kind: "nuke" });
					}
				}
			}
		}

		return map;
	}

	computePiecePreviews(state: GameState, seat: number): ActionPiecePreview[] {
		return computeActionPiecePreviews(state, seat, this);
	}

	computePreviewPath(state: GameState, seat: number): HexCoord[] {
		const focus = this.selectedFocus;
		if (focus === "economy") {
			if (this.hoveredHexKey) {
				const paths = this.getCaravanReachable(state, seat);
				const hoveredPath = paths.get(this.hoveredHexKey);
				const src = this.activeCaravanSource;
				if (hoveredPath && src) {
					const start = src.kind === "unit" ? state.units.find((u) => u.id === src.id)?.pos : src.coord;
					if (start) {
						return [start, ...hoveredPath];
					}
				}
			}
			const last = this.caravanActions[this.caravanActions.length - 1];
			if (last) {
				const start = last.unitId ? state.units.find((u) => u.id === last.unitId)?.pos : last.deployAt;
				if (start) {
					return [start, ...last.path];
				}
			}
		} else if (focus === "military") {
			if (this.hoveredHexKey) {
				const paths = this.getArmyReachable(state, seat);
				const hoveredPath = paths.get(this.hoveredHexKey);
				const src = this.activeArmySource;
				if (hoveredPath && src) {
					const start = src.kind === "unit" ? state.units.find((u) => u.id === src.id)?.pos : src.coord;
					if (start) {
						return [start, ...hoveredPath];
					}
				}
			}
			const last = this.armyActions[this.armyActions.length - 1];
			if (last) {
				const start = last.unitId ? state.units.find((u) => u.id === last.unitId)?.pos : last.deployAt;
				if (start) {
					return [start, ...last.path];
				}
			}
		}
		return [];
	}

	handleHexClick(state: GameState, seat: number, space: MapSpace): boolean {
		const focus = this.selectedFocus;
		const player = state.players[seat];
		if (!focus || !player) {
			return false;
		}
		const slotValue = this.getEffectiveSlot(state, seat);
		const card = getFocusCard(getFocusSlot(player, focus).cardId);

		if (focus === "culture") {
			if (this.cultureMode === "place") {
				const existingIdx = this.cultureTargets.findIndex((c) => hexKey(c) === space.key);
				if (existingIdx >= 0) {
					// Trim from this index onward so chained range validity is always preserved
					this.cultureTargets = this.cultureTargets.slice(0, existingIdx);
					return true;
				}
				const { maxRange, maxPlacements } = this.getCultureCaps(state, seat);
				if (this.cultureTargets.length >= maxPlacements) {
					return false;
				}
				const placedKeys = new Set(this.cultureTargets.map(hexKey));
				const legal = getLegalCultureTargets(state, seat, slotValue, maxRange, placedKeys);
				if (legal.some((sp) => sp.key === space.key)) {
					this.cultureTargets = [...this.cultureTargets, space.coord];
					return true;
				}
				return false;
			}
			if (this.cultureMode === "move" && card.tier >= 2) {
				if (!this.cultureMoveFrom) {
					if (space.control?.owner === seat) {
						this.cultureMoveFrom = space.coord;
						this.cultureMoveTo = null;
						return true;
					}
					return false;
				}
				if (hexKey(this.cultureMoveFrom) === space.key) {
					this.cultureMoveFrom = null;
					this.cultureMoveTo = null;
					return true;
				}
				if (
					space.terrain !== "water" &&
					!space.city &&
					!space.cityState &&
					!space.district &&
					!space.fort &&
					!space.control &&
					!hasBarbarianAt(state, space.coord) &&
					getTerrainDifficulty(player, space.terrain) <= slotValue
				) {
					this.cultureMoveTo = this.cultureMoveTo && hexKey(this.cultureMoveTo) === space.key ? null : space.coord;
					return true;
				}
				return false;
			}
			if (this.cultureMode === "replace" && card.tier >= 4) {
				if (this.cultureReplaceTarget && hexKey(this.cultureReplaceTarget) === space.key) {
					this.cultureReplaceTarget = null;
					return true;
				}
				const legal = getLegalCultureReplaceTargets(state, seat, slotValue);
				if (legal.some((sp) => sp.key === space.key)) {
					this.cultureReplaceTarget = space.coord;
					return true;
				}
				return false;
			}
		} else if (focus === "economy") {
			const maxCaravans = card.tier >= 2 ? 2 : 1;
			const queuedIndex = this.caravanActions.findIndex((action) => {
				const end = action.path.at(-1) ?? action.deployAt;
				return end && hexKey(end) === space.key;
			});
			if (queuedIndex >= 0 && (!this.activeCaravanSource || this.caravanActions.length >= maxCaravans)) {
				const removed = this.caravanActions[queuedIndex]!;
				this.caravanActions = this.caravanActions.filter((_, index) => index !== queuedIndex);
				this.activeCaravanSource = removed.unitId
					? { kind: "unit", id: removed.unitId }
					: removed.deployAt
						? { kind: "deploy", coord: removed.deployAt }
						: null;
				return true;
			}
			if (this.caravanActions.length >= maxCaravans || !this.activeCaravanSource) {
				return false;
			}
			const paths = this.getCaravanReachable(state, seat);
			const chosen = paths.get(space.key);
			if (!chosen) {
				return false;
			}
			const action: DraftUnitAction =
				this.activeCaravanSource.kind === "unit"
					? { unitId: this.activeCaravanSource.id, path: chosen, tradeDiplomacyType: this.tradeDiplomacyType }
					: { deployAt: this.activeCaravanSource.coord, path: chosen, tradeDiplomacyType: this.tradeDiplomacyType };
			this.caravanActions = [...this.caravanActions, action];
			// Select next available caravan if Tier II+ allows 2nd caravan
			this.advanceNextCaravanSource(state, seat);
			return true;
		} else if (focus === "growth") {
			const caps = this.getGrowthCaps(state, seat);
			if (this.growthMode === "district") {
				const existingIdx = this.growthDistricts.findIndex((d) => hexKey(d.target) === space.key);
				if (existingIdx >= 0) {
					this.growthDistricts = this.growthDistricts.filter((_, i) => i !== existingIdx);
					return true;
				}
				if (!this.selectedDistrictType || this.growthDistricts.length >= caps.maxDistricts) {
					return false;
				}
				const alreadyUsedType = this.growthDistricts.some((d) => d.type === this.selectedDistrictType);
				if (alreadyUsedType) {
					return false;
				}
				const legal = getLegalDistrictTargets(state, seat, slotValue, caps.maxCityDist);
				if (legal.some((sp) => sp.key === space.key)) {
					this.growthDistricts = [...this.growthDistricts, { type: this.selectedDistrictType, target: space.coord }];
					// On Tier I with 0 trade tokens, placing a district replaces reinforce
					if (card.tier === 1 && this.spendTokens === 0) {
						this.growthReinforce = [];
					}
					// Pick next available district type automatically
					const used = new Set(this.growthDistricts.map((d) => d.type));
					this.selectedDistrictType = player.availableDistricts.find((t) => !used.has(t)) ?? null;
					return true;
				}
				return false;
			} else {
				const existingIdx = this.growthReinforce.findIndex((c) => hexKey(c) === space.key);
				if (existingIdx >= 0) {
					this.growthReinforce = this.growthReinforce.filter((_, i) => i !== existingIdx);
					return true;
				}
				if (card.tier === 1 && this.spendTokens === 0 && this.growthDistricts.length > 0) {
					this.growthDistricts = [];
				}
				const updatedCaps = this.getGrowthCaps(state, seat);
				if (this.growthReinforce.length >= updatedCaps.maxReinforces) {
					return false;
				}
				const legal = getLegalReinforceTargets(state, seat, updatedCaps.maxReinfDiff);
				if (legal.some((sp) => sp.key === space.key)) {
					this.growthReinforce = [...this.growthReinforce, space.coord];
					return true;
				}
				return false;
			}
		} else if (focus === "industry") {
			if (this.industryMode === "city") {
				if (this.cityTarget && hexKey(this.cityTarget) === space.key) {
					this.cityTarget = null;
					return true;
				}
				const legal = getLegalCityTargets(state, seat, slotValue, card.tier >= 2);
				if (legal.some((sp) => sp.key === space.key)) {
					this.cityTarget = space.coord;
					if (card.tier < 4 && this.wonderCategory !== null) {
						// A city-only action must not inherit the automatically selected Wonder payment.
						this.wonderCategory = null;
						this.wonderResources = [];
						this.wonderCityAt = null;
						this.spendTokens = 0;
					}
					return true;
				}
				return false;
			} else if (space.city?.owner === seat && space.city.wonders.length === 0) {
				this.wonderCityAt = space.coord;
				return true;
			}
		} else if (focus === "military") {
			const maxArmies = card.tier >= 2 ? 2 : 1;
			const queuedIndex = this.armyActions.findIndex((action) => {
				const end = action.path.at(-1) ?? action.deployAt;
				return end && hexKey(end) === space.key;
			});
			if (queuedIndex >= 0 && (!this.activeArmySource || this.armyActions.length >= maxArmies)) {
				const removed = this.armyActions[queuedIndex]!;
				this.armyActions = this.armyActions.filter((_, index) => index !== queuedIndex);
				this.activeArmySource = removed.unitId
					? { kind: "unit", id: removed.unitId }
					: removed.deployAt
						? { kind: "deploy", coord: removed.deployAt }
						: null;
				return true;
			}
			if (this.armyActions.length >= maxArmies || !this.activeArmySource) {
				return false;
			}
			const paths = this.getArmyReachable(state, seat);
			const chosen = paths.get(space.key);
			if (!chosen) {
				return false;
			}
			const hostile =
				isHostileSpace(state, space, seat) || getUnitsAt(state, space.coord).some((u) => u.owner !== seat);
			const hasCombatQueued = this.armyActions.some((act) => {
				const end = act.path[act.path.length - 1];
				const sp = end ? state.map[hexKey(end)] : undefined;
				return sp
					? isHostileSpace(state, sp, seat) || getUnitsAt(state, sp.coord).some((u) => u.owner !== seat)
					: false;
			});
			if (hostile && hasCombatQueued) {
				return false;
			}
			const action: DraftUnitAction =
				this.activeArmySource.kind === "unit"
					? { unitId: this.activeArmySource.id, path: chosen }
					: { deployAt: this.activeArmySource.coord, path: chosen };
			this.armyActions = [...this.armyActions, action];
			this.advanceNextArmySource(state, seat);
			return true;
		} else if (focus === "science" && card.tier >= 4 && this.scienceNukeMode) {
			if (space.city?.isCapital) {
				return false;
			}
			const friendly = Object.values(state.map).filter((sp) => isFriendlySpace(sp, seat));
			if (friendly.some((f) => hexDistance(f.coord, space.coord) <= 3)) {
				this.scienceNukeTarget =
					this.scienceNukeTarget && hexKey(this.scienceNukeTarget) === space.key ? null : space.coord;
				return true;
			}
		}

		return false;
	}

	private advanceNextCaravanSource(state: GameState, seat: number): void {
		const player = state.players[seat]!;
		const usedIds = new Set(this.caravanActions.map((a) => a.unitId).filter((id): id is string => Boolean(id)));
		const deployedCount = this.caravanActions.filter((a) => a.deployAt !== undefined).length;
		const existing = getPlayerUnits(state, seat, "caravan");
		const nextUnit = existing.find((u) => !usedIds.has(u.id));
		if (nextUnit) {
			this.activeCaravanSource = { kind: "unit", id: nextUnit.id };
			return;
		}
		const dep = getLegalDeployCities(state, seat)[0];
		if (dep && existing.length + deployedCount < player.maxCaravans) {
			this.activeCaravanSource = { kind: "deploy", coord: dep.coord };
			return;
		}
		this.activeCaravanSource = null;
	}

	private advanceNextArmySource(state: GameState, seat: number): void {
		const player = state.players[seat]!;
		const usedIds = new Set(this.armyActions.map((a) => a.unitId).filter((id): id is string => Boolean(id)));
		const deployedCount = this.armyActions.filter((a) => a.deployAt !== undefined).length;
		const existing = getPlayerUnits(state, seat, "army");
		const nextUnit = existing.find((u) => !usedIds.has(u.id));
		if (nextUnit) {
			this.activeArmySource = { kind: "unit", id: nextUnit.id };
			return;
		}
		const dep = getLegalDeployCities(state, seat)[0];
		if (dep && existing.length + deployedCount < player.maxArmies) {
			this.activeArmySource = { kind: "deploy", coord: dep.coord };
			return;
		}
		this.activeArmySource = null;
	}

	/**
	 * Map-first contextual activation: immediately selects the Focus Card and pre-populates
	 * the hex target or shortest Caravan/Army path so ActionTray is ready for 1-click Confirm.
	 */
	activateFromHexAction(state: GameState, seat: number, action: HexContextualAction): void {
		const player = state.players[seat];
		if (!player) {
			return;
		}
		this.reset();
		this.selectFocus(state, seat, action.focusType);
		this.spendTokens = Math.max(0, Math.min(getFocusSlot(player, action.focusType).tradeTokens, action.spendTokens));

		switch (action.kind) {
			case "culturePlace":
				this.cultureMode = "place";
				this.cultureTargets = [cloneCoord(action.target)];
				break;
			case "cultureReplace":
				this.cultureMode = "replace";
				this.cultureReplaceTarget = cloneCoord(action.target);
				break;
			case "growthDistrict": {
				this.growthMode = "district";
				const distType = this.selectedDistrictType ?? player.availableDistricts[0] ?? null;
				if (distType) {
					this.growthDistricts = [{ type: distType, target: cloneCoord(action.target) }];
					this.growthReinforce = [];
					const used = new Set(this.growthDistricts.map((d) => d.type));
					this.selectedDistrictType = player.availableDistricts.find((t) => !used.has(t)) ?? null;
				}
				break;
			}
			case "growthReinforce":
				this.growthMode = "reinforce";
				this.growthDistricts = [];
				this.growthReinforce = [cloneCoord(action.target)];
				break;
			case "industryCity":
				this.industryMode = "city";
				this.cityTarget = cloneCoord(action.target);
				break;
			case "economyCaravan":
				if (action.unitSource && action.path && action.path.length > 0) {
					const unitAction: DraftUnitAction =
						action.unitSource.kind === "unit"
							? {
									unitId: action.unitSource.id,
									path: clonePath(action.path),
									tradeDiplomacyType: this.tradeDiplomacyType,
								}
							: {
									deployAt: cloneCoord(action.unitSource.coord),
									path: clonePath(action.path),
									tradeDiplomacyType: this.tradeDiplomacyType,
								};
					this.caravanActions = [unitAction];
					this.advanceNextCaravanSource(state, seat);
				}
				break;
			case "militaryArmy":
				if (action.unitSource && action.path && action.path.length > 0) {
					const unitAction: DraftUnitAction =
						action.unitSource.kind === "unit"
							? { unitId: action.unitSource.id, path: clonePath(action.path) }
							: { deployAt: cloneCoord(action.unitSource.coord), path: clonePath(action.path) };
					this.armyActions = [unitAction];
					this.advanceNextArmySource(state, seat);
				}
				break;
		}
	}

	/**
	 * Direct Wonder Build shortcut (from World Wonders drawer or Hex Resource inspector):
	 * opens Industry in Wonder mode with a Wonder-less City and an affordable payment.
	 * Preserve ordinary Resources first, then minimize Trade Tokens and overpayment.
	 */
	activateBuildWonder(state: GameState, seat: number, category: WonderCategory): void {
		const player = state.players[seat];
		if (!player) {
			return;
		}
		this.reset();
		this.selectFocus(state, seat, "industry");
		this.industryMode = "wonder";
		this.cityTarget = null;
		this.selectWonderCategory(state, seat, category);
	}

	/** Direct Tech Dial shortcut: opens Science Focus Card in ActionTray ready for 1-click Confirm. */
	activateScience(state: GameState, seat: number): void {
		this.reset();
		this.selectFocus(state, seat, "science");
	}

	selectWonderCategory(state: GameState, seat: number, cat: WonderCategory): void {
		if (this.wonderCategory === cat) {
			this.wonderCategory = null;
			this.wonderResources = [];
			this.spendTokens = 0;
			return;
		}
		this.wonderCategory = cat;
		const player = state.players[seat]!;
		const card = getFocusCard(getFocusSlot(player, "industry").cardId);
		if (card.tier < 4) {
			this.cityTarget = null;
		}
		// Default to a non-wasteful affordable payment; the player can edit it below.
		const slot = getFocusSlot(player, "industry");
		const payment = chooseWonderPayment(
			state,
			seat,
			cat,
			getEffectiveSlotValue(state, seat, "industry"),
			slot.cardId,
			slot.tradeTokens
		);
		this.wonderResources = payment?.spendResources ?? [];
		this.spendTokens = payment?.spendTokens ?? 0;
		if (!this.wonderCityAt) {
			const freeCities = getPlayerCities(state, seat).filter((c) => (c.city?.wonders.length ?? 0) === 0);
			const best = freeCities.find((c) => !c.city?.isCapital) ?? freeCities[0];
			this.wonderCityAt = best?.coord ?? null;
		}
	}

	cycleWonderCity(state: GameState, seat: number): void {
		const freeCities = getPlayerCities(state, seat).filter((c) => (c.city?.wonders.length ?? 0) === 0);
		if (freeCities.length === 0) {
			this.wonderCityAt = null;
			return;
		}
		const curKey = this.wonderCityAt ? hexKey(this.wonderCityAt) : null;
		const idx = curKey ? freeCities.findIndex((c) => c.key === curKey) : -1;
		this.wonderCityAt = freeCities[(idx + 1) % freeCities.length]!.coord;
	}

	toggleWonderResource(state: GameState, seat: number, res: ResourceType): void {
		const wId = this.wonderCategory ? state.wonderMarket[this.wonderCategory].wonderId : null;
		if (!wId || !WONDER_BY_ID[wId]?.resources.includes(res)) {
			return;
		}
		const controlled = getPlayerControlledResources(state, seat);
		const ownedCount = controlled.filter((r) => r === res).length;
		const selectedCount = this.wonderResources.filter((r) => r === res).length;
		if (selectedCount < ownedCount) {
			this.wonderResources = [...this.wonderResources, res];
		} else {
			this.wonderResources = this.wonderResources.filter((r) => r !== res);
		}
	}

	canConfirm(state: GameState, seat: number): boolean {
		const focus = this.selectedFocus;
		const player = state.players[seat];
		if (!focus || !player) {
			return false;
		}
		switch (focus) {
			case "culture":
				// Culture is always legal (even with 0 targets if board is full), or when targets/move/replace chosen
				return true;
			case "economy":
				return this.caravanActions.length > 0;
			case "growth":
				return this.growthDistricts.length > 0 || this.growthReinforce.length > 0;
			case "industry": {
				const hasCity = this.cityTarget !== null;
				if (!this.wonderCategory) {
					return hasCity;
				}
				const slotVal = getEffectiveSlotValue(state, seat, "industry");
				const slot = getFocusSlot(player, "industry");
				const prod = computeWonderProduction(
					state,
					seat,
					this.wonderCategory,
					slotVal,
					slot.cardId,
					this.wonderResources,
					this.spendTokens
				);
				return (
					prod.affordable &&
					this.wonderCityAt !== null &&
					getPlayerCities(state, seat).some(
						(city) => city.key === hexKey(this.wonderCityAt!) && city.city?.wonders.length === 0
					)
				);
			}
			case "military":
				return this.armyActions.length > 0;
			case "science":
				return true;
		}
	}

	buildMove(state: GameState, seat: number): Move | null {
		const focus = this.selectedFocus;
		const player = state.players[seat];
		if (!focus || !player || !this.canConfirm(state, seat)) {
			return null;
		}
		const card = getFocusCard(getFocusSlot(player, focus).cardId);
		const tok = this.spendTokens > 0 ? { spendTokens: this.spendTokens } : {};

		switch (focus) {
			case "culture": {
				const targets = $state.snapshot(this.cultureTargets).map(cloneCoord);
				const moveFrom = this.cultureMoveFrom ? cloneCoord($state.snapshot(this.cultureMoveFrom)) : null;
				const moveTo = this.cultureMoveTo ? cloneCoord($state.snapshot(this.cultureMoveTo)) : null;
				const replaceTarget = this.cultureReplaceTarget ? cloneCoord($state.snapshot(this.cultureReplaceTarget)) : null;
				return {
					type: "playCulture",
					targets,
					...(moveFrom && moveTo ? { moveFrom, moveTo } : {}),
					...(replaceTarget ? { replaceTarget } : {}),
					...tok,
				};
			}
			case "economy": {
				const actions = $state.snapshot(this.caravanActions);
				const dipType = this.tradeDiplomacyType;
				const tokenTargets = [...$state.snapshot(this.tradeTokenTargets)];
				return {
					type: "playEconomy",
					caravanActions: actions.map((a) => {
						const end = a.path[a.path.length - 1];
						const endSp = end ? state.map[hexKey(end)] : undefined;
						const isRival = endSp?.city !== undefined && endSp.city.owner !== seat;
						return {
							...(a.unitId ? { caravanId: a.unitId } : {}),
							...(a.deployAt ? { deployAt: cloneCoord(a.deployAt) } : {}),
							path: clonePath(a.path),
							...(isRival ? { tradeDiplomacyType: dipType, tradeTokenTargets: tokenTargets } : {}),
						};
					}),
					...(card.tier >= 3 && this.swapGive && this.swapTake
						? { swapResourceGive: this.swapGive, swapResourceTake: this.swapTake }
						: {}),
					...tok,
				};
			}
			case "growth": {
				const districts = $state
					.snapshot(this.growthDistricts)
					.map((d) => ({ type: d.type, target: cloneCoord(d.target) }));
				const reinforceTargets = $state.snapshot(this.growthReinforce).map(cloneCoord);
				return {
					type: "playGrowth",
					...(districts.length > 0 ? { districts } : {}),
					...(reinforceTargets.length > 0 ? { reinforceTargets } : {}),
					...tok,
				};
			}
			case "industry": {
				const buildCityAt = this.cityTarget ? cloneCoord($state.snapshot(this.cityTarget)) : null;
				const wonderCityAt = this.wonderCityAt ? cloneCoord($state.snapshot(this.wonderCityAt)) : null;
				const spendResources = [...$state.snapshot(this.wonderResources)];
				return {
					type: "playIndustry",
					...(buildCityAt ? { buildCityAt } : {}),
					...(this.wonderCategory
						? {
								buildWonderCategory: this.wonderCategory,
								...(wonderCityAt ? { wonderCityAt } : {}),
								spendResources,
								...tok,
							}
						: {}),
				};
			}
			case "military": {
				const actions = $state.snapshot(this.armyActions);
				return {
					type: "playMilitary",
					armyActions: actions.map((a) => ({
						...(a.unitId ? { armyId: a.unitId } : {}),
						...(a.deployAt ? { deployAt: cloneCoord(a.deployAt) } : {}),
						path: clonePath(a.path),
					})),
					...tok,
				};
			}
			case "science": {
				const nukeTarget = this.scienceNukeTarget ? cloneCoord($state.snapshot(this.scienceNukeTarget)) : null;
				return {
					type: "playScience",
					...tok,
					...(card.tier === 2 ? { bonusTokenCard: this.scienceBonusTokenCard } : {}),
					...(card.tier === 3 && this.scienceBonusResource ? { bonusResource: this.scienceBonusResource } : {}),
					...(card.tier >= 4 && nukeTarget ? { nukeTarget } : {}),
				};
			}
		}
	}
}

/**
 * Pure helper explaining in plain English why `coord` cannot currently be targeted
 * by the active Focus Card action in `draft`. Returns `null` when no Focus Card
 * action is active or when `coord` IS a valid / selected target.
 */
export function explainHexBlocker(
	state: GameState,
	playerIndex: number,
	draft: ActionDraft,
	coord: HexCoord
): string | null {
	const focus = draft.selectedFocus;
	const player = state.players[playerIndex];
	const space = state.map[hexKey(coord)];
	if (!focus || !player || !space) {
		return null;
	}

	const highlights = draft.computeHighlights(state, playerIndex);
	if (highlights.has(space.key)) {
		return null;
	}

	const slotValue = draft.getEffectiveSlot(state, playerIndex);
	const card = getFocusCard(getFocusSlot(player, focus).cardId);
	const diff = getTerrainDifficulty(player, space.terrain);

	if (focus === "industry") {
		if (draft.industryMode === "city") {
			if (countPlayerCities(state, playerIndex) >= player.maxCities) {
				return `City limit reached (max ${player.maxCities} Cities)`;
			}
			if (space.terrain === "water") {
				return "Water is impassable here";
			}
			if (space.terrain === "naturalWonder") {
				return "Cannot build a City on a Natural Wonder";
			}
			if (space.resource) {
				return "Collect the Resource before building a City here";
			}
			if (space.city) {
				return "Already occupied by a City";
			}
			if (space.cityState) {
				return "Occupied by a City-State";
			}
			if (space.district) {
				return "Occupied by a District";
			}
			if (space.fort) {
				return "Occupied by a Fort";
			}
			if (space.control && space.control.owner !== playerIndex) {
				return "Occupied by a rival Control Token";
			}
			if (hasBarbarianAt(state, space.coord)) {
				return "Blocked by a Barbarian";
			}

			// Check dist < 2 adjacency blockers (Forts, Cities, City-States, Natural Wonders)
			const neighbors = hexNeighbors(space.coord)
				.map((n) => state.map[hexKey(n)])
				.filter((n): n is MapSpace => n !== undefined);
			if (neighbors.some((n) => n.fort !== undefined)) {
				return "Adjacent to a Fort";
			}
			if (neighbors.some((n) => n.city !== undefined || n.cityState !== undefined)) {
				return "Adjacent to a City or City-State";
			}
			if (neighbors.some((n) => n.terrain === "naturalWonder")) {
				return "Adjacent to a Natural Wonder";
			}

			if (diff > slotValue) {
				return `Terrain difficulty ${diff} exceeds Slot ${slotValue}`;
			}

			const rawDist = distanceToNearestFriendlySpace(state, playerIndex, space.coord);
			if (rawDist > 2) {
				return "Must be within 2 spaces of friendly territory";
			}
			return "Blocked by Water, Barbarian, or high terrain along path";
		}

		// Industry Wonder mode
		if (draft.wonderCategory && space.city?.owner !== playerIndex) {
			return "Select one of your Cities to house this World Wonder";
		}
		return null;
	}

	if (focus === "culture") {
		if (draft.cultureMode === "place") {
			const { maxRange, maxPlacements } = draft.getCultureCaps(state, playerIndex);
			if (countPlayerControlTokens(state, playerIndex) + draft.cultureTargets.length >= player.maxControlTokens) {
				return `Control Token pool (${player.maxControlTokens}) exhausted`;
			}
			if (draft.cultureTargets.length >= maxPlacements) {
				return `Already selected ${maxPlacements}/${maxPlacements} Control Token placements`;
			}
			if (space.terrain === "water") {
				return "Water is impassable here";
			}
			if (space.city) {
				return "Already occupied by a City";
			}
			if (space.cityState) {
				return "Occupied by a City-State";
			}
			if (space.district) {
				return "Occupied by a District";
			}
			if (space.fort) {
				return "Occupied by a Fort";
			}
			if (space.control?.owner === playerIndex) {
				return "Already controlled by you";
			}
			if (space.control) {
				return "Occupied by a rival Control Token";
			}
			if (hasBarbarianAt(state, space.coord)) {
				return "Blocked by a Barbarian";
			}
			if (diff > slotValue) {
				return `Terrain difficulty ${diff} exceeds Slot ${slotValue}`;
			}
			return `Out of range (must be within ${maxRange} ${maxRange === 1 ? "space" : "spaces"} of friendly territory)`;
		}

		if (draft.cultureMode === "move" && card.tier >= 2) {
			if (!draft.cultureMoveFrom) {
				return "Select one of your Control Tokens to relocate";
			}
			if (space.terrain === "water") {
				return "Water is impassable here";
			}
			if (space.city || space.cityState || space.district || space.fort || space.control) {
				return "Destination hex is already occupied";
			}
			if (hasBarbarianAt(state, space.coord)) {
				return "Blocked by a Barbarian";
			}
			if (diff > slotValue) {
				return `Terrain difficulty ${diff} exceeds Slot ${slotValue}`;
			}
			return "Cannot move Control Token here";
		}

		if (draft.cultureMode === "replace" && card.tier >= 4) {
			if (!space.control || space.control.owner === playerIndex) {
				return "Must target a rival Control Token";
			}
			if (diff > slotValue) {
				return `Terrain difficulty ${diff} exceeds Slot ${slotValue}`;
			}
			return "Out of range (must be within 2 spaces of friendly territory)";
		}
		return null;
	}

	if (focus === "growth") {
		const caps = draft.getGrowthCaps(state, playerIndex);
		if (draft.growthMode === "district") {
			if (player.availableDistricts.length === 0) {
				return "All 5 Districts are already built";
			}
			if (draft.growthDistricts.length >= caps.maxDistricts) {
				return `District limit reached (${caps.maxDistricts}) for this turn`;
			}
			if (space.terrain === "water") {
				return "Water is impassable here";
			}
			if (space.city) {
				return "Occupied by a City";
			}
			if (space.cityState) {
				return "Occupied by a City-State";
			}
			if (space.district) {
				return "Already occupied by a District";
			}
			if (space.fort) {
				return "Occupied by a Fort";
			}
			if (space.control && space.control.owner !== playerIndex) {
				return "Occupied by a rival Control Token";
			}
			if (hasBarbarianAt(state, space.coord)) {
				return "Blocked by a Barbarian";
			}
			if (diff > slotValue) {
				return `Terrain difficulty ${diff} exceeds Slot ${slotValue}`;
			}
			return `Must be within ${caps.maxCityDist} ${caps.maxCityDist === 1 ? "space" : "spaces"} of one of your Cities`;
		}

		// Growth Reinforce
		if (draft.growthReinforce.length >= caps.maxReinforces) {
			return `Reinforce limit reached (${caps.maxReinforces}): spend Trade Tokens for extra reinforces`;
		}
		if (!space.control) {
			return "No Control Token here to reinforce";
		}
		if (space.control.owner !== playerIndex) {
			return "Can only reinforce your own Control Tokens";
		}
		if (space.control.reinforced) {
			return "Control Token is already reinforced";
		}
		if (diff > caps.maxReinfDiff) {
			return `Terrain difficulty ${diff} exceeds Slot ${caps.maxReinfDiff}`;
		}
		return "Cannot reinforce this hex";
	}

	if (focus === "economy") {
		const canWater =
			card.tier >= 3 || player.leader === "gitarja" || card.id === "unique_gitarja" || card.id === "unique_victoria";
		if (space.terrain === "water" && !canWater) {
			return "Water is impassable here";
		}
		if (hasBarbarianAt(state, space.coord)) {
			return "Caravans cannot enter a Barbarian hex";
		}
		if (
			!isFriendlySpace(space, playerIndex) &&
			!(space.city && space.city.owner !== playerIndex) &&
			!(space.cityState && space.cityState.conqueredBy !== playerIndex) &&
			diff > slotValue
		) {
			return `Terrain difficulty ${diff} exceeds Slot ${slotValue}`;
		}
		return "Out of Caravan range or blocked by Barbarian or high terrain along path";
	}

	if (focus === "military") {
		const canWater = card.tier >= 3 || player.leader === "gitarja";
		const canMtn = card.tier >= 3;
		if (space.terrain === "water" && !canWater) {
			return "Water is impassable here";
		}
		if (
			!isFriendlySpace(space, playerIndex) &&
			!(space.terrain === "mountain" && canMtn) &&
			!((space.city || space.cityState || space.fort) && isHostileSpace(state, space, playerIndex)) &&
			diff > slotValue
		) {
			return `Terrain difficulty ${diff} exceeds Slot ${slotValue}`;
		}
		return "Out of Army range or blocked by high terrain along path";
	}

	return null;
}
