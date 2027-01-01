import type { GameState } from "civ-new-dawn-engine";
import type { Group } from "three";
import { livePieceKey, type MapPieceTarget } from "./map-live-motion.js";

/** Snapshot final stack offsets/heights directly from the rebuilt scene, not duplicate geometry math. */
export function map3dPieceTargets(state: GameState, pieces: ReadonlyMap<string, Group>): Map<string, MapPieceTarget> {
	const targets = new Map<string, MapPieceTarget>();
	const register = (key: string, coord: { q: number; r: number }) => {
		const group = pieces.get(key);
		if (!group) {
			return;
		}
		const scale = group.scale.clone();
		targets.set(key, {
			coord: { ...coord },
			position: { x: group.position.x, y: group.position.y, z: group.position.z },
			apply(position, factor) {
				group.position.set(position.x, position.y, position.z);
				group.scale.copy(scale).multiplyScalar(factor);
			},
		});
	};
	for (const unit of state.units) {
		register(livePieceKey(unit), unit.pos);
	}
	for (const barbarian of state.barbarians) {
		register(livePieceKey({ id: barbarian.id, kind: "barbarian" }), barbarian.pos);
	}
	return targets;
}
