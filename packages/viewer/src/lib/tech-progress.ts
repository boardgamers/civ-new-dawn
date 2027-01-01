import { advanceTechDial, type PlayerState } from "civ-new-dawn-engine";

/** Find the next upgrade using the engine's exact milestones and repeat-loop rules. */
export function getNextTechUpgrade(player: PlayerState): {
	step: number;
	tier: 2 | 3 | 4;
	distance: number;
	wrapped: boolean;
} {
	// advanceTechDial changes only the player's scalar Tech fields; never mutate the live player.
	const projected = { ...player };
	for (let distance = 1; distance <= 24; distance++) {
		const [tier] = advanceTechDial(projected, 1);
		if (tier !== undefined) {
			return {
				step: projected.techDial,
				tier,
				distance,
				wrapped: projected.techLoopCount !== player.techLoopCount,
			};
		}
	}
	throw new Error("Tech Dial has no reachable upgrade milestone");
}
