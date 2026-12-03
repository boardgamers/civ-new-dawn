import type {
	DistrictDef,
	DistrictType,
	FocusCardDef,
	FocusTier,
	FocusType,
	GovernmentDef,
	GovernmentType,
} from "../types.js";

export const STANDARD_FOCUS_CARDS: readonly FocusCardDef[] = [
	// CULTURE I-IV
	{
		id: "culture_1",
		name: "Early Empire",
		focusType: "culture",
		tier: 1,
		description: "Place up to 2 control tokens adjacent to friendly spaces (terrain difficulty <= slot).",
	},
	{
		id: "culture_2",
		name: "Drama & Poetry",
		focusType: "culture",
		tier: 2,
		description:
			"Place up to 2 control tokens adjacent to friendly spaces (terrain <= slot), and optionally move 1 existing control token to a valid space.",
	},
	{
		id: "culture_3",
		name: "Civil Service",
		focusType: "culture",
		tier: 3,
		description: "Place up to 3 control tokens within 2 spaces of friendly spaces (terrain <= slot).",
	},
	{
		id: "culture_4",
		name: "Mass Media",
		focusType: "culture",
		tier: 4,
		description:
			"Place up to 3 control tokens within 2 spaces of friendly spaces (terrain <= slot), and optionally unreinforce or replace 1 rival control token.",
	},

	// ECONOMY I-IV
	{
		id: "economy_1",
		name: "Foreign Trade",
		focusType: "economy",
		tier: 1,
		description:
			"Deploy/move 1 Caravan up to (slot + 1) spaces (terrain <= slot). May explore at map edge or trade at Rival City / City-State.",
	},
	{
		id: "economy_2",
		name: "Currency",
		focusType: "economy",
		tier: 2,
		description:
			"Deploy/move up to 2 Caravans each up to (slot + 1) spaces (terrain <= slot). Gain +1 bonus Trade Token when trading.",
	},
	{
		id: "economy_3",
		name: "Steam Power",
		focusType: "economy",
		tier: 3,
		description:
			"Deploy/move up to 2 Caravans each up to (slot + 2) spaces (may cross Water, terrain <= slot), and optionally swap 1 Resource token.",
	},
	{
		id: "economy_4",
		name: "Capitalism",
		focusType: "economy",
		tier: 4,
		description:
			"Deploy/move up to 2 Caravans each up to (slot + 2) spaces (may cross Water), then trigger a bonus Slot-1 action or +2 Trade Tokens.",
	},

	// GROWTH I-IV (Terra Incognita)
	{
		id: "growth_1",
		name: "Irrigation",
		focusType: "growth",
		tier: 1,
		description:
			"Build 1 District adjacent to a friendly City (terrain <= slot) OR reinforce 1 control token (spend Trade Tokens for extra reinforces).",
	},
	{
		id: "growth_2",
		name: "Feudalism",
		focusType: "growth",
		tier: 2,
		description:
			"Build 1 District adjacent to a friendly City (terrain <= slot) and reinforce up to 1 control token (or reinforce 2 control tokens).",
	},
	{
		id: "growth_3",
		name: "Sanitation",
		focusType: "growth",
		tier: 3,
		description:
			"Build 1 District within 2 spaces of a friendly City (terrain <= slot), reinforce up to 2 control tokens, and gain 1 Trade Token.",
	},
	{
		id: "growth_4",
		name: "Urbanization",
		focusType: "growth",
		tier: 4,
		description:
			"Build up to 2 Districts within 2 spaces of friendly Cities (terrain <= slot) and reinforce up to 2 control tokens (terrain <= slot + 1).",
	},

	// INDUSTRY I-IV
	{
		id: "industry_1",
		name: "Pottery",
		focusType: "industry",
		tier: 1,
		description:
			"Build 1 City (terrain <= slot, dist >= 2 from Cities, City-States & Forts; path around high terrain/Barbarians) OR build 1 World Wonder (Production = slot + 2*eligible resources spent + 2*matching Natural Wonders + tokens; cost reduced by discounts).",
	},
	{
		id: "industry_2",
		name: "Animal Husbandry",
		focusType: "industry",
		tier: 2,
		description:
			"Build 1 City (may also build on a friendly Caravan or Army space) OR build 1 World Wonder with +1 bonus Production.",
	},
	{
		id: "industry_3",
		name: "Industrialization",
		focusType: "industry",
		tier: 3,
		description:
			"Build 1 City (may build on Caravan/Army) OR build 1 World Wonder with +2 bonus Production, plus gain 1 Trade Token on Industry.",
	},
	{
		id: "industry_4",
		name: "Robotics",
		focusType: "industry",
		tier: 4,
		description: "Build up to 1 City AND/OR 1 World Wonder with +3 bonus Production.",
	},

	// MILITARY I-IV (Terra Incognita)
	{
		id: "military_1",
		name: "Military Tradition",
		focusType: "military",
		tier: 1,
		description:
			"Deploy/move 1 Army up to (slot + 1) spaces (terrain <= slot). May explore at map edge or enter hostile spaces to initiate Combat.",
	},
	{
		id: "military_2",
		name: "Stirrups",
		focusType: "military",
		tier: 2,
		description: "Deploy/move up to 2 Armies each up to (slot + 1) spaces (terrain <= slot). +1 Combat Value bonus.",
	},
	{
		id: "military_3",
		name: "Flight",
		focusType: "military",
		tier: 3,
		description:
			"Deploy/move up to 2 Armies each up to (slot + 2) spaces (may cross Water and Mountains). +2 Combat Value bonus.",
	},
	{
		id: "military_4",
		name: "Combined Arms",
		focusType: "military",
		tier: 4,
		description:
			"Deploy/move up to 2 Armies each up to (slot + 2) spaces (may cross Water and Mountains). +3 Combat Value bonus.",
	},

	// SCIENCE I-IV
	{
		id: "science_1",
		name: "Astrology",
		focusType: "science",
		tier: 1,
		description: "Advance your Tech Dial by your effective Science slot value.",
	},
	{
		id: "science_2",
		name: "Mathematics",
		focusType: "science",
		tier: 2,
		description:
			"Advance your Tech Dial by your effective Science slot value, then place 1 Trade Token on any Focus Card.",
	},
	{
		id: "science_3",
		name: "Replaceable Parts",
		focusType: "science",
		tier: 3,
		description:
			"Advance your Tech Dial by (slot + 1), then gain 1 Resource token of a type you do not already own from the supply.",
	},
	{
		id: "science_4",
		name: "Nuclear Fission",
		focusType: "science",
		tier: 4,
		description:
			"Advance your Tech Dial by (slot + 1), and optionally detonate a Nuclear Strike on a non-Capital space within 3 spaces of a friendly space.",
	},
];

/** All 18 Leaders' official Terra Incognita Unique Focus Cards. */
export const UNIQUE_FOCUS_CARDS: readonly FocusCardDef[] = [
	{
		id: "unique_teddy_roosevelt",
		name: "Radio",
		focusType: "culture",
		tier: 4,
		uniqueForLeader: "teddy_roosevelt",
		description: "Mass Media + gain 1 Trade Token on Culture for each Natural Wonder you control (min 1).",
	},
	{
		id: "unique_montezuma",
		name: "Mysticism",
		focusType: "culture",
		tier: 2,
		uniqueForLeader: "montezuma",
		description: "Drama & Poetry + gain 1 Trade Token on Military when resolved.",
	},
	{
		id: "unique_cleopatra",
		name: "Wheel",
		focusType: "industry",
		tier: 2,
		uniqueForLeader: "cleopatra",
		description: "Animal Husbandry + +2 Production toward World Wonders and gain 1 Trade Token.",
	},
	{
		id: "unique_catherine_de_medici",
		name: "Humanism",
		focusType: "culture",
		tier: 3,
		uniqueForLeader: "catherine_de_medici",
		description: "Civil Service + place 1 extra control token if you own a World Wonder.",
	},
	{
		id: "unique_hojo_tokimune",
		name: "Industrialization",
		focusType: "industry",
		tier: 3,
		uniqueForLeader: "hojo_tokimune",
		description: "Industrialization + +2 bonus Production toward Wonders if you have 2+ Districts.",
	},
	{
		id: "unique_trajan",
		name: "Military Engineering",
		focusType: "military",
		tier: 2,
		uniqueForLeader: "trajan",
		description: "Stirrups + +1 Combat Value and reinforce 1 friendly control token.",
	},
	{
		id: "unique_tomyris",
		name: "Horseback Riding",
		focusType: "military",
		tier: 2,
		uniqueForLeader: "tomyris",
		description: "Stirrups + +2 Combat Value against Barbarians and +1 Trade Token on Military.",
	},
	{
		id: "unique_gilgamesh",
		name: "Craftsmanship",
		focusType: "industry",
		tier: 2,
		uniqueForLeader: "gilgamesh",
		description: "Animal Husbandry + +1 Production toward Wonders and advance Tech Dial +1.",
	},
	{
		id: "unique_qin_shi_huang",
		name: "Writing",
		focusType: "science",
		tier: 2,
		uniqueForLeader: "qin_shi_huang",
		description: "Mathematics + advance Tech Dial +1 extra step.",
	},
	{
		id: "unique_victoria",
		name: "Natural History",
		focusType: "culture",
		tier: 3,
		uniqueForLeader: "victoria",
		description: "Civil Service + gain 1 Trade Token on Economy when resolved.",
	},
	{
		id: "unique_tamar",
		name: "Siege Tactics",
		focusType: "military",
		tier: 3,
		uniqueForLeader: "tamar",
		description: "Flight + +2 Combat Value when attacking Cities or Forts.",
	},
	{
		id: "unique_pachacuti",
		name: "State Workforce",
		focusType: "growth",
		tier: 2,
		uniqueForLeader: "pachacuti",
		description: "Feudalism + reinforce 1 extra control token automatically.",
	},
	{
		id: "unique_gitarja",
		name: "Shipbuilding",
		focusType: "economy",
		tier: 2,
		uniqueForLeader: "gitarja",
		description: "Currency + Caravans may cross Water and gain 1 extra Trade Token.",
	},
	{
		id: "unique_wilhelmina",
		name: "Cartography",
		focusType: "economy",
		tier: 3,
		uniqueForLeader: "wilhelmina",
		description: "Steam Power + Caravans gain +1 movement and +1 Trade Token on Industry.",
	},
	{
		id: "unique_amanitore",
		name: "Construction",
		focusType: "growth",
		tier: 2,
		uniqueForLeader: "amanitore",
		description: "Feudalism + gain +1 permanent Wonder discount and 1 Trade Token.",
	},
	{
		id: "unique_suleiman",
		name: "Banking",
		focusType: "economy",
		tier: 3,
		uniqueForLeader: "suleiman",
		description: "Steam Power + gain 2 bonus Trade Tokens across your Focus Cards.",
	},
	{
		id: "unique_jadwiga",
		name: "Astronomy",
		focusType: "science",
		tier: 3,
		uniqueForLeader: "jadwiga",
		description: "Replaceable Parts + advance Tech Dial +1 extra step.",
	},
	{
		id: "unique_shaka",
		name: "Scorched Earth",
		focusType: "military",
		tier: 3,
		uniqueForLeader: "shaka",
		description: "Flight + +2 Combat Value for Armies.",
	},
];

export const ALL_FOCUS_CARDS: readonly FocusCardDef[] = [...STANDARD_FOCUS_CARDS, ...UNIQUE_FOCUS_CARDS];

export const FOCUS_CARD_BY_ID: Record<string, FocusCardDef> = Object.fromEntries(
	ALL_FOCUS_CARDS.map((card) => [card.id, card])
);

export function getStandardFocusCard(focusType: FocusType, tier: FocusTier): FocusCardDef {
	const id = `${focusType}_${tier}`;
	const card = FOCUS_CARD_BY_ID[id];
	if (!card) {
		throw new Error(`Unknown standard focus card ${id}`);
	}
	return card;
}

export function getFocusCard(cardId: string): FocusCardDef {
	const card = FOCUS_CARD_BY_ID[cardId];
	if (!card) {
		throw new Error(`Unknown focus card ${cardId}`);
	}
	return card;
}

export const GOVERNMENTS: Record<GovernmentType, GovernmentDef> = {
	republic: {
		id: "republic",
		name: "Republic",
		focusType: "culture",
		bonus: 2,
		description: "+2 effective slot when resolving Culture (max 5).",
	},
	oligarchy: {
		id: "oligarchy",
		name: "Oligarchy",
		focusType: "economy",
		bonus: 2,
		description: "+2 effective slot when resolving Economy (max 5).",
	},
	monarchy: {
		id: "monarchy",
		name: "Monarchy",
		focusType: "growth",
		bonus: 2,
		description: "+2 effective slot when resolving Growth (max 5).",
	},
	communism: {
		id: "communism",
		name: "Communism",
		focusType: "industry",
		bonus: 1,
		description: "+1 effective slot when resolving Industry (max 5).",
	},
	autocracy: {
		id: "autocracy",
		name: "Autocracy",
		focusType: "military",
		bonus: 2,
		description: "+2 effective slot when resolving Military (max 5).",
	},
	democracy: {
		id: "democracy",
		name: "Democracy",
		focusType: "science",
		bonus: 1,
		description: "+1 effective slot when resolving Science (max 5).",
	},
};

export function governmentForFocus(focusType: FocusType): GovernmentDef {
	for (const gov of Object.values(GOVERNMENTS)) {
		if (gov.focusType === focusType) {
			return gov;
		}
	}
	throw new Error(`No government mapped to focus type ${focusType}`);
}

export const DISTRICTS: Record<DistrictType, DistrictDef> = {
	campus: {
		id: "campus",
		name: "Campus",
		focusType: "science",
		description: "On Event Dial activation, advance Tech Dial +1 (+2 if adjacent to Mountain or Natural Wonder).",
	},
	commercialHub: {
		id: "commercialHub",
		name: "Commercial Hub",
		focusType: "economy",
		description:
			"On Event Dial activation, place 1 Trade Token on any Focus Card (+1 extra if adjacent to Water or City-State).",
	},
	industrialZone: {
		id: "industrialZone",
		name: "Industrial Zone",
		focusType: "industry",
		description: "On Event Dial activation, place 1 Trade Token on Industry (or gain +1 Wonder discount).",
	},
	encampment: {
		id: "encampment",
		name: "Encampment",
		focusType: "military",
		description:
			"Grants +1 Defense to adjacent friendly Cities; on Event Dial activation, move 1 Army 1 space or place 1 Trade Token on Military.",
	},
	theaterSquare: {
		id: "theaterSquare",
		name: "Theater Square",
		focusType: "culture",
		description:
			"On Event Dial activation, place 1 control token adjacent to this District (terrain <= 3) or reinforce 1 adjacent control token.",
	},
};
