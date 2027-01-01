import { InvalidMoveError } from "@boardgamers/protocol/engine";
import { DISTRICTS, GOVERNMENTS, governmentForFocus } from "./content/cards.js";
import { VICTORY_CARD_BY_ID } from "./content/victory.js";
import {
	addTradeTokens,
	advanceTechDial,
	allocateEntityId,
	BARBARIAN_SPAWN_LETTERS,
	canUpgradeAnyFocusCard,
	collectSpaceResource,
	compareRankingTuples,
	countPlayerControlTokens,
	distributeTradeTokens,
	getPlayerRankingTuple,
	getPlayerVictoryCardCount,
	getTerrainDifficulty,
	getUnitsAt,
	hasBarbarianAt,
	isAdjacentToTerrain,
	isFriendlySpace,
	refreshVictoryCards,
} from "./helpers.js";
import { HEX_DIRECTIONS, hexAdd, hexDistance, hexKey, hexNeighbors } from "./hex.js";
import { drawPublicWonder, rollPublicDie } from "./rng.js";
import {
	ALL_WONDER_CATEGORIES,
	type EventDialSection,
	type EventIcon,
	type FocusType,
	type GameState,
	type HexCoord,
	type Move,
} from "./types.js";

/**
 * 6-Section Terra Incognita Event Dial:
 * - 1x Barbarian Spawning
 * - 2x Barbarian Movement
 * - 2x District Activation
 * - 1x Government Adoption / Switch
 * - 2x World Wonder Discount / Cycling
 */
export const EVENT_DIAL_SECTIONS: readonly EventDialSection[] = [
	{ index: 0, icons: ["barbarianSpawn"] },
	{ index: 1, icons: ["barbarianMove", "district"] },
	{ index: 2, icons: ["wonder"] },
	{ index: 3, icons: ["government"] },
	{ index: 4, icons: ["barbarianMove", "district"] },
	{ index: 5, icons: ["wonder"] },
];

export function checkVictoryAndEndIfWon(state: GameState): boolean {
	if (state.ended || state.cancelled) {
		return true;
	}
	refreshVictoryCards(state, VICTORY_CARD_BY_ID);

	const contenders: number[] = [];
	for (const p of state.players) {
		if (!p.dropped && getPlayerVictoryCardCount(state, p.seat) >= 4) {
			contenders.push(p.seat);
		}
	}

	const maxRounds = state.options.maxRounds;
	const hitRoundCap = maxRounds !== undefined && state.round >= maxRounds;

	if (contenders.length === 0 && !hitRoundCap) {
		return false;
	}

	const pool = contenders.length > 0 ? contenders : state.players.filter((p) => !p.dropped).map((p) => p.seat);
	const ranked = [...pool].sort((a, b) =>
		compareRankingTuples(getPlayerRankingTuple(state, a), getPlayerRankingTuple(state, b))
	);
	const topTuple = getPlayerRankingTuple(state, ranked[0]!);
	const winners = ranked.filter((seat) => compareRankingTuples(getPlayerRankingTuple(state, seat), topTuple) === 0);

	state.ended = true;
	state.winners = winners;
	state.pending = null;
	state.pendingEventIcons = [];

	const winnerNames = winners.map((s) => state.players[s]!.name).join(", ");
	const summary =
		contenders.length > 0
			? `Victory at end of Round ${state.round}! Winner: ${winnerNames}`
			: `Round cap (${maxRounds}) reached. Winner by tiebreakers: ${winnerNames}`;

	state.log.push({
		type: "gameEnd",
		round: state.round,
		winners,
		summary,
		simple: summary,
	});
	state.messages.push(summary);
	return true;
}

/**
 * Advances to the next active player in the round, or triggers end-of-round
 * Victory Check followed by Event Dial progression.
 */
export function finishPlayerTurn(state: GameState): void {
	if (state.ended || state.cancelled || state.pending !== null) {
		return;
	}

	refreshVictoryCards(state, VICTORY_CARD_BY_ID);

	const count = state.players.length;
	for (let step = 1; step <= count; step += 1) {
		const nextTurnIndex = state.turnIndex + step;
		if (nextTurnIndex >= count) {
			// End of round! Check victory BEFORE Event Dial per Terra Incognita rules.
			if (checkVictoryAndEndIfWon(state)) {
				return;
			}
			// Advance Event Dial clockwise by 1 section and process its icons.
			state.eventDial = (state.eventDial + 1) % EVENT_DIAL_SECTIONS.length;
			const section = EVENT_DIAL_SECTIONS[state.eventDial]!;
			state.pendingEventIcons = [...section.icons];
			state.log.push({
				type: "event",
				round: state.round,
				summary: `Event Dial advanced to section ${state.eventDial + 1}: ${section.icons.join(", ")}`,
				simple: `Event Dial: ${section.icons.join(", ")}`,
			});
			processPendingEventIcons(state);
			return;
		}

		const candidateSeat = (state.firstPlayer + nextTurnIndex) % count;
		if (!state.players[candidateSeat]!.dropped) {
			state.turnIndex = nextTurnIndex;
			state.activePlayer = candidateSeat;
			return;
		}
	}
}

export function processPendingEventIcons(state: GameState): void {
	while (state.pending === null && state.pendingEventIcons.length > 0 && !state.ended && !state.cancelled) {
		const icon = state.pendingEventIcons.shift()!;
		resolveEventIcon(state, icon);
	}

	if (state.pending === null && state.pendingEventIcons.length === 0 && !state.ended && !state.cancelled) {
		// Start next round
		state.round += 1;
		state.turnIndex = 0;
		const count = state.players.length;
		let nextSeat = state.firstPlayer;
		for (let i = 0; i < count; i += 1) {
			const cand = (state.firstPlayer + i) % count;
			if (!state.players[cand]!.dropped) {
				nextSeat = cand;
				state.turnIndex = i;
				break;
			}
		}
		state.activePlayer = nextSeat;
		state.log.push({
			type: "roundEnd",
			round: state.round - 1,
			summary: `Round ${state.round} begins`,
			simple: `Round ${state.round} begins`,
		});
	}
}

function resolveEventIcon(state: GameState, icon: EventIcon): void {
	switch (icon) {
		case "barbarianSpawn":
			resolveBarbarianSpawn(state);
			break;
		case "barbarianMove":
			resolveBarbarianMovement(state);
			break;
		case "district":
			startDistrictActivation(state);
			break;
		case "government":
			startGovernmentAdoption(state);
			break;
		case "wonder":
			resolveWonderEvent(state);
			break;
	}
}

export function resolveBarbarianSpawn(state: GameState): void {
	// Try up to 11 letters starting from barbarianSpawnIndex to find an unoccupied spawn space
	for (let attempt = 0; attempt < BARBARIAN_SPAWN_LETTERS.length; attempt += 1) {
		const idx = (state.barbarianSpawnIndex + attempt) % BARBARIAN_SPAWN_LETTERS.length;
		const letter = BARBARIAN_SPAWN_LETTERS[idx]!;
		const candidates = Object.values(state.map).filter(
			(sp) =>
				sp.barbarianSpawnLetter === letter &&
				sp.terrain !== "water" &&
				!sp.city &&
				!sp.cityState &&
				!hasBarbarianAt(state, sp.coord)
		);
		if (candidates.length > 0) {
			const target = candidates[0]!;
			// Remove any unprotected control token on spawn space
			if (target.control) {
				delete target.control;
			}
			state.barbarians.push({
				id: allocateEntityId(state, "barb"),
				pos: { ...target.coord },
			});
			state.barbarianSpawnIndex = (idx + 1) % BARBARIAN_SPAWN_LETTERS.length;
			const summary = `Barbarian spawned at ${letter} (${target.key})`;
			state.log.push({ type: "event", round: state.round, summary, simple: summary });
			return;
		}
	}
	state.barbarianSpawnIndex = (state.barbarianSpawnIndex + 1) % BARBARIAN_SPAWN_LETTERS.length;
}

export function resolveBarbarianMovement(state: GameState): void {
	if (state.barbarians.length === 0) {
		return;
	}

	const roll = rollPublicDie(state, 6);
	const dirIndex = roll - 1;
	const reverseDirIndex = (dirIndex + 3) % 6;
	let movedCount = 0;

	const survivingBarbs = [...state.barbarians];

	for (const barb of survivingBarbs) {
		// Check if barb is still alive in state
		if (!state.barbarians.some((b) => b.id === barb.id)) {
			continue;
		}
		const target =
			findBarbarianStepTarget(state, barb.pos, dirIndex) ?? findBarbarianStepTarget(state, barb.pos, reverseDirIndex);
		if (!target) {
			continue;
		}

		// Check if an Army protects this space (standing on it or adjacent friendly Army protecting friendly space)
		const unitsAtTarget = getUnitsAt(state, target.coord);
		const armyOnTarget = unitsAtTarget.find((u) => u.kind === "army");
		if (armyOnTarget) {
			// Army protection bounces Barbarian back!
			continue;
		}

		// Remove Caravans caught on the target space
		const caravansAtTarget = unitsAtTarget.filter((u) => u.kind === "caravan");
		if (caravansAtTarget.length > 0) {
			state.units = state.units.filter((u) => !caravansAtTarget.some((c) => c.id === u.id));
		}

		if (target.city) {
			const owner = state.players[target.city.owner]!;
			if (target.city.isCapital) {
				// Capital raid: owner loses up to 2 Trade Tokens across Focus Cards; Barbarian is destroyed
				let toLose = 2;
				for (const slot of owner.focusRow) {
					if (toLose <= 0) {
						break;
					}
					const lost = Math.min(slot.tradeTokens, toLose);
					slot.tradeTokens -= lost;
					toLose -= lost;
				}
				state.barbarians = state.barbarians.filter((b) => b.id !== barb.id);
				movedCount += 1;
				continue;
			}
			// Non-capital city: if protected by adjacent friendly Army, bounce back; otherwise raze or raid
			const adjacentFriendlyArmy = hexNeighbors(target.coord).some((n) =>
				getUnitsAt(state, n).some((u) => u.kind === "army" && u.owner === target.city!.owner)
			);
			if (adjacentFriendlyArmy) {
				continue;
			}
			// Barbarian raids non-capital city: owner loses 1 Trade Token and Barbarian is destroyed
			for (const slot of owner.focusRow) {
				if (slot.tradeTokens > 0) {
					slot.tradeTokens -= 1;
					break;
				}
			}
			state.barbarians = state.barbarians.filter((b) => b.id !== barb.id);
			movedCount += 1;
			continue;
		}

		if (target.cityState) {
			// Barbarians bounce off City-States
			continue;
		}

		if (target.district) {
			const adjArmy = hexNeighbors(target.coord).some((n) =>
				getUnitsAt(state, n).some((u) => u.kind === "army" && u.owner === target.district!.owner)
			);
			if (adjArmy) {
				continue;
			}
			// Destroy unprotected District (returns to supply) and Barbarian is destroyed
			const owner = state.players[target.district.owner]!;
			if (!owner.availableDistricts.includes(target.district.type)) {
				owner.availableDistricts.push(target.district.type);
			}
			delete target.district;
			state.barbarians = state.barbarians.filter((b) => b.id !== barb.id);
			movedCount += 1;
			continue;
		}

		if (target.control) {
			const adjArmy = hexNeighbors(target.coord).some((n) =>
				getUnitsAt(state, n).some((u) => u.kind === "army" && u.owner === target.control!.owner)
			);
			if (adjArmy) {
				continue;
			}
			if (target.control.reinforced) {
				// Unreinforces control token, Barbarian is destroyed
				target.control.reinforced = false;
				state.barbarians = state.barbarians.filter((b) => b.id !== barb.id);
				movedCount += 1;
				continue;
			}
			// Removes unreinforced control token and moves onto space
			delete target.control;
		}

		if (target.fort) {
			// Forts bounce Barbarians unless neutral
			if (target.fort.owner !== null) {
				continue;
			}
		}

		barb.pos = { ...target.coord };
		movedCount += 1;
	}

	refreshVictoryCards(state, VICTORY_CARD_BY_ID);
	const summary = `Barbarians moved (roll ${roll}, ${movedCount} moved/raided)`;
	state.log.push({ type: "event", round: state.round, summary, simple: summary });
}

function findBarbarianStepTarget(state: GameState, from: HexCoord, dirIndex: number) {
	const dir = HEX_DIRECTIONS[dirIndex]!;
	let cursor = hexAdd(from, dir);
	// Skip over contiguous Water spaces along the ray
	while (true) {
		const sp = state.map[hexKey(cursor)];
		if (!sp) {
			return null;
		}
		if (sp.terrain === "water") {
			cursor = hexAdd(cursor, dir);
			continue;
		}
		if (hasBarbarianAt(state, sp.coord)) {
			return null;
		}
		return sp;
	}
}

export function startDistrictActivation(state: GameState): void {
	const queue: { player: number; districtKey: string; districtType: keyof typeof DISTRICTS }[] = [];
	const count = state.players.length;

	for (let i = 0; i < count; i += 1) {
		const seat = (state.firstPlayer + i) % count;
		if (state.players[seat]!.dropped) {
			continue;
		}
		const districts = Object.values(state.map)
			.filter((sp) => sp.district?.owner === seat)
			.sort((a, b) => a.key.localeCompare(b.key));
		for (const sp of districts) {
			queue.push({
				player: seat,
				districtKey: sp.key,
				districtType: sp.district!.type,
			});
		}
	}

	if (queue.length === 0) {
		return;
	}

	state.pending = {
		kind: "districtActivation",
		queue,
	};
}

export function handleResolveDistrict(
	state: GameState,
	playerSeat: number,
	move: Extract<Move, { type: "resolveDistrict" }>
): void {
	if (state.pending?.kind !== "districtActivation") {
		throw new InvalidMoveError("No district activation pending");
	}
	const current = state.pending.queue[0];
	if (!current || current.player !== playerSeat) {
		throw new InvalidMoveError("Not your district activation");
	}

	const player = state.players[playerSeat]!;
	const space = state.map[current.districtKey];
	const distDef = DISTRICTS[current.districtType];
	let summary = `${player.name} activated ${distDef.name}`;
	let triggeredUpgrades: (2 | 3 | 4)[] = [];

	if (!move.skip && space?.district?.owner === playerSeat) {
		switch (current.districtType) {
			case "campus": {
				const bonus =
					isAdjacentToTerrain(state, space.coord, "mountain") ||
					isAdjacentToTerrain(state, space.coord, "naturalWonder")
						? 2
						: 1;
				triggeredUpgrades = advanceTechDial(player, bonus);
				summary = `${player.name} activated Campus (+${bonus} Tech Dial -> ${player.techDial})`;
				break;
			}
			case "commercialHub": {
				const adjacentWaterOrCs = hexNeighbors(space.coord).some((n) => {
					const adj = state.map[hexKey(n)];
					return adj?.terrain === "water" || adj?.cityState !== undefined;
				});
				const tokens = adjacentWaterOrCs ? 2 : 1;
				let placed = 0;
				if (move.targetFocuses && move.targetFocuses.length > 0) {
					for (const ft of move.targetFocuses.slice(0, tokens)) {
						placed += addTradeTokens(player, ft, 1);
					}
				} else {
					const targetFocus: FocusType = move.targetFocus ?? "economy";
					placed = addTradeTokens(player, targetFocus, tokens);
				}
				summary = `${player.name} activated Commercial Hub (+${placed} Trade Token${placed === 1 ? "" : "s"})`;
				break;
			}
			case "industrialZone": {
				const added = addTradeTokens(player, "industry", 1);
				if (added === 0) {
					player.wonderDiscountBonus += 1;
					summary = `${player.name} activated Industrial Zone (+1 Wonder discount)`;
				} else {
					summary = `${player.name} activated Industrial Zone (+1 Trade Token on Industry)`;
				}
				break;
			}
			case "encampment": {
				if (move.moveArmyId && move.moveArmyTo) {
					const army = state.units.find((u) => u.id === move.moveArmyId && u.owner === playerSeat && u.kind === "army");
					if (!army) {
						throw new InvalidMoveError("Invalid army for Encampment activation");
					}
					const dest = state.map[hexKey(move.moveArmyTo)];
					if (!dest || dest.terrain === "water" || hexDistance(army.pos, move.moveArmyTo) !== 1) {
						throw new InvalidMoveError("Encampment army move must be 1 adjacent non-water space");
					}
					if (hasBarbarianAt(state, dest.coord) || (dest.city && dest.city.owner !== playerSeat)) {
						throw new InvalidMoveError("Encampment move cannot enter hostile city or barbarian");
					}
					army.pos = { ...dest.coord };
					summary = `${player.name} activated Encampment (moved Army to ${dest.key})`;
				} else {
					const targetFocus: FocusType = move.targetFocus ?? "military";
					addTradeTokens(player, targetFocus, 1);
					summary = `${player.name} activated Encampment (+1 Trade Token on ${targetFocus})`;
				}
				break;
			}
			case "theaterSquare": {
				if (move.reinforceHex) {
					const rSp = state.map[hexKey(move.reinforceHex)];
					if (
						!rSp ||
						hexDistance(space.coord, rSp.coord) !== 1 ||
						rSp.control?.owner !== playerSeat ||
						rSp.control.reinforced
					) {
						throw new InvalidMoveError("Invalid reinforce target for Theater Square");
					}
					rSp.control.reinforced = true;
					summary = `${player.name} activated Theater Square (reinforced ${rSp.key})`;
				} else if (move.targetHex) {
					const tSp = state.map[hexKey(move.targetHex)];
					if (
						!tSp ||
						hexDistance(space.coord, tSp.coord) !== 1 ||
						tSp.terrain === "water" ||
						getTerrainDifficulty(player, tSp.terrain) > 3 ||
						tSp.city ||
						tSp.cityState ||
						tSp.district ||
						tSp.fort ||
						tSp.control ||
						hasBarbarianAt(state, tSp.coord)
					) {
						throw new InvalidMoveError("Invalid control placement target for Theater Square");
					}
					if (countPlayerControlTokens(state, playerSeat) < player.maxControlTokens) {
						tSp.control = { owner: playerSeat, reinforced: false };
						collectSpaceResource(state, tSp, playerSeat);
					}
					summary = `${player.name} activated Theater Square (placed control at ${tSp.key})`;
				} else {
					// Fallback: reinforce any adjacent or place on any adjacent valid space, or skip
					const adj = hexNeighbors(space.coord)
						.map((c) => state.map[hexKey(c)])
						.filter((sp): sp is NonNullable<typeof sp> => sp !== undefined);
					const canPlace = adj.find(
						(sp) =>
							sp.terrain !== "water" &&
							getTerrainDifficulty(player, sp.terrain) <= 3 &&
							!sp.city &&
							!sp.cityState &&
							!sp.district &&
							!sp.fort &&
							!sp.control &&
							!hasBarbarianAt(state, sp.coord)
					);
					if (canPlace && countPlayerControlTokens(state, playerSeat) < player.maxControlTokens) {
						canPlace.control = { owner: playerSeat, reinforced: false };
						collectSpaceResource(state, canPlace, playerSeat);
						summary = `${player.name} activated Theater Square (placed control at ${canPlace.key})`;
					}
				}
				break;
			}
		}
	}

	state.log.push({ type: "move", round: state.round, player: playerSeat, move, summary, simple: summary });

	// Pop current district
	state.pending.queue.shift();
	const remainingQueue = state.pending.queue;

	// If Campus triggered a Tech Upgrade, queue it immediately (then resume remaining districts if needed)
	const eligibleUpgrades = triggeredUpgrades.filter((tier) => canUpgradeAnyFocusCard(player, tier));
	if (eligibleUpgrades.length > 0 && remainingQueue.length === 0) {
		state.pending = {
			kind: "techUpgrade",
			player: playerSeat,
			unlockedTier: eligibleUpgrades[0]!,
			remainingUpgrades: eligibleUpgrades.slice(1),
		};
		return;
	}

	if (remainingQueue.length === 0) {
		state.pending = null;
		refreshVictoryCards(state, VICTORY_CARD_BY_ID);
		processPendingEventIcons(state);
	}
}

export function startGovernmentAdoption(state: GameState): void {
	const queue: number[] = [];
	const count = state.players.length;
	for (let i = 0; i < count; i += 1) {
		const seat = (state.firstPlayer + i) % count;
		if (!state.players[seat]!.dropped) {
			queue.push(seat);
		}
	}
	if (queue.length === 0) {
		return;
	}
	state.pending = {
		kind: "governmentAdoption",
		queue,
	};
}

export function handleAdoptGovernment(
	state: GameState,
	playerSeat: number,
	move: Extract<Move, { type: "adoptGovernment" }>
): void {
	if (state.pending?.kind !== "governmentAdoption") {
		throw new InvalidMoveError("No government adoption pending");
	}
	const current = state.pending.queue[0];
	if (current !== playerSeat) {
		throw new InvalidMoveError("Not your turn to adopt a Government");
	}

	const player = state.players[playerSeat]!;
	let summary: string;

	if (move.slotIndex === null) {
		summary = `${player.name} kept their current Government (${player.government ?? "none"})`;
	} else {
		if (move.slotIndex !== 0 && move.slotIndex !== 1) {
			throw new InvalidMoveError("Government can only be adopted onto one of the two Slot 1 cards (index 0 or 1)");
		}
		const slotCard = player.focusRow[move.slotIndex];
		if (!slotCard) {
			throw new InvalidMoveError("Invalid Slot 1 card index");
		}
		const gov = governmentForFocus(slotCard.focusType);
		const changed = player.government !== gov.id;
		player.government = gov.id;
		if (changed && player.leader === "jadwiga") {
			distributeTradeTokens(player, 2, ["culture", "military"]);
		}
		summary = `${player.name} adopted ${gov.name} (+${gov.bonus} ${gov.focusType})`;
	}

	state.log.push({ type: "move", round: state.round, player: playerSeat, move, summary, simple: summary });
	state.pending.queue.shift();

	if (state.pending.queue.length === 0) {
		state.pending = null;
		refreshVictoryCards(state, VICTORY_CARD_BY_ID);
		processPendingEventIcons(state);
	}
}

/**
 * World Wonder Event Dial icon:
 * Discounts each face-up World Wonder by +1 (max discount 3). If a Wonder already reached discount >= 3,
 * it is cycled out and replaced by the next Wonder in its category deck (with discount reset to 0).
 */
export function resolveWonderEvent(state: GameState): void {
	const notes: string[] = [];
	for (const cat of ALL_WONDER_CATEGORIES) {
		const slot = state.wonderMarket[cat];
		if (!slot.wonderId) {
			const next = drawPublicWonder(state, cat);
			if (next) {
				slot.wonderId = next;
				slot.discount = 0;
				notes.push(`${cat}: revealed ${next}`);
			}
			continue;
		}
		if (slot.discount >= 2 && state.wonderDecks[cat].length > 0) {
			// Cycle stale wonder out for a newer era wonder
			const next = drawPublicWonder(state, cat)!;
			slot.wonderId = next;
			slot.discount = 0;
			notes.push(`${cat}: cycled to ${next}`);
		} else {
			slot.discount += 1;
			notes.push(`${cat}: discount ${slot.discount}`);
		}
	}

	const summary = `World Wonder market updated (${notes.join("; ")})`;
	state.log.push({ type: "event", round: state.round, summary, simple: summary });
}

export function getGovernmentBonusSummary(gov: keyof typeof GOVERNMENTS): string {
	const def = GOVERNMENTS[gov];
	return `${def.name} (+${def.bonus} ${def.focusType})`;
}

export function isPlayerFriendlyNeighbor(state: GameState, seat: number, coord: HexCoord): boolean {
	return hexNeighbors(coord).some((n) => {
		const sp = state.map[hexKey(n)];
		return sp !== undefined && isFriendlySpace(sp, seat);
	});
}
