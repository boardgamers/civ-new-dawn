import type { CityStateDef, CityStateId, PlayerDiplomacyType } from "../types.js";

export const CITY_STATES: readonly CityStateDef[] = [
	// 8 Base City-States
	{
		id: "geneva",
		name: "Geneva",
		focusType: "science",
		defense: 6,
		diplomacyBonus: "+1 Tech Dial step when resolving Science.",
		bonusType: "science_dial",
		bonusValue: 1,
	},
	{
		id: "seoul",
		name: "Seoul",
		focusType: "science",
		defense: 6,
		diplomacyBonus: "+1 Tech Dial step when resolving Science.",
		bonusType: "science_dial",
		bonusValue: 1,
	},
	{
		id: "kumasi",
		name: "Kumasi",
		focusType: "culture",
		defense: 6,
		diplomacyBonus: "+1 effective slot when resolving Culture.",
		bonusType: "culture_slot",
		bonusValue: 1,
	},
	{
		id: "vilnius",
		name: "Vilnius",
		focusType: "culture",
		defense: 6,
		diplomacyBonus: "+1 effective slot when resolving Culture.",
		bonusType: "culture_slot",
		bonusValue: 1,
	},
	{
		id: "jakarta",
		name: "Jakarta",
		focusType: "economy",
		defense: 6,
		diplomacyBonus: "+1 bonus Trade Token when resolving Economy.",
		bonusType: "economy_tokens",
		bonusValue: 1,
	},
	{
		id: "lisbon",
		name: "Lisbon",
		focusType: "economy",
		defense: 6,
		diplomacyBonus: "+1 bonus Trade Token when resolving Economy.",
		bonusType: "economy_tokens",
		bonusValue: 1,
	},
	{
		id: "carthage",
		name: "Carthage",
		focusType: "military",
		defense: 7,
		diplomacyBonus: "+1 Combat Value in Battles.",
		bonusType: "military_combat",
		bonusValue: 1,
	},
	{
		id: "kabul",
		name: "Kabul",
		focusType: "military",
		defense: 7,
		diplomacyBonus: "+1 Combat Value in Battles.",
		bonusType: "military_combat",
		bonusValue: 1,
	},

	// 4 Terra Incognita City-States
	{
		id: "bologna",
		name: "Bologna",
		focusType: "growth",
		defense: 6,
		diplomacyBonus: "+1 extra Reinforce when resolving Growth.",
		bonusType: "growth_reinforce",
		bonusValue: 1,
	},
	{
		id: "cahokia",
		name: "Cahokia",
		focusType: "industry",
		defense: 6,
		diplomacyBonus: "+1 Production when building World Wonders.",
		bonusType: "industry_production",
		bonusValue: 1,
	},
	{
		id: "akkad",
		name: "Akkad",
		focusType: "military",
		defense: 7,
		diplomacyBonus: "+1 Defense on your Cities and Forts.",
		bonusType: "defense_cities",
		bonusValue: 1,
	},
	{
		id: "antananarivo",
		name: "Antananarivo",
		focusType: "culture",
		defense: 6,
		diplomacyBonus: "+1 effective slot when resolving Culture.",
		bonusType: "culture_slot",
		bonusValue: 1,
	},
];

export const CITY_STATE_BY_ID: Record<CityStateId, CityStateDef> = Object.fromEntries(
	CITY_STATES.map((cs) => [cs.id, cs])
) as Record<CityStateId, CityStateDef>;

export interface PlayerDiplomacyDef {
	type: PlayerDiplomacyType;
	name: string;
	description: string;
}

export const PLAYER_DIPLOMACY_CARDS: Record<PlayerDiplomacyType, PlayerDiplomacyDef> = {
	embassy: {
		type: "embassy",
		name: "Embassy",
		description: "Gain +1 bonus Trade Token when resolving Economy.",
	},
	jointWar: {
		type: "jointWar",
		name: "Joint War",
		description: "+1 Combat Value when attacking Barbarians or third-party rivals.",
	},
	defensivePact: {
		type: "defensivePact",
		name: "Defensive Pact",
		description: "+1 Defense when defending against enemy attacks.",
	},
	openBorders: {
		type: "openBorders",
		name: "Open Borders",
		description: "Your Caravans and Armies may move through this player's non-City control spaces.",
	},
	peaceTreaty: {
		type: "peaceTreaty",
		name: "Peace Treaty",
		description: "+1 effective slot on Culture or Science while honoring peace with this player.",
	},
};

export const ALL_PLAYER_DIPLOMACY_TYPES: readonly PlayerDiplomacyType[] = [
	"embassy",
	"jointWar",
	"defensivePact",
	"openBorders",
	"peaceTreaty",
];
