import { hexKey, type GameState, type HexCoord, type HexKey } from "civ-new-dawn-engine";
import type { LiveFeedbackBatch, LiveMovement } from "./live-feedback-types.js";
import { hexToPixel } from "./ui-helpers.js";

export interface MapPoint {
	x: number;
	y: number;
	z: number;
}

export interface MapPiecePlacement {
	coord: HexCoord;
	position: MapPoint;
}

/** A handle to the actual rendered piece, never a cloned/ghost model. */
export interface MapPieceTarget extends MapPiecePlacement {
	apply: (position: MapPoint, scale: number) => void;
}

export function livePieceKey(piece: Pick<LiveMovement, "id" | "kind">): string {
	return `${piece.kind === "barbarian" ? "barbarian" : "unit"}:${piece.id}`;
}

export function snapshotPiecePlacements(
	targets: ReadonlyMap<string, MapPiecePlacement>
): Map<string, MapPiecePlacement> {
	return new Map(
		[...targets].map(([key, target]) => [
			key,
			{
				coord: { ...target.coord },
				position: { ...target.position },
			},
		])
	);
}

export function movementDuration(pathLength: number): number {
	return Math.min(1100, 450 + Math.max(0, pathLength - 1) * 110);
}

function sameHex(a: HexCoord, b: HexCoord): boolean {
	return a.q === b.q && a.r === b.r;
}

function distance(a: MapPoint, b: MapPoint): number {
	return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

/** Interpolate by distance along the supplied route, including its exact endpoints. */
export function interpolateMapRoute(points: readonly MapPoint[], progress: number): MapPoint {
	const first = points[0];
	if (!first) {
		throw new Error("A map route needs at least one point");
	}
	const last = points[points.length - 1]!;
	if (progress <= 0) {
		return { ...first };
	}
	if (progress >= 1) {
		return { ...last };
	}
	let total = 0;
	for (let i = 1; i < points.length; i += 1) {
		total += distance(points[i - 1]!, points[i]!);
	}
	let remaining = total * progress;
	for (let i = 1; i < points.length; i += 1) {
		const a = points[i - 1]!;
		const b = points[i]!;
		const length = distance(a, b);
		if (length > 0 && remaining <= length) {
			const t = remaining / length;
			return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
		}
		remaining -= length;
	}
	return { ...last };
}

interface PieceMotion {
	target: MapPieceTarget;
	points: MapPoint[];
	startedAt: number;
	duration: number;
	spawn: boolean;
	popOffset: MapPoint;
}

/** No RAF/timer ownership: 3D uses its existing render loop, 2D ticks only while active. */
export class LivePieceAnimator {
	private motions = new Map<string, PieceMotion>();

	get active(): boolean {
		return this.motions.size > 0;
	}

	get count(): number {
		return this.motions.size;
	}

	start(
		batch: LiveFeedbackBatch,
		targets: ReadonlyMap<string, MapPieceTarget>,
		previous: ReadonlyMap<string, MapPiecePlacement>,
		project: (coord: HexCoord) => MapPoint | null,
		now: number,
		options: { reducedMotion: boolean; popOffset: MapPoint }
	): void {
		// Interruptions first restore all old targets, including their original scales.
		this.settle();
		if (options.reducedMotion) {
			return;
		}
		for (const movement of batch.movements) {
			const key = livePieceKey(movement);
			const target = targets.get(key);
			// Removed pieces are not resurrected for a visual effect.
			if (!target) {
				continue;
			}
			const last = movement.path.at(-1);
			if (last && !sameHex(last, target.coord)) {
				continue;
			}
			let points = movement.path.map(project);
			// Never bridge an unknown route or missing terrain. One-point non-spawns snap.
			if (points.some((point) => point === null)) {
				points = [];
			}
			if (points.length < 2 && !movement.spawn) {
				continue;
			}
			const route =
				points.length > 1 ? (points as MapPoint[]).map((point) => ({ ...point })) : [{ ...target.position }];
			if (route.length > 1) {
				const first = movement.path[0]!;
				const source = previous.get(key);
				if (source && sameHex(source.coord, first)) {
					route[0] = { ...source.position };
				} else if (sameHex(target.coord, first)) {
					// A trade visit can return to the same hex without rebuilding the board.
					route[0] = { ...target.position };
				}
			}
			route[route.length - 1] = { ...target.position };
			const duration = movementDuration(route.length);
			if (now - batch.createdAt >= duration) {
				continue;
			}
			this.motions.set(key, {
				target,
				points: route,
				startedAt: batch.createdAt,
				duration,
				spawn: movement.spawn,
				popOffset: { ...options.popOffset },
			});
		}
		this.update(now);
	}

	/** Returns whether any target was changed, including the final settling frame. */
	update(now: number): boolean {
		const changed = this.active;
		for (const [key, motion] of this.motions) {
			const t = Math.max(0, Math.min(1, (now - motion.startedAt) / motion.duration));
			if (t >= 1) {
				motion.target.apply(motion.target.position, 1);
				this.motions.delete(key);
				continue;
			}
			const ease = t * t * (3 - 2 * t);
			const position = interpolateMapRoute(motion.points, ease);
			const pop = motion.spawn ? Math.max(0, 1 - t * 2.5) ** 2 : 0;
			position.x += motion.popOffset.x * pop;
			position.y += motion.popOffset.y * pop;
			position.z += motion.popOffset.z * pop;
			motion.target.apply(position, 1 - 0.18 * pop);
		}
		return changed;
	}

	/** Also releases every reference to obsolete scene/DOM nodes before disposal. */
	settle(): void {
		for (const motion of this.motions.values()) {
			motion.target.apply(motion.target.position, 1);
		}
		this.motions.clear();
	}
}

/** Same ID is consumed only once even if selection/theme causes another board build. */
export class MapFeedbackGate {
	private lastId: number | null = null;

	claim(batch: LiveFeedbackBatch | null | undefined, logLength: number): boolean {
		if (!batch || batch.afterLogLength !== logLength || batch.id === this.lastId) {
			return false;
		}
		this.lastId = batch.id;
		return true;
	}
}

/** Keep SVG placement math in one place for both resting pieces and animation endpoints. */
export function map2dPiecePlacements(state: GameState): Map<string, MapPiecePlacement> {
	const placements = new Map<string, MapPiecePlacement>();
	const unitsByKey = new Map<HexKey, typeof state.units>();
	for (const unit of state.units) {
		const key = hexKey(unit.pos);
		const units = unitsByKey.get(key) ?? [];
		units.push(unit);
		unitsByKey.set(key, units);
	}
	for (const [key, units] of unitsByKey) {
		const sp = state.map[key];
		if (!sp) {
			continue;
		}
		const pt = hexToPixel(sp.coord);
		const hasCenter = !!(sp.city || sp.district || sp.fort || sp.cityState);
		for (const [index, unit] of units.entries()) {
			const ox = hasCenter ? (index % 2 === 0 ? 15 : -15) : units.length > 1 ? (index === 0 ? -11 : 11) : 0;
			const oy = hasCenter ? (index < 2 ? 12 : -12) : 0;
			placements.set(livePieceKey(unit), { coord: { ...unit.pos }, position: { x: pt.x + ox, y: pt.y + oy, z: 0 } });
		}
	}
	for (const barbarian of state.barbarians) {
		if (!state.map[hexKey(barbarian.pos)]) {
			continue;
		}
		const pt = hexToPixel(barbarian.pos);
		placements.set(livePieceKey({ id: barbarian.id, kind: "barbarian" }), {
			coord: { ...barbarian.pos },
			position: { ...pt, z: 0 },
		});
	}
	return placements;
}
