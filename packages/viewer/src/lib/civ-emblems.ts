import type { LeaderId } from "civ-new-dawn-engine";

export interface EmblemStrokePath {
	d: string;
	mode: "fill" | "stroke";
	strokeWidth?: number;
	opacity?: number;
}

export interface CivEmblemDef {
	label: string;
	paths: readonly EmblemStrokePath[];
}

/**
 * A small-scale heraldic vocabulary, drawn on a shared 24 × 24 grid.
 * Broad silhouettes and open counters take precedence over fine ornament:
 * these marks also need to read on 16px map banners, not just in the roster.
 * Paths work in SVG and Canvas Path2D; use the evenodd fill rule for counters.
 */
export const CIV_EMBLEMS: Record<LeaderId, CivEmblemDef> = {
	// America — a star borne on broad, horizontally spread eagle wings.
	teddy_roosevelt: {
		label: "American Winged Star",
		paths: [
			{
				d: "M 12 3 L 14 8.5 L 20 8.5 L 15.2 12.2 L 17 18 L 12 14.5 L 7 18 L 8.8 12.2 L 4 8.5 L 10 8.5 Z",
				mode: "fill",
			},
			{
				d: "M 2 11 L 5.4 11 L 7 12.3 L 6.2 14.7 L 3 13.5 Z M 3.2 15.8 L 7.6 17.2 L 12 19.5 L 16.4 17.2 L 20.8 15.8 L 19.7 19 L 12 22 L 4.3 19 Z M 22 11 L 18.6 11 L 17 12.3 L 17.8 14.7 L 21 13.5 Z",
				mode: "fill",
			},
		],
	},

	// Aztec — an angular sun stone with stepped, rather than pointed, rays.
	montezuma: {
		label: "Aztec Sun Stone",
		paths: [
			{
				d: "M 10 2 L 14 2 L 14 5 L 16.5 5 L 16.5 7.5 L 19 7.5 L 19 10 L 22 10 L 22 14 L 19 14 L 19 16.5 L 16.5 16.5 L 16.5 19 L 14 19 L 14 22 L 10 22 L 10 19 L 7.5 19 L 7.5 16.5 L 5 16.5 L 5 14 L 2 14 L 2 10 L 5 10 L 5 7.5 L 7.5 7.5 L 7.5 5 L 10 5 Z M 12 6.5 L 6.5 12 L 12 17.5 L 17.5 12 Z M 12 9.5 L 14.5 12 L 12 14.5 L 9.5 12 Z",
				mode: "fill",
			},
		],
	},

	// Egypt — the loop and arms of the ankh share the same substantial weight.
	cleopatra: {
		label: "Egyptian Ankh",
		paths: [
			{
				d: "M 12 2 C 8.7 2 6.7 4.6 6.7 7.3 C 6.7 9.4 8 11 9.7 12 L 4.8 12 L 4.8 15 L 10.5 15 L 10.5 22 L 13.5 22 L 13.5 15 L 19.2 15 L 19.2 12 L 14.3 12 C 16 11 17.3 9.4 17.3 7.3 C 17.3 4.6 15.3 2 12 2 Z M 12 5 C 13.5 5 14.4 6 14.4 7.4 C 14.4 8.8 13.2 10.1 12 10.8 C 10.8 10.1 9.6 8.8 9.6 7.4 C 9.6 6 10.5 5 12 5 Z",
				mode: "fill",
			},
		],
	},

	// France — three unmistakable petals, with no hairline scrollwork.
	catherine_de_medici: {
		label: "French Fleur-de-lis",
		paths: [
			{
				d: "M 12 2 C 8.5 6 8.2 9.2 10.6 14 L 13.4 14 C 15.8 9.2 15.5 6 12 2 Z M 9.2 14 C 8.9 10.7 7.5 7.3 4.6 7.3 C 1.5 7.3 1.8 12.6 5.5 13.2 C 4.3 11.3 5.2 10.3 6.2 11 C 7 11.6 7.2 12.7 7.3 14 Z M 14.8 14 C 15.1 10.7 16.5 7.3 19.4 7.3 C 22.5 7.3 22.2 12.6 18.5 13.2 C 19.7 11.3 18.8 10.3 17.8 11 C 17 11.6 16.8 12.7 16.7 14 Z",
				mode: "fill",
			},
			{
				d: "M 6.5 15 L 17.5 15 L 17.5 17.5 L 13.8 17.5 L 16 20.2 L 13.8 20.2 L 12 22 L 10.2 20.2 L 8 20.2 L 10.2 17.5 L 6.5 17.5 Z",
				mode: "fill",
			},
		],
	},

	// Japan — a full-width torii; its open bays are the detail, not a faint sun.
	hojo_tokimune: {
		label: "Japanese Torii",
		paths: [
			{
				d: "M 2 3.3 Q 12 6.1 22 3.3 L 21 6.7 Q 12 8.7 3 6.7 Z M 5.5 8.4 L 8.5 8.4 L 8 11 L 10.6 11 L 10.6 8.6 L 13.4 8.6 L 13.4 11 L 16 11 L 15.5 8.4 L 18.5 8.4 L 19 11 L 21 11 L 21 13.8 L 19.3 13.8 L 20.3 21 L 16.8 21 L 16.3 13.8 L 7.7 13.8 L 7.2 21 L 3.7 21 L 4.7 13.8 L 3 13.8 L 3 11 L 5 11 Z",
				mode: "fill",
			},
		],
	},

	// Rome — actual laurel leaves, not parentheses around a generic sword.
	trajan: {
		label: "Roman Laurel Wreath",
		paths: [
			{
				d: "M 9.3 2 C 10 5.2 8.8 7.8 6.5 9 C 5.5 5.8 6.7 3.3 9.3 2 Z M 3 6.5 C 6.2 6.8 8.1 9 8.1 12 C 4.8 11.9 2.9 9.8 3 6.5 Z M 2.3 12.4 C 5.9 11.8 8.5 13.6 9.3 16.7 C 5.8 17.1 3.2 15.6 2.3 12.4 Z M 5.4 18 C 8.2 16.6 10.7 17.6 12 19.8 C 13.3 17.6 15.8 16.6 18.6 18 C 17.4 21.3 14.8 22 12 20.9 C 9.2 22 6.6 21.3 5.4 18 Z M 14.7 2 C 14 5.2 15.2 7.8 17.5 9 C 18.5 5.8 17.3 3.3 14.7 2 Z M 21 6.5 C 17.8 6.8 15.9 9 15.9 12 C 19.2 11.9 21.1 9.8 21 6.5 Z M 21.7 12.4 C 18.1 11.8 15.5 13.6 14.7 16.7 C 18.2 17.1 20.8 15.6 21.7 12.4 Z",
				mode: "fill",
			},
		],
	},

	// Scythia — a drawn steppe bow and a broad arrowhead.
	tomyris: {
		label: "Scythian Recurve Bow",
		paths: [
			{
				d: "M 7 3 C 7 6.5 14.5 5.6 15.5 12 C 14.5 18.4 7 17.5 7 21 M 7 3 L 5 12 L 7 21 M 3 12 L 19 12",
				mode: "stroke",
				strokeWidth: 2.2,
			},
			{
				d: "M 22 12 L 16.8 8.4 L 17.8 12 L 16.8 15.6 Z",
				mode: "fill",
			},
		],
	},

	// Sumeria — stepped brickwork and the star above the temple terrace.
	gilgamesh: {
		label: "Sumerian Ziggurat & Star",
		paths: [
			{
				d: "M 12 1.5 L 13.2 4 L 15.8 3.2 L 15 5.8 L 17.5 7 L 15 8.2 L 15.8 10.8 L 13.2 10 L 12 12.5 L 10.8 10 L 8.2 10.8 L 9 8.2 L 6.5 7 L 9 5.8 L 8.2 3.2 L 10.8 4 Z",
				mode: "fill",
			},
			{
				d: "M 8 13.5 L 16 13.5 L 16 16.2 L 19 16.2 L 19 18.8 L 22 18.8 L 22 22 L 13.4 22 L 13.4 16.2 L 10.6 16.2 L 10.6 22 L 2 22 L 2 18.8 L 5 18.8 L 5 16.2 L 8 16.2 Z",
				mode: "fill",
			},
		],
	},

	// China — two sweeping eaves and a central ceremonial doorway.
	qin_shi_huang: {
		label: "Chinese Imperial Pagoda",
		paths: [
			{
				d: "M 12 2 L 13.5 5 C 15.5 6.7 18 7.5 20 6.8 L 18.5 9.8 L 5.5 9.8 L 4 6.8 C 6 7.5 8.5 6.7 10.5 5 Z M 8 11 L 16 11 L 16 13 C 18.3 14 20.3 14.3 22 13.5 L 20.5 16.5 L 3.5 16.5 L 2 13.5 C 3.7 14.3 5.7 14 8 13 Z M 6 17.7 L 18 17.7 L 18 19.5 L 20.5 19.5 L 20.5 22 L 13.5 22 L 13.5 18.8 L 10.5 18.8 L 10.5 22 L 3.5 22 L 3.5 19.5 L 6 19.5 Z",
				mode: "fill",
			},
		],
	},

	victoria: {
		label: "English Royal Crown",
		paths: [
			{
				d: "M 10.7 2 L 13.3 2 L 13.3 4.1 L 15.5 4.1 L 15.5 6.5 L 13.3 6.5 L 13.3 8.6 L 12 7.2 L 10.7 8.6 L 10.7 6.5 L 8.5 6.5 L 8.5 4.1 L 10.7 4.1 Z M 2 8 L 7.5 11.8 L 12 8.2 L 16.5 11.8 L 22 8 L 19.5 17 L 4.5 17 Z M 5 18.5 L 19 18.5 L 19 21.5 L 5 21.5 Z",
				mode: "fill",
			},
		],
	},

	// Georgia — the flared Bolnisi cross, not the modern five-cross flag.
	tamar: {
		label: "Georgian Bolnisi Cross",
		paths: [
			{
				d: "M 7.5 2 L 16.5 2 L 14 9.9 L 21.9 7.5 L 21.9 16.5 L 14 14.1 L 16.5 22 L 7.5 22 L 10 14.1 L 2.1 16.5 L 2.1 7.5 L 10 9.9 Z M 12 10 L 10 12 L 12 14 L 14 12 Z",
				mode: "fill",
			},
		],
	},

	pachacuti: {
		label: "Incan Chakana",
		paths: [
			{
				d: "M 8.5 2 L 15.5 2 L 15.5 5.5 L 18.5 5.5 L 18.5 8.5 L 22 8.5 L 22 15.5 L 18.5 15.5 L 18.5 18.5 L 15.5 18.5 L 15.5 22 L 8.5 22 L 8.5 18.5 L 5.5 18.5 L 5.5 15.5 L 2 15.5 L 2 8.5 L 5.5 8.5 L 5.5 5.5 L 8.5 5.5 Z M 9 9 L 9 15 L 15 15 L 15 9 Z",
				mode: "fill",
			},
		],
	},

	gitarja: {
		label: "Indonesian Surya Majapahit",
		paths: [
			{
				d: "M 12 1.5 L 14.2 7 L 19.5 4.5 L 17 9.8 L 22.5 12 L 17 14.2 L 19.5 19.5 L 14.2 17 L 12 22.5 L 9.8 17 L 4.5 19.5 L 7 14.2 L 1.5 12 L 7 9.8 L 4.5 4.5 L 9.8 7 Z M 12 8.5 A 3.5 3.5 0 1 0 12 15.5 A 3.5 3.5 0 1 0 12 8.5 Z",
				mode: "fill",
			},
		],
	},

	// Netherlands — broad offset sails, a tapered mill and an open doorway.
	wilhelmina: {
		label: "Dutch Windmill",
		paths: [
			{
				d: "M 10 12 L 14 12 L 16.5 22 L 13.3 22 L 13.3 18.5 L 10.7 18.5 L 10.7 22 L 7.5 22 Z",
				mode: "fill",
			},
			{
				d: "M 11 8 L 5.5 2 L 2.5 5 L 9.5 10.5 L 8.5 11.5 L 2.5 17 L 5.5 20 L 11 13 L 12.5 13 L 18.5 19 L 21.5 16 L 14.5 10.5 L 15.5 9.5 L 21.5 4 L 18.5 1 L 13 8 Z",
				mode: "fill",
			},
		],
	},

	// Nubia — separated, steep Meroë pyramids with readable temple portals.
	amanitore: {
		label: "Nubian Meroe Pyramids",
		paths: [
			{
				d: "M 8 2 L 13.8 21.5 L 9.4 21.5 L 9.4 16.7 L 6.6 16.7 L 6.6 21.5 L 2.2 21.5 Z M 19 7 L 22.5 21.5 L 20.1 21.5 L 20.1 18 L 17.9 18 L 17.9 21.5 L 15.5 21.5 Z",
				mode: "fill",
			},
		],
	},

	// Ottomans — the court's tulip motif, rather than a modern national flag.
	suleiman: {
		label: "Ottoman Tulip",
		paths: [
			{
				d: "M 6.8 3 L 10 5.5 L 12 1.5 L 14 5.5 L 17.2 3 L 17.2 8 C 17.2 11.3 15.4 13 13.4 13.5 L 13.4 22 L 10.6 22 L 10.6 13.5 C 8.6 13 6.8 11.3 6.8 8 Z M 2 12 C 6.6 12 9.7 14.7 9.7 19 C 5.1 18.7 2.3 16.2 2 12 Z M 22 12 C 17.4 12 14.3 14.7 14.3 19 C 18.9 18.7 21.7 16.2 22 12 Z",
				mode: "fill",
			},
		],
	},

	// Poland — crowned, hooked-beak eagle with raised, notched flight feathers.
	jadwiga: {
		label: "Polish White Eagle",
		paths: [
			{
				d: "M 10 2 L 11.5 3 L 12.5 1.5 L 13.5 3 L 15 2 L 14.3 4.8 L 10.7 4.8 Z M 10.4 6 L 13 6 C 14.6 6 15 7.7 14.1 9 L 13.5 10 L 14.5 15.3 L 13.2 17.7 L 16 20.3 L 14 21.5 L 12 19.9 L 10 21.5 L 8 20.3 L 10.8 17.7 L 9.5 15.3 L 10.5 10 L 10.3 8.5 L 8 8 L 8.6 6.6 Z",
				mode: "fill",
			},
			{
				d: "M 10.3 10.5 L 7.8 8.6 L 4 3.8 L 2 4.8 L 4.3 9.8 L 7.2 11.6 L 2.8 10.3 L 3.7 13.2 L 7.4 14.7 L 4.3 14.4 L 5.8 17 L 10.2 16.6 Z M 13.7 10.5 L 16.2 8.6 L 20 3.8 L 22 4.8 L 19.7 9.8 L 16.8 11.6 L 21.2 10.3 L 20.3 13.2 L 16.6 14.7 L 19.7 14.4 L 18.2 17 L 13.8 16.6 Z",
				mode: "fill",
			},
		],
	},

	// Zulu — a pointed cowhide shield, lacing counters and exposed spear tips.
	shaka: {
		label: "Zulu Shield & Spears",
		paths: [
			{
				d: "M 3 2 L 7.8 4.8 L 6 6.5 Z M 21 2 L 16.2 4.8 L 18 6.5 Z M 6 5.5 L 8.2 8 M 18 5.5 L 15.8 8 M 8 16.5 L 3.5 21 M 16 16.5 L 20.5 21",
				mode: "stroke",
				strokeWidth: 1.8,
			},
			{
				d: "M 12 2 C 15.8 4.3 17.5 7.7 17.5 12 C 17.5 16.3 15.8 19.7 12 22 C 8.2 19.7 6.5 16.3 6.5 12 C 6.5 7.7 8.2 4.3 12 2 Z M 10.6 7 L 10.6 10.5 L 13.4 10.5 L 13.4 7 Z M 10.6 13.5 L 10.6 17 L 13.4 17 L 13.4 13.5 Z",
				mode: "fill",
			},
		],
	},
};
