import type { ViewerPreferences } from "@boardgamers/protocol/contracts";
import {
	isPlayerSymbol,
	PLAYER_SYMBOL_IDS,
	PLAYER_SYMBOLS,
	type PlayerSymbol,
} from "@boardgamers/protocol/player-symbols";
import {
	CITY_STATE_BY_ID,
	countPlayerCities,
	countPlayerDistricts,
	countPlayerForts,
	countPlayerFriendlySpaces,
	countPlayerNaturalWonders,
	getEffectiveSlotValue,
	getFocusCard,
	getMovementBonus,
	getPlayerControlledResources,
	hexKey,
	isFriendlySpace,
	LEADER_BY_ID,
	WONDER_BY_ID,
	type CityStateId,
	type DistrictType,
	type EventIcon,
	type FocusType,
	type GameState,
	type HexCoord,
	type HexKey,
	type PlayerState,
	type ResourceType,
	type Terrain,
	type WonderCategory,
} from "civ-new-dawn-engine";
import { isGameIconKind, type GameIconKind } from "./game-icons.js";

export const SQRT3 = Math.sqrt(3);
export const HEX_SIZE = 44;

export function hexToPixel(coord: HexCoord, size = HEX_SIZE): { x: number; y: number } {
	return {
		x: size * SQRT3 * (coord.q + coord.r / 2),
		y: size * 1.5 * coord.r,
	};
}

export function hexPolygonPoints(cx: number, cy: number, size = HEX_SIZE): string {
	const pts: string[] = [];
	for (let i = 0; i < 6; i += 1) {
		const angleRad = ((60 * i - 30) * Math.PI) / 180;
		const px = cx + size * Math.cos(angleRad);
		const py = cy + size * Math.sin(angleRad);
		pts.push(`${px.toFixed(2)},${py.toFixed(2)}`);
	}
	return pts.join(" ");
}

export const TIER_ROMAN: Record<1 | 2 | 3 | 4, string> = {
	1: "I",
	2: "II",
	3: "III",
	4: "IV",
};

export const FOCUS_META: Record<FocusType, { label: string; short: string; colorVar: string }> = {
	culture: { label: "Culture", short: "CUL", colorVar: "var(--cnd-focus-culture)" },
	economy: { label: "Economy", short: "ECO", colorVar: "var(--cnd-focus-economy)" },
	growth: { label: "Growth", short: "GRW", colorVar: "var(--cnd-focus-growth)" },
	industry: { label: "Industry", short: "IND", colorVar: "var(--cnd-focus-industry)" },
	military: { label: "Military", short: "MIL", colorVar: "var(--cnd-focus-military)" },
	science: { label: "Science", short: "SCI", colorVar: "var(--cnd-focus-science)" },
};

export const SLOT_TERRAIN_LABELS: readonly { slotValue: number; terrain: Terrain; label: string }[] = [
	{ slotValue: 1, terrain: "grassland", label: "Grassland" },
	{ slotValue: 1, terrain: "grassland", label: "Grassland" },
	{ slotValue: 2, terrain: "hills", label: "Hills" },
	{ slotValue: 3, terrain: "forest", label: "Forest" },
	{ slotValue: 4, terrain: "desert", label: "Desert" },
	{ slotValue: 5, terrain: "mountain", label: "Mountain" },
];

export const TERRAIN_LABELS: Record<Terrain, string> = {
	grassland: "Grassland",
	hills: "Hills",
	forest: "Forest",
	desert: "Desert",
	mountain: "Mountain",
	water: "Water",
	naturalWonder: "Natural Wonder",
};

export const RESOURCE_META: Record<ResourceType, { label: string; color: string; short: string }> = {
	marble: { label: "Marble", color: "#e6decb", short: "M" },
	mercury: { label: "Mercury", color: "#93aeb8", short: "Hg" },
	oil: { label: "Oil", color: "#3f3831", short: "O" },
	diamond: { label: "Diamond", color: "#cbd8db", short: "D" },
};

export const DISTRICT_META: Record<DistrictType, { label: string; short: string; color: string }> = {
	campus: { label: "Campus", short: "CMP", color: "#4f7da0" },
	commercialHub: { label: "Commercial Hub", short: "COM", color: "#c9933b" },
	industrialZone: { label: "Industrial Zone", short: "IND", color: "#be6b3d" },
	encampment: { label: "Encampment", short: "ENC", color: "#b84a42" },
	theaterSquare: { label: "Theater Square", short: "THT", color: "#9b5472" },
};

export const WONDER_CATEGORY_META: Record<WonderCategory, { label: string; colorVar: string }> = {
	cultural: { label: "Cultural", colorVar: "var(--cnd-focus-culture)" },
	economic: { label: "Economic", colorVar: "var(--cnd-focus-economy)" },
	military: { label: "Military", colorVar: "var(--cnd-focus-military)" },
	scientific: { label: "Scientific", colorVar: "var(--cnd-focus-science)" },
};

export const EVENT_ICON_META: Record<EventIcon, { label: string; short: string; description: string; color: string }> =
	{
		barbarianSpawn: {
			label: "Barbarian Spawn",
			short: "Spawn",
			description: "Spawn 1 Barbarian at the next available spawn letter (A–K).",
			color: "#b84a42",
		},
		barbarianMove: {
			label: "Barbarian Move",
			short: "Barb Move",
			description: "Roll 1d6 direction; all Barbarians advance 1 space and raid unprotected hexes.",
			color: "#be6b3d",
		},
		district: {
			label: "District Activation",
			short: "Districts",
			description: "Players activate each of their built Districts in turn order.",
			color: "#5c8d5a",
		},
		government: {
			label: "Government Adoption",
			short: "Government",
			description: "Each player may adopt the Government of either Slot-1 Focus Card.",
			color: "#9b5472",
		},
		wonder: {
			label: "World Wonder Event",
			short: "Wonders",
			description: "Discount faceup Wonders (+1), or cycle Wonders already at max discount.",
			color: "#c9933b",
		},
	};

export function getPlayerColor(player: PlayerState, preferences?: ViewerPreferences | null): string {
	const prefColor = preferences?.preferredPlayerColors?.[player.seat];
	if (prefColor) {
		return prefColor;
	}
	const bgsColor = preferences?.bgs?.playerColors?.[player.seat];
	if (bgsColor) {
		return bgsColor;
	}
	return LEADER_BY_ID[player.leader].color;
}

export function isColorBlindMode(preferences?: ViewerPreferences | null): boolean {
	return (preferences as Record<string, unknown> | null | undefined)?.colorBlind === true;
}

const DEFAULT_SEAT_SYMBOLS: readonly PlayerSymbol[] = [
	"circle",
	"triangle",
	"square",
	"diamond",
	"star",
	"plus",
	"cross",
	"hexagon",
];

/** Returns the seat's color-blind ownership symbol (honoring host `preferences.bgs.playerSymbols`). */
export function getPlayerSymbol(
	seat: number,
	preferences?: ViewerPreferences | null
): { id: PlayerSymbol; glyph: string; path: string } {
	const hostSym = preferences?.bgs?.playerSymbols?.[seat];
	const id: PlayerSymbol = isPlayerSymbol(hostSym)
		? hostSym
		: (DEFAULT_SEAT_SYMBOLS[seat % DEFAULT_SEAT_SYMBOLS.length] ?? PLAYER_SYMBOL_IDS[0]);
	const def = PLAYER_SYMBOLS[id];
	return { id, glyph: def.glyph, path: def.path };
}

export interface AgendaProgress {
	current: number;
	target: number;
	met: boolean;
}

export function computeAgendaProgress(state: GameState, seat: number, agendaId: string): AgendaProgress {
	const player = state.players[seat];
	if (!player) {
		return { current: 0, target: 1, met: false };
	}
	const wonderDefs = player.wonders.map((id) => WONDER_BY_ID[id]).filter((w) => w !== undefined);

	const wrap = (current: number, target: number): AgendaProgress => ({
		current,
		target,
		met: current >= target,
	});

	switch (agendaId) {
		case "fortified":
			return wrap(countPlayerForts(state, seat), 1);
		case "expeditionary":
			return wrap(countPlayerForts(state, seat), 2);
		case "civilized":
			return wrap(wonderDefs.filter((w) => w.category === "cultural").length, 2);
		case "money_grubber":
			return wrap(wonderDefs.filter((w) => w.category === "economic").length, 2);
		case "warmonger":
			return wrap(wonderDefs.filter((w) => w.category === "military").length, 2);
		case "paranoid":
			return wrap(wonderDefs.filter((w) => w.category === "scientific").length, 2);
		case "explorer": {
			const tiles = new Set<string>();
			for (const sp of Object.values(state.map)) {
				if (isFriendlySpace(sp, seat) && !sp.isWaterHole) {
					tiles.add(sp.tileId);
				}
			}
			return wrap(tiles.size, 5);
		}
		case "aesthetic":
			return wrap(countPlayerNaturalWonders(state, seat), 2);
		case "technophile":
			return wrap(Math.min(19, player.techDial + (player.techLevel >= 4 ? 19 : 0)), 19);
		case "scholarly":
			return wrap(player.focusRow.filter((s) => s.tier >= 3).length, 3);
		case "populous":
			return wrap(countPlayerCities(state, seat), 4);
		case "preservationist":
			return wrap(countPlayerFriendlySpaces(state, seat), 10);
		case "progressive":
			return wrap(countPlayerDistricts(state, seat), 3);
		case "industrious":
			return wrap(player.wonders.length, 3);
		case "hoarder":
			return wrap(player.resources.length + countPlayerNaturalWonders(state, seat), 5);
		case "diplomatic":
			return wrap(player.diplomacy.length, 3);
		case "defensive": {
			let count = 0;
			for (const sp of Object.values(state.map)) {
				if (sp.control?.owner === seat && sp.control.reinforced) {
					count += 1;
				}
			}
			return wrap(count, 5);
		}
		case "destroyer":
			return wrap(player.combatVictories, 3);
		case "patron":
			return wrap(player.diplomacy.filter((d) => d.kind === "cityState").length, 2);
		case "expansionist":
			return wrap(countPlayerFriendlySpaces(state, seat), 12);
		case "investor":
			return wrap(getPlayerControlledResources(state, seat).length, 4);
		case "governor": {
			const dist = countPlayerDistricts(state, seat);
			const govPts = player.government ? 1 : 0;
			return {
				current: Math.min(2, dist) + govPts,
				target: 3,
				met: player.government !== null && dist >= 2,
			};
		}
		default:
			return { current: 0, target: 1, met: false };
	}
}

export interface HexHighlight {
	kind:
		| "target"
		| "selected"
		| "move"
		| "attack"
		| "trade"
		| "explore"
		| "replace"
		| "nuke"
		| "preview"
		| "previewAttack"
		| "previewTrade"
		| "previewExplore";
	label?: string;
}

export interface FocusCoordRequest {
	coord: HexCoord;
	seq: number;
}

/** Locate a player's Capital hex, falling back to their first city or any owned hex. */
export function getPlayerCapitalCoord(state: GameState, seat: number): HexCoord | null {
	let fallbackCity: HexCoord | null = null;
	let fallbackAny: HexCoord | null = null;
	for (const sp of Object.values(state.map)) {
		if (sp.city?.owner === seat) {
			if (sp.city.isCapital) {
				return sp.coord;
			}
			if (!fallbackCity) {
				fallbackCity = sp.coord;
			}
		} else if (!fallbackAny && (sp.control?.owner === seat || sp.district?.owner === seat || sp.fort?.owner === seat)) {
			fallbackAny = sp.coord;
		}
	}
	if (fallbackCity) {
		return fallbackCity;
	}
	if (fallbackAny) {
		return fallbackAny;
	}
	const unit = state.units.find((u) => u.owner === seat);
	return unit ? unit.pos : null;
}

/** Compute every HexKey containing a player's Cities, Control Tokens, Districts, Forts, Armies, or Caravans. */
export function getPlayerOwnedHexKeys(state: GameState, seat: number): Set<HexKey> {
	const keys = new Set<HexKey>();
	for (const sp of Object.values(state.map)) {
		if (
			sp.city?.owner === seat ||
			sp.control?.owner === seat ||
			sp.district?.owner === seat ||
			sp.fort?.owner === seat ||
			sp.cityState?.conqueredBy === seat
		) {
			keys.add(sp.key);
		}
	}
	for (const u of state.units) {
		if (u.owner === seat) {
			keys.add(hexKey(u.pos));
		}
	}
	return keys;
}

export type InlineCardSegment =
	| { kind: "text"; text: string }
	| { kind: "num"; text: string }
	| { kind: "icon"; icon: GameIconKind };

const DYNAMIC_CARD_TOKEN_RE = /\{icon:([a-zA-Z]+)\}|\{num:([^}]+)\}/g;

function parseDynamicCardTemplate(template: string): InlineCardSegment[] {
	const segments: InlineCardSegment[] = [];
	let cursor = 0;
	DYNAMIC_CARD_TOKEN_RE.lastIndex = 0;
	let match: RegExpExecArray | null;
	while ((match = DYNAMIC_CARD_TOKEN_RE.exec(template)) !== null) {
		if (match.index > cursor) {
			segments.push({ kind: "text", text: template.slice(cursor, match.index) });
		}
		if (match[1] && isGameIconKind(match[1])) {
			segments.push({ kind: "icon", icon: match[1] });
		} else if (match[2] !== undefined) {
			segments.push({ kind: "num", text: match[2] });
		} else {
			segments.push({ kind: "text", text: match[0] });
		}
		cursor = match.index + match[0].length;
	}
	if (cursor < template.length) {
		segments.push({ kind: "text", text: template.slice(cursor) });
	}
	return segments;
}

/** Preview only the selected card's token spend; Growth and Industry never shift terrain strength. */
export function getFocusCardPreview(
	state: GameState,
	player: PlayerState,
	slot: PlayerState["focusRow"][number],
	selectedFocus: FocusType | null = null,
	spendTokens = 0
): { effectiveSlot: number; segments: InlineCardSegment[] } {
	const tokens = selectedFocus === slot.focusType ? spendTokens : 0;
	const shift = slot.focusType === "growth" || slot.focusType === "industry" ? 0 : tokens;
	const effectiveSlot = getEffectiveSlotValue(state, player.seat, slot.focusType, shift);
	return {
		effectiveSlot,
		segments: getDynamicFocusCardSegments(state, player, slot, effectiveSlot, tokens),
	};
}

/**
 * Formats a concise, slot-aware summary for a Focus Card using the player's current effective slot value
 * and inline GameIcons (fitting cleanly in 2 lines without truncation).
 */
export function getDynamicFocusCardSegments(
	state: GameState,
	player: PlayerState,
	slot: PlayerState["focusRow"][number],
	effSlot: number,
	spendTokens = 0
): InlineCardSegment[] {
	const card = getFocusCard(slot.cardId);
	const tier = slot.tier;
	const cid = card.id;
	let template = card.description;

	switch (slot.focusType) {
		case "culture": {
			const extraCat = cid === "unique_catherine_de_medici" && player.wonders.length > 0 ? 1 : 0;
			const maxPlace = (tier <= 2 ? 2 : 3) + extraCat;
			const reach = tier <= 2 ? "adjacent" : "within 2";
			template = `Place up to {num:${maxPlace}} {icon:control} ${reach} ({icon:difficulty} ≤ {num:${effSlot}})`;
			if (tier === 2) {
				template += " + move 1 {icon:control}";
			} else if (tier === 4) {
				template += " + flip/replace 1 rival {icon:control}";
			}
			if (cid === "unique_montezuma") {
				template += "; +1 {icon:trade} on Military";
			} else if (cid === "unique_victoria") {
				template += "; +1 {icon:trade} on Economy";
			} else if (cid === "unique_teddy_roosevelt") {
				const nw = Math.max(1, countPlayerNaturalWonders(state, player.seat));
				template += `; +{num:${nw}} {icon:trade} on Culture`;
			}
			template += ".";
			break;
		}
		case "economy": {
			const count = tier === 1 ? 1 : 2;
			const water = tier >= 3 || player.leader === "gitarja" || cid === "unique_gitarja";
			const move = effSlot + (tier >= 3 ? 2 : 1) + getMovementBonus(state, player.seat, "caravan", cid);
			template = `Move {num:${count}} {icon:caravan} up to {num:${move}} ({icon:difficulty} ≤ {num:${effSlot}}${water ? ", Water" : ""})`;
			if (tier === 1) {
				template += " to trade or explore";
			} else if (tier === 2) {
				template += "; +1 {icon:trade} on trade";
			} else if (tier === 3) {
				template += "; swap 1 {icon:resource}";
			} else {
				template += " + Slot-1 bonus or +2 {icon:trade}";
			}
			let dipEconTokens = 0;
			for (const dip of player.diplomacy) {
				if (dip.kind === "cityState") {
					const cs = CITY_STATE_BY_ID[dip.type as CityStateId];
					if (cs?.bonusType === "economy_tokens") {
						dipEconTokens += cs.bonusValue;
					}
				} else if (dip.type === "embassy") {
					dipEconTokens += 1;
				}
			}
			if (cid === "unique_gitarja") {
				template += " (+1 {icon:trade})";
			} else if (cid === "unique_wilhelmina") {
				template += " (+1 {icon:trade} Ind)";
			} else if (cid === "unique_suleiman") {
				template += " (+2 {icon:trade})";
			}
			if (dipEconTokens > 0) {
				template += `; +{num:${dipEconTokens}} {icon:trade}`;
			}
			template += ".";
			break;
		}
		case "growth": {
			const distRange = tier <= 2 ? "next to {icon:city}" : "within 2 of {icon:city}";
			if (tier === 1) {
				template = `Build 1 {icon:district} ${distRange} ({icon:difficulty} ≤ {num:${effSlot}}) OR reinforce 1 {icon:control}.`;
			} else if (tier === 2) {
				template = `Build 1 {icon:district} ${distRange} ({icon:difficulty} ≤ {num:${effSlot}}) + reinforce 1 {icon:control}`;
				if (cid === "unique_pachacuti") {
					template += " (+1 auto)";
				} else if (cid === "unique_amanitore") {
					template += "; -1 {icon:wonder} & +1 {icon:trade}";
				}
				template += ".";
			} else if (tier === 3) {
				template = `Build 1 {icon:district} ${distRange} ({icon:difficulty} ≤ {num:${effSlot}}), reinforce 2 {icon:control}, +1 {icon:trade}.`;
			} else {
				template = `Build 2 {icon:district} ${distRange} ({icon:difficulty} ≤ {num:${effSlot}}) + reinforce 2 {icon:control} ({icon:difficulty} ≤ {num:${effSlot + 1}}).`;
			}
			let extraReinf = spendTokens;
			for (const dip of player.diplomacy) {
				if (dip.kind === "cityState") {
					const cs = CITY_STATE_BY_ID[dip.type as CityStateId];
					if (cs?.bonusType === "growth_reinforce") {
						extraReinf += cs.bonusValue;
					}
				}
			}
			if (extraReinf > 0) {
				template = `${template.slice(0, -1)}; +{num:${extraReinf}} extra reinforce.`;
			}
			break;
		}
		case "industry": {
			let baseProd = effSlot + spendTokens + (tier === 2 ? 1 : tier === 3 ? 2 : tier === 4 ? 3 : 0);
			if (cid === "unique_cleopatra") {
				baseProd += 2;
			} else if (cid === "unique_gilgamesh") {
				baseProd += 1;
			} else if (cid === "unique_hojo_tokimune" && countPlayerDistricts(state, player.seat) >= 2) {
				baseProd += 2;
			}
			for (const dip of player.diplomacy) {
				if (dip.kind === "cityState") {
					const cs = CITY_STATE_BY_ID[dip.type as CityStateId];
					if (cs?.bonusType === "industry_production") {
						baseProd += cs.bonusValue;
					}
				}
			}
			const joiner = tier === 4 ? "AND/OR" : "OR";
			template = `Build 1 {icon:city} ({icon:difficulty} ≤ {num:${effSlot}}) ${joiner} {icon:wonder} Wonder (base {num:${baseProd}} Prod)`;
			if (tier === 3 || cid === "unique_cleopatra") {
				template += " + 1 {icon:trade}";
			} else if (cid === "unique_gilgamesh") {
				template += " + 1 {icon:tech}";
			}
			template += ".";
			break;
		}
		case "military": {
			const count = tier === 1 ? 1 : 2;
			const move = effSlot + (tier >= 3 ? 2 : 1) + getMovementBonus(state, player.seat, "army", cid);
			let cv = effSlot + (tier === 2 ? 1 : tier === 3 ? 2 : tier === 4 ? 3 : 0);
			if (cid === "unique_trajan") {
				cv += 1;
			} else if (cid === "unique_shaka") {
				cv += 2;
			}
			for (const dip of player.diplomacy) {
				if (dip.kind === "cityState") {
					const cs = CITY_STATE_BY_ID[dip.type as CityStateId];
					if (cs?.bonusType === "military_combat") {
						cv += cs.bonusValue;
					}
				}
			}
			const terrainNote = tier >= 3 ? "Water/Mtn" : `{icon:difficulty} ≤ {num:${effSlot}}`;
			template = `Move {num:${count}} {icon:army} up to {num:${move}} (${terrainNote}, {icon:combat} {num:+${cv}})`;
			if (cid === "unique_trajan") {
				template += " + reinforce 1 {icon:control}";
			} else if (cid === "unique_tomyris") {
				template += "; {icon:combat} +2 vs Barb & +1 {icon:trade}";
			} else if (cid === "unique_tamar") {
				template += "; {icon:combat} +2 vs {icon:city}/{icon:fort}";
			} else if (tier === 1) {
				template += " to explore or attack";
			}
			template += ".";
			break;
		}
		case "science": {
			let steps = effSlot + (tier >= 3 ? 1 : 0);
			if (cid === "unique_qin_shi_huang" || cid === "unique_jadwiga") {
				steps += 1;
			}
			for (const dip of player.diplomacy) {
				if (dip.kind === "cityState") {
					const cs = CITY_STATE_BY_ID[dip.type as CityStateId];
					if (cs?.bonusType === "science_dial") {
						steps += cs.bonusValue;
					}
				}
			}
			template = `Advance {icon:tech} Tech Dial by {num:+${steps}}`;
			if (tier === 2) {
				template += ", then place 1 {icon:trade} on any card";
			} else if (tier === 3) {
				template += ", then gain 1 {icon:resource}";
			} else if (tier === 4) {
				template += " + optional Nuclear Strike (range 3)";
			}
			template += ".";
			break;
		}
	}

	return parseDynamicCardTemplate(template);
}
