import { getFocusCard } from "./content/cards.js";
import { LEADER_BY_ID } from "./content/leaders.js";
import { VICTORY_CARD_BY_ID } from "./content/victory.js";
import { WONDER_BY_ID } from "./content/wonders.js";
import {
	countPlayerCities,
	countPlayerControlTokens,
	countPlayerDistricts,
	countPlayerForts,
	getEffectiveSlotValue,
	getFocusSlot,
	getPlayerCities,
	getPlayerControlledResources,
	getPlayerUnits,
	hasBarbarianAt,
	isHostileSpace,
} from "./helpers.js";
import { hexDistance, isMapEdge } from "./hex.js";
import {
	computeWonderProduction,
	getExpectedActor,
	getLegalArmyPaths,
	getLegalCaravanPaths,
	getLegalCityTargets,
	getLegalCultureTargets,
	getLegalDeployCities,
	getLegalDistrictTargets,
	getLegalExplorePlacements,
	getLegalMoves,
	getLegalReinforceTargets,
	getMovementBonus,
} from "./legal-moves.js";
import { applyMove } from "./rules.js";
import {
	ALL_RESOURCES,
	ALL_WONDER_CATEGORIES,
	type FocusType,
	type GameState,
	type HexCoord,
	type Move,
	type WonderCategory,
} from "./types.js";

/**
 * Deterministic heuristic AI capable of playing full 2–5 player Terra Incognita games to completion.
 * Evaluates active Victory Cards (Forts, Wonders, Districts, Cities, Tech, Exploration, Diplomacy, Combat)
 * and chooses high-value legal moves across every phase and interactive prompt.
 */
export function chooseAIMove(state: GameState, seat: number): Move {
	if (getExpectedActor(state) !== seat) {
		throw new Error(`chooseAIMove called for seat ${seat}, but expected actor is ${getExpectedActor(state)}`);
	}

	const player = state.players[seat]!;
	const pending = state.pending;

	if (pending) {
		switch (pending.kind) {
			case "leaderDraft":
				return { type: "draftLeader", leader: pending.availableLeaders[0]! };

			case "combat": {
				const c = pending.combat;
				const milTokens = getFocusSlot(player, "military").tradeTokens;
				const attTotal = c.attackerDie + c.attackerBaseBonus + c.attackerTokensSpent;
				const defTotal = c.defenderDie + c.defenderBaseBonus + c.defenderTokensSpent;

				if (c.stage === "attacker_boost") {
					// Attacker needs attTotal > defTotal
					if (attTotal > defTotal) {
						return { type: "combatBoost", mode: "confirm" };
					}
					const gap = defTotal + 1 - attTotal;
					if (milTokens >= gap && gap <= 2) {
						return { type: "combatBoost", mode: "addStrength" };
					}
					if (milTokens > 0 && c.attackerDie <= 2 && c.attackerRerolls < 2) {
						return { type: "combatBoost", mode: "reroll" };
					}
					return { type: "combatBoost", mode: "confirm" };
				}

				// Defender wins ties: needs defTotal >= attTotal
				if (defTotal >= attTotal) {
					return { type: "combatBoost", mode: "confirm" };
				}
				const defGap = attTotal - defTotal;
				if (milTokens >= defGap && defGap <= 2) {
					return { type: "combatBoost", mode: "addStrength" };
				}
				if (milTokens > 0 && c.defenderDie <= 2 && c.defenderRerolls < 2) {
					return { type: "combatBoost", mode: "reroll" };
				}
				return { type: "combatBoost", mode: "confirm" };
			}

			case "exploreTile": {
				const placements = getLegalExplorePlacements(state);
				if (placements.length === 0) {
					return { type: "skipExplore" };
				}
				const best = placements[0]!;
				return {
					type: "placeExploredTile",
					anchor: best.anchor,
					rotation: best.rotation,
					side: best.side,
				};
			}

			case "techUpgrade": {
				const leaderDef = LEADER_BY_ID[player.leader];
				const uniqueCard = getFocusCard(leaderDef.uniqueCardId);
				const eligible = player.focusRow.filter((s) => s.tier < pending.unlockedTier);
				// Prefer upgrading to Leader's Unique Focus Card if eligible!
				const uniqueMatch = eligible.find(
					(s) =>
						s.focusType === uniqueCard.focusType &&
						uniqueCard.tier <= pending.unlockedTier &&
						s.cardId !== uniqueCard.id
				);
				if (uniqueMatch) {
					return { type: "upgradeFocusCard", focusType: uniqueMatch.focusType, useUnique: true };
				}
				// Otherwise prefer Military > Industry > Growth > Science > Economy > Culture
				const prefOrder: FocusType[] = ["military", "industry", "growth", "science", "economy", "culture"];
				eligible.sort((a, b) => prefOrder.indexOf(a.focusType) - prefOrder.indexOf(b.focusType));
				return { type: "upgradeFocusCard", focusType: eligible[0]!.focusType, useUnique: false };
			}

			case "districtActivation": {
				const legal = getLegalMoves(state, seat);
				// Prefer non-skip moves, prioritizing Commercial Hub onto military/industry
				const nonSkip = legal.filter((m) => m.type === "resolveDistrict" && !m.skip);
				if (nonSkip.length > 0) {
					const milOrInd = nonSkip.find(
						(m) => m.type === "resolveDistrict" && (m.targetFocus === "military" || m.targetFocus === "industry")
					);
					return milOrInd ?? nonSkip[0]!;
				}
				return legal[0]!;
			}

			case "governmentAdoption": {
				// Prefer +2 governments (Military, Culture, Growth, Economy) or Industry/Science if none adopted yet
				const slot0 = player.focusRow[0]!;
				const slot1 = player.focusRow[1]!;
				const scoreFocus = (f: FocusType): number => {
					if (f === "military") {
						return 6;
					}
					if (f === "industry") {
						return 5;
					}
					if (f === "growth") {
						return 4;
					}
					if (f === "economy") {
						return 3;
					}
					if (f === "science") {
						return 3;
					}
					return 2;
				};
				if (player.government === null) {
					return {
						type: "adoptGovernment",
						slotIndex: scoreFocus(slot0.focusType) >= scoreFocus(slot1.focusType) ? 0 : 1,
					};
				}
				const bestIdx: 0 | 1 = scoreFocus(slot0.focusType) >= scoreFocus(slot1.focusType) ? 0 : 1;
				const bestFocus = bestIdx === 0 ? slot0.focusType : slot1.focusType;
				if (scoreFocus(bestFocus) >= 5) {
					return { type: "adoptGovernment", slotIndex: bestIdx };
				}
				return { type: "adoptGovernment", slotIndex: null };
			}

			case "bonusSlotOne":
				return { type: "resolveBonusSlotOne", choice: "tokens", tokenTargets: ["military", "industry"] };
		}
	}

	// Main Turn: score each candidate Focus Card move!
	const candidates: { move: Move; score: number }[] = [];
	const activeAgendas = new Set(
		state.victoryCards.flatMap((vc) =>
			vc.completedBy.includes(seat) ? [] : (VICTORY_CARD_BY_ID[vc.cardId]?.agendas.map((a) => a.id) ?? [])
		)
	);
	const exploreEdgeBonus = (() => {
		if (state.unexploredTileStack.length === 0) {
			return 0;
		}
		let bonus = player.tilesExplored === 0 ? 54 : player.tilesExplored === 1 ? 40 : 26;
		if (activeAgendas.has("explorer")) {
			bonus += 22;
		}
		if (player.leader === "gitarja") {
			bonus += 16;
		}
		if (countPlayerForts(state, seat) < 2) {
			bonus += 10;
		}
		return bonus;
	})();

	// 1. Military — high priority for capturing Forts & fighting Barbarians
	{
		const milSlot = getFocusSlot(player, "military");
		const milCard = getFocusCard(milSlot.cardId);
		const milSlotValue = getEffectiveSlotValue(state, seat, "military");
		const canWater = milCard.tier >= 3 || player.leader === "gitarja";
		const canMtn = milCard.tier >= 3;
		const maxSteps = milSlotValue + (milCard.tier >= 3 ? 2 : 1) + getMovementBonus(state, seat, "army", milCard.id);
		const armies = getPlayerUnits(state, seat, "army");
		const deployCities = getLegalDeployCities(state, seat);

		const enemyForts = Object.values(state.map).filter((sp) => sp.fort !== undefined && sp.fort.owner !== seat);
		const needForts = countPlayerForts(state, seat) < 2;

		let bestArmyMove: Move | null = null;
		let bestArmyScore = -Infinity;

		const evaluateArmyPaths = (start: HexCoord, armyId?: string, deployAt?: HexCoord) => {
			const paths = getLegalArmyPaths(state, seat, start, maxSteps, milSlotValue, canWater, canMtn);
			for (const [k, path] of paths.entries()) {
				const sp = state.map[k]!;
				let s = milSlotValue * 4;
				if (sp.fort && sp.fort.owner !== seat) {
					s += needForts ? 85 : 30;
					// Slightly prefer attacking forts when slot is decent
					if (milSlotValue >= 3) {
						s += 25;
					}
				} else if (hasBarbarianAt(state, sp.coord)) {
					s += activeAgendas.has("destroyer") ? 55 : 32;
					if (milSlotValue >= 2) {
						s += 10;
					}
				} else if (isHostileSpace(state, sp, seat)) {
					if (sp.city && !sp.city.isCapital && milSlotValue >= 4) {
						s += 45;
					} else if (sp.control && milSlotValue >= 3) {
						s += 22;
					} else {
						s -= 10;
					}
				} else {
					// Move closer to nearest unowned Fort!
					if (enemyForts.length > 0 && needForts) {
						const curDist = Math.min(...enemyForts.map((f) => hexDistance(start, f.coord)));
						const newDist = Math.min(...enemyForts.map((f) => hexDistance(sp.coord, f.coord)));
						s += (curDist - newDist) * 14;
					}
					if (isMapEdge(state.map, sp.coord) && exploreEdgeBonus > 0) {
						s += Math.max(20, exploreEdgeBonus - 6);
					}
				}
				if (s > bestArmyScore) {
					bestArmyScore = s;
					bestArmyMove = {
						type: "playMilitary",
						armyActions: [armyId ? { armyId, path } : { deployAt: deployAt!, path }],
					};
				}
			}
		};

		for (const army of armies) {
			evaluateArmyPaths(army.pos, army.id);
		}
		if (armies.length < player.maxArmies && deployCities.length > 0) {
			evaluateArmyPaths(deployCities[0]!.coord, undefined, deployCities[0]!.coord);
		}
		if (bestArmyMove) {
			candidates.push({ move: bestArmyMove, score: bestArmyScore });
		}
	}

	// 2. Industry — build Wonders or Cities
	{
		const indSlot = getFocusSlot(player, "industry");
		const indCard = getFocusCard(indSlot.cardId);
		const indSlotValue = getEffectiveSlotValue(state, seat, "industry");
		const playerCities = getPlayerCities(state, seat);
		const controlledRes = getPlayerControlledResources(state, seat);

		// Check affordable Wonders
		if (playerCities.length > 0) {
			for (const cat of ALL_WONDER_CATEGORIES) {
				const wId = state.wonderMarket[cat].wonderId;
				if (!wId) {
					continue;
				}
				const wonder = WONDER_BY_ID[wId]!;
				const matchingRes = controlledRes.filter((r) => wonder.resources.includes(r));
				const check = computeWonderProduction(
					state,
					seat,
					cat,
					indSlotValue,
					indSlot.cardId,
					matchingRes,
					indSlot.tradeTokens
				);
				if (check.affordable) {
					const baseProd = computeWonderProduction(
						state,
						seat,
						cat,
						indSlotValue,
						indSlot.cardId,
						matchingRes,
						0
					).production;
					const tokensNeeded = Math.max(0, wonder.cost - baseProd);
					let score = 68 + indSlotValue * 3;
					if (
						activeAgendas.has("industrious") ||
						(cat === "cultural" && activeAgendas.has("civilized")) ||
						(cat === "economic" && activeAgendas.has("money_grubber")) ||
						(cat === "military" && activeAgendas.has("warmonger")) ||
						(cat === "scientific" && activeAgendas.has("paranoid"))
					) {
						score += 30;
					}
					candidates.push({
						move: {
							type: "playIndustry",
							buildWonderCategory: cat as WonderCategory,
							wonderCityAt: playerCities[0]!.coord,
							spendResources: matchingRes,
							spendTokens: Math.min(indSlot.tradeTokens, tokensNeeded),
						},
						score,
					});
				}
			}
		}

		// Check founding a City
		const cityTargets = getLegalCityTargets(state, seat, indSlotValue, indCard.tier >= 2);
		if (cityTargets.length > 0) {
			const bestCity = [...cityTargets].sort((a, b) => (b.resource ? 1 : 0) - (a.resource ? 1 : 0))[0]!;
			const cityCount = countPlayerCities(state, seat);
			let score = (cityCount < 3 ? 58 : 34) + indSlotValue * 4;
			if (activeAgendas.has("populous") && cityCount < 4) {
				score += 28;
			}
			candidates.push({
				move: { type: "playIndustry", buildCityAt: bestCity.coord },
				score,
			});
		}
	}

	// 3. Growth — build Districts & Reinforce control tokens
	{
		const growthSlot = getFocusSlot(player, "growth");
		const growthCard = getFocusCard(growthSlot.cardId);
		const growthSlotValue = getEffectiveSlotValue(state, seat, "growth");
		const distTargets = getLegalDistrictTargets(state, seat, growthSlotValue, growthCard.tier >= 3 ? 2 : 1);
		const reinfTargets = getLegalReinforceTargets(
			state,
			seat,
			growthCard.tier >= 4 ? growthSlotValue + 1 : growthSlotValue
		);

		if (distTargets.length > 0 && player.availableDistricts.length > 0) {
			const districtType = player.availableDistricts[0]!;
			const placedCount = countPlayerDistricts(state, seat);
			let score = 50 + growthSlotValue * 4;
			if ((activeAgendas.has("progressive") && placedCount < 3) || (activeAgendas.has("governor") && placedCount < 2)) {
				score += 28;
			}
			candidates.push({
				move: {
					type: "playGrowth",
					districts: [{ type: districtType, target: distTargets[0]!.coord }],
					...(growthCard.tier >= 2 && reinfTargets.length > 0 ? { reinforceTargets: [reinfTargets[0]!.coord] } : {}),
				},
				score,
			});
		} else if (reinfTargets.length > 0) {
			const count = Math.min(reinfTargets.length, growthCard.tier >= 2 ? 2 : 1);
			let score = 26 + growthSlotValue * 3;
			if (activeAgendas.has("defensive")) {
				score += 24;
			}
			candidates.push({
				move: {
					type: "playGrowth",
					reinforceTargets: reinfTargets.slice(0, count).map((sp) => sp.coord),
				},
				score,
			});
		}
	}

	// 4. Culture — expand territory onto resources, natural wonders, and open land
	{
		const cultSlot = getFocusSlot(player, "culture");
		const cultCard = getFocusCard(cultSlot.cardId);
		const cultSlotValue = getEffectiveSlotValue(state, seat, "culture");
		const maxRange = cultCard.tier >= 3 ? 2 : 1;
		const maxPlace = cultCard.tier >= 3 ? 3 : 2;
		const targets = getLegalCultureTargets(state, seat, cultSlotValue, maxRange);
		if (targets.length > 0 && countPlayerControlTokens(state, seat) < player.maxControlTokens) {
			const sorted = [...targets].sort((a, b) => {
				const val = (sp: typeof a) =>
					(sp.terrain === "naturalWonder" ? 20 : 0) + (sp.resource ? 12 : 0) + (sp.terrain === "grassland" ? 2 : 0);
				return val(b) - val(a);
			});
			const chosen = sorted.slice(
				0,
				Math.min(maxPlace, sorted.length, player.maxControlTokens - countPlayerControlTokens(state, seat))
			);
			let score = 30 + cultSlotValue * 5 + chosen.length * 6;
			if (chosen.some((sp) => sp.resource)) {
				score += 18;
			}
			if (chosen.some((sp) => sp.terrain === "naturalWonder")) {
				score += 24;
			}
			if (activeAgendas.has("expansionist") || activeAgendas.has("preservationist") || activeAgendas.has("explorer")) {
				score += 18;
			}
			candidates.push({
				move: { type: "playCulture", targets: chosen.map((sp) => sp.coord) },
				score,
			});
		}
	}

	// 5. Economy — deploy/move Caravans to trade with City-States & Rivals, or explore edges
	{
		const econSlot = getFocusSlot(player, "economy");
		const econCard = getFocusCard(econSlot.cardId);
		const econSlotValue = getEffectiveSlotValue(state, seat, "economy");
		const canWater =
			econCard.tier >= 3 ||
			player.leader === "gitarja" ||
			econCard.id === "unique_gitarja" ||
			econCard.id === "unique_victoria";
		const maxSteps =
			econSlotValue + (econCard.tier >= 3 ? 2 : 1) + getMovementBonus(state, seat, "caravan", econCard.id);
		const caravans = getPlayerUnits(state, seat, "caravan");
		const deployCities = getLegalDeployCities(state, seat);

		const tradeTargets = Object.values(state.map).filter(
			(sp) => (sp.city && sp.city.owner !== seat) || (sp.cityState && sp.cityState.conqueredBy !== seat)
		);

		let bestEconMove: Move | null = null;
		let bestEconScore = -Infinity;

		const evalCaravan = (start: HexCoord, caravanId?: string, deployAt?: HexCoord) => {
			const paths = getLegalCaravanPaths(state, seat, start, maxSteps, econSlotValue, canWater);
			for (const [k, path] of paths.entries()) {
				const sp = state.map[k]!;
				let s = econSlotValue * 4;
				if (sp.cityState && sp.cityState.conqueredBy !== seat) {
					s += activeAgendas.has("patron") || activeAgendas.has("diplomatic") ? 72 : 52;
				} else if (sp.city && sp.city.owner !== seat) {
					s += activeAgendas.has("diplomatic") || activeAgendas.has("hoarder") ? 65 : 46;
				} else {
					if (tradeTargets.length > 0) {
						const curD = Math.min(...tradeTargets.map((t) => hexDistance(start, t.coord)));
						const newD = Math.min(...tradeTargets.map((t) => hexDistance(sp.coord, t.coord)));
						s += (curD - newD) * 10;
					}
					if (isMapEdge(state.map, sp.coord) && exploreEdgeBonus > 0) {
						s += exploreEdgeBonus;
					}
				}
				if (s > bestEconScore) {
					bestEconScore = s;
					bestEconMove = {
						type: "playEconomy",
						caravanActions: [
							caravanId
								? { caravanId, path, tradeDiplomacyType: "embassy" }
								: { deployAt: deployAt!, path, tradeDiplomacyType: "embassy" },
						],
					};
				}
			}
		};

		for (const c of caravans) {
			evalCaravan(c.pos, c.id);
		}
		if (caravans.length < player.maxCaravans && deployCities.length > 0) {
			evalCaravan(deployCities[0]!.coord, undefined, deployCities[0]!.coord);
		}
		if (bestEconMove) {
			candidates.push({ move: bestEconMove, score: bestEconScore });
		}
	}

	// 6. Science — advance Tech Dial toward upgrades and Technophile/Scholarly
	{
		const sciSlot = getFocusSlot(player, "science");
		const sciCard = getFocusCard(sciSlot.cardId);
		const sciSlotValue = getEffectiveSlotValue(state, seat, "science");
		let score = 24 + sciSlotValue * 7;
		if (activeAgendas.has("technophile") || activeAgendas.has("scholarly")) {
			score += 25;
		}
		const availRes = ALL_RESOURCES.find((r) => state.resourceSupply[r] > 0);
		const move: Move = {
			type: "playScience",
			...(sciCard.tier === 2 ? { bonusTokenCard: "military" } : {}),
			...(sciCard.tier === 3 && availRes ? { bonusResource: availRes } : {}),
		};
		candidates.push({ move, score });
	}

	candidates.sort((a, b) => b.score - a.score);
	for (const cand of candidates) {
		try {
			// Verify candidate is strictly legal before returning
			applyMove(state, cand.move, seat);
			return cand.move;
		} catch {
			// Fall through to next candidate
		}
	}

	const fallback = getLegalMoves(state, seat)[0];
	if (!fallback) {
		// Science is always legal during a main turn
		return { type: "playScience" };
	}
	return fallback;
}

export function moveAICore(state: GameState, seat: number): GameState {
	const move = chooseAIMove(state, seat);
	return applyMove(state, move, seat);
}
