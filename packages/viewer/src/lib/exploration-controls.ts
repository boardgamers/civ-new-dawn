import type { TileSide, ValidTilePlacement } from "civ-new-dawn-engine";

export interface ExplorationSelection {
	index: number;
	side: TileSide;
}

/** Resolve the same selection for the map preview and the placement controls. */
export function getSelectedExplorationPlacement(
	placements: readonly ValidTilePlacement[],
	index: number,
	side: TileSide
): ValidTilePlacement | null {
	const matchingSide = placements.filter((p) => p.side === side);
	const list = matchingSide.length ? matchingSide : placements;
	return list.length ? (list[((index % list.length) + list.length) % list.length] ?? null) : null;
}

/** Controls navigate only engine-approved fits. Rotation never silently translates the tile. */
export function getExplorationControls(placements: readonly ValidTilePlacement[], index: number, side: TileSide) {
	const chosen = getSelectedExplorationPlacement(placements, index, side);
	const selection = (placement: ValidTilePlacement | undefined): ExplorationSelection | null =>
		placement
			? { index: placements.filter((p) => p.side === placement.side).indexOf(placement), side: placement.side }
			: null;
	if (!chosen) {
		return { chosen, rotateLeft: null, rotateRight: null, flip: null, move: null };
	}

	const sameSpot = (p: ValidTilePlacement) => p.anchor.q === chosen.anchor.q && p.anchor.r === chosen.anchor.r;
	const onSide = placements.filter((p) => p.side === chosen.side);
	const rotations = onSide.filter((p) => sameSpot(p) && p.rotation !== chosen.rotation);
	const rotate = (direction: -1 | 1) =>
		selection(
			[...rotations].sort(
				(a, b) =>
					((direction * (a.rotation - chosen.rotation) + 6) % 6) -
					((direction * (b.rotation - chosen.rotation) + 6) % 6)
			)[0]
		);
	const flip = placements.find((p) => p.side !== chosen.side && sameSpot(p) && p.rotation === chosen.rotation);

	// Spatial ordering is independent of orientation/contact score, so repeated Move
	// clicks visit every spot once rather than bouncing between differently ranked fits.
	const spots = [...new Map(onSide.map((p) => [`${p.anchor.q},${p.anchor.r}`, p.anchor])).values()].sort(
		(a, b) => a.q - b.q || a.r - b.r
	);
	const spotIndex = spots.findIndex((a) => a.q === chosen.anchor.q && a.r === chosen.anchor.r);
	const nextSpot = spots.length > 1 ? spots[(spotIndex + 1) % spots.length] : undefined;
	const angularDistance = (p: ValidTilePlacement) => {
		const delta = Math.abs(p.rotation - chosen.rotation);
		return Math.min(delta, 6 - delta);
	};
	const move = nextSpot
		? onSide
				.filter((p) => p.anchor.q === nextSpot.q && p.anchor.r === nextSpot.r)
				.sort((a, b) => angularDistance(a) - angularDistance(b) || a.rotation - b.rotation)[0]
		: undefined;

	return { chosen, rotateLeft: rotate(-1), rotateRight: rotate(1), flip: selection(flip), move: selection(move) };
}
