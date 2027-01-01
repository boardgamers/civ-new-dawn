import {
	BARBARIAN_SPAWN_LETTERS,
	EVENT_DIAL_SECTIONS,
	getUnitsAt,
	hasBarbarianAt,
	HEX_DIRECTIONS,
	hexAdd,
	hexKey,
	hexNeighbors,
	type EventIcon,
	type GameState,
	type HexCoord,
	type HexKey,
	type MapSpace,
} from "civ-new-dawn-engine";
import type { HexHighlight } from "./ui-helpers.js";

export interface BarbarianDirectionKey {
	roll: number;
	short: string;
	label: string;
	arrow: string;
}

export const BARBARIAN_DIRECTION_KEY: readonly BarbarianDirectionKey[] = [
	{ roll: 1, short: "E", label: "East", arrow: "→" },
	{ roll: 2, short: "NE", label: "Northeast", arrow: "↗" },
	{ roll: 3, short: "NW", label: "Northwest", arrow: "↖" },
	{ roll: 4, short: "W", label: "West", arrow: "←" },
	{ roll: 5, short: "SW", label: "Southwest", arrow: "↙" },
	{ roll: 6, short: "SE", label: "Southeast", arrow: "↘" },
];

export interface SpawnPointForecast {
	key: HexKey;
	coord: HexCoord;
	letter: string;
	isNext: boolean;
	blocked: boolean;
	willDestroyControlOwner: number | null;
}

export type ThreatImpact =
	| "capital"
	| "city"
	| "district"
	| "caravan"
	| "control"
	| "reinforced"
	| "protected"
	| "empty";

export interface BarbarianThreat {
	key: HexKey;
	coord: HexCoord;
	ownerSeat: number | null;
	rolls: number[];
	impact: ThreatImpact;
	summary: string;
}

export interface BarbarianForecast {
	nextSpawn: SpawnPointForecast | null;
	spawns: SpawnPointForecast[];
	threats: BarbarianThreat[];
	roundsUntilSpawn: number;
	roundsUntilMove: number;
}

/** Counts how many round-ends until the next Event Dial wedge containing `icon` triggers (1 = end of this round). */
export function roundsUntilEventIcon(eventDial: number, icon: EventIcon): number {
	for (let step = 1; step <= EVENT_DIAL_SECTIONS.length; step += 1) {
		const sec = EVENT_DIAL_SECTIONS[(eventDial + step) % EVENT_DIAL_SECTIONS.length];
		if (sec?.icons.includes(icon)) {
			return step;
		}
	}
	return 6;
}

/** Mirrors engine `findBarbarianStepTarget` (skips contiguous Water along the ray). */
function findStepTarget(state: GameState, from: HexCoord, dirIndex: number): MapSpace | null {
	const dir = HEX_DIRECTIONS[dirIndex]!;
	let cursor = hexAdd(from, dir);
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

function classifyThreat(
	state: GameState,
	target: MapSpace
): {
	impact: ThreatImpact;
	ownerSeat: number | null;
	summary: string;
} {
	const unitsAt = getUnitsAt(state, target.coord);
	if (unitsAt.some((u) => u.kind === "army")) {
		const army = unitsAt.find((u) => u.kind === "army")!;
		return { impact: "protected", ownerSeat: army.owner, summary: "Protected by Army (bounces Barbarian)" };
	}

	const caravan = unitsAt.find((u) => u.kind === "caravan");
	const hasAdjFriendlyArmy = (owner: number) =>
		hexNeighbors(target.coord).some((n) => getUnitsAt(state, n).some((u) => u.kind === "army" && u.owner === owner));

	if (target.city) {
		if (target.city.isCapital) {
			return {
				impact: "capital",
				ownerSeat: target.city.owner,
				summary: "Capital raid: strips up to 2 Trade Tokens",
			};
		}
		if (hasAdjFriendlyArmy(target.city.owner)) {
			return {
				impact: "protected",
				ownerSeat: target.city.owner,
				summary: "City protected by adjacent Army",
			};
		}
		return {
			impact: "city",
			ownerSeat: target.city.owner,
			summary: target.city.wonders.length > 0 ? "Raids City (strips Trade Token)" : "Destroys unprotected City",
		};
	}

	if (target.district) {
		if (hasAdjFriendlyArmy(target.district.owner)) {
			return {
				impact: "protected",
				ownerSeat: target.district.owner,
				summary: "District protected by adjacent Army",
			};
		}
		return {
			impact: "district",
			ownerSeat: target.district.owner,
			summary: "Destroys unprotected District",
		};
	}

	if (target.fort && target.fort.owner !== null) {
		return {
			impact: "protected",
			ownerSeat: target.fort.owner,
			summary: "Fort repels Barbarian",
		};
	}

	if (target.control) {
		if (hasAdjFriendlyArmy(target.control.owner)) {
			return {
				impact: "protected",
				ownerSeat: target.control.owner,
				summary: "Control protected by adjacent Army",
			};
		}
		if (target.control.reinforced) {
			return {
				impact: "reinforced",
				ownerSeat: target.control.owner,
				summary: "Unreinforces Control Token (Barbarian destroyed)",
			};
		}
		return {
			impact: "control",
			ownerSeat: target.control.owner,
			summary: "Destroys unreinforced Control Token",
		};
	}

	if (caravan) {
		return {
			impact: "caravan",
			ownerSeat: caravan.owner,
			summary: "Destroys Caravan (returns to Economy card)",
		};
	}

	return { impact: "empty", ownerSeat: null, summary: "Barbarian marches here" };
}

/** Computes exact next Barbarian spawn point, all spawn points, and 1d6 movement threats. */
export function computeBarbarianForecast(state: GameState): BarbarianForecast {
	// 1. Exact next spawn target (mirrors resolveBarbarianSpawn)
	let nextKey: HexKey | null = null;
	for (let attempt = 0; attempt < BARBARIAN_SPAWN_LETTERS.length; attempt += 1) {
		const idx = (state.barbarianSpawnIndex + attempt) % BARBARIAN_SPAWN_LETTERS.length;
		const letter = BARBARIAN_SPAWN_LETTERS[idx]!;
		const candidate = Object.values(state.map).find(
			(sp) =>
				sp.barbarianSpawnLetter === letter &&
				sp.terrain !== "water" &&
				!sp.city &&
				!sp.cityState &&
				!hasBarbarianAt(state, sp.coord)
		);
		if (candidate) {
			nextKey = candidate.key;
			break;
		}
	}

	const spawns: SpawnPointForecast[] = [];
	for (const sp of Object.values(state.map)) {
		if (!sp.barbarianSpawnLetter) {
			continue;
		}
		const blocked =
			sp.terrain === "water" || sp.city !== undefined || sp.cityState !== undefined || hasBarbarianAt(state, sp.coord);
		spawns.push({
			key: sp.key,
			coord: sp.coord,
			letter: sp.barbarianSpawnLetter,
			isNext: sp.key === nextKey,
			blocked,
			willDestroyControlOwner: !blocked && sp.control ? sp.control.owner : null,
		});
	}
	spawns.sort((a, b) => a.letter.localeCompare(b.letter) || a.key.localeCompare(b.key));
	const nextSpawn = spawns.find((s) => s.isNext) ?? null;

	// 2. Movement threats across all 6 die rolls for every active Barbarian
	const threatMap = new Map<HexKey, { space: MapSpace; rolls: Set<number> }>();
	for (const barb of state.barbarians) {
		for (let dirIndex = 0; dirIndex < 6; dirIndex += 1) {
			const reverseDirIndex = (dirIndex + 3) % 6;
			const target = findStepTarget(state, barb.pos, dirIndex) ?? findStepTarget(state, barb.pos, reverseDirIndex);
			if (!target) {
				continue;
			}
			const existing = threatMap.get(target.key);
			if (existing) {
				existing.rolls.add(dirIndex + 1);
			} else {
				threatMap.set(target.key, { space: target, rolls: new Set([dirIndex + 1]) });
			}
		}
	}

	const threats: BarbarianThreat[] = [];
	for (const { space, rolls } of threatMap.values()) {
		const { impact, ownerSeat, summary } = classifyThreat(state, space);
		threats.push({
			key: space.key,
			coord: space.coord,
			ownerSeat,
			rolls: [...rolls].sort((a, b) => a - b),
			impact,
			summary,
		});
	}

	const impactRank: Record<ThreatImpact, number> = {
		capital: 0,
		city: 1,
		district: 2,
		caravan: 3,
		control: 4,
		reinforced: 5,
		protected: 6,
		empty: 7,
	};
	threats.sort((a, b) => impactRank[a.impact] - impactRank[b.impact] || b.rolls.length - a.rolls.length);

	return {
		nextSpawn,
		spawns,
		threats,
		roundsUntilSpawn: roundsUntilEventIcon(state.eventDial, "barbarianSpawn"),
		roundsUntilMove: roundsUntilEventIcon(state.eventDial, "barbarianMove"),
	};
}

/** Builds map highlights for the Clash-style Barbarian Forecast overlay (works in both 3D and 2D). */
export function buildBarbarianOverlayHighlights(
	forecast: BarbarianForecast,
	focusSeat?: number
): Map<HexKey, HexHighlight> {
	const map = new Map<HexKey, HexHighlight>();

	for (const sp of forecast.spawns) {
		if (sp.isNext) {
			map.set(sp.key, { kind: "selected", label: `NEXT ${sp.letter}` });
		} else if (!sp.blocked) {
			map.set(sp.key, { kind: "explore", label: `SPAWN ${sp.letter}` });
		}
	}

	for (const threat of forecast.threats) {
		if (threat.impact === "empty" && map.has(threat.key)) {
			continue;
		}
		if (threat.impact === "protected") {
			if (!map.has(threat.key) && (focusSeat === undefined || threat.ownerSeat === focusSeat)) {
				map.set(threat.key, { kind: "move", label: "SAFE" });
			}
			continue;
		}
		if (threat.impact === "empty") {
			continue;
		}
		const odds = `${threat.rolls.length}/6`;
		map.set(threat.key, {
			kind: "attack",
			label: threat.impact === "capital" ? `RAID ${odds}` : `RISK ${odds}`,
		});
	}

	return map;
}
