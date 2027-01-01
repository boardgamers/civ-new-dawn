import { InvalidMoveError } from "@boardgamers/protocol/engine";
import { handleCombatBoost, startCombat } from "./combat.js";
import { CITY_STATE_BY_ID, PLAYER_DIPLOMACY_CARDS } from "./content/city-states.js";
import { getFocusCard, getStandardFocusCard } from "./content/cards.js";
import { LEADER_BY_ID } from "./content/leaders.js";
import { MAP_TILE_BY_ID } from "./content/tiles.js";
import { VICTORY_CARD_BY_ID } from "./content/victory.js";
import { WONDER_BY_ID } from "./content/wonders.js";
import { finishPlayerTurn, handleAdoptGovernment, handleResolveDistrict, processPendingEventIcons } from "./events.js";
import {
	addTradeTokens,
	advanceTechDial,
	allocateEntityId,
	applyTileToMap,
	canUpgradeAnyFocusCard,
	collectSpaceResource,
	countPlayerControlTokens,
	distributeTradeTokens,
	getEffectiveSlotValue,
	getFocusSlot,
	getPlayerControlledResources,
	getPlayerUnits,
	getTerrainDifficulty,
	getUnitsAt,
	hasBarbarianAt,
	hasOpenBordersWith,
	isFriendlySpace,
	isHostileSpace,
	isMatureCity,
	refreshVictoryCards,
	resetFocusCard,
	spendTradeTokens,
} from "./helpers.js";
import { hexDistance, hexKey, hexNeighbors, isMapEdge, validateTilePlacement } from "./hex.js";
import {
	createEmptyPublicReveals,
	drawPublicUnexploredTile,
	drawPublicWonder,
	returnPublicUnexploredTile,
	withReplayReveals,
} from "./rng.js";
import { collectUndoneIndices, findUndoableMoveIndex, isMoveEligibleForSameTurnUndo } from "./same-turn-undo.js";
import { initGame } from "./setup.js";
import {
	computeWonderProduction,
	getExpectedActor,
	getLegalCityTargets,
	getLegalCultureReplaceTargets,
	getLegalCultureTargets,
	getLegalDistrictTargets,
	getLegalExplorePlacements,
	getLegalReinforceTargets,
	getMovementBonus,
} from "./legal-moves.js";
import { buildStartingFocusRow } from "./setup.js";
import {
	ALL_FOCUS_TYPES,
	ALL_RESOURCES,
	type FocusType,
	type GameState,
	type HexCoord,
	type HexKey,
	type Move,
	type PlayerDiplomacyType,
	type UnitInstance,
} from "./types.js";

/**
 * Validates and applies a player move atomically:
 * mutates a working clone and commits onto `state` only if validation succeeds,
 * throwing `InvalidMoveError` without mutating the caller's state on any illegal move.
 */
export function applyMove(state: GameState, move: Move, playerSeat: number): GameState {
	if (!move || typeof move !== "object" || typeof move.type !== "string") {
		throw new InvalidMoveError("Malformed move object");
	}
	if (state.ended || state.cancelled) {
		throw new InvalidMoveError("Game has already ended");
	}
	if (!Number.isInteger(playerSeat) || playerSeat < 0 || playerSeat >= state.players.length) {
		throw new InvalidMoveError(`Invalid player seat ${playerSeat}`);
	}

	const expected = getExpectedActor(state);
	if (expected !== playerSeat) {
		throw new InvalidMoveError(`Not player ${playerSeat}'s turn (waiting on player ${expected})`);
	}

	if (move.type === "undo") {
		const targetIdx = findUndoableMoveIndex(state, playerSeat);
		if (targetIdx === null) {
			throw new InvalidMoveError("No non-final deterministic action available to undo");
		}
		const skip = collectUndoneIndices(state.log, state.log.length);
		skip.add(targetIdx);
		const restored = replayState(state, { to: state.log.length, extraSkipIndices: skip });
		const playerName = restored.players[playerSeat]?.name ?? `Player ${playerSeat + 1}`;
		const summary = `${playerName} undid previous action`;
		restored.log = [
			...structuredClone(state.log),
			{
				type: "undo",
				round: restored.round,
				player: playerSeat,
				undoneIndex: targetIdx,
				summary,
				simple: summary,
			},
		];
		return restored;
	}

	// `replayBase` is an immutable initial snapshot; share its reference instead of deep-cloning the whole initial map on every move.
	const { replayBase, ...mutablePart } = state;
	const working: GameState = structuredClone(mutablePart);
	if (replayBase) {
		working.replayBase = replayBase;
	}
	executeValidatedMove(working, move, playerSeat);
	if (isMoveEligibleForSameTurnUndo(state, working, playerSeat, move)) {
		const last = working.log[working.log.length - 1];
		if (last && last.type === "move") {
			last.undoable = true;
		}
	}
	return working;
}

export function replayState(
	data: GameState,
	options?: { to?: number; extraSkipIndices?: ReadonlySet<number> }
): GameState {
	const first = data.log[0];
	if (!first || first.type !== "init") {
		throw new Error("Cannot replay state without init log entry");
	}
	const limit = options?.to !== undefined ? Math.max(0, Math.min(options.to, data.log.length)) : data.log.length;
	const skipped = collectUndoneIndices(data.log, limit);
	if (options?.extraSkipIndices) {
		for (const idx of options.extraSkipIndices) {
			skipped.add(idx);
		}
	}

	const runReplayLoop = (initial: GameState): GameState => {
		let reconstructed = initial;
		for (let seat = 0; seat < reconstructed.players.length; seat += 1) {
			const origName = data.players[seat]?.name;
			if (origName) {
				reconstructed.players[seat]!.name = origName;
			}
		}

		for (let i = 1; i < limit; i += 1) {
			if (skipped.has(i)) {
				continue;
			}
			const entry = data.log[i]!;
			if (entry.type === "move") {
				const start = reconstructed.log.length;
				reconstructed = applyMove(reconstructed, entry.move, entry.player);
				// Provenance is not a game rule, but must survive replay/save boundaries.
				if (entry.automatic !== undefined) {
					for (const generated of reconstructed.log.slice(start)) {
						if (generated.type === "move") {
							generated.automatic = entry.automatic;
						}
					}
				}
			} else if (entry.type === "drop") {
				reconstructed = dropPlayerCore(reconstructed, entry.player);
				// A drop may automatically resolve a prompt or finish a round, appending
				// several records. Consume that whole transition instead of replaying its
				// automatic moves a second time; trim it if the prefix ends inside it.
				const transitionEnd = reconstructed.log.length;
				if (transitionEnd > limit) {
					reconstructed.log.length = limit;
					break;
				}
				i = transitionEnd - 1;
			}
		}
		if (skipped.size > 0) {
			reconstructed.log = structuredClone(data.log.slice(0, limit));
		}
		return reconstructed;
	};

	if (first.useReplayBase && data.replayBase && first.seed) {
		const base: GameState = {
			...structuredClone(data.replayBase),
			replayBase: structuredClone(data.replayBase),
			publicReveals: createEmptyPublicReveals(),
		};
		return runReplayLoop(base);
	}

	if (first.seed) {
		return runReplayLoop(initGame(first.players, first.options, first.seed));
	}

	if (!data.replayBase) {
		throw new Error("Cannot replay stripped state without replayBase");
	}

	const base: GameState = {
		...structuredClone(data.replayBase),
		replayBase: structuredClone(data.replayBase),
		publicReveals: createEmptyPublicReveals(),
	};
	const reveals = data.publicReveals ?? createEmptyPublicReveals();
	return withReplayReveals(reveals, () => runReplayLoop(base));
}

function executeValidatedMove(state: GameState, move: Move, seat: number): void {
	// If a pending prompt exists, only matching prompt moves are legal
	if (state.pending !== null) {
		switch (state.pending.kind) {
			case "leaderDraft":
				if (move.type !== "draftLeader") {
					throw new InvalidMoveError("Expected draftLeader move");
				}
				handleDraftLeader(state, seat, move);
				return;
			case "combat":
				if (move.type !== "combatBoost") {
					throw new InvalidMoveError("Expected combatBoost move during active combat");
				}
				handleCombatBoost(state, seat, move);
				return;
			case "exploreTile":
				if (move.type === "placeExploredTile") {
					handlePlaceExploredTile(state, seat, move);
					return;
				}
				if (move.type === "skipExplore") {
					handleSkipExplore(state, seat, move);
					return;
				}
				throw new InvalidMoveError("Expected placeExploredTile or skipExplore move");
			case "techUpgrade":
				if (move.type !== "upgradeFocusCard") {
					throw new InvalidMoveError("Expected upgradeFocusCard move");
				}
				handleUpgradeFocusCard(state, seat, move);
				return;
			case "districtActivation":
				if (move.type !== "resolveDistrict") {
					throw new InvalidMoveError("Expected resolveDistrict move");
				}
				handleResolveDistrict(state, seat, move);
				return;
			case "governmentAdoption":
				if (move.type !== "adoptGovernment") {
					throw new InvalidMoveError("Expected adoptGovernment move");
				}
				handleAdoptGovernment(state, seat, move);
				return;
			case "bonusSlotOne":
				if (move.type !== "resolveBonusSlotOne") {
					throw new InvalidMoveError("Expected resolveBonusSlotOne move");
				}
				handleBonusSlotOne(state, seat, move);
				return;
		}
	}

	// Normal Turn: play one of the 6 Focus Cards
	switch (move.type) {
		case "playCulture":
			handlePlayCulture(state, seat, move);
			return;
		case "playEconomy":
			handlePlayEconomy(state, seat, move);
			return;
		case "playGrowth":
			handlePlayGrowth(state, seat, move);
			return;
		case "playIndustry":
			handlePlayIndustry(state, seat, move);
			return;
		case "playMilitary":
			handlePlayMilitary(state, seat, move);
			return;
		case "playScience":
			handlePlayScience(state, seat, move);
			return;
		default:
			throw new InvalidMoveError(`Move type ${move.type} is not valid during a main Focus Card turn`);
	}
}

function handleDraftLeader(state: GameState, seat: number, move: Extract<Move, { type: "draftLeader" }>): void {
	if (state.pending?.kind !== "leaderDraft") {
		throw new InvalidMoveError("No leader draft active");
	}
	if (!state.pending.availableLeaders.includes(move.leader)) {
		throw new InvalidMoveError(`Leader ${move.leader} is not available`);
	}

	const player = state.players[seat]!;
	player.leader = move.leader;
	player.focusRow = buildStartingFocusRow(move.leader);
	// Preserve starting turn-order trade tokens on slot 0
	if (seat >= 1 && player.focusRow[0]) {
		player.focusRow[0].tradeTokens = seat >= 3 ? 2 : 1;
	}

	state.pending.availableLeaders = state.pending.availableLeaders.filter((l) => l !== move.leader);
	state.pending.queue.shift();

	const leaderName = LEADER_BY_ID[move.leader].name;
	const summary = `${player.name} drafted ${leaderName}`;
	state.log.push({ type: "move", round: state.round, player: seat, move, summary, simple: summary });

	if (state.pending.queue.length === 0) {
		state.pending = null;
	}
}

function handlePlayCulture(state: GameState, seat: number, move: Extract<Move, { type: "playCulture" }>): void {
	const player = state.players[seat]!;
	const slot = getFocusSlot(player, "culture");
	const card = getFocusCard(slot.cardId);
	const spendTokens = move.spendTokens ?? 0;

	if (spendTokens < 0 || !spendTradeTokens(player, "culture", spendTokens)) {
		throw new InvalidMoveError("Insufficient Trade Tokens on Culture");
	}

	const slotValue = getEffectiveSlotValue(state, seat, "culture", spendTokens);
	const maxRange = card.tier >= 3 ? 2 : 1;
	let maxPlacements = card.tier >= 3 ? 3 : 2;
	if (card.id === "unique_catherine_de_medici" && player.wonders.length > 0) {
		maxPlacements += 1;
	}

	if (move.targets.length > maxPlacements) {
		throw new InvalidMoveError(`Culture allows at most ${maxPlacements} control placements`);
	}

	const placedKeys = new Set<HexKey>();
	for (const target of move.targets) {
		const tk = hexKey(target);
		if (placedKeys.has(tk)) {
			throw new InvalidMoveError(`Duplicate Culture target ${tk}`);
		}
		if (countPlayerControlTokens(state, seat) >= player.maxControlTokens) {
			throw new InvalidMoveError("Control token pool (34) exhausted");
		}
		const legal = getLegalCultureTargets(state, seat, slotValue, maxRange, placedKeys);
		if (!legal.some((sp) => sp.key === tk)) {
			throw new InvalidMoveError(`Illegal Culture control placement at ${tk}`);
		}
		state.map[tk]!.control = { owner: seat, reinforced: false };
		collectSpaceResource(state, state.map[tk]!, seat);
		placedKeys.add(tk);
	}

	// Tier II+ (Drama & Poetry): optional move of 1 existing friendly control token
	if (move.moveFrom || move.moveTo) {
		if (card.tier < 2) {
			throw new InvalidMoveError("Moving control tokens requires Culture Tier II+");
		}
		if (!move.moveFrom || !move.moveTo) {
			throw new InvalidMoveError("Both moveFrom and moveTo are required to move a control token");
		}
		const fromSp = state.map[hexKey(move.moveFrom)];
		const toSp = state.map[hexKey(move.moveTo)];
		if (!fromSp || fromSp.control?.owner !== seat) {
			throw new InvalidMoveError("moveFrom must hold your control token");
		}
		if (
			!toSp ||
			toSp.terrain === "water" ||
			toSp.city ||
			toSp.cityState ||
			toSp.district ||
			toSp.fort ||
			toSp.control ||
			hasBarbarianAt(state, toSp.coord) ||
			getTerrainDifficulty(player, toSp.terrain) > slotValue
		) {
			throw new InvalidMoveError("Invalid moveTo destination for Culture token move");
		}
		const wasReinforced = fromSp.control.reinforced;
		delete fromSp.control;
		toSp.control = { owner: seat, reinforced: wasReinforced };
		collectSpaceResource(state, toSp, seat);
	}

	// Tier IV (Mass Media): optional unreinforce or replace rival control token
	if (move.replaceTarget) {
		if (card.tier < 4) {
			throw new InvalidMoveError("Replacing rival control tokens requires Culture Tier IV (Mass Media)");
		}
		const rk = hexKey(move.replaceTarget);
		const legalReplace = getLegalCultureReplaceTargets(state, seat, slotValue);
		if (!legalReplace.some((sp) => sp.key === rk)) {
			throw new InvalidMoveError(`Illegal Mass Media replace target at ${rk}`);
		}
		const rSp = state.map[rk]!;
		if (rSp.control!.reinforced) {
			rSp.control!.reinforced = false;
		} else {
			rSp.control = { owner: seat, reinforced: false };
			collectSpaceResource(state, rSp, seat);
		}
	}

	// Unique Culture card bonuses
	if (card.id === "unique_teddy_roosevelt") {
		const nwCount = Math.max(
			1,
			Object.values(state.map).filter((sp) => sp.terrain === "naturalWonder" && isFriendlySpace(sp, seat)).length
		);
		addTradeTokens(player, "culture", nwCount);
	} else if (card.id === "unique_montezuma") {
		addTradeTokens(player, "military", 1);
	} else if (card.id === "unique_victoria") {
		addTradeTokens(player, "economy", 1);
	}

	resetFocusCard(player, "culture");
	const summary = `${player.name} resolved ${card.name} (slot ${slotValue}, placed ${placedKeys.size} control token${placedKeys.size === 1 ? "" : "s"})`;
	state.log.push({ type: "move", round: state.round, player: seat, move, summary, simple: summary });
	finishPlayerTurn(state);
}

function handlePlayEconomy(state: GameState, seat: number, move: Extract<Move, { type: "playEconomy" }>): void {
	const player = state.players[seat]!;
	const slot = getFocusSlot(player, "economy");
	const card = getFocusCard(slot.cardId);
	const spendTokens = move.spendTokens ?? 0;

	if (spendTokens < 0 || !spendTradeTokens(player, "economy", spendTokens)) {
		throw new InvalidMoveError("Insufficient Trade Tokens on Economy");
	}

	const slotValue = getEffectiveSlotValue(state, seat, "economy", spendTokens);
	const maxCaravansToMove = card.tier >= 2 ? 2 : 1;
	if (move.caravanActions.length > maxCaravansToMove) {
		throw new InvalidMoveError(`${card.name} allows moving at most ${maxCaravansToMove} Caravan(s)`);
	}

	const canCrossWater =
		card.tier >= 3 || player.leader === "gitarja" || card.id === "unique_gitarja" || card.id === "unique_victoria";
	const baseSteps = slotValue + (card.tier >= 3 ? 2 : 1) + getMovementBonus(state, seat, "caravan", card.id);

	// Leader/City-State/Diplomacy passive bonus tokens on Economy resolution
	let passiveEconTokens = 0;
	if (player.leader === "wilhelmina") {
		passiveEconTokens += 1;
	}
	if (card.id === "unique_gitarja") {
		passiveEconTokens += 1;
	} else if (card.id === "unique_wilhelmina") {
		addTradeTokens(player, "industry", 1);
	} else if (card.id === "unique_suleiman") {
		passiveEconTokens += 2;
	}
	for (const dip of player.diplomacy) {
		if (dip.kind === "cityState") {
			const cs = CITY_STATE_BY_ID[dip.type as keyof typeof CITY_STATE_BY_ID];
			if (cs?.bonusType === "economy_tokens") {
				passiveEconTokens += cs.bonusValue;
			}
		} else if (dip.type === "embassy") {
			passiveEconTokens += 1;
		}
	}
	if (passiveEconTokens > 0) {
		distributeTradeTokens(player, passiveEconTokens, ["industry", "military", "science", "growth"]);
	}

	const movedIds = new Set<string>();
	let tradedCount = 0;
	let exploreTriggered: {
		unitId: string;
		edgeCoord: HexCoord;
		remainingMoves: number;
	} | null = null;

	for (const act of move.caravanActions) {
		let caravan: UnitInstance;
		if (act.caravanId) {
			const found = state.units.find((u) => u.id === act.caravanId && u.owner === seat && u.kind === "caravan");
			if (!found) {
				throw new InvalidMoveError(`Invalid caravanId ${act.caravanId}`);
			}
			if (movedIds.has(found.id)) {
				throw new InvalidMoveError("Cannot move the same Caravan twice in one Economy action");
			}
			caravan = found;
		} else if (act.deployAt) {
			if (getPlayerUnits(state, seat, "caravan").length >= player.maxCaravans) {
				throw new InvalidMoveError(`Maximum Caravans (${player.maxCaravans}) already deployed`);
			}
			const depSp = state.map[hexKey(act.deployAt)];
			if (!depSp || !isMatureCity(state, depSp, seat)) {
				throw new InvalidMoveError("Caravans must deploy at a friendly Mature City or Capital");
			}
			caravan = {
				id: allocateEntityId(state, "caravan"),
				owner: seat,
				kind: "caravan",
				pos: { ...depSp.coord },
			};
			state.units.push(caravan);
		} else {
			throw new InvalidMoveError("Caravan action requires caravanId or deployAt");
		}
		movedIds.add(caravan.id);

		let maxStepsForUnit = baseSteps;
		let crossedWater = false;
		let cursor = { ...caravan.pos };

		for (let i = 0; i < act.path.length; i += 1) {
			const stepCoord = act.path[i]!;
			const sp = state.map[hexKey(stepCoord)];
			if (!sp) {
				throw new InvalidMoveError(`Caravan path steps onto non-existent hex ${hexKey(stepCoord)}`);
			}
			if (hexDistance(cursor, stepCoord) !== 1) {
				throw new InvalidMoveError("Caravan path steps must be adjacent");
			}
			if (sp.terrain === "water") {
				if (!canCrossWater) {
					throw new InvalidMoveError("Caravan cannot enter Water without Steam Power / Water ability");
				}
				if (!crossedWater && player.leader === "victoria") {
					maxStepsForUnit += 1;
				}
				crossedWater = true;
			}
			if (i >= maxStepsForUnit) {
				throw new InvalidMoveError(`Caravan exceeded movement range (${maxStepsForUnit})`);
			}
			if (hasBarbarianAt(state, sp.coord)) {
				throw new InvalidMoveError("Caravan cannot move onto a Barbarian space");
			}

			const isRivalCity = sp.city !== undefined && sp.city.owner !== seat;
			const isOpenCityState = sp.cityState !== undefined && sp.cityState.conqueredBy !== seat;

			if (!isRivalCity && !isOpenCityState && !isFriendlySpace(sp, seat) && sp.terrain !== "water") {
				const openBorders = sp.control ? hasOpenBordersWith(player, sp.control.owner) : false;
				if (!openBorders && getTerrainDifficulty(player, sp.terrain) > slotValue) {
					throw new InvalidMoveError(`Terrain at ${sp.key} exceeds Economy slot (${slotValue})`);
				}
			}

			cursor = { ...stepCoord };
			caravan.pos = { ...cursor };

			// Trade at Rival City! (FFG rule: player chooses which Focus Card(s) receive the earned Trade Tokens.)
			if (isRivalCity) {
				const rivalSeat = sp.city!.owner;
				const rival = state.players[rivalSeat]!;
				const tokensEarned = 2 + (card.tier >= 2 ? 1 : 0) + (player.leader === "cleopatra" ? 1 : 0);
				if (act.tradeTokenTargets && act.tradeTokenTargets.length > 0) {
					let remaining = tokensEarned;
					for (const targetFocus of act.tradeTokenTargets) {
						if (remaining <= 0) {
							break;
						}
						if (!ALL_FOCUS_TYPES.includes(targetFocus)) {
							throw new InvalidMoveError(`Invalid tradeTokenTargets focus: ${String(targetFocus)}`);
						}
						const added = addTradeTokens(player, targetFocus, 1);
						if (added > 0) {
							remaining -= added;
						}
					}
					if (remaining > 0) {
						distributeTradeTokens(player, remaining);
					}
				} else {
					distributeTradeTokens(player, tokensEarned, ["military", "industry", "science", "growth", "culture"]);
				}
				if (rival.leader === "cleopatra") {
					distributeTradeTokens(rival, 1, ["economy", "industry"]);
				}
				const dipType: PlayerDiplomacyType = act.tradeDiplomacyType ?? "embassy";
				const dipDef = PLAYER_DIPLOMACY_CARDS[dipType];
				if (!player.diplomacy.some((d) => d.kind === "player" && d.type === dipType && d.fromPlayer === rivalSeat)) {
					player.diplomacy.push({
						id: allocateEntityId(state, "dip"),
						kind: "player",
						type: dipType,
						fromPlayer: rivalSeat,
						name: `${dipDef.name} (${rival.name})`,
						description: dipDef.description,
					});
				}
				// Caravan returns to supply after trading
				state.units = state.units.filter((u) => u.id !== caravan.id);
				tradedCount += 1;
				break;
			}

			// Trade at City-State! (FFG rule: earned Trade Tokens go onto the Focus Card matching the City-State's type.)
			if (isOpenCityState) {
				const csId = sp.cityState!.id;
				const csDef = CITY_STATE_BY_ID[csId];
				const tokensEarned =
					2 + (card.tier >= 2 ? 1 : 0) + (player.leader === "cleopatra" ? 1 : 0) + (player.leader === "tamar" ? 1 : 0);
				addTradeTokens(player, csDef.focusType, tokensEarned);
				// Transfer City-State Diplomacy Card to trading player
				for (const p of state.players) {
					p.diplomacy = p.diplomacy.filter((d) => !(d.kind === "cityState" && d.type === csId));
				}
				player.diplomacy.push({
					id: allocateEntityId(state, "csdip"),
					kind: "cityState",
					type: csId,
					name: csDef.name,
					description: csDef.diplomacyBonus,
				});
				// Caravan returns to supply after trading
				state.units = state.units.filter((u) => u.id !== caravan.id);
				tradedCount += 1;
				break;
			}
		}

		// Exploration trigger: if Caravan is still on the map, landed on a map edge, and unexplored tiles remain
		const stillOnMap = state.units.some((u) => u.id === caravan.id);
		if (
			stillOnMap &&
			!exploreTriggered &&
			act.path.length > 0 &&
			state.unexploredTileStack.length > 0 &&
			isMapEdge(state.map, caravan.pos)
		) {
			exploreTriggered = {
				unitId: caravan.id,
				edgeCoord: { ...caravan.pos },
				remainingMoves: Math.max(0, maxStepsForUnit - act.path.length),
			};
		}
	}

	// Tier III+ (Steam Power): optional Resource swap
	if (move.swapResourceGive !== undefined || move.swapResourceTake !== undefined) {
		if (
			!move.swapResourceGive ||
			!move.swapResourceTake ||
			!ALL_RESOURCES.includes(move.swapResourceGive) ||
			!ALL_RESOURCES.includes(move.swapResourceTake)
		) {
			throw new InvalidMoveError("Resource swap requires two valid resource types");
		}
		if (card.tier < 3) {
			throw new InvalidMoveError("Resource swap requires Economy Tier III+ (Steam Power)");
		}
		const giveIdx = player.resources.indexOf(move.swapResourceGive);
		if (giveIdx < 0) {
			throw new InvalidMoveError(`You do not own a ${move.swapResourceGive} resource token to swap`);
		}
		if (state.resourceSupply[move.swapResourceTake] <= 0) {
			throw new InvalidMoveError(`No ${move.swapResourceTake} resource tokens left in supply`);
		}
		player.resources.splice(giveIdx, 1);
		state.resourceSupply[move.swapResourceGive] += 1;
		state.resourceSupply[move.swapResourceTake] -= 1;
		player.resources.push(move.swapResourceTake);
	}

	resetFocusCard(player, "economy");
	const summary = `${player.name} resolved ${card.name} (slot ${slotValue}, ${move.caravanActions.length} caravan(s), ${tradedCount} trade(s))`;
	state.log.push({ type: "move", round: state.round, player: seat, move, summary, simple: summary });

	// Trigger Exploration prompt if Caravan reached map edge
	if (exploreTriggered && state.unexploredTileStack.length > 0) {
		const drawnTileId = drawPublicUnexploredTile(state)!;
		state.pending = {
			kind: "exploreTile",
			player: seat,
			unitId: exploreTriggered.unitId,
			unitKind: "caravan",
			edgeCoord: exploreTriggered.edgeCoord,
			drawnTileId,
			remainingMoves: exploreTriggered.remainingMoves,
			focusSlotValue: slotValue,
			cardId: card.id,
		};
		if (getLegalExplorePlacements(state).length === 0) {
			// Put tile back at bottom if completely unplaceable at this edge
			returnPublicUnexploredTile(state, drawnTileId);
			state.pending = null;
		} else {
			return;
		}
	}

	// Tier IV (Capitalism): bonus Slot-1 action prompt
	if (card.tier >= 4) {
		state.pending = { kind: "bonusSlotOne", player: seat };
		return;
	}

	finishPlayerTurn(state);
}

function handlePlayGrowth(state: GameState, seat: number, move: Extract<Move, { type: "playGrowth" }>): void {
	const player = state.players[seat]!;
	const slot = getFocusSlot(player, "growth");
	const card = getFocusCard(slot.cardId);
	const spendTokens = move.spendTokens ?? 0;

	if (spendTokens < 0 || !spendTradeTokens(player, "growth", spendTokens)) {
		throw new InvalidMoveError("Insufficient Trade Tokens on Growth");
	}

	const slotValue = getEffectiveSlotValue(state, seat, "growth");
	const districtsToPlace = move.districts ?? [];
	const reinforceTargets = move.reinforceTargets ?? [];

	const maxDistricts = card.tier >= 4 ? 2 : 1;
	const maxCityDist = card.tier >= 3 ? 2 : 1;

	// Tier I (Irrigation): build 1 District OR reinforce 1 (+1 per Trade Token spent)
	// Tier II (Feudalism): build 1 District AND reinforce 1 (or reinforce 2) + spendTokens extra reinforces
	// Tier III (Sanitation): build 1 District AND reinforce 2 + 1 Trade Token
	// Tier IV (Urbanization): build up to 2 Districts AND reinforce 2 (terrain <= slot + 1)
	let csReinforceBonus = 0;
	for (const dip of player.diplomacy) {
		if (
			dip.kind === "cityState" &&
			CITY_STATE_BY_ID[dip.type as keyof typeof CITY_STATE_BY_ID]?.bonusType === "growth_reinforce"
		) {
			csReinforceBonus += 1;
		}
	}

	if (districtsToPlace.length > maxDistricts) {
		throw new InvalidMoveError(`${card.name} allows placing at most ${maxDistricts} District(s)`);
	}

	const baseReinforceCap =
		card.tier === 1
			? districtsToPlace.length > 0
				? spendTokens
				: 1 + spendTokens
			: card.tier === 2
				? (districtsToPlace.length > 0 ? 1 : 2) + spendTokens
				: 2 + spendTokens;

	const maxReinforces = baseReinforceCap + csReinforceBonus;
	if (reinforceTargets.length > maxReinforces) {
		throw new InvalidMoveError(`${card.name} allows reinforcing at most ${maxReinforces} control token(s)`);
	}

	// Place Districts
	for (const d of districtsToPlace) {
		if (!player.availableDistricts.includes(d.type)) {
			throw new InvalidMoveError(`District ${d.type} is not available in supply`);
		}
		const legalSpaces = getLegalDistrictTargets(state, seat, slotValue, maxCityDist);
		const tk = hexKey(d.target);
		if (!legalSpaces.some((sp) => sp.key === tk)) {
			throw new InvalidMoveError(`Illegal District placement at ${tk}`);
		}
		const sp = state.map[tk]!;
		// Replacing own control token or empty space
		if (sp.control) {
			delete sp.control;
		}
		sp.district = { owner: seat, type: d.type };
		collectSpaceResource(state, sp, seat);
		player.availableDistricts = player.availableDistricts.filter((t) => t !== d.type);
	}

	// Reinforce control tokens
	const maxReinfDiff = card.tier >= 4 ? slotValue + 1 : slotValue;
	const reinforcedKeys = new Set<HexKey>();
	for (const target of reinforceTargets) {
		const tk = hexKey(target);
		if (reinforcedKeys.has(tk)) {
			throw new InvalidMoveError(`Duplicate reinforce target ${tk}`);
		}
		const legal = getLegalReinforceTargets(state, seat, maxReinfDiff);
		if (!legal.some((sp) => sp.key === tk)) {
			throw new InvalidMoveError(`Illegal reinforce target at ${tk}`);
		}
		state.map[tk]!.control!.reinforced = true;
		reinforcedKeys.add(tk);
	}

	// Card & Unique bonuses
	if (card.tier === 3) {
		distributeTradeTokens(player, 1, ["growth", "industry"]);
	}
	if (card.id === "unique_pachacuti") {
		const extra = getLegalReinforceTargets(state, seat, maxReinfDiff)[0];
		if (extra?.control) {
			extra.control.reinforced = true;
		}
	} else if (card.id === "unique_amanitore") {
		player.wonderDiscountBonus += 1;
		distributeTradeTokens(player, 1, ["industry", "growth"]);
	}

	resetFocusCard(player, "growth");
	const summary = `${player.name} resolved ${card.name} (slot ${slotValue}, ${districtsToPlace.length} district(s), ${reinforcedKeys.size} reinforced)`;
	state.log.push({ type: "move", round: state.round, player: seat, move, summary, simple: summary });
	finishPlayerTurn(state);
}

function handlePlayIndustry(state: GameState, seat: number, move: Extract<Move, { type: "playIndustry" }>): void {
	const player = state.players[seat]!;
	const slot = getFocusSlot(player, "industry");
	const card = getFocusCard(slot.cardId);
	const spendTokens = move.spendTokens ?? 0;

	if (spendTokens < 0 || !spendTradeTokens(player, "industry", spendTokens)) {
		throw new InvalidMoveError("Insufficient Trade Tokens on Industry");
	}

	const slotValue = getEffectiveSlotValue(state, seat, "industry");
	const buildingCity = move.buildCityAt !== undefined;
	const buildingWonder = move.buildWonderCategory !== undefined;

	if (buildingCity && buildingWonder && card.tier < 4) {
		throw new InvalidMoveError("Building both a City and a World Wonder in one turn requires Robotics (Industry IV)");
	}

	let triggeredUpgrades: (2 | 3 | 4)[] = [];
	const parts: string[] = [];

	// Build City
	if (move.buildCityAt) {
		const ck = hexKey(move.buildCityAt);
		const legalCities = getLegalCityTargets(state, seat, slotValue, card.tier >= 2);
		if (!legalCities.some((sp) => sp.key === ck)) {
			throw new InvalidMoveError(`Illegal City location at ${ck}`);
		}
		const sp = state.map[ck]!;
		if (sp.control) {
			delete sp.control;
		}
		sp.city = { owner: seat, isCapital: false, wonders: [] };
		parts.push(`founded City at ${ck}`);

		// Trajan passive: automatically place 1 free adjacent control token when founding a City
		if (player.leader === "trajan" && countPlayerControlTokens(state, seat) < player.maxControlTokens) {
			const adj = hexNeighbors(sp.coord)
				.map((c) => state.map[hexKey(c)])
				.find(
					(n) =>
						n !== undefined &&
						n.terrain !== "water" &&
						!n.city &&
						!n.cityState &&
						!n.district &&
						!n.fort &&
						!n.control &&
						!hasBarbarianAt(state, n.coord)
				);
			if (adj) {
				adj.control = { owner: seat, reinforced: false };
				collectSpaceResource(state, adj, seat);
			}
		}
	}

	// Build World Wonder
	if (move.buildWonderCategory) {
		const cat = move.buildWonderCategory;
		const marketSlot = state.wonderMarket[cat];
		if (!marketSlot.wonderId) {
			throw new InvalidMoveError(`No World Wonder available in category ${cat}`);
		}
		const wonder = WONDER_BY_ID[marketSlot.wonderId]!;
		const spendResources = move.spendResources ?? [];
		if (!Array.isArray(spendResources)) {
			throw new InvalidMoveError("Wonder resource payment must be an array of resource tokens");
		}

		// Validate ordinary inventory multiplicity and eligibility before consuming anything.
		const controlled = getPlayerControlledResources(state, seat);
		const pool = [...controlled];
		for (const r of spendResources) {
			const idx = pool.indexOf(r);
			if (idx < 0 || !wonder.resources.includes(r)) {
				throw new InvalidMoveError(`You do not own an eligible ${r} token for Wonder production`);
			}
			pool.splice(idx, 1);
		}

		const prod = computeWonderProduction(state, seat, cat, slotValue, card.id, spendResources, spendTokens);
		if (!prod.affordable) {
			throw new InvalidMoveError(`Insufficient Production for ${wonder.name} (${prod.production} < ${prod.cost})`);
		}

		// Explicit housing must exist and be a free friendly City. An omitted target
		// chooses a free City, never silently falls back from an invalid explicit target.
		const citySp =
			move.wonderCityAt !== undefined
				? state.map[hexKey(move.wonderCityAt)]
				: Object.values(state.map).find((sp) => sp.city?.owner === seat && sp.city.wonders.length === 0);
		if (!citySp?.city || citySp.city.owner !== seat || citySp.city.wonders.length > 0) {
			throw new InvalidMoveError("Wonder must be placed in a friendly City without a Wonder");
		}

		// Return payment before immediate rewards can draw from the supply.
		player.resources = pool;
		for (const resource of spendResources) {
			state.resourceSupply[resource] += 1;
		}

		citySp.city.wonders.push(wonder.id);
		player.wonders.push(wonder.id);
		parts.push(`built ${wonder.name}`);

		// Reveal next Wonder from category deck
		marketSlot.wonderId = drawPublicWonder(state, cat);
		marketSlot.discount = 0;

		// Apply immediate Wonder build effects
		switch (wonder.effectType) {
			case "trade_token_burst":
				distributeTradeTokens(player, wonder.effectValue, ["military", "industry", "science", "culture"]);
				break;
			case "tech_burst":
				triggeredUpgrades.push(...advanceTechDial(player, wonder.effectValue));
				break;
			case "wonder_discount":
				player.wonderDiscountBonus += wonder.effectValue;
				break;
			case "resource_gain": {
				player.wonderDiscountBonus += 1;
				const avail = ALL_RESOURCES.find((r) => state.resourceSupply[r] > 0);
				if (avail) {
					state.resourceSupply[avail] -= 1;
					player.resources.push(avail);
				}
				break;
			}
			case "control_burst": {
				let placed = 0;
				while (placed < wonder.effectValue && countPlayerControlTokens(state, seat) < player.maxControlTokens) {
					const targets = getLegalCultureTargets(state, seat, 4, 1);
					if (targets.length === 0) {
						break;
					}
					targets[0]!.control = { owner: seat, reinforced: false };
					collectSpaceResource(state, targets[0]!, seat);
					placed += 1;
				}
				break;
			}
			case "victory_tiebreak_bonus":
				distributeTradeTokens(player, 1, ["culture", "industry"]);
				break;
		}

		// Qin Shi Huang passive: reinforce 1 control token when building a Wonder
		if (player.leader === "qin_shi_huang") {
			const reinf = getLegalReinforceTargets(state, seat, 5)[0];
			if (reinf?.control) {
				reinf.control.reinforced = true;
			}
		}
	}

	// Card & Unique bonuses
	if (card.tier === 3) {
		addTradeTokens(player, "industry", 1);
	}
	if (card.id === "unique_cleopatra") {
		distributeTradeTokens(player, 1, ["industry", "economy"]);
	} else if (card.id === "unique_gilgamesh") {
		triggeredUpgrades.push(...advanceTechDial(player, 1));
	}

	resetFocusCard(player, "industry");
	const summary = `${player.name} resolved ${card.name} (slot ${slotValue}${parts.length > 0 ? `: ${parts.join(", ")}` : ""})`;
	state.log.push({ type: "move", round: state.round, player: seat, move, summary, simple: summary });

	const eligibleUpgrades = triggeredUpgrades.filter((tier) => canUpgradeAnyFocusCard(player, tier));
	if (eligibleUpgrades.length > 0) {
		state.pending = {
			kind: "techUpgrade",
			player: seat,
			unlockedTier: eligibleUpgrades[0]!,
			remainingUpgrades: eligibleUpgrades.slice(1),
		};
		return;
	}

	finishPlayerTurn(state);
}

function handlePlayMilitary(state: GameState, seat: number, move: Extract<Move, { type: "playMilitary" }>): void {
	const player = state.players[seat]!;
	const slot = getFocusSlot(player, "military");
	const card = getFocusCard(slot.cardId);
	const spendTokens = move.spendTokens ?? 0;

	if (spendTokens < 0 || !spendTradeTokens(player, "military", spendTokens)) {
		throw new InvalidMoveError("Insufficient Trade Tokens on Military");
	}

	const slotValue = getEffectiveSlotValue(state, seat, "military", spendTokens);
	const maxArmiesToMove = card.tier >= 2 ? 2 : 1;
	if (move.armyActions.length > maxArmiesToMove) {
		throw new InvalidMoveError(`${card.name} allows activating at most ${maxArmiesToMove} Army/Armies`);
	}

	const canCrossWater = card.tier >= 3 || player.leader === "gitarja";
	const canCrossMountain = card.tier >= 3;
	const baseSteps = slotValue + (card.tier >= 3 ? 2 : 1) + getMovementBonus(state, seat, "army", card.id);

	// Unique military card bonuses on resolution
	if (card.id === "unique_trajan") {
		const reinf = getLegalReinforceTargets(state, seat, 5)[0];
		if (reinf?.control) {
			reinf.control.reinforced = true;
		}
	} else if (card.id === "unique_tomyris") {
		addTradeTokens(player, "military", 1);
	}

	const movedIds = new Set<string>();
	let combatLaunch: {
		armyId: string;
		from: HexCoord;
		target: HexCoord;
		remainingMoves: number;
		remainingArmyActions: number;
	} | null = null;
	let exploreTrigger: {
		unitId: string;
		edgeCoord: HexCoord;
		remainingMoves: number;
	} | null = null;

	for (let aIdx = 0; aIdx < move.armyActions.length; aIdx += 1) {
		const act = move.armyActions[aIdx]!;
		let army: UnitInstance;
		if (act.armyId) {
			const found = state.units.find((u) => u.id === act.armyId && u.owner === seat && u.kind === "army");
			if (!found) {
				throw new InvalidMoveError(`Invalid armyId ${act.armyId}`);
			}
			if (movedIds.has(found.id)) {
				throw new InvalidMoveError("Cannot activate the same Army twice in one Military action");
			}
			army = found;
		} else if (act.deployAt) {
			if (getPlayerUnits(state, seat, "army").length >= player.maxArmies) {
				throw new InvalidMoveError(`Maximum Armies (${player.maxArmies}) already deployed`);
			}
			const depSp = state.map[hexKey(act.deployAt)];
			if (!depSp || !isMatureCity(state, depSp, seat)) {
				throw new InvalidMoveError("Armies must deploy at a friendly Mature City or Capital");
			}
			army = {
				id: allocateEntityId(state, "army"),
				owner: seat,
				kind: "army",
				pos: { ...depSp.coord },
			};
			state.units.push(army);
		} else {
			throw new InvalidMoveError("Army action requires armyId or deployAt");
		}
		movedIds.add(army.id);

		let maxStepsForUnit = baseSteps;
		let crossedWater = false;
		let cursor = { ...army.pos };

		for (let i = 0; i < act.path.length; i += 1) {
			const stepCoord = act.path[i]!;
			const sp = state.map[hexKey(stepCoord)];
			if (!sp) {
				throw new InvalidMoveError(`Army path steps onto non-existent hex ${hexKey(stepCoord)}`);
			}
			if (hexDistance(cursor, stepCoord) !== 1) {
				throw new InvalidMoveError("Army path steps must be adjacent");
			}
			if (sp.terrain === "water") {
				if (!canCrossWater) {
					throw new InvalidMoveError("Army cannot enter Water without Flight or Water ability");
				}
				if (!crossedWater && player.leader === "victoria") {
					maxStepsForUnit += 1;
				}
				crossedWater = true;
			}
			if (i >= maxStepsForUnit) {
				throw new InvalidMoveError(`Army exceeded movement range (${maxStepsForUnit})`);
			}

			const hostile = isHostileSpace(state, sp, seat) || getUnitsAt(state, sp.coord).some((u) => u.owner !== seat);
			if (!isFriendlySpace(sp, seat) && sp.terrain !== "water" && !(sp.terrain === "mountain" && canCrossMountain)) {
				const exemptTarget = hostile && (sp.city !== undefined || sp.cityState !== undefined || sp.fort !== undefined);
				if (!exemptTarget && getTerrainDifficulty(player, sp.terrain) > slotValue) {
					throw new InvalidMoveError(`Terrain at ${sp.key} exceeds Military slot (${slotValue})`);
				}
			}

			if (hostile) {
				if (i < act.path.length - 1) {
					throw new InvalidMoveError("Army path must stop upon entering a hostile space to fight Combat");
				}
				if (combatLaunch) {
					throw new InvalidMoveError("Only one Combat can be initiated per Military resolution");
				}
				combatLaunch = {
					armyId: army.id,
					from: { ...cursor },
					target: { ...stepCoord },
					remainingMoves: Math.max(0, maxStepsForUnit - (i + 1)),
					remainingArmyActions: move.armyActions.length - (aIdx + 1),
				};
				break;
			}

			cursor = { ...stepCoord };
			army.pos = { ...cursor };
		}

		if (
			!combatLaunch &&
			!exploreTrigger &&
			act.path.length > 0 &&
			state.unexploredTileStack.length > 0 &&
			isMapEdge(state.map, army.pos)
		) {
			exploreTrigger = {
				unitId: army.id,
				edgeCoord: { ...army.pos },
				remainingMoves: Math.max(0, maxStepsForUnit - act.path.length),
			};
		}
	}

	resetFocusCard(player, "military");
	const summary = `${player.name} resolved ${card.name} (slot ${slotValue}, ${move.armyActions.length} army action(s))`;
	state.log.push({ type: "move", round: state.round, player: seat, move, summary, simple: summary });

	if (combatLaunch) {
		startCombat(state, {
			attacker: seat,
			armyId: combatLaunch.armyId,
			from: combatLaunch.from,
			target: combatLaunch.target,
			focusSlotValue: slotValue,
			cardId: card.id,
			remainingMoves: combatLaunch.remainingMoves,
			remainingArmyActions: combatLaunch.remainingArmyActions,
		});
		return;
	}

	if (exploreTrigger && state.unexploredTileStack.length > 0) {
		const drawnTileId = drawPublicUnexploredTile(state)!;
		state.pending = {
			kind: "exploreTile",
			player: seat,
			unitId: exploreTrigger.unitId,
			unitKind: "army",
			edgeCoord: exploreTrigger.edgeCoord,
			drawnTileId,
			remainingMoves: exploreTrigger.remainingMoves,
			focusSlotValue: slotValue,
			cardId: card.id,
		};
		if (getLegalExplorePlacements(state).length === 0) {
			returnPublicUnexploredTile(state, drawnTileId);
			state.pending = null;
		} else {
			return;
		}
	}

	finishPlayerTurn(state);
}

function handlePlayScience(state: GameState, seat: number, move: Extract<Move, { type: "playScience" }>): void {
	const player = state.players[seat]!;
	const slot = getFocusSlot(player, "science");
	const card = getFocusCard(slot.cardId);
	const spendTokens = move.spendTokens ?? 0;

	if (spendTokens < 0 || !spendTradeTokens(player, "science", spendTokens)) {
		throw new InvalidMoveError("Insufficient Trade Tokens on Science");
	}

	const slotValue = getEffectiveSlotValue(state, seat, "science", spendTokens);
	let dialSteps = slotValue;

	if (card.tier >= 3) {
		dialSteps += 1;
	}
	if (card.id === "unique_qin_shi_huang" || card.id === "unique_jadwiga") {
		dialSteps += 1;
	}
	for (const dip of player.diplomacy) {
		if (dip.kind === "cityState") {
			const cs = CITY_STATE_BY_ID[dip.type as keyof typeof CITY_STATE_BY_ID];
			if (cs?.bonusType === "science_dial") {
				dialSteps += cs.bonusValue;
			}
		}
	}

	const triggered = advanceTechDial(player, dialSteps);

	// Tier II (Mathematics): gain 1 Trade Token on chosen Focus Card
	if (card.tier === 2) {
		const targetCard: FocusType = move.bonusTokenCard ?? "industry";
		if (!ALL_FOCUS_TYPES.includes(targetCard)) {
			throw new InvalidMoveError(`Invalid bonusTokenCard ${targetCard}`);
		}
		const added = addTradeTokens(player, targetCard, 1);
		if (added === 0) {
			distributeTradeTokens(player, 1);
		}
	}

	// Tier III (Replaceable Parts): gain 1 Resource token of a type not already owned
	if (card.tier === 3 && move.bonusResource) {
		if (!ALL_RESOURCES.includes(move.bonusResource)) {
			throw new InvalidMoveError(`Invalid resource ${move.bonusResource}`);
		}
		if (player.resources.includes(move.bonusResource)) {
			throw new InvalidMoveError(`You already own a ${move.bonusResource} resource token`);
		}
		if (state.resourceSupply[move.bonusResource] <= 0) {
			throw new InvalidMoveError(`No ${move.bonusResource} resource tokens left in supply`);
		}
		state.resourceSupply[move.bonusResource] -= 1;
		player.resources.push(move.bonusResource);
	}

	// Tier IV (Nuclear Fission): optional Nuclear Strike on non-Capital space within 3 spaces of friendly space
	if (move.nukeTarget) {
		if (card.tier < 4) {
			throw new InvalidMoveError("Nuclear Strike requires Science Tier IV (Nuclear Fission)");
		}
		const nk = hexKey(move.nukeTarget);
		const nSp = state.map[nk];
		if (!nSp || nSp.city?.isCapital) {
			throw new InvalidMoveError("Nuclear Strike cannot target a Capital or non-existent space");
		}
		const inRange = Object.values(state.map).some(
			(sp) => isFriendlySpace(sp, seat) && hexDistance(sp.coord, nSp.coord) <= 3
		);
		if (!inRange) {
			throw new InvalidMoveError("Nuclear Strike target must be within 3 spaces of a friendly space");
		}
		// Blast destroys Barbarians, units, control tokens, districts, and un-owns forts on target space
		state.barbarians = state.barbarians.filter((b) => !(b.pos.q === nSp.coord.q && b.pos.r === nSp.coord.r));
		state.units = state.units.filter((u) => !(u.pos.q === nSp.coord.q && u.pos.r === nSp.coord.r));
		if (nSp.control) {
			delete nSp.control;
		}
		if (nSp.district) {
			const oldOwner = state.players[nSp.district.owner]!;
			if (!oldOwner.availableDistricts.includes(nSp.district.type)) {
				oldOwner.availableDistricts.push(nSp.district.type);
			}
			delete nSp.district;
		}
		if (nSp.fort) {
			nSp.fort.owner = null;
		}
	}

	resetFocusCard(player, "science");
	const summary = `${player.name} resolved ${card.name} (slot ${slotValue}, Tech Dial +${dialSteps} -> ${player.techDial})`;
	state.log.push({ type: "move", round: state.round, player: seat, move, summary, simple: summary });

	const eligibleUpgrades = triggered.filter((tier) => canUpgradeAnyFocusCard(player, tier));
	if (eligibleUpgrades.length > 0) {
		state.pending = {
			kind: "techUpgrade",
			player: seat,
			unlockedTier: eligibleUpgrades[0]!,
			remainingUpgrades: eligibleUpgrades.slice(1),
		};
		return;
	}

	finishPlayerTurn(state);
}

function handlePlaceExploredTile(
	state: GameState,
	seat: number,
	move: Extract<Move, { type: "placeExploredTile" }>
): void {
	if (state.pending?.kind !== "exploreTile" || state.pending.player !== seat) {
		throw new InvalidMoveError("No tile exploration pending for this player");
	}
	const prompt = state.pending;
	const tile = MAP_TILE_BY_ID[prompt.drawnTileId];
	if (!tile) {
		throw new InvalidMoveError(`Unknown explored tile ${prompt.drawnTileId}`);
	}

	const legalPlacements = getLegalExplorePlacements(state);
	const matched = legalPlacements.some(
		(p) =>
			p.anchor.q === move.anchor.q &&
			p.anchor.r === move.anchor.r &&
			p.rotation === move.rotation &&
			p.side === move.side
	);

	if (!matched) {
		const check = validateTilePlacement(state.map, tile, move.side, move.anchor, move.rotation, {
			minContacts: 4,
			mustTouchCoord: prompt.edgeCoord,
		});
		if (!check.valid) {
			throw new InvalidMoveError(check.reason ?? "Invalid explored tile placement");
		}
	}

	const created = applyTileToMap(state, prompt.drawnTileId, move.side, move.anchor, move.rotation, {
		spawnFort: true,
	});
	const player = state.players[seat]!;
	player.tilesExplored += 1;

	// Victoria passive: +1 Trade Token when exploring a new tile
	if (player.leader === "victoria") {
		distributeTradeTokens(player, 1, ["economy", "military"]);
	}

	const summary = `${player.name} explored tile ${prompt.drawnTileId} (Side ${move.side}, ${created.length} spaces)`;
	state.log.push({ type: "move", round: state.round, player: seat, move, summary, simple: summary });

	state.pending = null;
	refreshVictoryCards(state, VICTORY_CARD_BY_ID);

	// If this exploration came from Economy Tier IV (Capitalism), trigger Bonus Slot-1 prompt next
	if (prompt.cardId === "economy_4") {
		state.pending = { kind: "bonusSlotOne", player: seat };
		return;
	}

	finishPlayerTurn(state);
}

function handleSkipExplore(state: GameState, seat: number, move: Extract<Move, { type: "skipExplore" }>): void {
	if (state.pending?.kind !== "exploreTile" || state.pending.player !== seat) {
		throw new InvalidMoveError("No tile exploration pending");
	}
	const prompt = state.pending;
	returnPublicUnexploredTile(state, prompt.drawnTileId);
	state.pending = null;
	const summary = `${state.players[seat]!.name} skipped tile exploration`;
	state.log.push({ type: "move", round: state.round, player: seat, move, summary, simple: summary });
	finishPlayerTurn(state);
}

function handleUpgradeFocusCard(
	state: GameState,
	seat: number,
	move: Extract<Move, { type: "upgradeFocusCard" }>
): void {
	if (state.pending?.kind !== "techUpgrade" || state.pending.player !== seat) {
		throw new InvalidMoveError("No tech upgrade pending for this player");
	}
	const prompt = state.pending;
	const player = state.players[seat]!;
	const slot = getFocusSlot(player, move.focusType);

	if (slot.tier >= prompt.unlockedTier) {
		throw new InvalidMoveError(
			`${move.focusType} is already Tier ${slot.tier} (must be lower than unlocked Tier ${prompt.unlockedTier})`
		);
	}

	let targetCard = getStandardFocusCard(move.focusType, prompt.unlockedTier);
	if (move.useUnique) {
		const leaderDef = LEADER_BY_ID[player.leader];
		const uniqueDef = getFocusCard(leaderDef.uniqueCardId);
		if (uniqueDef.focusType !== move.focusType || uniqueDef.tier > prompt.unlockedTier) {
			throw new InvalidMoveError(`Unique card ${uniqueDef.name} is not eligible for this upgrade`);
		}
		targetCard = uniqueDef;
	}

	slot.cardId = targetCard.id;
	slot.tier = targetCard.tier;

	const summary = `${player.name} upgraded ${move.focusType} to ${targetCard.name} (Tier ${targetCard.tier})`;
	state.log.push({ type: "move", round: state.round, player: seat, move, summary, simple: summary });

	const remaining = prompt.remainingUpgrades.filter((t) => canUpgradeAnyFocusCard(player, t));
	if (remaining.length > 0) {
		state.pending = {
			kind: "techUpgrade",
			player: seat,
			unlockedTier: remaining[0]!,
			remainingUpgrades: remaining.slice(1),
		};
		return;
	}

	state.pending = null;
	refreshVictoryCards(state, VICTORY_CARD_BY_ID);

	if (state.pendingEventIcons.length > 0) {
		processPendingEventIcons(state);
		return;
	}

	finishPlayerTurn(state);
}

function handleBonusSlotOne(
	state: GameState,
	seat: number,
	move: Extract<Move, { type: "resolveBonusSlotOne" }>
): void {
	if (state.pending?.kind !== "bonusSlotOne" || state.pending.player !== seat) {
		throw new InvalidMoveError("No Capitalism bonus Slot-1 action pending");
	}
	const player = state.players[seat]!;
	let summary: string;

	if (move.choice === "tokens") {
		const targets = move.tokenTargets ?? ["military", "industry"];
		addTradeTokens(player, targets[0], 1);
		addTradeTokens(player, targets[1], 1);
		summary = `${player.name} used Capitalism bonus for +2 Trade Tokens`;
	} else {
		const inSlotOne = player.focusRow[0]?.focusType === move.choice || player.focusRow[1]?.focusType === move.choice;
		if (!inSlotOne) {
			throw new InvalidMoveError(`${move.choice} is not currently in Slot 1`);
		}
		// Resolve a lightweight slot-1 bonus effect without resetting the card
		if (move.choice === "science") {
			advanceTechDial(player, 1);
			summary = `${player.name} used Capitalism bonus on Slot-1 Science (+1 Tech Dial)`;
		} else if (move.choice === "culture") {
			const target = getLegalCultureTargets(state, seat, 1, 1)[0];
			if (target && countPlayerControlTokens(state, seat) < player.maxControlTokens) {
				target.control = { owner: seat, reinforced: false };
				collectSpaceResource(state, target, seat);
			}
			summary = `${player.name} used Capitalism bonus on Slot-1 Culture`;
		} else if (move.choice === "growth") {
			const target = getLegalReinforceTargets(state, seat, 1)[0];
			if (target?.control) {
				target.control.reinforced = true;
			}
			summary = `${player.name} used Capitalism bonus on Slot-1 Growth`;
		} else {
			distributeTradeTokens(player, 1, [move.choice]);
			summary = `${player.name} used Capitalism bonus on Slot-1 ${move.choice} (+1 Trade Token)`;
		}
	}

	state.pending = null;
	state.log.push({ type: "move", round: state.round, player: seat, move, summary, simple: summary });
	finishPlayerTurn(state);
}

export function dropPlayerCore(state: GameState, playerSeat: number): GameState {
	const working = structuredClone(state);
	const target = working.players[playerSeat];
	if (!target || target.dropped || working.ended || working.cancelled) {
		return working;
	}
	target.dropped = true;
	const summary = `${target.name} dropped from the game`;
	working.log.push({ type: "drop", round: working.round, player: playerSeat, summary, simple: summary });

	// A game that loses a player during setup or Round 1 is cancelled, not won by forfeit.
	if (working.round <= 1) {
		working.ended = true;
		working.cancelled = true;
		working.winners = [];
		working.pending = null;
		working.pendingEventIcons = [];
		const cancellation = "Game cancelled because a player dropped during setup or Round 1";
		working.log.push({
			type: "gameEnd",
			round: working.round,
			winners: [],
			summary: cancellation,
			simple: cancellation,
		});
		working.messages.push(cancellation);
		return working;
	}

	const activeCount = working.players.filter((p) => !p.dropped).length;
	if (activeCount <= 1) {
		const survivor = working.players.find((p) => !p.dropped);
		working.ended = true;
		working.winners = survivor ? [survivor.seat] : [];
		working.pending = null;
		working.pendingEventIcons = [];
		working.log.push({
			type: "gameEnd",
			round: working.round,
			winners: working.winners,
			summary: survivor ? `${survivor.name} wins by forfeit` : "Game ended with no active players",
			simple: survivor ? `${survivor.name} wins by forfeit` : "Game ended",
		});
		return working;
	}

	// If waiting on the dropped player, clear or advance gracefully
	if (working.pending) {
		if (working.pending.kind === "combat" && working.pending.combat.defender === playerSeat) {
			handleCombatBoost(working, playerSeat, { type: "combatBoost", mode: "confirm" });
		} else if (working.pending.kind === "governmentAdoption" && working.pending.queue[0] === playerSeat) {
			handleAdoptGovernment(working, playerSeat, { type: "adoptGovernment", slotIndex: null });
		} else if (working.pending.kind === "districtActivation" && working.pending.queue[0]?.player === playerSeat) {
			handleResolveDistrict(working, playerSeat, { type: "resolveDistrict", skip: true });
		} else if (working.pending.kind === "exploreTile" && working.pending.player === playerSeat) {
			handleSkipExplore(working, playerSeat, { type: "skipExplore" });
		}
	} else if (working.activePlayer === playerSeat) {
		finishPlayerTurn(working);
	}

	return working;
}
