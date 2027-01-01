import { InvalidMoveError } from "@boardgamers/protocol/engine";
import { CITY_STATE_BY_ID } from "./content/city-states.js";
import { getFocusCard } from "./content/cards.js";
import { VICTORY_CARD_BY_ID } from "./content/victory.js";
import { WONDER_BY_ID } from "./content/wonders.js";
import { finishPlayerTurn } from "./events.js";
import {
	addTradeTokens,
	advanceTechDial,
	canUpgradeAnyFocusCard,
	collectSpaceResource,
	countPlayerControlTokens,
	distributeTradeTokens,
	getFocusSlot,
	getPlayerControlledResources,
	getUnitsAt,
	hasBarbarianAt,
	isAdjacentToTerrain,
	refreshVictoryCards,
	spendTradeTokens,
} from "./helpers.js";
import { hexKey, hexNeighbors } from "./hex.js";
import { rollPublicDie } from "./rng.js";
import { TERRAIN_DEFENSE, type CombatState, type GameState, type HexCoord, type MapSpace, type Move } from "./types.js";

export function computeAttackerBaseBonus(
	state: GameState,
	attackerSeat: number,
	targetSpace: MapSpace,
	targetKind: CombatState["targetKind"],
	focusSlotValue: number,
	cardId: string
): number {
	const player = state.players[attackerSeat]!;
	const card = getFocusCard(cardId);
	let bonus = focusSlotValue;

	// Focus Card tier bonuses (Military II: +1, III: +2, IV: +3)
	if (card.tier === 2) {
		bonus += 1;
	} else if (card.tier === 3) {
		bonus += 2;
	} else if (card.tier === 4) {
		bonus += 3;
	}

	// Unique card bonuses
	if (card.id === "unique_trajan") {
		bonus += 1;
	} else if (card.id === "unique_tomyris" && targetKind === "barbarian") {
		bonus += 2;
	} else if (
		card.id === "unique_tamar" &&
		(targetKind === "city" || targetKind === "capital" || targetKind === "fort")
	) {
		bonus += 2;
	} else if (card.id === "unique_shaka") {
		bonus += 2;
	}

	// Leader combat abilities
	if (
		player.leader === "teddy_roosevelt" &&
		(targetSpace.terrain === "hills" || targetSpace.terrain === "forest" || targetSpace.tileId.startsWith("cap_"))
	) {
		bonus += 1;
	}
	if (player.leader === "montezuma") {
		// This existing bonus counts ordinary Resource tokens, not reusable Natural Wonder tokens.
		const distinctResources = new Set(getPlayerControlledResources(state, attackerSeat)).size;
		bonus += Math.min(3, distinctResources);
	}
	if (player.leader === "hojo_tokimune" && isAdjacentToTerrain(state, targetSpace.coord, "water")) {
		bonus += 1;
	}
	if (player.leader === "tomyris" && targetKind === "barbarian") {
		bonus += 2;
	}
	if (
		player.leader === "suleiman" &&
		(targetKind === "city" || targetKind === "capital" || targetKind === "cityState")
	) {
		bonus += 2;
	}
	if (player.leader === "jadwiga" && targetKind === "fort") {
		bonus += 1;
	}
	if (player.leader === "shaka") {
		bonus += 1;
	}

	// World Wonders
	for (const wId of player.wonders) {
		const w = WONDER_BY_ID[wId];
		if (w?.effectType === "combat_bonus") {
			bonus += w.effectValue;
		}
	}

	// Diplomacy & City-State cards
	for (const dip of player.diplomacy) {
		if (dip.kind === "cityState") {
			const cs = CITY_STATE_BY_ID[dip.type as keyof typeof CITY_STATE_BY_ID];
			if (cs?.bonusType === "military_combat") {
				bonus += cs.bonusValue;
			}
		} else if (dip.type === "jointWar") {
			if (targetKind === "barbarian" || dip.fromPlayer !== getDefenderSeat(targetSpace)) {
				bonus += 1;
			}
		}
	}

	return bonus;
}

export function getDefenderSeat(space: MapSpace): number | null {
	if (space.city) {
		return space.city.owner;
	}
	if (space.district) {
		return space.district.owner;
	}
	if (space.control) {
		return space.control.owner;
	}
	if (space.fort) {
		return space.fort.owner;
	}
	if (space.cityState) {
		return space.cityState.conqueredBy;
	}
	return null;
}

export function determineTargetKind(
	state: GameState,
	space: MapSpace,
	attackerSeat: number
): CombatState["targetKind"] {
	if (hasBarbarianAt(state, space.coord)) {
		return "barbarian";
	}
	if (space.city && space.city.owner !== attackerSeat) {
		return space.city.isCapital ? "capital" : "city";
	}
	if (space.cityState && space.cityState.conqueredBy !== attackerSeat) {
		return "cityState";
	}
	if (space.fort && space.fort.owner !== attackerSeat) {
		return "fort";
	}
	if (space.district && space.district.owner !== attackerSeat) {
		return "district";
	}
	if (space.control && space.control.owner !== attackerSeat) {
		return "control";
	}
	return "unit";
}

export function computeDefenderBaseBonus(
	state: GameState,
	targetSpace: MapSpace,
	targetKind: CombatState["targetKind"],
	defenderSeat: number | null
): number {
	const terrainDef = TERRAIN_DEFENSE[targetSpace.terrain];
	let bonus = terrainDef;

	switch (targetKind) {
		case "barbarian":
			bonus = terrainDef + (targetSpace.fort ? 1 : 0);
			break;
		case "control":
			bonus = terrainDef + (targetSpace.control?.reinforced ? 1 : 0);
			break;
		case "district":
			bonus = terrainDef + 2;
			break;
		case "city":
			bonus = terrainDef + 4;
			break;
		case "capital":
			bonus = terrainDef + 5;
			break;
		case "cityState":
			bonus = CITY_STATE_BY_ID[targetSpace.cityState!.id].defense;
			break;
		case "fort":
			bonus = terrainDef + 3;
			break;
		case "unit":
			bonus = terrainDef;
			break;
	}

	// Garrisoned friendly Army on the defended space grants +1 Defense
	if (defenderSeat !== null) {
		const hasGarrisonArmy = getUnitsAt(state, targetSpace.coord).some(
			(u) => u.kind === "army" && u.owner === defenderSeat
		);
		if (hasGarrisonArmy) {
			bonus += 1;
		}

		const defPlayer = state.players[defenderSeat]!;
		// Adjacent Encampment protects Cities & Forts
		if (targetKind === "city" || targetKind === "capital" || targetKind === "fort") {
			const hasAdjEncampment = hexNeighbors(targetSpace.coord).some((n) => {
				const adj = state.map[hexKey(n)];
				return adj?.district?.owner === defenderSeat && adj.district.type === "encampment";
			});
			if (hasAdjEncampment) {
				bonus += 1;
			}
		}

		// Leader defensive passives
		if (defPlayer.leader === "tamar" && (targetKind === "city" || targetKind === "capital" || targetKind === "fort")) {
			bonus += 2;
		}
		if (defPlayer.leader === "hojo_tokimune" && targetKind === "district") {
			bonus += 1;
		}
		if (defPlayer.leader === "gilgamesh") {
			const hasAlliedCs = defPlayer.diplomacy.some((d) => d.kind === "cityState");
			if (hasAlliedCs) {
				bonus += 1;
			}
		}

		// Wonder defensive passives
		for (const wId of defPlayer.wonders) {
			const w = WONDER_BY_ID[wId];
			if (
				w?.effectType === "defense_bonus" &&
				(targetKind === "city" || targetKind === "capital" || targetKind === "district" || targetKind === "fort")
			) {
				bonus += w.effectValue;
			}
		}

		// Diplomacy defensive passives
		for (const dip of defPlayer.diplomacy) {
			if (dip.kind === "player" && dip.type === "defensivePact") {
				bonus += 1;
			} else if (dip.kind === "cityState") {
				const cs = CITY_STATE_BY_ID[dip.type as keyof typeof CITY_STATE_BY_ID];
				if (
					cs?.bonusType === "defense_cities" &&
					(targetKind === "city" || targetKind === "capital" || targetKind === "fort")
				) {
					bonus += cs.bonusValue;
				}
			}
		}
	}

	return bonus;
}

export function startCombat(
	state: GameState,
	params: {
		attacker: number;
		armyId: string;
		from: HexCoord;
		target: HexCoord;
		focusSlotValue: number;
		cardId: string;
		remainingMoves: number;
		remainingArmyActions: number;
	}
): void {
	const targetSpace = state.map[hexKey(params.target)];
	if (!targetSpace) {
		throw new InvalidMoveError("Combat target space does not exist");
	}

	const targetKind = determineTargetKind(state, targetSpace, params.attacker);
	let defenderSeat = getDefenderSeat(targetSpace);
	if (targetKind === "barbarian") {
		defenderSeat = null;
	} else if (targetKind === "unit") {
		const enemyUnit = getUnitsAt(state, targetSpace.coord).find((u) => u.owner !== params.attacker);
		defenderSeat = enemyUnit ? enemyUnit.owner : null;
	}

	const attackerDie = rollPublicDie(state, 6);
	const defenderDie = rollPublicDie(state, 6);
	const attackerBaseBonus = computeAttackerBaseBonus(
		state,
		params.attacker,
		targetSpace,
		targetKind,
		params.focusSlotValue,
		params.cardId
	);
	const defenderBaseBonus = computeDefenderBaseBonus(state, targetSpace, targetKind, defenderSeat);

	const combat: CombatState = {
		attacker: params.attacker,
		defender: defenderSeat,
		armyId: params.armyId,
		from: { ...params.from },
		target: { ...params.target },
		targetKind,
		attackerDie,
		defenderDie,
		attackerBaseBonus,
		defenderBaseBonus,
		attackerTokensSpent: 0,
		defenderTokensSpent: 0,
		attackerRerolls: 0,
		defenderRerolls: 0,
		stage: "attacker_boost",
		remainingMoves: params.remainingMoves,
		remainingArmyActions: params.remainingArmyActions,
		focusSlotValue: params.focusSlotValue,
		cardId: params.cardId,
	};

	state.pending = { kind: "combat", combat };

	// Auto-resolve immediately if neither attacker nor defender has Military Trade Tokens to spend
	const attackerMilTokens = getFocusSlot(state.players[params.attacker]!, "military").tradeTokens;
	const defenderMilTokens =
		defenderSeat !== null && !state.players[defenderSeat]!.dropped
			? getFocusSlot(state.players[defenderSeat]!, "military").tradeTokens
			: 0;

	if (attackerMilTokens === 0 && defenderMilTokens === 0) {
		resolveCombat(state);
	} else if (attackerMilTokens === 0 && defenderMilTokens > 0) {
		combat.stage = "defender_boost";
	}
}

export function handleCombatBoost(
	state: GameState,
	playerSeat: number,
	move: Extract<Move, { type: "combatBoost" }>
): void {
	if (state.pending?.kind !== "combat") {
		throw new InvalidMoveError("No combat is currently in progress");
	}
	const combat = state.pending.combat;
	const expectedSeat = combat.stage === "attacker_boost" ? combat.attacker : combat.defender;
	if (expectedSeat !== playerSeat) {
		throw new InvalidMoveError("It is not your combat decision");
	}

	const player = state.players[playerSeat]!;
	let summary: string;

	if (move.mode === "addStrength") {
		if (!spendTradeTokens(player, "military", 1)) {
			throw new InvalidMoveError("No Military Trade Tokens available to boost combat");
		}
		if (combat.stage === "attacker_boost") {
			combat.attackerTokensSpent += 1;
		} else {
			combat.defenderTokensSpent += 1;
		}
		summary = `${player.name} spent 1 Military Trade Token for +1 Combat Value`;
	} else if (move.mode === "reroll") {
		if (!spendTradeTokens(player, "military", 1)) {
			throw new InvalidMoveError("No Military Trade Tokens available to reroll die");
		}
		const newRoll = rollPublicDie(state, 6);
		if (combat.stage === "attacker_boost") {
			combat.attackerDie = newRoll;
			combat.attackerRerolls += 1;
		} else {
			combat.defenderDie = newRoll;
			combat.defenderRerolls += 1;
		}
		summary = `${player.name} spent 1 Military Trade Token to reroll combat die (${newRoll})`;
	} else {
		summary = `${player.name} confirmed combat roll`;
	}

	state.log.push({ type: "move", round: state.round, player: playerSeat, move, summary, simple: summary });

	if (move.mode === "confirm") {
		if (combat.stage === "attacker_boost") {
			const defSeat = combat.defender;
			if (
				defSeat !== null &&
				!state.players[defSeat]!.dropped &&
				getFocusSlot(state.players[defSeat]!, "military").tradeTokens > 0
			) {
				combat.stage = "defender_boost";
				return;
			}
			resolveCombat(state);
		} else {
			resolveCombat(state);
		}
	} else {
		// If the player just spent their last Military token, auto-advance stage if desired?
		// Keep explicit confirm or auto-advance only when 0 tokens left so UI never gets stuck.
		const tokensLeft = getFocusSlot(player, "military").tradeTokens;
		if (tokensLeft === 0) {
			if (combat.stage === "attacker_boost") {
				const defSeat = combat.defender;
				if (
					defSeat !== null &&
					!state.players[defSeat]!.dropped &&
					getFocusSlot(state.players[defSeat]!, "military").tradeTokens > 0
				) {
					combat.stage = "defender_boost";
					return;
				}
				resolveCombat(state);
			} else {
				resolveCombat(state);
			}
		}
	}
}

export function resolveCombat(state: GameState): void {
	if (state.pending?.kind !== "combat") {
		return;
	}
	const combat = state.pending.combat;
	const attacker = state.players[combat.attacker]!;
	const targetSpace = state.map[hexKey(combat.target)]!;
	const army = state.units.find((u) => u.id === combat.armyId);

	const attackerTotal = combat.attackerDie + combat.attackerBaseBonus + combat.attackerTokensSpent;
	const defenderTotal = combat.defenderDie + combat.defenderBaseBonus + combat.defenderTokensSpent;
	const attackerWins = attackerTotal > defenderTotal; // Defender wins ties!

	let triggeredUpgrades: (2 | 3 | 4)[] = [];
	let outcomeNote: string;

	if (attackerWins) {
		attacker.combatVictories += 1;

		// Tomyris passive: +1 Trade Token on Military after winning combat
		if (attacker.leader === "tomyris") {
			addTradeTokens(attacker, "military", 1);
		}

		// Collateral defeat of enemy units on the target space
		state.units = state.units.filter(
			(u) => !(u.owner !== combat.attacker && u.pos.q === combat.target.q && u.pos.r === combat.target.r)
		);

		switch (combat.targetKind) {
			case "barbarian": {
				state.barbarians = state.barbarians.filter(
					(b) => !(b.pos.q === combat.target.q && b.pos.r === combat.target.r)
				);
				distributeTradeTokens(attacker, 1, ["military", "industry"]);
				if (attacker.leader === "gilgamesh") {
					triggeredUpgrades = advanceTechDial(attacker, 1);
				}
				if (army) {
					army.pos = { ...combat.target };
				}
				outcomeNote = `${attacker.name} defeated Barbarian at ${targetSpace.key} (${attackerTotal} vs ${defenderTotal})`;
				break;
			}
			case "control": {
				delete targetSpace.control;
				if (countPlayerControlTokens(state, combat.attacker) < attacker.maxControlTokens) {
					targetSpace.control = { owner: combat.attacker, reinforced: false };
					collectSpaceResource(state, targetSpace, combat.attacker);
				}
				if (army) {
					army.pos = { ...combat.target };
				}
				outcomeNote = `${attacker.name} captured control space ${targetSpace.key} (${attackerTotal} vs ${defenderTotal})`;
				break;
			}
			case "district": {
				if (targetSpace.district) {
					const oldOwner = state.players[targetSpace.district.owner]!;
					if (!oldOwner.availableDistricts.includes(targetSpace.district.type)) {
						oldOwner.availableDistricts.push(targetSpace.district.type);
					}
					delete targetSpace.district;
				}
				if (countPlayerControlTokens(state, combat.attacker) < attacker.maxControlTokens) {
					targetSpace.control = { owner: combat.attacker, reinforced: false };
					collectSpaceResource(state, targetSpace, combat.attacker);
				}
				if (army) {
					army.pos = { ...combat.target };
				}
				outcomeNote = `${attacker.name} razed District at ${targetSpace.key} (${attackerTotal} vs ${defenderTotal})`;
				break;
			}
			case "city": {
				if (targetSpace.city) {
					const oldOwner = state.players[targetSpace.city.owner]!;
					for (const wId of targetSpace.city.wonders) {
						oldOwner.wonders = oldOwner.wonders.filter((id) => id !== wId);
						if (!attacker.wonders.includes(wId)) {
							attacker.wonders.push(wId);
						}
					}
					targetSpace.city.owner = combat.attacker;
				}
				if (attacker.leader === "suleiman") {
					distributeTradeTokens(attacker, 2, ["military", "economy"]);
				}
				if (army) {
					army.pos = { ...combat.target };
				}
				outcomeNote = `${attacker.name} conquered City at ${targetSpace.key} (${attackerTotal} vs ${defenderTotal})`;
				break;
			}
			case "capital": {
				// Capital raid: steal 1 Wonder if present, otherwise steal up to 2 Trade Tokens; Army returns to `from`
				const defender = combat.defender !== null ? state.players[combat.defender]! : null;
				if (targetSpace.city && targetSpace.city.wonders.length > 0 && defender) {
					const stolenWonder = targetSpace.city.wonders.pop()!;
					defender.wonders = defender.wonders.filter((id) => id !== stolenWonder);
					attacker.wonders.push(stolenWonder);
					outcomeNote = `${attacker.name} raided ${defender.name}'s Capital and seized ${stolenWonder} (${attackerTotal} vs ${defenderTotal})`;
				} else if (defender) {
					let stolen = 0;
					for (const slot of defender.focusRow) {
						if (stolen >= 2) {
							break;
						}
						const take = Math.min(slot.tradeTokens, 2 - stolen);
						slot.tradeTokens -= take;
						stolen += take;
					}
					distributeTradeTokens(attacker, Math.max(1, stolen), ["military", "industry"]);
					outcomeNote = `${attacker.name} raided ${defender.name}'s Capital for Trade Tokens (${attackerTotal} vs ${defenderTotal})`;
				} else {
					outcomeNote = `${attacker.name} raided Capital (${attackerTotal} vs ${defenderTotal})`;
				}
				if (army) {
					army.pos = { ...combat.from };
				}
				break;
			}
			case "cityState": {
				if (targetSpace.cityState) {
					const csId = targetSpace.cityState.id;
					const prevConqueror = targetSpace.cityState.conqueredBy;
					// Remove any player's City-State Diplomacy Card for this City-State
					for (const p of state.players) {
						p.diplomacy = p.diplomacy.filter((d) => !(d.kind === "cityState" && d.type === csId));
					}
					if (prevConqueror !== null && prevConqueror !== combat.attacker) {
						// Liberate or take over: attacker claims City-State and gains 2 Trade Tokens
						targetSpace.cityState.conqueredBy = combat.attacker;
						distributeTradeTokens(attacker, 2, ["economy", "military"]);
					} else {
						targetSpace.cityState.conqueredBy = combat.attacker;
						distributeTradeTokens(attacker, 1, ["military", "industry"]);
					}
				}
				if (army) {
					army.pos = { ...combat.target };
				}
				outcomeNote = `${attacker.name} conquered City-State at ${targetSpace.key} (${attackerTotal} vs ${defenderTotal})`;
				break;
			}
			case "fort": {
				if (targetSpace.fort) {
					targetSpace.fort.owner = combat.attacker;
				}
				if (
					attacker.leader === "jadwiga" &&
					countPlayerControlTokens(state, combat.attacker) < attacker.maxControlTokens
				) {
					const adjEmpty = hexNeighbors(targetSpace.coord)
						.map((c) => state.map[hexKey(c)])
						.find(
							(sp) =>
								sp !== undefined &&
								sp.terrain !== "water" &&
								!sp.city &&
								!sp.cityState &&
								!sp.district &&
								!sp.fort &&
								!sp.control &&
								!hasBarbarianAt(state, sp.coord)
						);
					if (adjEmpty) {
						adjEmpty.control = { owner: combat.attacker, reinforced: false };
						collectSpaceResource(state, adjEmpty, combat.attacker);
					}
				}
				if (army) {
					army.pos = { ...combat.target };
				}
				outcomeNote = `${attacker.name} captured Fort at ${targetSpace.key} (${attackerTotal} vs ${defenderTotal})`;
				break;
			}
			case "unit": {
				if (army) {
					army.pos = { ...combat.target };
				}
				outcomeNote = `${attacker.name} defeated enemy unit at ${targetSpace.key} (${attackerTotal} vs ${defenderTotal})`;
				break;
			}
		}
	} else {
		// Defender wins (including ties): attacking Army is destroyed
		state.units = state.units.filter((u) => u.id !== combat.armyId);
		outcomeNote = `${attacker.name}'s attack at ${targetSpace.key} was repelled (${attackerTotal} vs ${defenderTotal})`;
	}

	state.pending = null;
	refreshVictoryCards(state, VICTORY_CARD_BY_ID);
	state.log.push({ type: "event", round: state.round, summary: outcomeNote, simple: outcomeNote });

	const eligibleUpgrades = triggeredUpgrades.filter((tier) => canUpgradeAnyFocusCard(attacker, tier));
	if (eligibleUpgrades.length > 0) {
		state.pending = {
			kind: "techUpgrade",
			player: combat.attacker,
			unlockedTier: eligibleUpgrades[0]!,
			remainingUpgrades: eligibleUpgrades.slice(1),
		};
		return;
	}

	finishPlayerTurn(state);
}
