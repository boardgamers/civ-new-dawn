import { CITY_STATE_BY_ID } from "./content/city-states.js";
import { getFocusCard } from "./content/cards.js";
import { LEADER_BY_ID } from "./content/leaders.js";
import { MAP_TILE_BY_ID } from "./content/tiles.js";
import { WONDER_BY_ID } from "./content/wonders.js";
import {
	countPlayerCities,
	countPlayerControlTokens,
	countPlayerDistricts,
	distanceToNearestFriendlySpace,
	getEffectiveSlotValue,
	getFocusSlot,
	getPlayerCities,
	getPlayerControlledResources,
	getPlayerNaturalWonderResources,
	getPlayerUnits,
	getTerrainDifficulty,
	getUnitsAt,
	hasBarbarianAt,
	hasOpenBordersWith,
	isFriendlySpace,
	isHostileSpace,
	isMatureCity,
} from "./helpers.js";
import {
	findReachablePaths,
	findValidTilePlacements,
	hexDistance,
	hexKey,
	hexNeighbors,
	isMapEdge,
	type ValidTilePlacement,
} from "./hex.js";
import {
	ALL_FOCUS_TYPES,
	ALL_RESOURCES,
	ALL_WONDER_CATEGORIES,
	type FocusType,
	type GameState,
	type HexCoord,
	type HexKey,
	type MapSpace,
	type Move,
	type ResourceType,
	type WonderCategory,
} from "./types.js";

export function getExpectedActor(state: GameState): number | undefined {
	if (state.ended || state.cancelled) {
		return undefined;
	}
	const pending = state.pending;
	if (!pending) {
		return state.activePlayer;
	}
	switch (pending.kind) {
		case "combat":
			return pending.combat.stage === "attacker_boost"
				? pending.combat.attacker
				: (pending.combat.defender ?? undefined);
		case "exploreTile":
			return pending.player;
		case "techUpgrade":
			return pending.player;
		case "districtActivation":
			return pending.queue[0]?.player;
		case "governmentAdoption":
			return pending.queue[0];
		case "bonusSlotOne":
			return pending.player;
		case "leaderDraft":
			return pending.queue[0];
	}
}

export function getLegalCultureTargets(
	state: GameState,
	seat: number,
	slotValue: number,
	maxDistance: number,
	extraFriendlyKeys: Set<HexKey> = new Set()
): MapSpace[] {
	const player = state.players[seat]!;
	const out: MapSpace[] = [];
	for (const sp of Object.values(state.map)) {
		if (sp.terrain === "water" || sp.city || sp.cityState || sp.district || sp.fort || sp.control) {
			continue;
		}
		if (hasBarbarianAt(state, sp.coord)) {
			continue;
		}
		if (extraFriendlyKeys.has(sp.key)) {
			continue;
		}
		if (getTerrainDifficulty(player, sp.terrain) > slotValue) {
			continue;
		}
		const dist = distanceToNearestFriendlySpace(state, seat, sp.coord);
		let withinExtra = false;
		for (const k of extraFriendlyKeys) {
			const eSp = state.map[k];
			if (eSp && hexDistance(sp.coord, eSp.coord) <= maxDistance) {
				withinExtra = true;
				break;
			}
		}
		if (dist <= maxDistance || withinExtra) {
			out.push(sp);
		}
	}
	out.sort((a, b) => a.key.localeCompare(b.key));
	return out;
}

export function getLegalCultureReplaceTargets(state: GameState, seat: number, slotValue: number): MapSpace[] {
	const player = state.players[seat]!;
	return Object.values(state.map)
		.filter(
			(sp) =>
				sp.control !== undefined &&
				sp.control.owner !== seat &&
				getTerrainDifficulty(player, sp.terrain) <= slotValue &&
				distanceToNearestFriendlySpace(state, seat, sp.coord) <= 2
		)
		.sort((a, b) => a.key.localeCompare(b.key));
}

export function getLegalDistrictTargets(
	state: GameState,
	seat: number,
	slotValue: number,
	maxCityDist: number
): MapSpace[] {
	const player = state.players[seat]!;
	if (player.availableDistricts.length === 0) {
		return [];
	}
	const cities = getPlayerCities(state, seat);
	const out: MapSpace[] = [];
	for (const sp of Object.values(state.map)) {
		if (sp.terrain === "water" || sp.city || sp.cityState || sp.district || sp.fort) {
			continue;
		}
		if (sp.control && sp.control.owner !== seat) {
			continue;
		}
		if (hasBarbarianAt(state, sp.coord)) {
			continue;
		}
		if (getTerrainDifficulty(player, sp.terrain) > slotValue) {
			continue;
		}
		if (cities.some((c) => hexDistance(c.coord, sp.coord) <= maxCityDist)) {
			out.push(sp);
		}
	}
	out.sort((a, b) => a.key.localeCompare(b.key));
	return out;
}

export function getLegalReinforceTargets(state: GameState, seat: number, maxTerrainDiff: number): MapSpace[] {
	const player = state.players[seat]!;
	return Object.values(state.map)
		.filter(
			(sp) =>
				sp.control?.owner === seat &&
				!sp.control.reinforced &&
				getTerrainDifficulty(player, sp.terrain) <= maxTerrainDiff
		)
		.sort((a, b) => a.key.localeCompare(b.key));
}

export function getLegalCityTargets(
	state: GameState,
	seat: number,
	slotValue: number,
	allowOnUnit: boolean
): MapSpace[] {
	const player = state.players[seat]!;
	if (countPlayerCities(state, seat) >= player.maxCities) {
		return [];
	}

	const blockedCenters = Object.values(state.map).filter(
		(sp) =>
			sp.city !== undefined || sp.cityState !== undefined || sp.fort !== undefined || sp.terrain === "naturalWonder"
	);
	const ownUnits = allowOnUnit ? getPlayerUnits(state, seat) : [];
	const friendlySpaces = Object.values(state.map).filter((sp) => isFriendlySpace(sp, seat));

	const canPathWithinTwo = (target: MapSpace): boolean => {
		for (const f of friendlySpaces) {
			const dist = hexDistance(f.coord, target.coord);
			if (dist === 1) {
				return true;
			}
			if (dist === 2) {
				for (const n of hexNeighbors(target.coord)) {
					if (hexDistance(f.coord, n) !== 1) {
						continue;
					}
					const mid = state.map[hexKey(n)];
					if (!mid) {
						continue;
					}
					if (isFriendlySpace(mid, seat)) {
						return true;
					}
					if (
						mid.terrain !== "water" &&
						!hasBarbarianAt(state, mid.coord) &&
						getTerrainDifficulty(player, mid.terrain) <= slotValue
					) {
						return true;
					}
				}
			}
		}
		return false;
	};

	const out: MapSpace[] = [];
	for (const sp of Object.values(state.map)) {
		if (
			sp.terrain === "water" ||
			sp.terrain === "naturalWonder" ||
			sp.resource ||
			sp.city ||
			sp.cityState ||
			sp.district ||
			sp.fort
		) {
			continue;
		}
		if (sp.control && sp.control.owner !== seat) {
			continue;
		}
		if (hasBarbarianAt(state, sp.coord)) {
			continue;
		}
		if (getTerrainDifficulty(player, sp.terrain) > slotValue) {
			continue;
		}
		// Must be distance >= 2 from any City, City-State, Fort, or Natural Wonder
		if (blockedCenters.some((b) => hexDistance(b.coord, sp.coord) < 2)) {
			continue;
		}
		const onOwnUnit = ownUnits.some((u) => u.pos.q === sp.coord.q && u.pos.r === sp.coord.r);
		if (canPathWithinTwo(sp) || onOwnUnit) {
			out.push(sp);
		}
	}
	out.sort((a, b) => a.key.localeCompare(b.key));
	return out;
}

export function computeWonderProduction(
	state: GameState,
	seat: number,
	wonderCategory: WonderCategory,
	slotValue: number,
	cardId: string,
	spendResources: ResourceType[],
	spendTokens: number
): { production: number; cost: number; printedCost: number; discount: number; affordable: boolean } {
	const player = state.players[seat]!;
	const marketSlot = state.wonderMarket[wonderCategory];
	const discount = marketSlot.discount + player.wonderDiscountBonus;
	if (!marketSlot.wonderId) {
		return { production: 0, cost: Infinity, printedCost: Infinity, discount, affordable: false };
	}
	const wonder = WONDER_BY_ID[marketSlot.wonderId]!;
	const card = getFocusCard(cardId);
	const cost = Math.max(0, wonder.cost - discount);
	let production = slotValue + spendTokens;

	// A Natural Wonder is reusable, but only its printed type is eligible.
	// With one Wonder build per turn, each matching token contributes once automatically.
	production +=
		getPlayerNaturalWonderResources(state, seat).filter((r) => wonder.resources.includes(r)).length *
		(player.leader === "wilhelmina" ? 3 : 2);

	// Eligible resources (+2 each, +3 for Wilhelmina)
	const controlledRes = getPlayerControlledResources(state, seat);
	const availableCounts: Record<ResourceType, number> = { marble: 0, mercury: 0, oil: 0, diamond: 0 };
	for (const r of controlledRes) {
		availableCounts[r] += 1;
	}
	let validPayment = Number.isInteger(spendTokens) && spendTokens >= 0;
	for (const r of spendResources) {
		if (availableCounts[r] > 0 && wonder.resources.includes(r)) {
			availableCounts[r] -= 1;
			production += player.leader === "wilhelmina" ? 3 : 2;
		} else {
			validPayment = false;
		}
	}

	// Card tier & unique bonuses
	if (card.tier === 2) {
		production += 1;
	} else if (card.tier === 3) {
		production += 2;
	} else if (card.tier === 4) {
		production += 3;
	}
	if (card.id === "unique_cleopatra") {
		production += 2;
	} else if (card.id === "unique_hojo_tokimune" && countPlayerDistricts(state, seat) >= 2) {
		production += 2;
	} else if (card.id === "unique_gilgamesh") {
		production += 1;
	}

	// Leader bonuses
	if (player.leader === "catherine_de_medici" && (wonder.category === "cultural" || wonder.era === "medieval")) {
		production += 2;
	}
	if (player.leader === "qin_shi_huang" && wonder.era === "ancient") {
		production += 2;
	}
	if (player.leader === "amanitore") {
		production += 1;
	}

	// City-State bonus (Cahokia)
	for (const dip of player.diplomacy) {
		if (dip.kind === "cityState") {
			const cs = CITY_STATE_BY_ID[dip.type as keyof typeof CITY_STATE_BY_ID];
			if (cs?.bonusType === "industry_production") {
				production += cs.bonusValue;
			}
		}
	}

	return {
		production,
		cost,
		printedCost: wonder.cost,
		discount,
		affordable: validPayment && production >= cost,
	};
}

/**
 * Pick a sufficient payment lexicographically: fewest ordinary tokens, then fewest
 * Trade Tokens, then least excess production. All eligible ordinary tokens have
 * the same value, so stable resource-type ordering also deterministically breaks ties.
 */
export function chooseWonderPayment(
	state: GameState,
	seat: number,
	category: WonderCategory,
	slotValue: number,
	cardId: string,
	maxTokens: number
): { spendResources: ResourceType[]; spendTokens: number } | null {
	const wonderId = state.wonderMarket[category].wonderId;
	if (!wonderId) {
		return null;
	}
	const wonder = WONDER_BY_ID[wonderId]!;
	const matching = getPlayerControlledResources(state, seat)
		.filter((r) => wonder.resources.includes(r))
		.sort((a, b) => ALL_RESOURCES.indexOf(a) - ALL_RESOURCES.indexOf(b));
	const tokenLimit = Math.min(
		Math.max(0, Math.floor(maxTokens)),
		getFocusSlot(state.players[seat]!, "industry").tradeTokens
	);
	for (let count = 0; count <= matching.length; count += 1) {
		const spendResources = matching.slice(0, count);
		const check = computeWonderProduction(state, seat, category, slotValue, cardId, spendResources, 0);
		const spendTokens = Math.max(0, Math.ceil(check.cost - check.production));
		if (spendTokens <= tokenLimit) {
			return { spendResources, spendTokens };
		}
	}
	return null;
}

export function getLegalDeployCities(state: GameState, seat: number): MapSpace[] {
	return getPlayerCities(state, seat)
		.filter((sp) => isMatureCity(state, sp, seat))
		.sort((a, b) => a.key.localeCompare(b.key));
}

export function getMovementBonus(state: GameState, seat: number, kind: "caravan" | "army", cardId: string): number {
	const player = state.players[seat]!;
	let bonus = 0;
	if (kind === "caravan" && player.leader === "trajan") {
		bonus += 1;
	}
	if (kind === "caravan" && cardId === "unique_wilhelmina") {
		bonus += 1;
	}
	for (const wId of player.wonders) {
		const w = WONDER_BY_ID[wId];
		if (w?.effectType === "movement_bonus") {
			bonus += w.effectValue;
		}
	}
	return bonus;
}

export function getLegalCaravanPaths(
	state: GameState,
	seat: number,
	start: HexCoord,
	maxSteps: number,
	slotValue: number,
	canCrossWater: boolean
): Map<HexKey, HexCoord[]> {
	const player = state.players[seat]!;
	return findReachablePaths(state.map, start, {
		maxSteps,
		canEnter: (sp) => {
			if (sp.terrain === "water") {
				return canCrossWater;
			}
			if (hasBarbarianAt(state, sp.coord)) {
				return false;
			}
			// Rival City or City-State is a valid trade destination regardless of terrain difficulty
			if (sp.city && sp.city.owner !== seat) {
				return true;
			}
			if (sp.cityState && sp.cityState.conqueredBy !== seat) {
				return true;
			}
			// Can always move across friendly spaces or spaces with terrain <= slot
			if (isFriendlySpace(sp, seat)) {
				return true;
			}
			if (sp.control && sp.control.owner !== seat) {
				if (!hasOpenBordersWith(player, sp.control.owner) && getTerrainDifficulty(player, sp.terrain) > slotValue) {
					return false;
				}
			}
			return getTerrainDifficulty(player, sp.terrain) <= slotValue;
		},
		mustStopOn: (sp) => {
			// Stop when reaching a trade target (Rival City or City-State)
			if ((sp.city && sp.city.owner !== seat) || (sp.cityState && sp.cityState.conqueredBy !== seat)) {
				return true;
			}
			return false;
		},
	});
}

export function getLegalArmyPaths(
	state: GameState,
	seat: number,
	start: HexCoord,
	maxSteps: number,
	slotValue: number,
	canCrossWater: boolean,
	canCrossMountain: boolean
): Map<HexKey, HexCoord[]> {
	const player = state.players[seat]!;
	return findReachablePaths(state.map, start, {
		maxSteps,
		canEnter: (sp) => {
			if (sp.terrain === "water") {
				return canCrossWater;
			}
			if (sp.terrain === "mountain" && canCrossMountain) {
				return true;
			}
			if (isFriendlySpace(sp, seat)) {
				return true;
			}
			if (isHostileSpace(state, sp, seat)) {
				return (
					getTerrainDifficulty(player, sp.terrain) <= slotValue ||
					canCrossMountain ||
					sp.city !== undefined ||
					sp.cityState !== undefined ||
					sp.fort !== undefined
				);
			}
			return getTerrainDifficulty(player, sp.terrain) <= slotValue;
		},
		mustStopOn: (sp) => {
			// Entering any hostile space or space with enemy units initiates Combat and ends movement!
			if (isHostileSpace(state, sp, seat)) {
				return true;
			}
			if (getUnitsAt(state, sp.coord).some((u) => u.owner !== seat)) {
				return true;
			}
			return false;
		},
	});
}

export function getLegalExplorePlacements(state: GameState): ValidTilePlacement[] {
	if (state.pending?.kind !== "exploreTile") {
		return [];
	}
	const tile = MAP_TILE_BY_ID[state.pending.drawnTileId];
	if (!tile) {
		return [];
	}
	return findValidTilePlacements(state.map, tile, state.pending.edgeCoord);
}

/**
 * Generates legal moves for `seat` in the current state (covers every pending prompt and all 6 Focus Cards).
 * Guarantees at least one legal move whenever `seat === getExpectedActor(state)`.
 */
export function getLegalMoves(state: GameState, seat: number): Move[] {
	if (state.ended || state.cancelled || getExpectedActor(state) !== seat) {
		return [];
	}

	const player = state.players[seat]!;
	const pending = state.pending;

	if (pending) {
		switch (pending.kind) {
			case "leaderDraft":
				return pending.availableLeaders.map((leader) => ({ type: "draftLeader", leader }));
			case "combat": {
				const milTokens = getFocusSlot(player, "military").tradeTokens;
				const moves: Move[] = [{ type: "combatBoost", mode: "confirm" }];
				if (milTokens > 0) {
					moves.push({ type: "combatBoost", mode: "addStrength" });
					moves.push({ type: "combatBoost", mode: "reroll" });
				}
				return moves;
			}
			case "exploreTile": {
				const placements = getLegalExplorePlacements(state);
				if (placements.length === 0) {
					return [{ type: "skipExplore" }];
				}
				return placements.slice(0, 24).map((p) => ({
					type: "placeExploredTile",
					anchor: p.anchor,
					rotation: p.rotation,
					side: p.side,
				}));
			}
			case "techUpgrade": {
				const moves: Move[] = [];
				const leaderDef = LEADER_BY_ID[player.leader];
				const uniqueCard = getFocusCard(leaderDef.uniqueCardId);
				for (const slot of player.focusRow) {
					if (slot.tier < pending.unlockedTier) {
						moves.push({ type: "upgradeFocusCard", focusType: slot.focusType, useUnique: false });
						if (
							uniqueCard.focusType === slot.focusType &&
							uniqueCard.tier <= pending.unlockedTier &&
							slot.cardId !== uniqueCard.id
						) {
							moves.push({ type: "upgradeFocusCard", focusType: slot.focusType, useUnique: true });
						}
					}
				}
				return moves;
			}
			case "districtActivation": {
				const item = pending.queue[0]!;
				const space = state.map[item.districtKey];
				const moves: Move[] = [];
				if (!space) {
					return [{ type: "resolveDistrict", skip: true }];
				}
				if (item.districtType === "campus" || item.districtType === "industrialZone") {
					moves.push({ type: "resolveDistrict" });
				} else if (item.districtType === "commercialHub") {
					for (const f of ALL_FOCUS_TYPES) {
						moves.push({ type: "resolveDistrict", targetFocus: f });
					}
				} else if (item.districtType === "encampment") {
					moves.push({ type: "resolveDistrict", targetFocus: "military" });
					for (const army of getPlayerUnits(state, seat, "army")) {
						for (const n of hexNeighbors(army.pos)) {
							const adj = state.map[hexKey(n)];
							if (
								adj &&
								adj.terrain !== "water" &&
								!hasBarbarianAt(state, adj.coord) &&
								!(adj.city && adj.city.owner !== seat)
							) {
								moves.push({ type: "resolveDistrict", moveArmyId: army.id, moveArmyTo: adj.coord });
							}
						}
					}
				} else if (item.districtType === "theaterSquare") {
					for (const n of hexNeighbors(space.coord)) {
						const adj = state.map[hexKey(n)];
						if (!adj) {
							continue;
						}
						if (adj.control?.owner === seat && !adj.control.reinforced) {
							moves.push({ type: "resolveDistrict", reinforceHex: adj.coord });
						} else if (
							adj.terrain !== "water" &&
							getTerrainDifficulty(player, adj.terrain) <= 3 &&
							!adj.city &&
							!adj.cityState &&
							!adj.district &&
							!adj.fort &&
							!adj.control &&
							!hasBarbarianAt(state, adj.coord) &&
							countPlayerControlTokens(state, seat) < player.maxControlTokens
						) {
							moves.push({ type: "resolveDistrict", targetHex: adj.coord });
						}
					}
					if (moves.length === 0) {
						moves.push({ type: "resolveDistrict", skip: true });
					}
				}
				return moves;
			}
			case "governmentAdoption":
				return [
					{ type: "adoptGovernment", slotIndex: 0 },
					{ type: "adoptGovernment", slotIndex: 1 },
					{ type: "adoptGovernment", slotIndex: null },
				];
			case "bonusSlotOne": {
				const moves: Move[] = [
					{ type: "resolveBonusSlotOne", choice: "tokens", tokenTargets: ["military", "industry"] },
				];
				for (const idx of [0, 1] as const) {
					const card = player.focusRow[idx];
					if (card && card.focusType !== "economy") {
						moves.push({ type: "resolveBonusSlotOne", choice: card.focusType });
					}
				}
				return moves;
			}
		}
	}

	// Main Turn: Generate representative legal moves across all 6 Focus Cards
	const moves: Move[] = [];

	// 1. Science (always legal!)
	const sciSlot = getFocusSlot(player, "science");
	const sciCard = getFocusCard(sciSlot.cardId);
	if (sciCard.tier === 2) {
		moves.push({ type: "playScience", bonusTokenCard: "industry" });
	} else if (sciCard.tier === 3) {
		const availRes = ALL_RESOURCES.find((r) => state.resourceSupply[r] > 0 && !player.resources.includes(r));
		moves.push({ type: "playScience", ...(availRes ? { bonusResource: availRes } : {}) });
	} else {
		moves.push({ type: "playScience" });
	}

	// 2. Culture
	const cultSlotValue = getEffectiveSlotValue(state, seat, "culture");
	const cultSlot = getFocusSlot(player, "culture");
	const cultCard = getFocusCard(cultSlot.cardId);
	const cultRange = cultCard.tier >= 3 ? 2 : 1;
	const cultTargets = getLegalCultureTargets(state, seat, cultSlotValue, cultRange);
	if (cultTargets.length > 0 && countPlayerControlTokens(state, seat) < player.maxControlTokens) {
		const picked = cultTargets.slice(0, Math.min(2, cultTargets.length)).map((sp) => sp.coord);
		moves.push({ type: "playCulture", targets: picked });
	} else {
		moves.push({ type: "playCulture", targets: [] });
	}

	// 3. Growth
	const growthSlotValue = getEffectiveSlotValue(state, seat, "growth");
	const growthSlot = getFocusSlot(player, "growth");
	const growthCard = getFocusCard(growthSlot.cardId);
	const distTargets = getLegalDistrictTargets(state, seat, growthSlotValue, growthCard.tier >= 3 ? 2 : 1);
	const reinfTargets = getLegalReinforceTargets(
		state,
		seat,
		growthCard.tier >= 4 ? growthSlotValue + 1 : growthSlotValue
	);
	if (distTargets.length > 0 && player.availableDistricts.length > 0) {
		moves.push({
			type: "playGrowth",
			districts: [{ type: player.availableDistricts[0]!, target: distTargets[0]!.coord }],
			...(growthCard.tier >= 2 && reinfTargets.length > 0 ? { reinforceTargets: [reinfTargets[0]!.coord] } : {}),
		});
	}
	if (reinfTargets.length > 0) {
		moves.push({
			type: "playGrowth",
			reinforceTargets: reinfTargets.slice(0, growthCard.tier >= 2 ? 2 : 1).map((sp) => sp.coord),
		});
	}

	// 4. Industry
	const indSlotValue = getEffectiveSlotValue(state, seat, "industry");
	const indSlot = getFocusSlot(player, "industry");
	const indCard = getFocusCard(indSlot.cardId);
	const cityTargets = getLegalCityTargets(state, seat, indSlotValue, indCard.tier >= 2);
	if (cityTargets.length > 0) {
		moves.push({ type: "playIndustry", buildCityAt: cityTargets[0]!.coord });
	}
	const playerCities = getPlayerCities(state, seat).filter((sp) => sp.city!.wonders.length === 0);
	if (playerCities.length > 0) {
		for (const cat of ALL_WONDER_CATEGORIES) {
			const wId = state.wonderMarket[cat].wonderId;
			if (!wId) {
				continue;
			}
			const payment = chooseWonderPayment(state, seat, cat, indSlotValue, indSlot.cardId, indSlot.tradeTokens);
			if (payment) {
				moves.push({
					type: "playIndustry",
					buildWonderCategory: cat,
					wonderCityAt: playerCities[0]!.coord,
					...payment,
				});
			}
		}
	}

	// 5. Economy
	const econSlotValue = getEffectiveSlotValue(state, seat, "economy");
	const econSlot = getFocusSlot(player, "economy");
	const econCard = getFocusCard(econSlot.cardId);
	const canEconWater =
		econCard.tier >= 3 ||
		player.leader === "gitarja" ||
		econCard.id === "unique_gitarja" ||
		econCard.id === "unique_victoria";
	const econSteps =
		econSlotValue + (econCard.tier >= 3 ? 2 : 1) + getMovementBonus(state, seat, "caravan", econCard.id);
	const caravans = getPlayerUnits(state, seat, "caravan");
	const deployCities = getLegalDeployCities(state, seat);

	if (caravans.length > 0) {
		const car = caravans[0]!;
		const paths = getLegalCaravanPaths(state, seat, car.pos, econSteps, econSlotValue, canEconWater);
		const bestDest = pickSamplePath(state, seat, paths, "caravan");
		if (bestDest) {
			moves.push({
				type: "playEconomy",
				caravanActions: [{ caravanId: car.id, path: bestDest, tradeDiplomacyType: "embassy" }],
			});
		}
	} else if (deployCities.length > 0 && caravans.length < player.maxCaravans) {
		const dep = deployCities[0]!;
		const paths = getLegalCaravanPaths(state, seat, dep.coord, econSteps, econSlotValue, canEconWater);
		const bestDest = pickSamplePath(state, seat, paths, "caravan");
		if (bestDest) {
			moves.push({
				type: "playEconomy",
				caravanActions: [{ deployAt: dep.coord, path: bestDest, tradeDiplomacyType: "embassy" }],
			});
		}
	}

	// 6. Military
	const milSlotValue = getEffectiveSlotValue(state, seat, "military");
	const milSlot = getFocusSlot(player, "military");
	const milCard = getFocusCard(milSlot.cardId);
	const canMilWater = milCard.tier >= 3 || player.leader === "gitarja";
	const canMilMtn = milCard.tier >= 3;
	const milSteps = milSlotValue + (milCard.tier >= 3 ? 2 : 1) + getMovementBonus(state, seat, "army", milCard.id);
	const armies = getPlayerUnits(state, seat, "army");

	if (armies.length > 0) {
		const army = armies[0]!;
		const paths = getLegalArmyPaths(state, seat, army.pos, milSteps, milSlotValue, canMilWater, canMilMtn);
		const bestDest = pickSamplePath(state, seat, paths, "army");
		if (bestDest) {
			moves.push({
				type: "playMilitary",
				armyActions: [{ armyId: army.id, path: bestDest }],
			});
		}
	} else if (deployCities.length > 0 && armies.length < player.maxArmies) {
		const dep = deployCities[0]!;
		const paths = getLegalArmyPaths(state, seat, dep.coord, milSteps, milSlotValue, canMilWater, canMilMtn);
		const bestDest = pickSamplePath(state, seat, paths, "army");
		if (bestDest) {
			moves.push({
				type: "playMilitary",
				armyActions: [{ deployAt: dep.coord, path: bestDest }],
			});
		}
	}

	return moves;
}

function pickSamplePath(
	state: GameState,
	seat: number,
	paths: Map<HexKey, HexCoord[]>,
	kind: "caravan" | "army"
): HexCoord[] | null {
	let best: HexCoord[] | null = null;
	let bestScore = -Infinity;

	for (const [k, path] of paths.entries()) {
		const sp = state.map[k]!;
		let score = path.length;
		if (kind === "caravan") {
			if (sp.city && sp.city.owner !== seat) {
				score += 50;
			}
			if (sp.cityState && sp.cityState.conqueredBy !== seat) {
				score += 45;
			}
			if (isMapEdge(state.map, sp.coord) && state.unexploredTileStack.length > 0) {
				score += 20;
			}
		} else {
			if (sp.fort && sp.fort.owner !== seat) {
				score += 60;
			}
			if (hasBarbarianAt(state, sp.coord)) {
				score += 35;
			}
			if (isHostileSpace(state, sp, seat)) {
				score += 20;
			}
			if (isMapEdge(state.map, sp.coord) && state.unexploredTileStack.length > 0) {
				score += 15;
			}
		}
		if (score > bestScore) {
			bestScore = score;
			best = path;
		}
	}
	return best;
}

export function isFocusType(value: unknown): value is FocusType {
	return typeof value === "string" && (ALL_FOCUS_TYPES as readonly string[]).includes(value);
}
