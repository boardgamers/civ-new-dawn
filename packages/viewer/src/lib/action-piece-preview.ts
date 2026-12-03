import {
	getUnitsAt,
	hexKey,
	isHostileSpace,
	type DistrictType,
	type GameState,
	type HexCoord,
	type HexKey,
} from "civ-new-dawn-engine";
import type { ActionDraft } from "./action-draft.svelte.js";

/** Presentation-only intentions, never speculative GameState or combat results. */
type PieceAppearance =
	| { kind: "control"; reinforced: boolean }
	| { kind: "reinforce" }
	| { kind: "city" }
	| { kind: "district"; districtType: DistrictType }
	| { kind: "army" | "caravan" };

export type ActionPiecePreview = {
	id: string;
	key: HexKey;
	coord: HexCoord;
	owner: number;
	label: string;
} & PieceAppearance;

type PreviewDraft = Pick<
	ActionDraft,
	| "selectedFocus"
	| "cultureTargets"
	| "cultureMoveFrom"
	| "cultureMoveTo"
	| "cultureReplaceTarget"
	| "cityTarget"
	| "growthDistricts"
	| "growthReinforce"
	| "caravanActions"
	| "armyActions"
>;

/**
 * Only queued selections become ghosts (not legal targets or pointer hover).
 * Keep all submitted fields, including Culture/Growth selections from another
 * mode of the same card. The caller suppresses previews during submit/replay.
 */
export function computeActionPiecePreviews(state: GameState, seat: number, draft: PreviewDraft): ActionPiecePreview[] {
	if (!state.players[seat] || state.ended || state.pending || !draft.selectedFocus) {
		return [];
	}
	const previews: ActionPiecePreview[] = [];
	function add(coord: HexCoord, piece: PieceAppearance & { label: string }): void {
		const key = hexKey(coord);
		if (!state.map[key]) {
			return;
		}
		previews.push({ ...piece, id: `${piece.kind}:${key}:${previews.length}`, key, coord: { ...coord }, owner: seat });
	}

	switch (draft.selectedFocus) {
		case "culture":
			for (const target of draft.cultureTargets) {
				add(target, { kind: "control", reinforced: false, label: "Control Token · planned placement" });
			}
			if (draft.cultureMoveFrom && draft.cultureMoveTo) {
				add(draft.cultureMoveTo, {
					kind: "control",
					reinforced: state.map[hexKey(draft.cultureMoveFrom)]?.control?.reinforced ?? false,
					label: "Control Token · planned relocation",
				});
			}
			// Mass Media only removes reinforcement from a shielded rival token; it does not capture it.
			if (draft.cultureReplaceTarget && !state.map[hexKey(draft.cultureReplaceTarget)]?.control?.reinforced) {
				add(draft.cultureReplaceTarget, {
					kind: "control",
					reinforced: false,
					label: "Control Token · planned replacement",
				});
			}
			break;
		case "industry":
			if (draft.cityTarget) {
				add(draft.cityTarget, { kind: "city", label: "City · planned foundation" });
			}
			break;
		case "growth":
			for (const district of draft.growthDistricts) {
				add(district.target, {
					kind: "district",
					districtType: district.type,
					label: "District · planned construction",
				});
			}
			for (const target of draft.growthReinforce) {
				add(target, { kind: "reinforce", label: "Control Token · planned reinforcement" });
			}
			break;
		case "economy":
		case "military": {
			const army = draft.selectedFocus === "military";
			for (const action of army ? draft.armyActions : draft.caravanActions) {
				const end = action.path.at(-1) ?? action.deployAt;
				const space = end ? state.map[hexKey(end)] : undefined;
				if (!end || !space) {
					continue;
				}
				// An attack is an order, not a guaranteed move, capture or victory.
				if (
					army &&
					(isHostileSpace(state, space, seat) || getUnitsAt(state, end).some((unit) => unit.owner !== seat))
				) {
					continue;
				}
				const trade =
					!army &&
					((space.city && space.city.owner !== seat) || (space.cityState && space.cityState.conqueredBy !== seat));
				add(end, {
					kind: army ? "army" : "caravan",
					label: trade
						? "Caravan · planned trade visit (returns after trade)"
						: `${army ? "Army" : "Caravan"} · planned ${action.path.length ? "destination" : "deployment"}`,
				});
			}
			break;
		}
	}
	return previews;
}
