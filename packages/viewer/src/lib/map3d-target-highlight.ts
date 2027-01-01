import * as THREE from "three";
import type { ResourceTracker } from "./map3d-scene.js";

/** A closed hex ribbon with continuous perimeter UVs, including a duplicated seam. */
export function createTargetRibbonGeometry(): THREE.BufferGeometry {
	const positions: number[] = [];
	const uvs: number[] = [];
	const indices: number[] = [];
	for (let corner = 0; corner <= 6; corner++) {
		const angle = ((corner * 60 - 30) * Math.PI) / 180;
		for (const [radius, across] of [
			[0.85, 0],
			[1.035, 1],
		] as const) {
			positions.push(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
			uvs.push(corner / 6, across);
		}
		if (corner < 6) {
			const i = corner * 2;
			indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
		}
	}
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
	geometry.setIndex(indices);
	return geometry;
}

/**
 * A thin coloured perimeter with a softly breathing halo, in one draw. Hex borders
 * are reserved for actions; ownership remains on the pieces, not competing rings.
 * No marching pattern, contrasting stripes, bloom pass, or animated textures.
 */
export function createTargetHighlightMaterial(
	color: number,
	preview: boolean,
	emphasized: boolean,
	tracker: ResourceTracker
): THREE.ShaderMaterial {
	return tracker.mat(
		new THREE.ShaderMaterial({
			uniforms: {
				uColor: { value: new THREE.Color(color) },
				uTime: { value: 0 },
				uMotion: { value: 0 },
				uOpacity: { value: preview ? 0.88 : 1 },
				uEmphasis: { value: emphasized ? 1 : 0 },
			},
			vertexShader: `
			varying vec2 vRibbonUv;
			void main() {
				vRibbonUv = uv;
				gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
			}
		`,
			fragmentShader: `
			uniform vec3 uColor;
			uniform float uTime;
			uniform float uMotion;
			uniform float uOpacity;
			uniform float uEmphasis;
			varying vec2 vRibbonUv;
			void main() {
				float edge = abs(vRibbonUv.y - 0.5);
				float feather = max(fwidth(vRibbonUv.y), 0.015);
				float halo = pow(max(0.0, 1.0 - edge * 2.0), 1.8);
				float width = 0.105 + uEmphasis * 0.03;
				float core = 1.0 - smoothstep(width, width + feather, edge);
				// Only the soft halo breathes. The thin outline stays steady and readable.
				float pulse = 1.0 - uMotion * (0.15 + 0.15 * sin(uTime * 2.0));
				vec3 ink = mix(uColor, vec3(1.0), 0.15 + core * 0.35);
				float alpha = max(halo * (0.58 + uEmphasis * 0.15) * pulse, core * 0.98);
				gl_FragColor = vec4(ink, alpha * uOpacity);
				#include <colorspace_fragment>
			}
		`,
			transparent: true,
			// UI outlines must not vanish behind hills, forests, units or neighboring tile sides.
			depthTest: false,
			depthWrite: false,
			toneMapped: false,
			side: THREE.DoubleSide,
		})
	);
}

/** Absolute time prevents hover rebuilds from restarting the gentle halo pulse. */
export function animateTargetHighlights(
	materials: readonly THREE.ShaderMaterial[],
	timeMs: number,
	reducedMotion: boolean
): void {
	for (const material of materials) {
		material.uniforms.uTime!.value = reducedMotion ? 0 : timeMs / 1000;
		material.uniforms.uMotion!.value = reducedMotion ? 0 : 1;
	}
}
