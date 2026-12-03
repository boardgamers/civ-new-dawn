import type { ResourceType } from "../types.js";

/**
 * Resource symbols printed on the twelve Natural Wonder token faces (base + TI).
 * These are reusable typed resources, not wildcard Production or ordinary stock.
 * Component-art references and publisher corroboration: docs/natural-wonder-resources.md.
 */
export const NATURAL_WONDER_RESOURCES = {
	"Cliffs of Dover": "marble",
	"Crater Lake": "mercury",
	"Galapagos Islands": "mercury",
	"Grand Mesa": "diamond",
	"Mount Everest": "oil",
	"Mount Kilimanjaro": "oil",
	Pantanal: "marble",
	"Torres del Paine": "diamond",
	"The Dead Sea": "marble",
	Gobustan: "oil",
	"Ha Long Bay": "diamond",
	"Mato Tipila": "mercury",
} as const satisfies Record<string, ResourceType>;

export type NaturalWonderName = keyof typeof NATURAL_WONDER_RESOURCES;
