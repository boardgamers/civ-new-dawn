<script lang="ts">
	import type { FocusType } from "civ-new-dawn-engine";

	interface Props {
		focusType: FocusType;
	}

	let { focusType }: Props = $props();

	const uid = $props.id();

	const PALETTES: Record<
		FocusType,
		{ bgTop: string; bgBot: string; glow: string; ink: string; brass: string; shadow: string }
	> = {
		culture: {
			bgTop: "#331c28",
			bgBot: "#5c2e44",
			glow: "#e6c386",
			ink: "#f3e5cb",
			brass: "#dfb76c",
			shadow: "#23121b",
		},
		economy: {
			bgTop: "#312312",
			bgBot: "#644419",
			glow: "#f0ce82",
			ink: "#f6ead0",
			brass: "#e8c26d",
			shadow: "#21160a",
		},
		growth: {
			bgTop: "#1f2e1f",
			bgBot: "#385637",
			glow: "#d9cf91",
			ink: "#f0e7cf",
			brass: "#d7b669",
			shadow: "#152115",
		},
		industry: {
			bgTop: "#331e14",
			bgBot: "#663922",
			glow: "#e8bc7a",
			ink: "#f4e5cc",
			brass: "#e0b368",
			shadow: "#22130c",
		},
		military: {
			bgTop: "#331716",
			bgBot: "#632824",
			glow: "#e8b478",
			ink: "#f4e3c8",
			brass: "#dfb164",
			shadow: "#220f0e",
		},
		science: {
			bgTop: "#1a2833",
			bgBot: "#2d4c63",
			glow: "#e2d4ae",
			ink: "#f0e7d1",
			brass: "#dcba70",
			shadow: "#121c24",
		},
	};

	const pal = $derived(PALETTES[focusType]);
</script>

<div class="cnd-focus-art" data-focus-art={focusType} aria-hidden="true">
	<svg viewBox="0 0 180 48" width="100%" height="100%" preserveAspectRatio="xMidYMid slice">
		<defs>
			<linearGradient id={`fa-bg-${uid}`} x1="0" y1="0" x2="0" y2="1">
				<stop offset="0%" stop-color={pal.bgTop} />
				<stop offset="100%" stop-color={pal.bgBot} />
			</linearGradient>
			<radialGradient id={`fa-glow-${uid}`} cx="50%" cy="62%" r="58%">
				<stop offset="0%" stop-color={pal.glow} stop-opacity="0.34" />
				<stop offset="65%" stop-color={pal.glow} stop-opacity="0.08" />
				<stop offset="100%" stop-color={pal.glow} stop-opacity="0" />
			</radialGradient>
		</defs>

		<!-- Warm engraved vignette plate -->
		<rect x="0" y="0" width="180" height="48" fill={`url(#fa-bg-${uid})`} />
		<rect x="0" y="0" width="180" height="48" fill={`url(#fa-glow-${uid})`} />

		<!-- Delicate copperplate sky etching lines -->
		<g stroke={pal.ink} stroke-opacity="0.1" stroke-width="0.6">
			<line x1="6" y1="10" x2="174" y2="10" />
			<line x1="6" y1="17" x2="174" y2="17" />
			<line x1="6" y1="24" x2="174" y2="24" />
		</g>

		{#if focusType === "culture"}
			<!-- Classical Amphitheater Columns & Golden Lyre with Laurel -->
			<path d="M 0 42 Q 46 36 90 39 T 180 38 L 180 48 L 0 48 Z" fill={pal.shadow} opacity="0.52" />
			<!-- Flanking Doric Colonade -->
			<g fill={pal.ink} fill-opacity="0.18" stroke={pal.ink} stroke-width="1" stroke-linejoin="round">
				<!-- Left Columns -->
				<rect x="16" y="13" width="6" height="29" />
				<rect x="14" y="11" width="10" height="2.4" />
				<rect x="30" y="15" width="5.5" height="27" />
				<rect x="28.5" y="13" width="8.5" height="2.2" />
				<!-- Right Columns -->
				<rect x="144.5" y="15" width="5.5" height="27" />
				<rect x="143" y="13" width="8.5" height="2.2" />
				<rect x="158" y="13" width="6" height="29" />
				<rect x="156" y="11" width="10" height="2.4" />
				<!-- Amphitheater Architrave -->
				<path d="M 10 11 L 42 11 M 138 11 L 170 11" stroke={pal.brass} stroke-width="1.2" />
				<path d="M 46 42 Q 90 27 134 42" fill="none" stroke={pal.ink} stroke-opacity="0.45" stroke-width="1" />
			</g>
			<!-- Laurel Wreath Sprigs -->
			<g fill="none" stroke={pal.brass} stroke-width="1.15" stroke-linecap="round">
				<path d="M 73 39 Q 59 31 61 16" />
				<path d="M 107 39 Q 121 31 119 16" />
				<path d="M 65 34 L 59 31 M 61 27 L 56 24 M 61 20 L 57 16" />
				<path d="M 115 34 L 121 31 M 119 27 L 124 24 M 119 20 L 123 16" />
			</g>
			<!-- Central Classical Lyre -->
			<g fill="none" stroke={pal.ink} stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
				<path d="M 81 36 Q 74 26 79 14 Q 82 11 84 14" />
				<path d="M 99 36 Q 106 26 101 14 Q 98 11 96 14" />
				<line x1="78" y1="15" x2="102" y2="15" stroke={pal.brass} stroke-width="1.5" />
				<rect x="81" y="34" width="18" height="6" rx="2" fill={pal.brass} fill-opacity="0.35" stroke={pal.brass} />
				<!-- Lyre Strings -->
				<line x1="86" y1="15" x2="86" y2="34" stroke={pal.brass} stroke-width="0.8" />
				<line x1="90" y1="15" x2="90" y2="34" stroke={pal.brass} stroke-width="0.8" />
				<line x1="94" y1="15" x2="94" y2="34" stroke={pal.brass} stroke-width="0.8" />
			</g>
		{:else if focusType === "economy"}
			<!-- Lateen-Sail Merchant Caravel, Trade Route Arc & Compass Rose -->
			<!-- Engraved Sea Swells -->
			<g fill="none" stroke={pal.ink} stroke-opacity="0.35" stroke-width="1" stroke-linecap="round">
				<path d="M 4 40 Q 18 37 32 40 T 60 40 T 88 40 T 116 40 T 144 40 T 176 40" />
				<path d="M 12 44 Q 28 42 44 44 T 76 44 T 108 44 T 140 44 T 170 44" stroke-opacity="0.22" />
			</g>
			<!-- Dotted Maritime Trade Route -->
			<path
				d="M 38 22 Q 66 8 92 17 T 156 15"
				fill="none"
				stroke={pal.brass}
				stroke-width="1"
				stroke-dasharray="2.5 3"
				opacity="0.72"
			/>
			<circle cx="156" cy="15" r="2.2" fill={pal.brass} />
			<!-- Mariner's Compass Rose (left) -->
			<g transform="translate(30, 23)" stroke={pal.brass} stroke-width="1">
				<circle cx="0" cy="0" r="10.5" fill={pal.shadow} fill-opacity="0.45" stroke-opacity="0.65" />
				<polygon points="0,-10 2,-2 10,0 2,2 0,10 -2,2 -10,0 -2,-2" fill={pal.brass} fill-opacity="0.78" stroke={pal.ink} stroke-width="0.6" />
				<circle cx="0" cy="0" r="1.7" fill={pal.ink} stroke="none" />
			</g>
			<!-- Merchant Caravel Hull & Billowing Lateen Sails (center-right) -->
			<g stroke-linejoin="round" stroke-linecap="round">
				<!-- Rear & Main Lateen Sails -->
				<path d="M 96 10 Q 112 18 114 31 L 94 31 Q 99 21 96 10 Z" fill={pal.ink} fill-opacity="0.82" stroke={pal.shadow} stroke-width="0.7" />
				<path d="M 76 16 Q 89 22 90 32 L 74 32 Q 78 24 76 16 Z" fill={pal.ink} fill-opacity="0.68" stroke={pal.shadow} stroke-width="0.7" />
				<!-- Masts & Pennant -->
				<line x1="95" y1="8" x2="95" y2="33" stroke={pal.brass} stroke-width="1.3" />
				<line x1="76" y1="14" x2="76" y2="33" stroke={pal.brass} stroke-width="1.1" />
				<path d="M 95 8 L 103 10 L 95 12" fill={pal.brass} stroke="none" />
				<!-- Curved Timber Hull -->
				<path d="M 66 32 L 122 32 L 116 39 L 74 39 Z" fill={pal.brass} fill-opacity="0.45" stroke={pal.ink} stroke-width="1.2" />
				<path d="M 119 32 L 128 28" stroke={pal.ink} stroke-width="1.2" />
			</g>
		{:else if focusType === "growth"}
			<!-- Terraced Olive Grove, Wheat Sheaves & Roman Aqueduct Arches -->
			<!-- Rolling Terraced Hills -->
			<path d="M 0 38 Q 48 27 96 34 T 180 30 L 180 48 L 0 48 Z" fill={pal.shadow} opacity="0.46" />
			<!-- Roman Stone Aqueduct Spanning Valley -->
			<g fill={pal.ink} fill-opacity="0.2" stroke={pal.ink} stroke-width="1">
				<line x1="12" y1="16" x2="112" y2="16" stroke={pal.brass} stroke-width="1.5" />
				<path d="M 18 35 L 18 22 A 7 7 0 0 1 32 22 L 32 35" fill="none" />
				<path d="M 38 35 L 38 22 A 7 7 0 0 1 52 22 L 52 35" fill="none" />
				<path d="M 58 35 L 58 22 A 7 7 0 0 1 72 22 L 72 35" fill="none" />
				<path d="M 78 35 L 78 22 A 7 7 0 0 1 92 22 L 92 35" fill="none" />
				<line x1="18" y1="16" x2="18" y2="35" />
				<line x1="35" y1="16" x2="35" y2="35" />
				<line x1="55" y1="16" x2="55" y2="35" />
				<line x1="75" y1="16" x2="75" y2="35" />
				<line x1="95" y1="16" x2="95" y2="35" />
			</g>
			<!-- Olive & Cypress Grove (right) -->
			<g stroke={pal.ink} stroke-width="1" stroke-linecap="round">
				<line x1="126" y1="26" x2="126" y2="41" stroke={pal.brass} stroke-width="1.4" />
				<ellipse cx="126" cy="23" rx="9" ry="6.5" fill={pal.ink} fill-opacity="0.28" />
				<line x1="146" y1="29" x2="146" y2="41" stroke={pal.brass} stroke-width="1.3" />
				<ellipse cx="146" cy="26" rx="7.5" ry="5.5" fill={pal.ink} fill-opacity="0.22" />
				<path d="M 162 40 Q 158 26 162 14 Q 166 26 162 40 Z" fill={pal.ink} fill-opacity="0.32" />
			</g>
			<!-- Golden Wheat Sheaf (foreground left-center) -->
			<g fill="none" stroke={pal.brass} stroke-width="1.25" stroke-linecap="round">
				<path d="M 88 43 Q 84 30 78 21" />
				<path d="M 90 43 Q 90 29 90 19" />
				<path d="M 92 43 Q 96 30 102 21" />
				<path d="M 85 35 L 95 35" stroke={pal.ink} stroke-width="1.4" />
				<circle cx="78" cy="21" r="1.4" fill={pal.brass} stroke="none" />
				<circle cx="90" cy="19" r="1.5" fill={pal.brass} stroke="none" />
				<circle cx="102" cy="21" r="1.4" fill={pal.brass} stroke="none" />
			</g>
		{:else if focusType === "industry"}
			<!-- Stone Masonry Tower, Spoked Mill Gear & Hammer/Anvil -->
			<path d="M 0 41 L 180 41 L 180 48 L 0 48 Z" fill={pal.shadow} opacity="0.52" />
			<!-- Crenellated Masonry Tower & Viaduct (left) -->
			<g fill={pal.ink} fill-opacity="0.2" stroke={pal.ink} stroke-width="1.1" stroke-linejoin="round">
				<rect x="20" y="14" width="20" height="27" />
				<path d="M 18 14 L 18 10 L 23 10 L 23 13 L 27.5 13 L 27.5 10 L 32.5 10 L 32.5 13 L 37 13 L 37 10 L 42 10 L 42 14 Z" fill={pal.brass} fill-opacity="0.4" />
				<line x1="20" y1="22" x2="40" y2="22" stroke-opacity="0.45" />
				<line x1="20" y1="30" x2="40" y2="30" stroke-opacity="0.45" />
				<path d="M 40 24 L 68 24 L 68 41 L 40 41" fill="none" stroke-opacity="0.65" />
				<path d="M 46 41 L 46 31 A 5 5 0 0 1 56 31 L 56 41" fill={pal.shadow} fill-opacity="0.55" />
			</g>
			<!-- Engraved Mill Gear Wheel (center) -->
			<g transform="translate(92, 26)" stroke={pal.brass} stroke-width="1.35" fill="none">
				<circle cx="0" cy="0" r="12.5" stroke-dasharray="3.5 3.05" stroke-width="2.6" />
				<circle cx="0" cy="0" r="9" fill={pal.shadow} fill-opacity="0.42" stroke={pal.ink} stroke-width="1.1" />
				<circle cx="0" cy="0" r="3.2" fill={pal.brass} fill-opacity="0.7" />
				<line x1="-9" y1="0" x2="9" y2="0" stroke-width="0.9" />
				<line x1="0" y1="-9" x2="0" y2="9" stroke-width="0.9" />
			</g>
			<!-- Blacksmith Anvil & Hammer (right) -->
			<g stroke={pal.ink} stroke-width="1.2" stroke-linejoin="round" stroke-linecap="round">
				<!-- Anvil -->
				<path d="M 128 31 L 156 31 L 163 27 L 154 27 L 150 24 L 134 24 L 134 31 Z" fill={pal.ink} fill-opacity="0.32" />
				<path d="M 135 31 L 138 39 L 152 39 L 154 31" fill={pal.ink} fill-opacity="0.22" />
				<!-- Raised Smith's Hammer -->
				<line x1="138" y1="22" x2="154" y2="11" stroke={pal.brass} stroke-width="1.7" />
				<rect x="131" y="13" width="11" height="5.5" rx="1" transform="rotate(-34 136 16)" fill={pal.brass} fill-opacity="0.82" stroke={pal.ink} stroke-width="0.9" />
			</g>
		{:else if focusType === "military"}
			<!-- Hoplite Round Shield, Crossed Spears & Crenellated Bastion -->
			<!-- Stone Bastion Horizon Wall -->
			<path
				d="M 0 36 L 14 36 L 14 31 L 24 31 L 24 36 L 34 36 L 34 31 L 44 31 L 44 36 L 136 36 L 136 31 L 146 31 L 146 36 L 156 36 L 156 31 L 166 31 L 166 36 L 180 36 L 180 48 L 0 48 Z"
				fill={pal.shadow}
				fill-opacity="0.58"
				stroke={pal.ink}
				stroke-opacity="0.38"
				stroke-width="0.9"
			/>
			<!-- Crossed Bronze Spears -->
			<g stroke={pal.brass} stroke-width="1.5" stroke-linecap="round">
				<line x1="60" y1="42" x2="118" y2="9" />
				<line x1="120" y1="42" x2="62" y2="9" />
				<!-- Spearheads -->
				<polygon points="122,7 113,9 117,14" fill={pal.ink} stroke={pal.ink} stroke-width="0.7" />
				<polygon points="58,7 67,9 63,14" fill={pal.ink} stroke={pal.ink} stroke-width="0.7" />
			</g>
			<!-- Embossed Classical Hoplite Round Shield -->
			<g transform="translate(90, 25)">
				<circle cx="0" cy="0" r="15.5" fill={pal.shadow} stroke={pal.brass} stroke-width="2" />
				<circle cx="0" cy="0" r="12" fill={pal.bgBot} stroke={pal.ink} stroke-opacity="0.55" stroke-width="0.9" stroke-dasharray="2 2" />
				<!-- Classical Lambda / Chevron Crest -->
				<path d="M -5.5 6.5 L 0 -7 L 5.5 6.5" fill="none" stroke={pal.ink} stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" />
				<circle cx="0" cy="1.5" r="2.2" fill={pal.brass} />
			</g>
		{:else}
			<!-- Science: Brass Armillary Sphere, Astrolabe & Star Chart -->
			<!-- Constellation Star Chart Lines -->
			<g stroke={pal.ink} stroke-opacity="0.32" stroke-width="0.8">
				<polyline points="16,32 30,18 46,24 58,12" fill="none" />
				<polyline points="124,14 140,22 154,12 166,26" fill="none" />
			</g>
			<g fill={pal.brass}>
				<circle cx="16" cy="32" r="1.5" />
				<circle cx="30" cy="18" r="1.8" />
				<circle cx="46" cy="24" r="1.3" />
				<circle cx="58" cy="12" r="1.6" />
				<circle cx="124" cy="14" r="1.5" />
				<circle cx="140" cy="22" r="1.8" />
				<circle cx="154" cy="12" r="1.4" />
				<circle cx="166" cy="26" r="1.5" />
			</g>
			<!-- Engraved Crescent Moon -->
			<path d="M 38 35 A 5.5 5.5 0 1 1 43 26 A 4.2 4.2 0 1 0 38 35 Z" fill={pal.ink} fill-opacity="0.65" />
			<!-- Brass Armillary Sphere (center) -->
			<g transform="translate(90, 23)" fill="none">
				<!-- Pedestal Base -->
				<path d="M -11 20 L 11 20 M -7 20 Q 0 14 7 20" stroke={pal.brass} stroke-width="1.35" stroke-linecap="round" />
				<line x1="0" y1="14" x2="0" y2="19" stroke={pal.brass} stroke-width="1.5" />
				<!-- Outer Meridian Ring -->
				<circle cx="0" cy="0" r="14" stroke={pal.brass} stroke-width="1.5" />
				<!-- Tilted Ecliptic & Equator Rings -->
				<ellipse cx="0" cy="0" rx="14" ry="5.5" transform="rotate(-24)" stroke={pal.ink} stroke-width="1.15" />
				<ellipse cx="0" cy="0" rx="6" ry="14" transform="rotate(18)" stroke={pal.brass} stroke-opacity="0.78" stroke-width="1" />
				<!-- Polar Axis Rod -->
				<line x1="-11" y1="-13" x2="11" y2="13" stroke={pal.ink} stroke-width="1.1" stroke-linecap="round" />
				<!-- Central Terrestrial Orb -->
				<circle cx="0" cy="0" r="3.4" fill={pal.brass} stroke={pal.ink} stroke-width="0.8" />
			</g>
		{/if}

		<!-- Subtle Engraved Inner Double-Rule Border -->
		<rect
			x="1.5"
			y="1.5"
			width="177"
			height="45"
			rx="4"
			fill="none"
			stroke={pal.brass}
			stroke-opacity="0.42"
			stroke-width="0.9"
		/>
	</svg>
</div>

<style>
	.cnd-focus-art {
		position: relative;
		width: 100%;
		height: 40px;
		border-radius: 6px;
		overflow: hidden;
		border: 1px solid color-mix(in srgb, var(--card-accent, var(--cnd-gold)) 42%, var(--cnd-border));
		box-shadow: inset 0 1px 0 rgba(255, 244, 218, 0.14);
		flex-shrink: 0;
	}

	.cnd-focus-art svg {
		display: block;
		width: 100%;
		height: 100%;
	}

	@media (max-width: 760px) {
		.cnd-focus-art {
			height: 34px;
		}
	}
</style>
