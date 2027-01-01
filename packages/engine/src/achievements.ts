import type { AchievementManifest, SeatAchievements } from "@boardgamers/protocol/engine";
import { countPlayerCities, countPlayerDistricts, countPlayerForts, getPlayerVictoryCardCount } from "./helpers.js";
import type { GameState } from "./types.js";

const ACHIEVEMENT_MANIFEST: AchievementManifest = {
	revision: 1,
	achievements: [
		{
			id: "first-dawn",
			name: "A New Dawn",
			description: "Win a game of New Dawn: Terra Incognita.",
			icon: { type: "text", text: "DAWN" },
		},
		{
			id: "grand-sweep",
			name: "Grand Sweep",
			description: "Complete all 5 Victory Cards in a single game.",
			icon: { type: "text", text: "5OF5" },
		},
		{
			id: "wonder-architect",
			name: "Wonder Architect",
			description: "Construct 3 or more World Wonders in a single game.",
			icon: { type: "text", text: "WND" },
		},
		{
			id: "world-explorer",
			name: "Terra Incognita",
			description: "Explore 3 or more uncharted map tiles in a single game.",
			icon: { type: "text", text: "MAP" },
		},
		{
			id: "fortress-lord",
			name: "Fortress Lord",
			description: "Control 3 or more Forts at the end of the game.",
			icon: { type: "text", text: "FRT" },
		},
		{
			id: "tech-pioneer",
			name: "Modern Era",
			description: "Reach Tech Level IV on your Tech Dial.",
			icon: { type: "text", text: "TIV" },
		},
		{
			id: "master-diplomat",
			name: "Master Diplomat",
			description: "Hold 3 or more Diplomacy Cards at the end of the game.",
			icon: { type: "text", text: "DIP" },
		},
		{
			id: "urban-planner",
			name: "Urban Planner",
			description: "Control 4 or more built Districts at the end of the game.",
			icon: { type: "text", text: "DST" },
		},
		{
			id: "conqueror",
			name: "Conqueror",
			description: "Win 4 or more battles in a single game.",
			icon: { type: "text", text: "WAR" },
		},
		{
			id: "empire-builder",
			name: "Empire Builder",
			description: "Control 5 or more Cities at the end of the game.",
			icon: { type: "text", text: "CTY" },
		},
	],
};

export function achievementDefinitions(): AchievementManifest {
	return structuredClone(ACHIEVEMENT_MANIFEST);
}

export function evaluateAchievements(state: GameState): SeatAchievements[] {
	if (!state.ended || state.cancelled) {
		return [];
	}

	const isDraw = state.winners.length > 1;
	const results: SeatAchievements[] = [];

	for (const player of state.players) {
		const seat = player.seat;
		const isWinner = state.winners.includes(seat);
		const earned: string[] = [];

		if (!player.dropped) {
			if (isWinner) {
				earned.push("first-dawn");
			}
			if (getPlayerVictoryCardCount(state, seat) >= 5) {
				earned.push("grand-sweep");
			}
			if (player.wonders.length >= 3) {
				earned.push("wonder-architect");
			}
			if (player.tilesExplored >= 3) {
				earned.push("world-explorer");
			}
			if (countPlayerForts(state, seat) >= 3) {
				earned.push("fortress-lord");
			}
			if (player.techLevel >= 4 || player.techLoopCount > 0) {
				earned.push("tech-pioneer");
			}
			if (player.diplomacy.length >= 3) {
				earned.push("master-diplomat");
			}
			if (countPlayerDistricts(state, seat) >= 4) {
				earned.push("urban-planner");
			}
			if (player.combatVictories >= 4) {
				earned.push("conqueror");
			}
			if (countPlayerCities(state, seat) >= 5) {
				earned.push("empire-builder");
			}
		}

		results.push({
			seat,
			earned,
			outcome: isWinner ? (isDraw ? "draw" : "win") : "loss",
		});
	}

	return results;
}
