import type { VictoryCardDef } from "../types.js";

/** The 2 Terra Incognita Fort Victory Cards (always in play, continuous control). */
export const FORT_VICTORY_CARDS: readonly VictoryCardDef[] = [
	{
		id: "fort_fortified",
		kind: "fort",
		agendas: [
			{
				id: "fortified",
				name: "Fortified",
				description: "Control at least 1 Fort (continuous).",
			},
		],
	},
	{
		id: "fort_expeditionary",
		kind: "fort",
		agendas: [
			{
				id: "expeditionary",
				name: "Expeditionary",
				description: "Control at least 2 Forts (continuous).",
			},
		],
	},
];

/** The 10 double-agenda Standard Victory Cards (3 drawn per game, permanent once achieved). */
export const STANDARD_VICTORY_CARDS: readonly VictoryCardDef[] = [
	{
		id: "vc_civilized_money_grubber",
		kind: "standard",
		agendas: [
			{ id: "civilized", name: "Civilized", description: "Own 2 Cultural World Wonders." },
			{ id: "money_grubber", name: "Money Grubber", description: "Own 2 Economic World Wonders." },
		],
	},
	{
		id: "vc_warmonger_paranoid",
		kind: "standard",
		agendas: [
			{ id: "warmonger", name: "Warmonger", description: "Own 2 Military World Wonders." },
			{ id: "paranoid", name: "Paranoid", description: "Own 2 Scientific World Wonders." },
		],
	},
	{
		id: "vc_explorer_aesthetic",
		kind: "standard",
		agendas: [
			{ id: "explorer", name: "Explorer", description: "Control friendly spaces on at least 5 different Map Tiles." },
			{ id: "aesthetic", name: "Aesthetic", description: "Control at least 2 Natural Wonders." },
		],
	},
	{
		id: "vc_technophile_scholarly",
		kind: "standard",
		agendas: [
			{ id: "technophile", name: "Technophile", description: "Reach Tech Level IV (Tech Dial >= 19)." },
			{ id: "scholarly", name: "Scholarly", description: "Own at least 3 Tier III or Tier IV Focus Cards." },
		],
	},
	{
		id: "vc_populous_preservationist",
		kind: "standard",
		agendas: [
			{ id: "populous", name: "Populous", description: "Control at least 4 Cities." },
			{ id: "preservationist", name: "Preservationist", description: "Control at least 10 friendly spaces." },
		],
	},
	{
		id: "vc_progressive_industrious",
		kind: "standard",
		agendas: [
			{ id: "progressive", name: "Progressive", description: "Build at least 3 Districts on the map." },
			{ id: "industrious", name: "Industrious", description: "Own at least 3 World Wonders." },
		],
	},
	{
		id: "vc_hoarder_diplomatic",
		kind: "standard",
		agendas: [
			{ id: "hoarder", name: "Hoarder", description: "Have at least 5 Resource tokens and/or Natural Wonder tokens." },
			{ id: "diplomatic", name: "Diplomatic", description: "Hold at least 3 Diplomacy Cards." },
		],
	},
	{
		id: "vc_defensive_destroyer",
		kind: "standard",
		agendas: [
			{ id: "defensive", name: "Defensive", description: "Control at least 5 Reinforced control tokens." },
			{ id: "destroyer", name: "Destroyer", description: "Win at least 3 Battles (Barbarians or Rivals)." },
		],
	},
	{
		id: "vc_patron_expansionist",
		kind: "standard",
		agendas: [
			{ id: "patron", name: "Patron", description: "Hold at least 2 City-State Diplomacy Cards." },
			{ id: "expansionist", name: "Expansionist", description: "Control at least 12 friendly spaces." },
		],
	},
	{
		id: "vc_investor_governor",
		kind: "standard",
		agendas: [
			{ id: "investor", name: "Investor", description: "Own at least 4 ordinary Resource tokens." },
			{ id: "governor", name: "Governor", description: "Adopt a Government and control at least 2 Districts." },
		],
	},
];

export const ALL_VICTORY_CARDS: readonly VictoryCardDef[] = [...FORT_VICTORY_CARDS, ...STANDARD_VICTORY_CARDS];

export const VICTORY_CARD_BY_ID: Record<string, VictoryCardDef> = Object.fromEntries(
	ALL_VICTORY_CARDS.map((vc) => [vc.id, vc])
);
