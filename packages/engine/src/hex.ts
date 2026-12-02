import type { HexCoord, HexKey, MapSpace, MapTileDef, TileSide } from "./types.js";

/** Pointy-top axial directions in clockwise order (indices 0..5 match 1d6 Barbarian movement). */
export const HEX_DIRECTIONS: readonly HexCoord[] = [
	{ q: 1, r: 0 }, // 1: East
	{ q: 1, r: -1 }, // 2: Northeast
	{ q: 0, r: -1 }, // 3: Northwest
	{ q: -1, r: 0 }, // 4: West
	{ q: -1, r: 1 }, // 5: Southwest
	{ q: 0, r: 1 }, // 6: Southeast
];

export function hexKey(coord: HexCoord): HexKey {
	return `${coord.q},${coord.r}`;
}

export function parseHexKey(key: HexKey): HexCoord {
	const parts = key.split(",");
	return { q: Number(parts[0]), r: Number(parts[1]) };
}

export function hexEquals(a: HexCoord, b: HexCoord): boolean {
	return a.q === b.q && a.r === b.r;
}

export function hexAdd(a: HexCoord, b: HexCoord): HexCoord {
	return { q: a.q + b.q, r: a.r + b.r };
}

export function hexNeighbors(coord: HexCoord): HexCoord[] {
	return HEX_DIRECTIONS.map((d) => ({ q: coord.q + d.q, r: coord.r + d.r }));
}

export function hexDistance(a: HexCoord, b: HexCoord): number {
	const dq = a.q - b.q;
	const dr = a.r - b.r;
	const ds = -a.q - a.r - (-b.q - b.r);
	return (Math.abs(dq) + Math.abs(dr) + Math.abs(ds)) / 2;
}

/** Rotate an axial offset clockwise by `steps` (0..5) around (0, 0). */
export function rotateHex(coord: HexCoord, steps: number): HexCoord {
	const norm = ((steps % 6) + 6) % 6;
	let x = coord.q;
	let z = coord.r;
	let y = -x - z;
	for (let i = 0; i < norm; i += 1) {
		const nx = -z;
		const ny = -x;
		const nz = -y;
		x = nx;
		y = ny;
		z = nz;
	}
	return { q: x, r: z };
}

export function transformTileCoords(
	tile: MapTileDef,
	side: TileSide,
	anchor: HexCoord,
	rotation: number
): { coord: HexCoord; key: HexKey; index: number }[] {
	const template = tile.sides[side];
	return template.map((sp, index) => {
		const rotated = rotateHex(sp.offset, rotation);
		const coord = hexAdd(anchor, rotated);
		return { coord, key: hexKey(coord), index };
	});
}

/** True when a space has fewer than 6 existing neighbors on the map (outer map boundary). */
export function isMapEdge(map: Record<HexKey, MapSpace>, coord: HexCoord): boolean {
	for (const n of hexNeighbors(coord)) {
		if (!map[hexKey(n)]) {
			return true;
		}
	}
	return false;
}

export interface TilePlacementCheck {
	valid: boolean;
	contactCount: number;
	coords: HexCoord[];
	reason?: string;
}

/**
 * Validates placing a map tile at `(anchor, rotation, side)`.
 * Requires:
 * - Zero overlaps with existing map spaces
 * - At least `minContacts` existing map spaces touched (4 in Terra Incognita exploration)
 * - If `mustTouchCoord` is provided, at least one tile space must be adjacent to it
 */
export function validateTilePlacement(
	map: Record<HexKey, MapSpace>,
	tile: MapTileDef,
	side: TileSide,
	anchor: HexCoord,
	rotation: number,
	options?: { minContacts?: number; mustTouchCoord?: HexCoord }
): TilePlacementCheck {
	const minContacts = options?.minContacts ?? 4;
	const transformed = transformTileCoords(tile, side, anchor, rotation);
	const coords = transformed.map((t) => t.coord);
	const newKeys = new Set(transformed.map((t) => t.key));

	for (const t of transformed) {
		if (map[t.key]) {
			return { valid: false, contactCount: 0, coords, reason: `Overlaps existing space at ${t.key}` };
		}
	}

	const touchedExisting = new Set<HexKey>();
	let touchesRequired = options?.mustTouchCoord === undefined;
	const requiredKey = options?.mustTouchCoord ? hexKey(options.mustTouchCoord) : null;

	for (const t of transformed) {
		for (const n of hexNeighbors(t.coord)) {
			const nk = hexKey(n);
			if (newKeys.has(nk)) {
				continue;
			}
			if (map[nk]) {
				touchedExisting.add(nk);
				if (requiredKey && nk === requiredKey) {
					touchesRequired = true;
				}
			}
		}
	}

	if (!touchesRequired) {
		return {
			valid: false,
			contactCount: touchedExisting.size,
			coords,
			reason: "Tile must touch the exploring unit's edge space",
		};
	}

	if (touchedExisting.size < minContacts) {
		return {
			valid: false,
			contactCount: touchedExisting.size,
			coords,
			reason: `Tile touches ${touchedExisting.size} existing spaces (minimum ${minContacts})`,
		};
	}

	return { valid: true, contactCount: touchedExisting.size, coords };
}

export interface ValidTilePlacement {
	anchor: HexCoord;
	rotation: number;
	side: TileSide;
	contactCount: number;
}

/**
 * Finds all legal tile placements touching `mustTouchCoord` with at least 4 existing-space contacts.
 * Falls back to maximum available contact count (>= 2) only if no >= 4 placement exists anywhere near that edge.
 */
export function findValidTilePlacements(
	map: Record<HexKey, MapSpace>,
	tile: MapTileDef,
	mustTouchCoord: HexCoord
): ValidTilePlacement[] {
	const emptyAdj = hexNeighbors(mustTouchCoord).filter((n) => !map[hexKey(n)]);
	if (emptyAdj.length === 0) {
		return [];
	}

	const seen = new Set<string>();
	const allCandidates: ValidTilePlacement[] = [];

	for (const side of ["A", "B"] as const) {
		const template = tile.sides[side];
		for (let rotation = 0; rotation < 6; rotation += 1) {
			const rotatedOffsets = template.map((sp) => rotateHex(sp.offset, rotation));
			for (const targetEmpty of emptyAdj) {
				for (const off of rotatedOffsets) {
					const anchor: HexCoord = { q: targetEmpty.q - off.q, r: targetEmpty.r - off.r };
					const dedupKey = `${side}:${rotation}:${anchor.q},${anchor.r}`;
					if (seen.has(dedupKey)) {
						continue;
					}
					seen.add(dedupKey);
					const check = validateTilePlacement(map, tile, side, anchor, rotation, {
						minContacts: 1,
						mustTouchCoord,
					});
					if (check.valid) {
						allCandidates.push({
							anchor,
							rotation,
							side,
							contactCount: check.contactCount,
						});
					}
				}
			}
		}
	}

	const preferred = allCandidates.filter((c) => c.contactCount >= 4);
	if (preferred.length > 0) {
		preferred.sort(
			(a, b) =>
				b.contactCount - a.contactCount ||
				a.anchor.q - b.anchor.q ||
				a.anchor.r - b.anchor.r ||
				a.rotation - b.rotation ||
				a.side.localeCompare(b.side)
		);
		return preferred;
	}

	const fallback = allCandidates.filter((c) => c.contactCount >= 2);
	fallback.sort(
		(a, b) =>
			b.contactCount - a.contactCount ||
			a.anchor.q - b.anchor.q ||
			a.anchor.r - b.anchor.r ||
			a.rotation - b.rotation ||
			a.side.localeCompare(b.side)
	);
	return fallback;
}

/**
 * Detects enclosed holes (empty hex pockets completely surrounded by existing map spaces)
 * so Terra Incognita Water tokens can automatically fill them.
 */
export function findEnclosedHoles(map: Record<HexKey, MapSpace>, maxPocketSize = 4): HexCoord[] {
	const existingKeys = Object.keys(map);
	if (existingKeys.length === 0) {
		return [];
	}

	let minQ = Infinity;
	let maxQ = -Infinity;
	let minR = Infinity;
	let maxR = -Infinity;
	for (const key of existingKeys) {
		const sp = map[key]!;
		if (sp.coord.q < minQ) {
			minQ = sp.coord.q;
		}
		if (sp.coord.q > maxQ) {
			maxQ = sp.coord.q;
		}
		if (sp.coord.r < minR) {
			minR = sp.coord.r;
		}
		if (sp.coord.r > maxR) {
			maxR = sp.coord.r;
		}
	}

	// Expand bounding box by 2 so exterior flood-fill wraps cleanly around the entire map.
	const bMinQ = minQ - 2;
	const bMaxQ = maxQ + 2;
	const bMinR = minR - 2;
	const bMaxR = maxR + 2;

	const inBounds = (c: HexCoord) => c.q >= bMinQ && c.q <= bMaxQ && c.r >= bMinR && c.r <= bMaxR;

	const exterior = new Set<HexKey>();
	const queue: HexCoord[] = [{ q: bMinQ, r: bMinR }];
	exterior.add(hexKey(queue[0]!));

	while (queue.length > 0) {
		const cur = queue.shift()!;
		for (const n of hexNeighbors(cur)) {
			if (!inBounds(n)) {
				continue;
			}
			const nk = hexKey(n);
			if (exterior.has(nk) || map[nk]) {
				continue;
			}
			exterior.add(nk);
			queue.push(n);
		}
	}

	// Collect all empty hexes inside the bounding box that were NOT reached by exterior flood-fill.
	const visitedHoles = new Set<HexKey>();
	const result: HexCoord[] = [];

	for (let q = minQ; q <= maxQ; q += 1) {
		for (let r = minR; r <= maxR; r += 1) {
			const c = { q, r };
			const k = hexKey(c);
			if (map[k] || exterior.has(k) || visitedHoles.has(k)) {
				continue;
			}
			// BFS the enclosed component
			const comp: HexCoord[] = [c];
			visitedHoles.add(k);
			for (let idx = 0; idx < comp.length; idx += 1) {
				for (const n of hexNeighbors(comp[idx]!)) {
					const nk = hexKey(n);
					if (!map[nk] && !exterior.has(nk) && !visitedHoles.has(nk)) {
						visitedHoles.add(nk);
						comp.push(n);
					}
				}
			}
			if (comp.length <= maxPocketSize) {
				result.push(...comp);
			}
		}
	}

	return result;
}

export interface BfsPathOptions {
	maxSteps: number;
	canEnter: (space: MapSpace, step: number) => boolean;
	mustStopOn?: (space: MapSpace) => boolean;
}

/**
 * Deterministic BFS from `start` returning reachable hex keys -> shortest path (excluding `start`).
 */
export function findReachablePaths(
	map: Record<HexKey, MapSpace>,
	start: HexCoord,
	options: BfsPathOptions
): Map<HexKey, HexCoord[]> {
	const results = new Map<HexKey, HexCoord[]>();
	if (options.maxSteps <= 0) {
		return results;
	}

	const startKey = hexKey(start);
	const visited = new Set<HexKey>([startKey]);
	const queue: { coord: HexCoord; path: HexCoord[]; stopped: boolean }[] = [{ coord: start, path: [], stopped: false }];

	while (queue.length > 0) {
		const cur = queue.shift()!;
		if (cur.stopped || cur.path.length >= options.maxSteps) {
			continue;
		}
		const nextStep = cur.path.length + 1;
		for (const n of hexNeighbors(cur.coord)) {
			const nk = hexKey(n);
			if (visited.has(nk)) {
				continue;
			}
			const sp = map[nk];
			if (!sp) {
				continue;
			}
			if (!options.canEnter(sp, nextStep)) {
				continue;
			}
			visited.add(nk);
			const nextPath = [...cur.path, n];
			results.set(nk, nextPath);
			const stopped = options.mustStopOn ? options.mustStopOn(sp) : false;
			queue.push({ coord: n, path: nextPath, stopped });
		}
	}

	return results;
}
