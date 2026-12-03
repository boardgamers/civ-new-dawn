import type { ViewerPreferences } from "@boardgamers/protocol/contracts";
import type { GameState } from "civ-new-dawn-engine";
import * as THREE from "three";
import type { ActionPiecePreview } from "./action-piece-preview.js";
import { createCityArchitectureFactory } from "./map3d-city-architecture.js";
import {
	addDistrictPiece3D,
	axialToWorld3D,
	createBeveledHex,
	createControlPiece3D,
	createUnitPiece3D,
	TERRAIN_HEIGHT_3D,
	type ResourceTracker,
} from "./map3d-scene.js";
import { DISTRICT_META, getPlayerColor } from "./ui-helpers.js";

/**
 * A disposable layer, independent of board geometry, pick meshes and hover rings.
 * Reuses the real miniatures with dedicated translucent materials. Depth writes
 * and shadows are disabled; the x-ray treatment keeps intentions visible on
 * forests/mountains without flattening terrain or changing the actual board.
 */
export function buildActionPiecePreviews3D(
	state: GameState,
	preferences: ViewerPreferences | null,
	previews: readonly ActionPiecePreview[],
	tracker: ResourceTracker
): THREE.Group {
	const group = new THREE.Group();
	group.name = "action-piece-previews";
	if (previews.length === 0) {
		return group;
	}
	const materials = new Map<string, THREE.MeshBasicMaterial>();
	function material(color: string): THREE.MeshBasicMaterial {
		let result = materials.get(color);
		if (!result) {
			result = tracker.mat(
				new THREE.MeshBasicMaterial({
					color,
					transparent: true,
					opacity: 0.48,
					depthWrite: false,
					depthTest: false,
				})
			);
			materials.set(color, result);
		}
		return result;
	}
	const ivory = material("#fff4d9");
	const gold = material("#f5d68a");
	const stone = material("#b4b6a8");
	const wood = material("#997356");
	const cityArchitecture = createCityArchitectureFactory(tracker, ivory, gold);
	const unitCounts = new Map<string, number>();
	for (const preview of previews) {
		const space = state.map[preview.key];
		const player = state.players[preview.owner];
		if (!space || !player) {
			continue;
		}
		const color = material(getPlayerColor(player, preferences));
		let piece: THREE.Group;
		switch (preview.kind) {
			case "control":
			case "reinforce":
				piece = createControlPiece3D(
					preview.kind === "reinforce" || preview.reinforced,
					color,
					ivory,
					gold,
					tracker,
					preview.kind === "reinforce"
				);
				break;
			case "city": {
				piece = new THREE.Group();
				const foundation = new THREE.Mesh(tracker.geo(createBeveledHex(0.61, 0.075)), color);
				foundation.position.y = 0.0375;
				piece.add(foundation);
				const terrace = new THREE.Mesh(tracker.geo(createBeveledHex(0.53, 0.065)), ivory);
				terrace.position.y = 0.09;
				piece.add(terrace, cityArchitecture(player.leader, color, false));
				break;
			}
			case "district":
				piece = new THREE.Group();
				addDistrictPiece3D(
					piece,
					preview.districtType,
					color,
					material(DISTRICT_META[preview.districtType].color),
					{ marbleMat: ivory, goldMat: gold, stoneWallMat: stone, tracker },
					0,
					0,
					0
				);
				break;
			case "army":
			case "caravan":
				piece = createUnitPiece3D(preview.kind, color, gold, wood, tracker);
				break;
		}
		const { x, z } = axialToWorld3D(preview.coord);
		piece.position.set(x, TERRAIN_HEIGHT_3D[space.terrain] + 0.035, z);
		if (preview.kind === "army" || preview.kind === "caravan") {
			// Leave the city's/token's original miniature visible beneath a visit.
			const index = unitCounts.get(preview.key) ?? 0;
			unitCounts.set(preview.key, index + 1);
			const occupied =
				space.city ||
				space.cityState ||
				space.district ||
				space.fort ||
				space.control ||
				state.units.some((unit) => unit.pos.q === preview.coord.q && unit.pos.r === preview.coord.r);
			if (occupied || index > 0) {
				piece.position.x += index % 2 === 0 ? 0.48 : -0.48;
				piece.position.z += 0.38;
			}
		}
		piece.name = preview.id;
		piece.userData = { actionPreview: preview.kind, previewKey: preview.key, label: preview.label };
		piece.traverse((part) => {
			part.renderOrder = 20;
			part.castShadow = false;
			part.receiveShadow = false;
			// Never allow a ghost to consume a pointer/raycast selection.
			part.raycast = () => {};
		});
		group.add(piece);
	}
	return group;
}
