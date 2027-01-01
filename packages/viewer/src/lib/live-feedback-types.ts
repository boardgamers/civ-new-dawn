import type { HexCoord, UnitInstance } from "civ-new-dawn-engine";
import type { GameIconKind } from "./game-icons.js";

/** A public, committed movement; paths include the starting and ending hexes. */
export interface LiveMovement {
	id: string;
	kind: UnitInstance["kind"] | "barbarian";
	owner: number | null;
	path: HexCoord[];
	spawn: boolean;
}

export interface LiveCallout {
	id: string;
	label: string;
	icon: GameIconKind;
	seat: number | null;
	tone: "gain" | "loss" | "event";
	/** Optional public board location for a matching floating map label. */
	coord?: HexCoord;
}

/** One displayed forward update, including an automatic live recap frame. */
export interface LiveFeedbackBatch {
	id: number;
	/** Viewer wall-clock time; keeps effects from restarting after a map-view switch. */
	createdAt: number;
	afterLogLength: number;
	movements: LiveMovement[];
	callouts: LiveCallout[];
}
