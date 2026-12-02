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
 * Crisp 24x24 vector emblems for all 18 Civilization: A New Dawn — Terra Incognita leaders.
 * Every path string is valid for both inline SVG `<path d="..." />` and Canvas `new Path2D(d)`
 * so DOM medallions and Three.js 3D capital badges stay 100% identical.
 */
export const CIV_EMBLEMS: Record<LeaderId, CivEmblemDef> = {
	// America: Crisp heraldic 5-pointed star over sweeping wings
	teddy_roosevelt: {
		label: "America Eagle Star",
		paths: [
			{
				d: "M 12 2.8 L 13.6 7.4 L 18.5 7.5 L 14.6 10.4 L 16 15.1 L 12 12.3 L 8 15.1 L 9.4 10.4 L 5.5 7.5 L 10.4 7.4 Z",
				mode: "fill",
			},
			{
				d: "M 3.4 16.3 Q 7.8 17.6 12 19.4 Q 16.2 17.6 20.6 16.3 L 19.4 18.7 Q 15.6 19.9 12 21.4 Q 8.4 19.9 4.6 18.7 Z",
				mode: "fill",
				opacity: 0.92,
			},
		],
	},

	// Aztec: Radiant Aztec Sun Stone
	montezuma: {
		label: "Aztec Sun Stone",
		paths: [
			{
				d: "M 12 2.4 L 13.7 6.2 L 10.3 6.2 Z M 12 21.6 L 13.7 17.8 L 10.3 17.8 Z M 2.4 12 L 6.2 10.3 L 6.2 13.7 Z M 21.6 12 L 17.8 10.3 L 17.8 13.7 Z",
				mode: "fill",
			},
			{
				d: "M 5.2 5.2 L 8.8 7.1 L 7.1 8.8 Z M 18.8 5.2 L 16.9 8.8 L 15.2 7.1 Z M 5.2 18.8 L 7.1 15.2 L 8.8 16.9 Z M 18.8 18.8 L 15.2 16.9 L 16.9 15.2 Z",
				mode: "fill",
				opacity: 0.85,
			},
			{
				d: "M 12 7.2 A 4.8 4.8 0 1 0 12 16.8 A 4.8 4.8 0 1 0 12 7.2 Z M 12 9.4 A 2.6 2.6 0 1 1 12 14.6 A 2.6 2.6 0 1 1 12 9.4 Z",
				mode: "fill",
			},
		],
	},

	// Egypt: Royal Ankh with solar disc
	cleopatra: {
		label: "Egyptian Ankh",
		paths: [
			{
				d: "M 12 3.2 C 9.2 3.2 7.6 5.6 7.6 7.8 C 7.6 10.1 9.5 11.9 10.8 12.8 L 6.2 12.8 L 6.2 15.1 L 10.8 15.1 L 10.8 20.8 L 13.2 20.8 L 13.2 15.1 L 17.8 15.1 L 17.8 12.8 L 13.2 12.8 C 14.5 11.9 16.4 10.1 16.4 7.8 C 16.4 5.6 14.8 3.2 12 3.2 Z M 12 5.5 C 13.4 5.5 14.1 6.7 14.1 7.9 C 14.1 9.2 13.1 10.5 12 11.2 C 10.9 10.5 9.9 9.2 9.9 7.9 C 9.9 6.7 10.6 5.5 12 5.5 Z",
				mode: "fill",
			},
		],
	},

	// France: Royal Fleur-de-lis
	catherine_de_medici: {
		label: "French Fleur-de-lis",
		paths: [
			{
				d: "M 12 2.6 C 13.9 5.5 14.5 8.6 13.3 13.6 L 10.7 13.6 C 9.5 8.6 10.1 5.5 12 2.6 Z",
				mode: "fill",
			},
			{
				d: "M 10.5 13.6 C 7.6 13.2 5.3 11.3 5.2 9.1 C 5.1 7.4 6.5 6.4 7.9 7.1 C 9 7.6 9.3 9.2 8.2 9.8 C 7.8 9 7.2 9.2 7.3 9.9 C 7.4 10.9 8.7 11.6 10.6 11.8 Z",
				mode: "fill",
			},
			{
				d: "M 13.5 13.6 C 16.4 13.2 18.7 11.3 18.8 9.1 C 18.9 7.4 17.5 6.4 16.1 7.1 C 15 7.6 14.7 9.2 15.8 9.8 C 16.2 9 16.8 9.2 16.7 9.9 C 16.6 10.9 15.3 11.6 13.4 11.8 Z",
				mode: "fill",
			},
			{
				d: "M 7.6 14.4 L 16.4 14.4 L 16.4 16.3 L 13.4 16.3 C 13.8 18.1 14.7 19.3 15.7 20.1 L 13.7 20.6 C 13.1 19.9 12.6 19.3 12 21.4 C 11.4 19.3 10.9 19.9 10.3 20.6 L 8.3 20.1 C 9.3 19.3 10.2 18.1 10.6 16.3 L 7.6 16.3 Z",
				mode: "fill",
			},
		],
	},

	// Japan: Torii Gate & Rising Sun
	hojo_tokimune: {
		label: "Japanese Torii & Sun",
		paths: [
			{
				d: "M 12 4.3 A 4.2 4.2 0 1 0 12 12.7 A 4.2 4.2 0 1 0 12 4.3 Z",
				mode: "fill",
				opacity: 0.42,
			},
			{
				d: "M 3.6 7.4 Q 12 9.6 20.4 7.4 L 19.9 9.5 Q 12 11.2 4.1 9.5 Z",
				mode: "fill",
			},
			{
				d: "M 5.6 11.7 L 18.4 11.7 L 18.4 13.4 L 5.6 13.4 Z M 7.4 9.6 L 9.4 9.6 L 9.4 20.4 L 7.4 20.4 Z M 14.6 9.6 L 16.6 9.6 L 16.6 20.4 L 14.6 20.4 Z M 11.2 9.6 L 12.8 9.6 L 12.8 12.4 L 11.2 12.4 Z",
				mode: "fill",
			},
		],
	},

	// Rome: Imperial Laurel Wreath & Gladius
	trajan: {
		label: "Roman Laurel Wreath",
		paths: [
			{
				d: "M 12 4.4 L 13.1 7.2 L 12.8 15.8 L 14.6 15.8 L 14.6 17.3 L 12.8 17.3 L 12.8 20.1 L 11.2 20.1 L 11.2 17.3 L 9.4 17.3 L 9.4 15.8 L 11.2 15.8 L 10.9 7.2 Z",
				mode: "fill",
			},
			{
				d: "M 9.6 19.4 C 5.8 17.7 4.2 14.1 4.6 9.8 C 4.9 7.4 6.2 5.4 8.2 4.2",
				mode: "stroke",
				strokeWidth: 2.1,
			},
			{
				d: "M 14.4 19.4 C 18.2 17.7 19.8 14.1 19.4 9.8 C 19.1 7.4 17.8 5.4 15.8 4.2",
				mode: "stroke",
				strokeWidth: 2.1,
			},
		],
	},

	// Scythia: Steppe Recurve Bow & Arrow
	tomyris: {
		label: "Scythian Recurve Bow",
		paths: [
			{
				d: "M 8.2 3.8 C 14.4 5.2 14.2 9.6 17.2 12 C 14.2 14.4 14.4 18.8 8.2 20.2",
				mode: "stroke",
				strokeWidth: 2.1,
			},
			{
				d: "M 8.4 4.2 L 8.4 19.8",
				mode: "stroke",
				strokeWidth: 1.1,
				opacity: 0.78,
			},
			{
				d: "M 4.4 12 L 19.8 12",
				mode: "stroke",
				strokeWidth: 1.7,
			},
			{
				d: "M 21.2 12 L 17.1 9.7 L 18 12 L 17.1 14.3 Z",
				mode: "fill",
			},
		],
	},

	// Sumeria: Stepped Ziggurat & Star of Ishtar
	gilgamesh: {
		label: "Sumerian Ziggurat & Star",
		paths: [
			{
				d: "M 12 3.1 L 12.9 5.5 L 15.4 4.5 L 14.2 6.8 L 16.5 7.9 L 13.9 8.5 L 14.6 10.9 L 12 9.4 L 9.4 10.9 L 10.1 8.5 L 7.5 7.9 L 9.8 6.8 L 8.6 4.5 L 11.1 5.5 Z",
				mode: "fill",
			},
			{
				d: "M 8.2 12.3 L 15.8 12.3 L 15.8 14.6 L 8.2 14.6 Z M 6 14.9 L 18 14.9 L 18 17.3 L 6 17.3 Z M 3.8 17.6 L 20.2 17.6 L 20.2 20.2 L 3.8 20.2 Z",
				mode: "fill",
			},
		],
	},

	// China: Imperial Pagoda Crest
	qin_shi_huang: {
		label: "Chinese Imperial Pagoda",
		paths: [
			{
				d: "M 12 3.2 L 13.4 6.2 L 17.6 7.5 L 16.5 9.1 L 7.5 9.1 L 6.4 7.5 L 10.6 6.2 Z",
				mode: "fill",
			},
			{
				d: "M 8.5 9.7 L 15.5 9.7 L 15.5 11.9 L 8.5 11.9 Z M 4.4 13.4 Q 12 10.7 19.6 13.4 L 18.6 15.1 L 5.4 15.1 Z M 6.4 15.7 L 17.6 15.7 L 17.6 18.6 L 6.4 18.6 Z M 4.4 19 L 19.6 19 L 19.6 20.7 L 4.4 20.7 Z",
				mode: "fill",
			},
		],
	},

	// England: Royal Crown
	victoria: {
		label: "English Imperial Crown",
		paths: [
			{
				d: "M 11.2 4.2 L 12.8 4.2 L 12.8 6.2 L 14.4 6.2 L 14.4 7.7 L 12.8 7.7 L 12.8 9.2 L 11.2 9.2 L 11.2 7.7 L 9.6 7.7 L 9.6 6.2 L 11.2 6.2 Z",
				mode: "fill",
			},
			{
				d: "M 4.2 16.5 L 3.4 9.6 L 8.1 12.6 L 12 8.4 L 15.9 12.6 L 20.6 9.6 L 19.8 16.5 Z",
				mode: "fill",
			},
			{
				d: "M 4.6 17.4 L 19.4 17.4 L 19.4 19.9 L 4.6 19.9 Z",
				mode: "fill",
				opacity: 0.92,
			},
		],
	},

	// Georgia: Five-Cross Georgian Emblem
	tamar: {
		label: "Georgian Five-Cross",
		paths: [
			{
				d: "M 10.2 3.2 L 13.8 3.2 L 13.4 10.2 L 20.8 10.2 L 20.8 13.8 L 13.4 13.4 L 13.8 20.8 L 10.2 20.8 L 10.6 13.4 L 3.2 13.8 L 3.2 10.2 L 10.6 10.2 Z",
				mode: "fill",
			},
			{
				d: "M 5.6 4.8 L 7 4.8 L 7 6.2 L 8.4 6.2 L 8.4 7.6 L 7 7.6 L 7 9 L 5.6 9 L 5.6 7.6 L 4.2 7.6 L 4.2 6.2 L 5.6 6.2 Z M 17 4.8 L 18.4 4.8 L 18.4 6.2 L 19.8 6.2 L 19.8 7.6 L 18.4 7.6 L 18.4 9 L 17 9 L 17 7.6 L 15.6 7.6 L 15.6 6.2 L 17 6.2 Z M 5.6 15 L 7 15 L 7 16.4 L 8.4 16.4 L 8.4 17.8 L 7 17.8 L 7 19.2 L 5.6 19.2 L 5.6 17.8 L 4.2 17.8 L 4.2 16.4 L 5.6 16.4 Z M 17 15 L 18.4 15 L 18.4 16.4 L 19.8 16.4 L 19.8 17.8 L 18.4 17.8 L 18.4 19.2 L 17 19.2 L 17 17.8 L 15.6 17.8 L 15.6 16.4 L 17 16.4 Z",
				mode: "fill",
				opacity: 0.9,
			},
		],
	},

	// Inca: Andean Chakana Stepped Cross
	pachacuti: {
		label: "Incan Chakana",
		paths: [
			{
				d: "M 9.6 3.2 L 14.4 3.2 L 14.4 6.2 L 17.8 6.2 L 17.8 9.6 L 20.8 9.6 L 20.8 14.4 L 17.8 14.4 L 17.8 17.8 L 14.4 17.8 L 14.4 20.8 L 9.6 20.8 L 9.6 17.8 L 6.2 17.8 L 6.2 14.4 L 3.2 14.4 L 3.2 9.6 L 6.2 9.6 L 6.2 6.2 L 9.6 6.2 Z M 12 9.2 A 2.8 2.8 0 1 0 12 14.8 A 2.8 2.8 0 1 0 12 9.2 Z",
				mode: "fill",
			},
		],
	},

	// Indonesia: Majapahit Surya 8-Ray Radiant Star
	gitarja: {
		label: "Indonesian Surya Majapahit",
		paths: [
			{
				d: "M 12 2.3 L 13.7 7.6 L 18.9 5.1 L 16.4 10.3 L 21.7 12 L 16.4 13.7 L 18.9 18.9 L 13.7 16.4 L 12 21.7 L 10.3 16.4 L 5.1 18.9 L 7.6 13.7 L 2.3 12 L 7.6 10.3 L 5.1 5.1 L 10.3 7.6 Z M 12 9.1 A 2.9 2.9 0 1 0 12 14.9 A 2.9 2.9 0 1 0 12 9.1 Z",
				mode: "fill",
			},
		],
	},

	// Netherlands: Dutch Windmill Sails & Tower
	wilhelmina: {
		label: "Dutch Windmill",
		paths: [
			{
				d: "M 9.2 12.8 L 14.8 12.8 L 16.6 20.6 L 7.4 20.6 Z",
				mode: "fill",
				opacity: 0.72,
			},
			{
				d: "M 4.4 4.4 L 19.6 19.6 M 19.6 4.4 L 4.4 19.6",
				mode: "stroke",
				strokeWidth: 2.3,
			},
			{
				d: "M 12 9.7 A 2.3 2.3 0 1 0 12 14.3 A 2.3 2.3 0 1 0 12 9.7 Z",
				mode: "fill",
			},
		],
	},

	// Nubia: Twin Steep Meroe Pyramids & Sun
	amanitore: {
		label: "Nubian Meroe Pyramids",
		paths: [
			{
				d: "M 12 3.8 A 2.2 2.2 0 1 0 12 8.2 A 2.2 2.2 0 1 0 12 3.8 Z",
				mode: "fill",
				opacity: 0.85,
			},
			{
				d: "M 3.2 19.8 L 8.2 7.2 L 13.2 19.8 Z",
				mode: "fill",
			},
			{
				d: "M 10.8 19.8 L 15.8 5.2 L 20.8 19.8 Z",
				mode: "fill",
				opacity: 0.88,
			},
		],
	},

	// Ottomans: Crescent Moon & Star (Hilal)
	suleiman: {
		label: "Ottoman Crescent & Star",
		paths: [
			{
				d: "M 14.8 4.4 A 7.6 7.6 0 1 0 14.8 19.6 A 5.9 5.9 0 1 1 14.8 4.4 Z",
				mode: "fill",
			},
			{
				d: "M 17.5 8.1 L 18.4 10.6 L 21 10.7 L 19 12.3 L 19.7 14.8 L 17.5 13.3 L 15.3 14.8 L 16 12.3 L 14 10.7 L 16.6 10.6 Z",
				mode: "fill",
			},
		],
	},

	// Poland: Crowned Polish Heraldic Eagle
	jadwiga: {
		label: "Polish White Eagle",
		paths: [
			{
				d: "M 10.2 3.6 L 12 5 L 13.8 3.6 L 13.4 6.2 L 10.6 6.2 Z",
				mode: "fill",
			},
			{
				d: "M 12 6.8 C 13.4 6.8 14.1 7.8 14.1 9.2 L 19.8 6.8 L 21 10.1 L 16.2 12.3 L 19.6 14.1 L 14.4 15.1 L 14.2 18.4 L 16.2 20.4 L 12 19.2 L 7.8 20.4 L 9.8 18.4 L 9.6 15.1 L 4.4 14.1 L 7.8 12.3 L 3 10.1 L 4.2 6.8 L 9.9 9.2 C 9.9 7.8 10.6 6.8 12 6.8 Z",
				mode: "fill",
			},
		],
	},

	// Zulu: Isihlangu Cowhide Shield & Crossed Iklwa Spears
	shaka: {
		label: "Zulu Shield & Spears",
		paths: [
			{
				d: "M 4.4 4.2 L 19.6 19.8 M 19.6 4.2 L 4.4 19.8",
				mode: "stroke",
				strokeWidth: 1.7,
				opacity: 0.85,
			},
			{
				d: "M 12 3.6 C 15.4 5.4 16.8 8.7 16.8 12 C 16.8 15.3 15.4 18.6 12 20.4 C 8.6 18.6 7.2 15.3 7.2 12 C 7.2 8.7 8.6 5.4 12 3.6 Z M 11.2 8.2 L 12.8 8.2 L 12.8 10.6 L 11.2 10.6 Z M 11.2 13.4 L 12.8 13.4 L 12.8 15.8 L 11.2 15.8 Z",
				mode: "fill",
			},
		],
	},
};
