import {
	ALL_RESOURCES,
	DISTRICTS,
	GOVERNMENTS,
	WONDER_BY_ID,
	getFocusCard,
	hexDistance,
	hexKey,
	type GameState,
	type HexCoord,
	type LogEntry,
	type MapSpace,
	type Move,
	type PendingPrompt,
	type UnitInstance,
} from "civ-new-dawn-engine";
import type { LiveCallout, LiveFeedbackBatch, LiveMovement } from "./live-feedback-types.js";

// A reconnect should rebase, not try to play minutes of activity at once.
type UnitKind = UnitInstance["kind"];
const MAX_LOG_APPEND = 24;
const MAX_ACTION_APPEND = 8;
const MAX_CALLOUTS = 10;
const coord = (value: HexCoord): HexCoord => ({ q: value.q, r: value.r });
const optionalCoord = (value: HexCoord | undefined) => (value ? coord(value) : undefined);
const sameHex = (a: HexCoord, b: HexCoord) => a.q === b.q && a.r === b.r;
const title = (value: string) => value[0]!.toUpperCase() + value.slice(1);

/** Explicit projections, not cloning/serializing GameState (or its replayBase).
 * Callers may reuse mutable objects, so even nested coordinates and log moves are copied.
 * Names, setup seeds, RNG state, decks and replay tapes are deliberately never read.
 */
function copyMove(move: Move): Move {
	switch (move.type) {
		case "draftLeader":
			return { type: move.type, leader: move.leader };
		case "playCulture":
			return {
				type: move.type,
				targets: move.targets.map(coord),
				moveFrom: optionalCoord(move.moveFrom),
				moveTo: optionalCoord(move.moveTo),
				replaceTarget: optionalCoord(move.replaceTarget),
				spendTokens: move.spendTokens,
			};
		case "playEconomy":
			return {
				type: move.type,
				caravanActions: move.caravanActions.map((action) => ({
					caravanId: action.caravanId,
					deployAt: optionalCoord(action.deployAt),
					path: action.path.map(coord),
					tradeDiplomacyType: action.tradeDiplomacyType,
					tradeTokenTargets: action.tradeTokenTargets?.slice(),
				})),
				swapResourceGive: move.swapResourceGive,
				swapResourceTake: move.swapResourceTake,
				spendTokens: move.spendTokens,
			};
		case "playGrowth":
			return {
				type: move.type,
				districts: move.districts?.map((district) => ({ type: district.type, target: coord(district.target) })),
				reinforceTargets: move.reinforceTargets?.map(coord),
				spendTokens: move.spendTokens,
			};
		case "playIndustry":
			return {
				type: move.type,
				buildCityAt: optionalCoord(move.buildCityAt),
				buildWonderCategory: move.buildWonderCategory,
				wonderCityAt: optionalCoord(move.wonderCityAt),
				spendResources: move.spendResources?.slice(),
				spendTokens: move.spendTokens,
			};
		case "playMilitary":
			return {
				type: move.type,
				armyActions: move.armyActions.map((action) => ({
					armyId: action.armyId,
					deployAt: optionalCoord(action.deployAt),
					path: action.path.map(coord),
				})),
				spendTokens: move.spendTokens,
			};
		case "playScience":
			return {
				type: move.type,
				spendTokens: move.spendTokens,
				bonusTokenCard: move.bonusTokenCard,
				bonusResource: move.bonusResource,
				nukeTarget: optionalCoord(move.nukeTarget),
			};
		case "combatBoost":
			return { type: move.type, mode: move.mode };
		case "placeExploredTile":
			return { type: move.type, anchor: coord(move.anchor), rotation: move.rotation, side: move.side };
		case "upgradeFocusCard":
			return { type: move.type, focusType: move.focusType, useUnique: move.useUnique };
		case "resolveDistrict":
			return {
				type: move.type,
				targetFocus: move.targetFocus,
				targetHex: optionalCoord(move.targetHex),
				reinforceHex: optionalCoord(move.reinforceHex),
				moveArmyId: move.moveArmyId,
				moveArmyTo: optionalCoord(move.moveArmyTo),
				skip: move.skip,
			};
		case "adoptGovernment":
			return { type: move.type, slotIndex: move.slotIndex };
		case "resolveBonusSlotOne":
			return {
				type: move.type,
				choice: move.choice,
				tokenTargets: move.tokenTargets ? [...move.tokenTargets] : undefined,
			};
		case "skipExplore":
		case "undo":
			return { type: move.type };
	}
}

function copyPending(pending: PendingPrompt | null) {
	if (!pending) {
		return null;
	}
	switch (pending.kind) {
		case "districtActivation":
			return {
				kind: pending.kind,
				queue: pending.queue.map((item) => ({
					player: item.player,
					districtKey: item.districtKey,
					districtType: item.districtType,
				})),
			};
		case "combat": {
			const c = pending.combat;
			return {
				kind: pending.kind,
				combat: {
					attacker: c.attacker,
					defender: c.defender,
					armyId: c.armyId,
					from: coord(c.from),
					target: coord(c.target),
					targetKind: c.targetKind,
					stage: c.stage,
					attackerDie: c.attackerDie,
					defenderDie: c.defenderDie,
					attackerTokensSpent: c.attackerTokensSpent,
					defenderTokensSpent: c.defenderTokensSpent,
					attackerRerolls: c.attackerRerolls,
					defenderRerolls: c.defenderRerolls,
				},
			};
		}
		case "governmentAdoption":
			return { kind: pending.kind, queue: pending.queue.slice() };
		case "techUpgrade":
			return {
				kind: pending.kind,
				player: pending.player,
				unlockedTier: pending.unlockedTier,
				remainingUpgrades: pending.remainingUpgrades.slice(),
			};
		case "exploreTile":
			return {
				kind: pending.kind,
				player: pending.player,
				unitId: pending.unitId,
				edgeCoord: coord(pending.edgeCoord),
			};
		case "bonusSlotOne":
			return { kind: pending.kind, player: pending.player };
		case "leaderDraft":
			return { kind: pending.kind, queue: pending.queue.slice(), availableLeaders: pending.availableLeaders.slice() };
	}
}

// Event descriptions carry no machine-readable event identity. Retain only an
// opaque, non-security checksum for prefix comparison, not names or display text.
// Move summaries are redundant (and often describe nominal, capped rewards).
function eventStamp(text: string): string {
	let a = 0;
	let b = 0;
	for (let i = 0; i < text.length; i += 1) {
		a = (Math.imul(a, 31) + text.charCodeAt(i)) | 0;
		b = (Math.imul(b, 37) + text.charCodeAt(i)) | 0;
	}
	return `${text.length}:${a}:${b}`;
}

function copyEntry(entry: LogEntry) {
	if (entry.type === "init") {
		return { type: entry.type };
	}
	if (entry.type === "move") {
		return {
			type: entry.type,
			round: entry.round,
			player: entry.player,
			move: copyMove(entry.move),
			automatic: entry.automatic,
		};
	}
	if (entry.type === "undo") {
		return { type: entry.type, round: entry.round, player: entry.player, undoneIndex: entry.undoneIndex };
	}
	if (entry.type === "drop") {
		return { type: entry.type, round: entry.round, player: entry.player };
	}
	if (entry.type === "gameEnd") {
		return { type: entry.type, round: entry.round, winners: entry.winners.slice() };
	}
	return { type: entry.type, round: entry.round, stamp: eventStamp(entry.summary) };
}

type PublicSpace = Pick<
	MapSpace,
	| "coord"
	| "terrain"
	| "resource"
	| "naturalWonder"
	| "naturalWonderResource"
	| "control"
	| "city"
	| "district"
	| "fort"
	| "cityState"
>;
function copySpace(space: MapSpace): PublicSpace {
	return {
		coord: coord(space.coord),
		terrain: space.terrain,
		resource: space.resource,
		naturalWonder: space.naturalWonder,
		naturalWonderResource: space.naturalWonderResource,
		control: space.control ? { owner: space.control.owner, reinforced: space.control.reinforced } : undefined,
		city: space.city
			? { owner: space.city.owner, isCapital: space.city.isCapital, wonders: space.city.wonders.slice() }
			: undefined,
		district: space.district ? { owner: space.district.owner, type: space.district.type } : undefined,
		fort: space.fort ? { owner: space.fort.owner } : undefined,
		cityState: space.cityState ? { id: space.cityState.id, conqueredBy: space.cityState.conqueredBy } : undefined,
	};
}

function snapshot(state: GameState) {
	const data = {
		version: state.version,
		round: state.round,
		turnIndex: state.turnIndex,
		activePlayer: state.activePlayer,
		firstPlayer: state.firstPlayer,
		ended: state.ended,
		cancelled: state.cancelled,
		winners: state.winners.slice(),
		eventDial: state.eventDial,
		pendingEventIcons: state.pendingEventIcons.slice(),
		pending: copyPending(state.pending),
		players: state.players
			.map((player) => ({
				seat: player.seat,
				dropped: player.dropped,
				government: player.government,
				tech: player.techDial + 9 * player.techLoopCount,
				resources: player.resources.slice().sort(),
				wonders: player.wonders.slice().sort(),
				combatVictories: player.combatVictories,
				wonderDiscountBonus: player.wonderDiscountBonus,
				focusRow: player.focusRow.map((slot) => ({
					focusType: slot.focusType,
					cardId: slot.cardId,
					tier: slot.tier,
					tradeTokens: slot.tradeTokens,
				})),
			}))
			.sort((a, b) => a.seat - b.seat),
		map: Object.fromEntries(
			Object.keys(state.map)
				.sort()
				.map((key) => [key, copySpace(state.map[key]!)])
		),
		units: state.units
			.map((unit) => ({ id: unit.id, kind: unit.kind, owner: unit.owner, pos: coord(unit.pos) }))
			.sort((a, b) => a.id.localeCompare(b.id)),
		barbarians: state.barbarians
			.map((unit) => ({ id: unit.id, pos: coord(unit.pos) }))
			.sort((a, b) => a.id.localeCompare(b.id)),
	};
	const entries = state.log.map(copyEntry);
	return { ...data, entries, logKeys: entries.map((entry) => JSON.stringify(entry)), key: JSON.stringify(data) };
}
type Snapshot = ReturnType<typeof snapshot>;
type Entry = Snapshot["entries"][number];
type Piece = Snapshot["units"][number];
type Order = { id?: string; kind: UnitKind; owner: number; deployAt?: HexCoord; path: HexCoord[] };

function movementOrders(entries: Entry[]): Order[] {
	const orders: Order[] = [];
	for (const entry of entries) {
		if (entry.type !== "move") {
			continue;
		}
		const move = entry.move;
		if (move.type === "playMilitary") {
			for (const action of move.armyActions) {
				orders.push({
					id: action.armyId,
					kind: "army",
					owner: entry.player,
					deployAt: action.deployAt,
					path: action.path,
				});
			}
		} else if (move.type === "playEconomy") {
			for (const action of move.caravanActions) {
				orders.push({
					id: action.caravanId,
					kind: "caravan",
					owner: entry.player,
					deployAt: action.deployAt,
					path: action.path,
				});
			}
		} else if (move.type === "resolveDistrict" && !move.skip && move.moveArmyId && move.moveArmyTo) {
			orders.push({ id: move.moveArmyId, kind: "army", owner: entry.player, path: [move.moveArmyTo] });
		}
	}
	return orders;
}

/** Never find a route. A path is credible only when the committed public action
 * supplies every adjacent step. Trim combat intentions to the actual endpoint.
 */
function actionRoute(
	start: HexCoord,
	end: HexCoord,
	orders: Order[],
	before: Snapshot,
	after: Snapshot
): HexCoord[] | null {
	const path = [start];
	for (const order of orders) {
		for (const step of order.path) {
			// Capital raids never move an army onto the capital, even on a win.
			const space = before.map[hexKey(step)] ?? after.map[hexKey(step)];
			if (order.kind === "army" && space?.city?.isCapital && space.city.owner !== order.owner) {
				break;
			}
			if (!space || hexDistance(path[path.length - 1]!, step) !== 1) {
				return null;
			}
			path.push(step);
		}
	}
	let endIndex = -1;
	for (let index = path.length - 1; index >= 0; index -= 1) {
		if (sameHex(path[index]!, end)) {
			endIndex = index;
			break;
		}
	}
	return endIndex < 0 ? null : path.slice(0, endIndex + 1).map(coord);
}

function movements(before: Snapshot, after: Snapshot, entries: Entry[]): LiveMovement[] {
	const result: LiveMovement[] = [];
	const old = new Map(before.units.map((unit) => [unit.id, unit]));
	const orders = movementOrders(entries);
	const newcomers = after.units.filter((unit) => !old.has(unit.id));
	const deployments = orders.filter((order) => !order.id && order.deployAt);
	const deploymentRoute = (unit: Piece, order: Order) => {
		if (unit.owner !== order.owner || unit.kind !== order.kind) {
			return null;
		}
		const remaining = orders
			.slice(orders.indexOf(order) + 1)
			.filter((later) => later.id === unit.id && later.owner === unit.owner && later.kind === unit.kind);
		return actionRoute(order.deployAt!, unit.pos, [order, ...remaining], before, after);
	};
	for (const unit of after.units) {
		const previous = old.get(unit.id);
		let path: HexCoord[] | null = null;
		if (previous && previous.owner === unit.owner && previous.kind === unit.kind) {
			const ownOrders = orders.filter(
				(order) => order.id === unit.id && order.owner === unit.owner && order.kind === unit.kind
			);
			path = actionRoute(previous.pos, unit.pos, ownOrders, before, after);
			if (sameHex(previous.pos, unit.pos) && (!path || path.length < 2)) {
				continue;
			}
			if (!path || path.length < 2) {
				path = hexDistance(previous.pos, unit.pos) === 1 ? [coord(previous.pos), coord(unit.pos)] : [coord(unit.pos)];
			}
		} else {
			const candidates = deployments.filter((order) => deploymentRoute(unit, order));
			if (candidates.length === 1 && newcomers.filter((other) => deploymentRoute(other, candidates[0]!)).length === 1) {
				path = deploymentRoute(unit, candidates[0]!);
			}
			path ??= [coord(unit.pos)];
		}
		result.push({ id: unit.id, kind: unit.kind, owner: unit.owner, path, spawn: !previous });
	}
	const oldBarbarians = new Map(before.barbarians.map((unit) => [unit.id, unit]));
	for (const unit of after.barbarians) {
		const previous = oldBarbarians.get(unit.id);
		if (previous && sameHex(previous.pos, unit.pos)) {
			continue;
		}
		// Barbarians can skip water. An endpoint pair is not proof of that route.
		const path =
			previous && hexDistance(previous.pos, unit.pos) === 1
				? [coord(previous.pos), coord(unit.pos)]
				: [coord(unit.pos)];
		result.push({ id: unit.id, kind: "barbarian", owner: null, path, spawn: !previous });
	}
	return result;
}

const owner = (space: PublicSpace) =>
	space.city?.owner ??
	space.district?.owner ??
	space.control?.owner ??
	space.fort?.owner ??
	space.cityState?.conqueredBy;
function focusName(cardId: string, fallback: string): string {
	try {
		return getFocusCard(cardId).name;
	} catch {
		return fallback;
	}
}

function callouts(
	before: Snapshot,
	after: Snapshot,
	entries: Entry[],
	moves: LiveMovement[],
	batchId: number
): LiveCallout[] {
	const result: LiveCallout[] = [];
	const add = (
		label: string,
		icon: LiveCallout["icon"],
		seat: number | null,
		tone: LiveCallout["tone"] = "event",
		at?: HexCoord
	) => {
		if (result.length >= MAX_CALLOUTS) {
			return;
		}
		result.push({ id: `${batchId}:${result.length}`, label, icon, seat, tone, ...(at ? { coord: coord(at) } : {}) });
	};
	const actionEntries = entries.filter((entry) => entry.type === "move");
	// Attribute a yield to a District only if this observation contains exactly
	// that one activation and its public queue identifies the source.
	const activation =
		before.pending?.kind === "districtActivation" &&
		actionEntries.length === 1 &&
		actionEntries[0]!.move.type === "resolveDistrict" &&
		!actionEntries[0]!.move.skip
			? before.pending.queue[0]
			: undefined;
	const districtSource =
		activation && activation.player === actionEntries[0]?.player
			? before.map[activation.districtKey]?.coord
			: undefined;
	for (const player of after.players) {
		const previous = before.players.find((old) => old.seat === player.seat);
		if (!previous) {
			continue;
		}
		for (const resource of ALL_RESOURCES) {
			const delta =
				player.resources.filter((r) => r === resource).length - previous.resources.filter((r) => r === resource).length;
			if (!delta) {
				continue;
			}
			const sources = Object.entries(after.map).filter(
				([key, space]) =>
					before.map[key]?.resource === resource && space.resource !== resource && owner(space) === player.seat
			);
			const source = delta === 1 && sources.length === 1 ? sources[0]![1].coord : undefined;
			add(
				`${delta > 0 ? "+" : "−"}${Math.abs(delta)} ${title(resource)}`,
				"resource",
				player.seat,
				delta > 0 ? "gain" : "loss",
				source
			);
		}
		const tokenDeltas = player.focusRow.map((slot) => ({
			focus: slot.focusType,
			delta:
				slot.tradeTokens -
				(previous.focusRow.find((old) => old.focusType === slot.focusType)?.tradeTokens ?? slot.tradeTokens),
		}));
		for (const sign of [1, -1]) {
			const changes = tokenDeltas.filter((item) => item.delta * sign > 0);
			const count = changes.reduce((sum, item) => sum + Math.abs(item.delta), 0);
			if (!count) {
				continue;
			}
			const suffix = changes.length === 1 ? ` · ${title(changes[0]!.focus)}` : "";
			add(
				`${sign > 0 ? "+" : "−"}${count} Trade Token${count === 1 ? "" : "s"}${suffix}`,
				"trade",
				player.seat,
				sign > 0 ? "gain" : "loss",
				sign > 0 && activation?.player === player.seat ? districtSource : undefined
			);
		}
		const tech = player.tech - previous.tech;
		if (tech > 0) {
			add(
				`+${tech} Tech Dial`,
				"tech",
				player.seat,
				"gain",
				activation?.player === player.seat ? districtSource : undefined
			);
		}
		for (const slot of player.focusRow) {
			const old = previous.focusRow.find((item) => item.focusType === slot.focusType);
			if (old && slot.tier > old.tier) {
				add(`${focusName(slot.cardId, title(slot.focusType))} · Tier ${slot.tier}`, "tech", player.seat, "gain");
			}
		}
		if (player.government && player.government !== previous.government) {
			add(`${GOVERNMENTS[player.government].name} adopted`, "government", player.seat);
		}
		if (player.wonderDiscountBonus > previous.wonderDiscountBonus) {
			add(
				`+${player.wonderDiscountBonus - previous.wonderDiscountBonus} Wonder discount`,
				"wonder",
				player.seat,
				"gain",
				activation?.player === player.seat ? districtSource : undefined
			);
		}
		if (player.combatVictories > previous.combatVictories) {
			add(
				"Combat won",
				"combat",
				player.seat,
				"gain",
				before.pending?.kind === "combat" &&
					before.pending.combat.attacker === player.seat &&
					actionEntries.every((entry) => entry.move.type === "combatBoost")
					? before.pending.combat.target
					: undefined
			);
		}
	}
	const controls = new Map<number, HexCoord[]>();
	for (const [key, space] of Object.entries(after.map)) {
		const old = before.map[key];
		if (space.city && space.city.owner !== old?.city?.owner) {
			add(old?.city ? "City captured" : "City founded", "city", space.city.owner, "gain", space.coord);
		}
		if (
			space.district &&
			(space.district.owner !== old?.district?.owner || space.district.type !== old?.district?.type)
		) {
			add(`${DISTRICTS[space.district.type].name} built`, "district", space.district.owner, "gain", space.coord);
		}
		for (const wonder of space.city?.wonders ?? []) {
			if (old?.city?.wonders.includes(wonder)) {
				continue;
			}
			add(`${WONDER_BY_ID[wonder]?.name ?? "World Wonder"} built`, "wonder", space.city!.owner, "gain", space.coord);
		}
		if (space.fort?.owner != null && space.fort.owner !== old?.fort?.owner) {
			add("Fort captured", "fort", space.fort.owner, "gain", space.coord);
		}
		if (
			space.control?.reinforced &&
			old?.control &&
			space.control.owner === old.control.owner &&
			!old.control.reinforced
		) {
			add("Control reinforced", "control", space.control.owner, "gain", space.coord);
		}
		if (space.control && space.control.owner !== old?.control?.owner) {
			if (space.naturalWonder) {
				add(`${space.naturalWonder} controlled`, "naturalWonder", space.control.owner, "gain", space.coord);
			} else if (old?.control) {
				add("Control captured", "control", space.control.owner, "gain", space.coord);
			} else {
				const coords = controls.get(space.control.owner) ?? [];
				coords.push(space.coord);
				controls.set(space.control.owner, coords);
			}
		}
	}
	for (const [seat, coords] of controls) {
		add(
			`${coords.length} Control Token${coords.length === 1 ? "" : "s"} placed`,
			"control",
			seat,
			"gain",
			coords.length === 1 ? coords[0] : undefined
		);
	}
	// Trading caravans leave the map; do not make a fake destination piece.
	const returned = new Set<string>();
	for (const entry of actionEntries) {
		if (entry.move.type !== "playEconomy") {
			continue;
		}
		for (const action of entry.move.caravanActions) {
			if (action.caravanId && after.units.some((unit) => unit.id === action.caravanId)) {
				continue;
			}
			const tradeAt = action.path.find((step) => {
				const space = before.map[hexKey(step)] ?? after.map[hexKey(step)];
				return (
					space &&
					((space.city && space.city.owner !== entry.player) ||
						(space.cityState && space.cityState.conqueredBy !== entry.player))
				);
			});
			if (tradeAt) {
				add("Caravan returned after trade", "caravan", entry.player, "event", tradeAt);
				if (action.caravanId) {
					returned.add(action.caravanId);
				}
			}
		}
	}
	for (const unit of before.units) {
		if (after.units.some((next) => next.id === unit.id) || returned.has(unit.id)) {
			continue;
		}
		// A loss is certain from the public board; avoid guessing who killed it.
		add(`${title(unit.kind)} removed`, unit.kind, unit.owner, "loss");
	}
	for (const movement of moves) {
		if (movement.spawn) {
			add(
				movement.kind === "barbarian" ? "Barbarian arrived" : `${title(movement.kind)} deployed`,
				movement.kind === "barbarian" ? "combat" : movement.kind,
				movement.owner,
				"event",
				movement.path[movement.path.length - 1]
			);
		}
	}
	if (after.ended && !before.ended) {
		add(after.cancelled ? "Game cancelled" : "Game ended", "victory", null);
	}
	// No nominal reward text: a full card can report '+1' in the engine log
	// even though its actual inventory did not change.
	if (result.length === 0) {
		const last = actionEntries[actionEntries.length - 1];
		if (last) {
			const labels: Record<Move["type"], string> = {
				draftLeader: "Leader selected",
				playCulture: "Culture resolved",
				playEconomy: "Economy resolved",
				playGrowth: "Growth resolved",
				playIndustry: "Industry resolved",
				playMilitary: "Military resolved",
				playScience: "Science resolved",
				combatBoost: "Combat updated",
				placeExploredTile: "Map explored",
				skipExplore: "Exploration skipped",
				upgradeFocusCard: "Focus Card upgraded",
				resolveDistrict: "District resolved",
				adoptGovernment: "Government resolved",
				resolveBonusSlotOne: "Bonus action resolved",
				undo: "",
			};
			add(
				labels[last.move.type],
				last.move.type === "combatBoost" ? "combat" : last.move.type === "resolveDistrict" ? "district" : "event",
				last.player
			);
		} else if (entries.length) {
			add("Event resolved", "event", null);
		}
	}
	return result;
}

/** Stateful lifecycle, pure extraction: observes copied public state, never runs
 * the engine/replay, and never modifies state or retains one of its objects.
 */
export class LiveFeedbackTracker {
	private previous: Snapshot | null = null;
	private current: LiveFeedbackBatch | null = null;
	private viewerSeat: number | undefined;
	private nextId = 1;
	private readonly now: () => number;

	constructor(now: () => number = Date.now) {
		this.now = now;
	}

	reset(): void {
		this.previous = null;
		this.current = null;
		this.viewerSeat = undefined;
	}

	observe(state: GameState | null, enabled: boolean, viewerSeat: number | undefined): LiveFeedbackBatch | null {
		if (!enabled || !state) {
			this.reset();
			return null;
		}
		const after = snapshot(state);
		const before = this.previous;
		this.previous = after;
		const seatChanged = viewerSeat !== this.viewerSeat;
		this.viewerSeat = viewerSeat;
		if (!before || seatChanged) {
			return (this.current = null);
		}
		const appended = after.entries.slice(before.entries.length);
		const samePrefix = before.logKeys.every((key, index) => after.logKeys[index] === key);
		if (samePrefix && before.entries.length === after.entries.length && before.key === after.key) {
			return this.current;
		}
		if (
			!samePrefix ||
			appended.length === 0 ||
			appended.length > MAX_LOG_APPEND ||
			appended.filter((entry) => entry.type === "move").length > MAX_ACTION_APPEND ||
			appended.some(
				(entry) =>
					entry.type === "undo" || entry.type === "init" || (entry.type === "move" && entry.move.type === "undo")
			) ||
			after.round < before.round ||
			after.round > before.round + 1
		) {
			return (this.current = null);
		}
		const id = this.nextId++;
		const moved = movements(before, after, appended);
		this.current = {
			id,
			createdAt: this.now(),
			afterLogLength: after.entries.length,
			movements: moved,
			callouts: callouts(before, after, appended, moved, id),
		};
		return this.current;
	}
}
