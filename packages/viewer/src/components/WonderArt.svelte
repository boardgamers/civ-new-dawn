<script lang="ts">
	import type { WonderCategory } from "civ-new-dawn-engine";

	interface Props {
		wonderId: string;
		category: WonderCategory;
		size?: "xs" | "sm" | "md";
	}

	let { wonderId, category, size = "md" }: Props = $props();

	const uid = $props.id();

	const PALETTES: Record<
		WonderCategory,
		{ skyTop: string; skyMid: string; skyBot: string; glow: string; hill: string; ink: string; hi: string }
	> = {
		cultural: {
			skyTop: "#281720",
			skyMid: "#4f2a3c",
			skyBot: "#7d455e",
			glow: "#ecc37b",
			hill: "#25141c",
			ink: "#f1e2c1",
			hi: "#f3d28e",
		},
		economic: {
			skyTop: "#241a0f",
			skyMid: "#4d3618",
			skyBot: "#855e28",
			glow: "#f2d282",
			hill: "#261b0e",
			ink: "#f3e5c4",
			hi: "#f2d68d",
		},
		military: {
			skyTop: "#2b1615",
			skyMid: "#592824",
			skyBot: "#8a4038",
			glow: "#e9b575",
			hill: "#261312",
			ink: "#f2e1c1",
			hi: "#ecc380",
		},
		scientific: {
			skyTop: "#1a252e",
			skyMid: "#2c4558",
			skyBot: "#476a82",
			glow: "#e6d8b4",
			hill: "#162028",
			ink: "#efe6ce",
			hi: "#dfd3b2",
		},
	};

	const pal = $derived(PALETTES[category]);
</script>

<div class={`cnd-wonder-art cnd-wa-${size}`} data-wonder-art={wonderId} aria-hidden="true">
	<svg viewBox="0 0 120 72" width="100%" height="100%" preserveAspectRatio="xMidYMid slice">
		<defs>
			<linearGradient id={`sky-${uid}`} x1="0" y1="0" x2="0" y2="1">
				<stop offset="0%" stop-color={pal.skyTop} />
				<stop offset="62%" stop-color={pal.skyMid} />
				<stop offset="100%" stop-color={pal.skyBot} />
			</linearGradient>
			<radialGradient id={`glow-${uid}`} cx="50%" cy="68%" r="54%">
				<stop offset="0%" stop-color={pal.glow} stop-opacity="0.52" />
				<stop offset="55%" stop-color={pal.glow} stop-opacity="0.14" />
				<stop offset="100%" stop-color={pal.glow} stop-opacity="0" />
			</radialGradient>
			<linearGradient id={`stone-${uid}`} x1="0" y1="0" x2="0" y2="1">
				<stop offset="0%" stop-color={pal.hi} />
				<stop offset="100%" stop-color={pal.ink} />
			</linearGradient>
		</defs>

		<!-- Atmospheric sky & horizon glow -->
		<rect x="0" y="0" width="120" height="72" fill={`url(#sky-${uid})`} />
		<rect x="0" y="0" width="120" height="72" fill={`url(#glow-${uid})`} />

		<!-- Subtle celestial specks -->
		<circle cx="18" cy="14" r="0.9" fill={pal.hi} opacity="0.55" />
		<circle cx="96" cy="12" r="1.1" fill={pal.hi} opacity="0.45" />
		<circle cx="106" cy="24" r="0.8" fill={pal.hi} opacity="0.4" />
		<circle cx="28" cy="23" r="0.7" fill={pal.hi} opacity="0.35" />

		<!-- Distant atmospheric horizon -->
		<path d="M 0 60 Q 32 54 62 58 T 120 56 L 120 72 L 0 72 Z" fill={pal.hill} opacity="0.48" />

		<!-- Monument architectural silhouette -->
		<g fill={`url(#stone-${uid})`} stroke={pal.hill} stroke-width="0.6" stroke-linejoin="round">
			{#if wonderId === "stonehenge"}
				<!-- Solstice sun -->
				<circle cx="60" cy="40" r="11" fill={pal.glow} opacity="0.32" stroke="none" />
				<!-- Rear smaller stones -->
				<rect x="20" y="42" width="6" height="17" rx="1" opacity="0.72" />
				<rect x="94" y="42" width="6" height="17" rx="1" opacity="0.72" />
				<!-- Left trilithon -->
				<rect x="30" y="34" width="7" height="26" rx="1" />
				<rect x="43" y="34" width="7" height="26" rx="1" />
				<rect x="28" y="29" width="24" height="6" rx="1.5" />
				<!-- Center tall trilithon -->
				<rect x="52" y="26" width="7" height="34" rx="1" />
				<rect x="65" y="26" width="7" height="34" rx="1" />
				<rect x="50" y="21" width="24" height="6" rx="1.5" />
				<!-- Right trilithon -->
				<rect x="76" y="36" width="7" height="24" rx="1" />
				<rect x="86" y="40" width="6" height="20" rx="1" />
				<rect x="74" y="32" width="19" height="5" rx="1.5" />
			{:else if wonderId === "hanging_gardens"}
				<!-- Stepped ziggurat terraces -->
				<rect x="16" y="51" width="88" height="11" rx="1" />
				<rect x="24" y="40" width="72" height="11" rx="1" />
				<rect x="34" y="29" width="52" height="11" rx="1" />
				<rect x="46" y="19" width="28" height="10" rx="1" />
				<!-- Colonnade arches -->
				<g fill={pal.hill} stroke="none" opacity="0.62">
					<path d="M 24 62 L 24 55 A 3 3 0 0 1 30 55 L 30 62 Z" />
					<path d="M 38 62 L 38 55 A 3 3 0 0 1 44 55 L 44 62 Z" />
					<path d="M 76 62 L 76 55 A 3 3 0 0 1 82 55 L 82 62 Z" />
					<path d="M 90 62 L 90 55 A 3 3 0 0 1 96 55 L 96 62 Z" />
					<path d="M 32 51 L 32 44 A 2.5 2.5 0 0 1 37 44 L 37 51 Z" />
					<path d="M 83 51 L 83 44 A 2.5 2.5 0 0 1 88 44 L 88 51 Z" />
				</g>
				<!-- Lush terrace foliage & cascading water -->
				<g fill="#7fa374" stroke="none" opacity="0.85">
					<circle cx="28" cy="40" r="3.5" />
					<circle cx="34" cy="39" r="3" />
					<circle cx="88" cy="40" r="3.5" />
					<circle cx="40" cy="29" r="3.5" />
					<circle cx="80" cy="29" r="3.5" />
					<circle cx="52" cy="18" r="3.5" />
					<circle cx="60" cy="16" r="4" />
					<circle cx="68" cy="18" r="3.5" />
				</g>
				<rect x="57" y="29" width="6" height="33" fill="#9ab8bd" opacity="0.55" stroke="none" />
			{:else if wonderId === "colosseum"}
				<!-- Iconic sloped amphitheater silhouette (tall left, broken right rim) -->
				<path d="M 16 61 L 16 25 Q 48 19 78 24 L 82 34 L 96 36 L 104 42 L 104 61 Z" />
				<!-- Three tiers of Roman arches -->
				<g fill={pal.hill} stroke="none" opacity="0.72">
					{#each [22, 33, 44, 55, 66, 77, 88] as ax (ax)}
						<path d={`M ${ax} 60 L ${ax} 52 A 3.5 3.5 0 0 1 ${ax + 7} 52 L ${ax + 7} 60 Z`} />
						<path d={`M ${ax} 47 L ${ax} 40 A 3.5 3.5 0 0 1 ${ax + 7} 40 L ${ax + 7} 47 Z`} />
					{/each}
					{#each [22, 33, 44, 55, 66] as ax (ax)}
						<path d={`M ${ax} 35 L ${ax} 29 A 3.5 3.5 0 0 1 ${ax + 7} 29 L ${ax + 7} 35 Z`} />
					{/each}
				</g>
			{:else if wonderId === "chichen_itza"}
				<!-- 7-step El Castillo pyramid -->
				<rect x="14" y="55" width="92" height="7" />
				<rect x="20" y="49" width="80" height="6" />
				<rect x="26" y="43" width="68" height="6" />
				<rect x="32" y="37" width="56" height="6" />
				<rect x="38" y="31" width="44" height="6" />
				<rect x="44" y="25" width="32" height="6" />
				<!-- Summit temple -->
				<rect x="49" y="16" width="22" height="9" />
				<rect x="57" y="19" width="6" height="6" fill={pal.hill} stroke="none" />
				<!-- Central grand staircase -->
				<polygon points="52,62 56,25 64,25 68,62" fill={pal.hi} />
				<line x1="55" y1="33" x2="65" y2="33" stroke={pal.hill} stroke-width="0.9" />
				<line x1="54" y1="41" x2="66" y2="41" stroke={pal.hill} stroke-width="0.9" />
				<line x1="53" y1="49" x2="67" y2="49" stroke={pal.hill} stroke-width="0.9" />
				<line x1="52.5" y1="56" x2="67.5" y2="56" stroke={pal.hill} stroke-width="0.9" />
			{:else if wonderId === "forbidden_city"}
				<!-- Stepped marble terrace -->
				<rect x="14" y="54" width="92" height="8" />
				<rect x="22" y="49" width="76" height="5" />
				<!-- Main hall colonnade -->
				<rect x="28" y="36" width="64" height="13" />
				<!-- Lower sweeping upturned pagoda roof -->
				<path d="M 16 37 Q 30 35 36 29 L 84 29 Q 90 35 104 37 L 98 39 L 22 39 Z" />
				<!-- Upper hall & sweeping roof -->
				<rect x="38" y="23" width="44" height="6" />
				<path d="M 27 25 Q 40 23 48 15 L 72 15 Q 80 23 93 25 L 88 27 L 32 27 Z" />
				<line x1="47" y1="15" x2="73" y2="15" stroke={pal.hi} stroke-width="1.8" />
				<!-- Colonnade openings -->
				<g fill={pal.hill} stroke="none" opacity="0.6">
					<rect x="35" y="39" width="6" height="10" />
					<rect x="47" y="39" width="6" height="10" />
					<rect x="57" y="39" width="6" height="10" />
					<rect x="67" y="39" width="6" height="10" />
					<rect x="79" y="39" width="6" height="10" />
				</g>
			{:else if wonderId === "taj_mahal"}
				<!-- Plinth -->
				<rect x="16" y="55" width="88" height="6" />
				<!-- Flanking minarets -->
				<rect x="20" y="27" width="4" height="28" />
				<circle cx="22" cy="25" r="2.2" />
				<rect x="96" y="27" width="4" height="28" />
				<circle cx="98" cy="25" r="2.2" />
				<!-- Main mausoleum body -->
				<rect x="34" y="35" width="52" height="20" />
				<!-- Small side chhatri domes -->
				<path d="M 38 35 Q 42 26 46 35 Z" />
				<path d="M 74 35 Q 78 26 82 35 Z" />
				<!-- Central onion dome & spire -->
				<path d="M 48 35 C 44 24 53 16 60 12 C 67 16 76 24 72 35 Z" />
				<line x1="60" y1="7" x2="60" y2="13" stroke={pal.hi} stroke-width="1.4" />
				<!-- Grand central iwan arch & side arches -->
				<g fill={pal.hill} stroke="none" opacity="0.68">
					<path d="M 53 55 L 53 43 Q 60 36 67 43 L 67 55 Z" />
					<path d="M 39 55 L 39 46 Q 43 42 47 46 L 47 55 Z" />
					<path d="M 73 55 L 73 46 Q 77 42 81 46 L 81 55 Z" />
				</g>
				<!-- Reflecting pool -->
				<polygon points="52,61 68,61 76,71 44,71" fill={pal.glow} opacity="0.24" stroke="none" />
			{:else if wonderId === "cristo_redentor"}
				<!-- Sunburst behind statue -->
				<g stroke={pal.glow} stroke-width="0.9" opacity="0.38">
					<line x1="60" y1="22" x2="34" y2="8" />
					<line x1="60" y1="22" x2="86" y2="8" />
					<line x1="60" y1="22" x2="26" y2="22" />
					<line x1="60" y1="22" x2="94" y2="22" />
				</g>
				<!-- Corcovado peak -->
				<path d="M 10 72 Q 34 46 50 42 L 70 42 Q 86 46 110 72 Z" fill={pal.hill} opacity="0.88" stroke={pal.ink} />
				<!-- Pedestal -->
				<rect x="54" y="36" width="12" height="9" />
				<!-- Outstretched statue -->
				<circle cx="60" cy="14" r="2.6" />
				<path d="M 38 19 L 82 19 L 82 22 L 65 23 L 64 36 L 56 36 L 55 23 L 38 22 Z" />
			{:else if wonderId === "eiffel_tower"}
				<!-- Sweeping iron tower legs & decks -->
				<path
					d="M 59 6 L 61 6 L 63 28 L 70 44 L 84 62 L 74 62 Q 66 50 60 50 Q 54 50 46 62 L 36 62 L 50 44 L 57 28 Z"
				/>
				<!-- Observation platforms -->
				<rect x="44" y="44" width="32" height="3" rx="0.8" />
				<rect x="51" y="31" width="18" height="2.6" rx="0.8" />
				<rect x="56" y="15" width="8" height="2" rx="0.6" />
				<!-- Lattice cut-outs -->
				<polygon points="57,31 63,31 65,44 55,44" fill={pal.hill} stroke="none" opacity="0.55" />
				<line x1="55" y1="34" x2="65" y2="41" stroke={pal.ink} stroke-width="0.9" />
				<line x1="65" y1="34" x2="55" y2="41" stroke={pal.ink} stroke-width="0.9" />
			{:else if wonderId === "sydney_opera_house"}
				<!-- Harbor water -->
				<rect x="0" y="57" width="120" height="15" fill={pal.skyTop} opacity="0.6" stroke="none" />
				<line x1="16" y1="62" x2="54" y2="62" stroke={pal.hi} stroke-width="0.8" opacity="0.4" />
				<line x1="66" y1="66" x2="102" y2="66" stroke={pal.hi} stroke-width="0.8" opacity="0.35" />
				<!-- Waterfront podium -->
				<rect x="14" y="51" width="92" height="6" />
				<!-- Billowing concrete sail shells -->
				<path d="M 18 51 Q 22 30 37 22 Q 35 38 42 51 Z" />
				<path d="M 33 51 Q 39 22 57 13 Q 54 34 62 51 Z" />
				<path d="M 52 51 Q 59 26 75 18 Q 72 36 79 51 Z" />
				<path d="M 73 51 Q 81 32 95 27 Q 92 40 99 51 Z" />
			{:else if wonderId === "colossus"}
				<!-- Harbor waves -->
				<path d="M 0 60 Q 30 56 60 60 T 120 60 L 120 72 L 0 72 Z" fill={pal.skyTop} opacity="0.7" stroke="none" />
				<!-- Twin stone harbor piers -->
				<rect x="24" y="52" width="18" height="12" />
				<rect x="78" y="52" width="18" height="12" />
				<!-- Radiant sun crown rays -->
				<g stroke={pal.hi} stroke-width="1" opacity="0.75">
					<line x1="60" y1="18" x2="51" y2="10" />
					<line x1="60" y1="18" x2="60" y2="8" />
					<line x1="60" y1="18" x2="69" y2="10" />
				</g>
				<!-- Bronze giant astride harbor -->
				<circle cx="60" cy="20" r="3.4" />
				<path d="M 53 25 L 67 25 L 66 37 L 86 52 L 79 52 L 60 40 L 41 52 L 34 52 L 54 37 Z" />
				<!-- Raised torch arm & beacon flame -->
				<path d="M 66 26 L 77 15 L 80 17 L 68 30 Z" />
				<path d="M 79 14 Q 82 7 85 13 Q 83 16 79 14 Z" fill="#ffe27a" stroke="none" />
			{:else if wonderId === "great_lighthouse"}
				<!-- Beacon rays -->
				<polygon points="60,16 10,8 10,25" fill={pal.glow} opacity="0.2" stroke="none" />
				<polygon points="60,16 110,8 110,25" fill={pal.glow} opacity="0.2" stroke="none" />
				<!-- Rocky island & waves -->
				<path d="M 28 62 Q 60 52 92 62 Z" fill={pal.hill} stroke={pal.ink} />
				<!-- Three stepped Pharos tiers -->
				<polygon points="44,58 47,36 73,36 76,58" />
				<polygon points="49,36 52,22 68,22 71,36" />
				<rect x="54" y="13" width="12" height="9" />
				<!-- Lantern opening & flame -->
				<rect x="56.5" y="15" width="7" height="6" fill={pal.hill} stroke="none" />
				<path d="M 60 11 Q 63 15 60 19 Q 57 15 60 11 Z" fill="#ffe484" stroke="none" />
				<!-- Dome cap -->
				<path d="M 53 13 Q 60 7 67 13 Z" />
			{:else if wonderId === "apadana"}
				<!-- Elevated Persepolis plinth & double ceremonial stairs -->
				<rect x="16" y="48" width="88" height="13" />
				<polygon points="36,61 48,48 72,48 84,61" fill={pal.hi} opacity="0.85" />
				<!-- Row of tall fluted Persian columns -->
				{#each [24, 38, 52, 66, 80, 94] as cx (cx)}
					<rect x={cx - 2.2} y="20" width="4.4" height="28" />
					<path d={`M ${cx - 5} 18 L ${cx + 5} 18 L ${cx + 3} 21 L ${cx - 3} 21 Z`} />
				{/each}
				<!-- Architrave beam -->
				<rect x="18" y="15" width="84" height="3.5" rx="0.8" />
			{:else if wonderId === "great_zimbabwe"}
				<!-- Conical dry-stone tower rising inside enclosure -->
				<path d="M 51 54 L 55 15 Q 60 13 65 15 L 69 54 Z" />
				<!-- Sweeping concentric dry-stone enclosure walls -->
				<path d="M 14 62 L 14 38 Q 36 33 52 38 L 52 62 Z" opacity="0.92" />
				<path d="M 68 62 L 68 38 Q 88 33 106 38 L 106 62 Z" opacity="0.92" />
				<path d="M 24 62 L 24 45 Q 60 39 96 45 L 96 62 Z" />
				<!-- Chevron stone course motif -->
				<polyline
					points="28,51 34,48 40,51 46,48 52,51 58,48 64,51 70,48 76,51 82,48 88,51 92,48"
					fill="none"
					stroke={pal.hill}
					stroke-width="1.2"
					opacity="0.7"
				/>
			{:else if wonderId === "kilwa_kisiwani"}
				<!-- Coastal water waves -->
				<rect x="0" y="57" width="120" height="15" fill={pal.skyTop} opacity="0.6" stroke="none" />
				<!-- Coral-stone hall & clustered Swahili domes -->
				<rect x="18" y="37" width="84" height="20" />
				<path d="M 20 37 Q 28 24 36 37 Z" />
				<path d="M 35 37 Q 44 21 53 37 Z" />
				<path d="M 50 37 Q 60 17 70 37 Z" />
				<path d="M 67 37 Q 76 21 85 37 Z" />
				<path d="M 84 37 Q 92 24 100 37 Z" />
				<!-- Pointed coastal arcade arches -->
				<g fill={pal.hill} stroke="none" opacity="0.68">
					{#each [24, 38, 53, 68, 82] as ax (ax)}
						<path d={`M ${ax} 57 L ${ax} 46 Q ${ax + 5} 40 ${ax + 10} 46 L ${ax + 10} 57 Z`} />
					{/each}
				</g>
			{:else if wonderId === "machu_picchu"}
				<!-- Huayna Picchu dramatic peak -->
				<polygon points="48,54 74,10 92,26 112,56" fill={pal.hill} opacity="0.72" stroke={pal.ink} />
				<polygon points="8,58 30,22 52,52" fill={pal.hill} opacity="0.58" stroke={pal.ink} />
				<!-- Stepped Incan stone agricultural terraces -->
				<path d="M 10 62 L 24 44 L 88 44 L 104 62 Z" />
				<line x1="18" y1="50" x2="94" y2="50" stroke={pal.hill} stroke-width="1.3" />
				<line x1="14" y1="56" x2="100" y2="56" stroke={pal.hill} stroke-width="1.3" />
				<!-- Gabled stone temples on ridge -->
				<polygon points="30,44 30,34 37,29 44,34 44,44" />
				<polygon points="49,44 49,32 58,26 67,32 67,44" />
				<rect x="55" y="36" width="6" height="8" fill={pal.hill} stroke="none" />
			{:else if wonderId === "big_ben"}
				<!-- Palace of Westminster low silhouette -->
				<rect x="12" y="46" width="44" height="16" opacity="0.82" />
				<rect x="74" y="48" width="34" height="14" opacity="0.82" />
				<!-- Elizabeth Tower shaft & Gothic spire -->
				<rect x="50" y="24" width="20" height="38" />
				<polygon points="48,24 60,6 72,24" />
				<rect x="48" y="23" width="24" height="3" />
				<!-- Illuminated clock face -->
				<circle cx="60" cy="34" r="6.5" fill={pal.skyTop} stroke={pal.hi} stroke-width="1.2" />
				<line x1="60" y1="34" x2="60" y2="29.5" stroke={pal.hi} stroke-width="1.2" />
				<line x1="60" y1="34" x2="64" y2="34" stroke={pal.hi} stroke-width="1.2" />
			{:else if wonderId === "estadio_do_maracana"}
				<!-- Floodlight glow -->
				<ellipse cx="60" cy="27" rx="34" ry="9" fill={pal.glow} opacity="0.28" stroke="none" />
				<!-- Sweeping elliptical stadium bowl -->
				<path d="M 14 40 Q 60 28 106 40 L 100 58 Q 60 65 20 58 Z" />
				<!-- Cantilevered canopy rim -->
				<ellipse cx="60" cy="39" rx="46" ry="9" fill={pal.skyMid} stroke={pal.hi} stroke-width="1.8" />
				<ellipse cx="60" cy="39" rx="30" ry="4.5" fill="#2c7a4b" opacity="0.72" stroke="none" />
				<!-- Structural vertical ribs -->
				<g stroke={pal.hill} stroke-width="1.1" opacity="0.7">
					<line x1="28" y1="45" x2="30" y2="59" />
					<line x1="44" y1="47" x2="45" y2="61" />
					<line x1="60" y1="48" x2="60" y2="62" />
					<line x1="76" y1="47" x2="75" y2="61" />
					<line x1="92" y1="45" x2="90" y2="59" />
				</g>
			{:else if wonderId === "orszaghaz"}
				<!-- Danube river -->
				<rect x="0" y="57" width="120" height="15" fill={pal.skyTop} opacity="0.6" stroke="none" />
				<!-- Symmetric Parliament wings -->
				<rect x="12" y="41" width="96" height="16" />
				<!-- Flanking Gothic spires -->
				<polygon points="22,41 25,24 28,41" />
				<polygon points="36,41 39,27 42,41" />
				<polygon points="78,41 81,27 84,41" />
				<polygon points="92,41 95,24 98,41" />
				<!-- Tall Neo-Gothic central dome & lantern -->
				<path d="M 48 41 C 48 25 54 18 60 14 C 66 18 72 25 72 41 Z" />
				<line x1="60" y1="7" x2="60" y2="15" stroke={pal.hi} stroke-width="1.4" />
				<!-- Facade arches -->
				<g fill={pal.hill} stroke="none" opacity="0.62">
					{#each [18, 28, 38, 48, 58, 68, 78, 88, 98] as ax (ax)}
						<rect x={ax} y="47" width="4" height="9" rx="2" />
					{/each}
				</g>
			{:else if wonderId === "petra"}
				<!-- Framing Siq canyon cliff walls -->
				<path d="M 0 0 L 28 0 L 24 66 L 0 66 Z" fill={pal.hill} opacity="0.88" stroke="none" />
				<path d="M 92 0 L 120 0 L 120 66 L 96 66 Z" fill={pal.hill} opacity="0.88" stroke="none" />
				<!-- Al-Khazneh rock-cut Treasury facade -->
				<rect x="30" y="38" width="60" height="24" />
				<polygon points="28,38 60,28 92,38" />
				<!-- Upper broken pediment & central tholos urn -->
				<rect x="34" y="18" width="14" height="16" />
				<rect x="72" y="18" width="14" height="16" />
				<rect x="54" y="17" width="12" height="17" />
				<path d="M 53 17 Q 60 10 67 17 Z" />
				<circle cx="60" cy="10" r="2.2" />
				<!-- Lower columns & dark sanctuary portal -->
				<g fill={pal.hill} stroke="none" opacity="0.72">
					<rect x="36" y="42" width="5" height="20" />
					<rect x="46" y="42" width="5" height="20" />
					<rect x="56" y="45" width="8" height="17" />
					<rect x="69" y="42" width="5" height="20" />
					<rect x="79" y="42" width="5" height="20" />
				</g>
			{:else if wonderId === "terracotta_army"}
				<!-- Flanking ranked warriors (depth layer) -->
				<g opacity="0.58">
					<circle cx="32" cy="24" r="4" />
					<path d="M 24 30 L 40 30 L 42 58 L 22 58 Z" />
					<circle cx="88" cy="24" r="4" />
					<path d="M 80 30 L 96 30 L 98 58 L 78 58 Z" />
				</g>
				<!-- Central Qin general silhouette + halberd + shield -->
				<circle cx="60" cy="18" r="5" />
				<rect x="56" y="11" width="8" height="3" rx="1" />
				<path d="M 48 25 L 72 25 L 75 61 L 45 61 Z" />
				<!-- Lamellar armor bands -->
				<line x1="49" y1="34" x2="71" y2="34" stroke={pal.hill} stroke-width="1.2" />
				<line x1="48" y1="42" x2="72" y2="42" stroke={pal.hill} stroke-width="1.2" />
				<!-- Spear / halberd -->
				<line x1="77" y1="10" x2="77" y2="61" stroke={pal.hi} stroke-width="1.6" />
				<polygon points="77,7 82,15 77,17" fill={pal.hi} />
			{:else if wonderId === "jebel_barkal"}
				<!-- Sheer flat-topped Nubian mesa -->
				<path d="M 10 62 L 22 22 L 72 22 L 78 62 Z" opacity="0.92" />
				<!-- Iconic freestanding pinnacle spire (Uraeus rock) -->
				<path d="M 80 62 L 85 16 Q 90 11 93 18 L 97 62 Z" />
				<!-- Ancient Amun temple pylon at base -->
				<polygon points="34,62 37,46 50,46 53,62" fill={pal.hi} />
				<polygon points="56,62 59,46 72,46 75,62" fill={pal.hi} />
				<rect x="50" y="52" width="8" height="10" fill={pal.hill} stroke="none" />
			{:else if wonderId === "alhambra"}
				<!-- Fortress watchtower (Torre de la Vela) on left -->
				<rect x="18" y="18" width="22" height="44" />
				<rect x="16" y="14" width="5" height="4" />
				<rect x="24" y="14" width="5" height="4" />
				<rect x="32" y="14" width="5" height="4" />
				<!-- Nasrid palace pavilion & Moorish horseshoe arcade -->
				<rect x="40" y="34" width="62" height="28" />
				<polygon points="38,34 71,24 104,34" />
				<!-- Three horseshoe arches -->
				<g fill={pal.hill} stroke="none" opacity="0.72">
					<path d="M 48 62 L 48 48 A 5 5 0 1 1 58 48 L 58 62 Z" />
					<path d="M 66 62 L 66 48 A 5 5 0 1 1 76 48 L 76 62 Z" />
					<path d="M 84 62 L 84 48 A 5 5 0 1 1 94 48 L 94 62 Z" />
				</g>
			{:else if wonderId === "huey_teocalli"}
				<!-- Lake Texcoco ripples -->
				<rect x="0" y="57" width="120" height="15" fill={pal.skyTop} opacity="0.62" stroke="none" />
				<!-- Stepped Aztec Great Temple -->
				<rect x="16" y="50" width="88" height="8" />
				<rect x="23" y="42" width="74" height="8" />
				<rect x="30" y="34" width="60" height="8" />
				<rect x="36" y="26" width="48" height="8" />
				<!-- Twin summit shrines -->
				<rect x="39" y="15" width="17" height="11" />
				<rect x="64" y="15" width="17" height="11" />
				<rect x="45" y="19" width="5" height="7" fill={pal.hill} stroke="none" />
				<rect x="70" y="19" width="5" height="7" fill={pal.hill} stroke="none" />
				<!-- Twin parallel staircases -->
				<polygon points="40,58 44,26 52,26 55,58" fill={pal.hi} />
				<polygon points="65,58 68,26 76,26 80,58" fill={pal.hi} />
			{:else if wonderId === "venetian_arsenal"}
				<!-- Canal water -->
				<rect x="0" y="56" width="120" height="16" fill={pal.skyTop} opacity="0.65" stroke="none" />
				<!-- Twin fortified brick canal towers -->
				<rect x="20" y="20" width="24" height="38" />
				<rect x="76" y="20" width="24" height="38" />
				<!-- Crenellations -->
				{#each [20, 28, 36, 76, 84, 92] as cx (cx)}
					<rect x={cx} y="16" width="5" height="4" />
				{/each}
				<!-- Connecting canal arch & portcullis -->
				<path d="M 44 40 Q 60 28 76 40 L 76 46 Q 60 36 44 46 Z" />
				<!-- Ship mast in background -->
				<line x1="60" y1="16" x2="60" y2="54" stroke={pal.hi} stroke-width="1.2" opacity="0.7" />
				<polygon points="60,20 71,30 60,32" fill={pal.hi} opacity="0.45" stroke="none" />
			{:else if wonderId === "ruhr_valley"}
				<!-- Rising industrial smoke plumes -->
				<circle cx="80" cy="11" r="4" fill={pal.hi} opacity="0.22" stroke="none" />
				<circle cx="87" cy="8" r="5" fill={pal.hi} opacity="0.16" stroke="none" />
				<circle cx="96" cy="12" r="4.5" fill={pal.hi} opacity="0.18" stroke="none" />
				<!-- Tall twin smokestacks -->
				<polygon points="74,56 76,16 81,16 83,56" />
				<polygon points="88,56 90,20 95,20 97,56" />
				<!-- Sawtooth foundry hall & blast furnace -->
				<polygon points="14,58 14,36 28,28 28,36 42,28 42,36 56,28 56,58" />
				<rect x="56" y="34" width="20" height="24" />
				<!-- Glowing furnace windows -->
				<g fill="#ffb75e" stroke="none" opacity="0.85">
					<rect x="20" y="44" width="6" height="8" />
					<rect x="34" y="44" width="6" height="8" />
					<rect x="48" y="44" width="6" height="8" />
				</g>
			{:else if wonderId === "pentagon"}
				<!-- Isometric 5-sided citadel (tilted perspective for architectural grandeur) -->
				<polygon points="60,12 100,32 86,60 34,60 20,32" />
				<polygon points="60,21 88,35 78,53 42,53 32,35" fill={pal.skyMid} stroke={pal.hi} stroke-width="1.2" />
				<polygon points="60,29 76,37 70,48 50,48 44,37" fill={pal.ink} opacity="0.85" />
				<polygon points="60,34 68,38 65,44 55,44 52,38" fill={pal.hill} stroke="none" />
				<!-- Radial spokes -->
				<g stroke={pal.hill} stroke-width="1" opacity="0.65">
					<line x1="60" y1="12" x2="60" y2="34" />
					<line x1="100" y1="32" x2="68" y2="38" />
					<line x1="20" y1="32" x2="52" y2="38" />
					<line x1="86" y1="60" x2="65" y2="44" />
					<line x1="34" y1="60" x2="55" y2="44" />
				</g>
			{:else if wonderId === "statue_of_liberty"}
				<!-- Pedestal -->
				<polygon points="44,64 48,46 72,46 76,64" />
				<rect x="47" y="44" width="26" height="3" />
				<!-- Robed figure -->
				<path d="M 54 44 L 56 26 L 64 26 L 66 44 Z" />
				<!-- Crown rays & head -->
				<circle cx="60" cy="22" r="3" />
				<g stroke={pal.hi} stroke-width="0.9">
					<line x1="60" y1="21" x2="53" y2="16" />
					<line x1="60" y1="21" x2="56" y2="14" />
					<line x1="60" y1="21" x2="60" y2="13" />
					<line x1="60" y1="21" x2="64" y2="14" />
					<line x1="60" y1="21" x2="67" y2="16" />
				</g>
				<!-- Raised torch arm & glowing flame -->
				<path d="M 63 26 L 71 14 L 74 15 L 65 29 Z" />
				<path d="M 73 7 Q 77 12 73 15 Q 69 12 73 7 Z" fill="#ffe27a" stroke="none" />
			{:else if wonderId === "oracle"}
				<!-- Prophetic Delphi sunburst -->
				<circle cx="60" cy="24" r="10" fill={pal.glow} opacity="0.34" stroke="none" />
				<g stroke={pal.glow} stroke-width="1" opacity="0.45">
					<line x1="60" y1="24" x2="26" y2="10" />
					<line x1="60" y1="24" x2="94" y2="10" />
					<line x1="60" y1="24" x2="60" y2="4" />
					<line x1="60" y1="24" x2="36" y2="6" />
					<line x1="60" y1="24" x2="84" y2="6" />
				</g>
				<!-- Parnassus mountain terrace -->
				<path d="M 10 64 Q 60 50 110 64 L 110 72 L 10 72 Z" fill={pal.hill} stroke={pal.ink} />
				<!-- Classical Doric temple -->
				<rect x="28" y="52" width="64" height="5" />
				{#each [34, 45, 56, 64, 75, 86] as cx (cx)}
					<rect x={cx - 2} y="30" width="4" height="22" />
				{/each}
				<polygon points="24,30 60,16 96,30" />
			{:else if wonderId === "great_library"}
				<!-- Grand Hellenistic steps & portico -->
				<rect x="14" y="55" width="92" height="6" />
				<rect x="20" y="51" width="80" height="4" />
				<!-- Fluted Ionic columns -->
				{#each [26, 39, 52, 68, 81, 94] as cx (cx)}
					<rect x={cx - 2.3} y="26" width="4.6" height="25" />
				{/each}
				<!-- Grand pediment with scroll emblem -->
				<polygon points="16,26 60,11 104,26" />
				<circle cx="60" cy="20" r="3" fill={pal.skyMid} stroke={pal.hi} stroke-width="0.9" />
				<!-- Scroll doorway motif -->
				<rect x="56" y="37" width="8" height="14" fill={pal.hill} stroke="none" opacity="0.65" />
			{:else if wonderId === "pyramids"}
				<!-- Trio of Giza pyramids with sunlit/shadowed facets -->
				<!-- Left Khafre -->
				<polygon points="8,60 34,24 58,60" />
				<polygon points="34,24 58,60 44,60" fill={pal.hill} opacity="0.35" stroke="none" />
				<!-- Center Great Pyramid of Khufu -->
				<polygon points="34,62 66,14 98,62" />
				<polygon points="66,14 98,62 78,62" fill={pal.hill} opacity="0.38" stroke="none" />
				<!-- Right Menkaure -->
				<polygon points="74,62 94,35 114,62" />
				<polygon points="94,35 114,62 102,62" fill={pal.hill} opacity="0.35" stroke="none" />
			{:else if wonderId === "porcelain_tower"}
				<!-- Nine-tiered slender Nanjing pagoda -->
				<line x1="60" y1="6" x2="60" y2="14" stroke={pal.hi} stroke-width="1.4" />
				{#each [
					{ y: 14, w: 12 },
					{ y: 21, w: 18 },
					{ y: 28, w: 24 },
					{ y: 35, w: 30 },
					{ y: 42, w: 36 },
					{ y: 49, w: 42 },
					{ y: 56, w: 48 },
				] as tier (tier.y)}
					<rect x={60 - tier.w * 0.36} y={tier.y} width={tier.w * 0.72} height="6.5" />
					<path
						d={`M ${60 - tier.w * 0.56} ${tier.y + 1.5} Q 60 ${tier.y - 1.5} ${60 + tier.w * 0.56} ${tier.y + 1.5} L ${60 + tier.w * 0.44} ${tier.y + 3} L ${60 - tier.w * 0.44} ${tier.y + 3} Z`}
					/>
				{/each}
			{:else if wonderId === "potala_palace"}
				<!-- Marpo Ri hillside -->
				<path d="M 6 66 Q 38 40 60 36 Q 88 38 114 66 L 114 72 L 6 72 Z" fill={pal.hill} stroke={pal.ink} />
				<!-- White Palace lower tiers -->
				<polygon points="22,58 26,38 94,38 98,58" />
				<!-- Red Palace upper citadel -->
				<polygon points="36,38 40,21 80,21 84,38" fill={pal.hi} />
				<!-- Golden Tibetan pavilion roofs -->
				<path d="M 38 21 L 46 15 L 54 21 Z" />
				<path d="M 52 21 L 60 13 L 68 21 Z" />
				<path d="M 66 21 L 74 15 L 82 21 Z" />
				<!-- Slit fortress windows -->
				<g fill={pal.hill} stroke="none" opacity="0.65">
					{#each [32, 42, 52, 62, 72, 82] as wx (wx)}
						<rect x={wx} y="44" width="4" height="5" />
					{/each}
				</g>
			{:else if wonderId === "university_of_sankore"}
				<!-- Adobe courtyard walls -->
				<rect x="16" y="45" width="88" height="16" />
				<!-- Iconic Sudano-Sahelian stepped adobe pyramidal minaret -->
				<polygon points="42,58 50,15 70,15 78,58" />
				<path d="M 50 15 Q 60 9 70 15 Z" />
				<!-- Protruding timber toron beams -->
				<g stroke={pal.hill} stroke-width="1.4" stroke-linecap="round">
					<line x1="45" y1="25" x2="75" y2="25" />
					<line x1="42" y1="33" x2="78" y2="33" />
					<line x1="39" y1="41" x2="81" y2="41" />
					<line x1="22" y1="50" x2="36" y2="50" />
					<line x1="84" y1="50" x2="98" y2="50" />
				</g>
			{:else if wonderId === "kremlin"}
				<!-- Fortified brick wall with swallowtail battlements -->
				<rect x="12" y="46" width="96" height="16" />
				<!-- Central tall Spasskaya-style spire & clustered onion domes -->
				<rect x="52" y="24" width="16" height="24" />
				<polygon points="50,24 60,7 70,24" />
				<!-- Flanking onion domes -->
				<rect x="28" y="34" width="14" height="14" />
				<path d="M 27 34 C 26 24 31 20 35 16 C 39 20 44 24 43 34 Z" />
				<rect x="78" y="34" width="14" height="14" />
				<path d="M 77 34 C 76 24 81 20 85 16 C 89 20 94 24 93 34 Z" />
				<!-- Gate arch -->
				<path d="M 55 62 L 55 52 A 5 5 0 0 1 65 52 L 65 62 Z" fill={pal.hill} stroke="none" />
			{:else if wonderId === "oxford_university"}
				<!-- Flanking dreaming Gothic spires -->
				<polygon points="24,56 29,14 34,56" opacity="0.88" />
				<polygon points="86,56 91,18 96,56" opacity="0.88" />
				<!-- Radcliffe Camera classical rotunda & dome -->
				<rect x="42" y="34" width="36" height="24" />
				<path d="M 43 34 C 44 19 52 15 60 14 C 68 15 76 19 77 34 Z" />
				<rect x="57" y="9" width="6" height="6" />
				<!-- Rotunda columns -->
				<g fill={pal.hill} stroke="none" opacity="0.62">
					<rect x="48" y="40" width="4" height="14" />
					<rect x="58" y="40" width="4" height="14" />
					<rect x="68" y="40" width="4" height="14" />
				</g>
			{:else if wonderId === "amundsen_scott"}
				<!-- Polar aurora ribbon -->
				<path
					d="M 10 20 Q 42 8 68 18 T 112 12"
					fill="none"
					stroke="#8ab49d"
					stroke-width="2.5"
					opacity="0.48"
				/>
				<!-- Snowdrift horizon -->
				<path d="M 0 56 Q 35 50 72 56 T 120 53 L 120 72 L 0 72 Z" fill={pal.ink} opacity="0.32" stroke="none" />
				<!-- Geodesic radar dome on right -->
				<path d="M 84 54 A 12 12 0 0 1 108 54 Z" opacity="0.88" />
				<!-- Aerodynamic elevated polar station on steel stilts -->
				<polygon points="18,36 74,34 80,44 16,44" />
				<line x1="24" y1="44" x2="24" y2="56" stroke={pal.hi} stroke-width="1.6" />
				<line x1="40" y1="44" x2="40" y2="56" stroke={pal.hi} stroke-width="1.6" />
				<line x1="56" y1="44" x2="56" y2="56" stroke={pal.hi} stroke-width="1.6" />
				<line x1="72" y1="44" x2="72" y2="56" stroke={pal.hi} stroke-width="1.6" />
				<!-- Warm glowing station windows -->
				<rect x="24" y="38" width="44" height="3" fill="#ffe794" stroke="none" opacity="0.9" />
			{:else}
				<!-- Fallback classical monument -->
				<rect x="26" y="52" width="68" height="8" />
				<rect x="34" y="28" width="6" height="24" />
				<rect x="57" y="28" width="6" height="24" />
				<rect x="80" y="28" width="6" height="24" />
				<polygon points="24,28 60,12 96,28" />
			{/if}
		</g>

		<!-- Subtle gilded vignette frame inside SVG -->
		<rect
			x="1.5"
			y="1.5"
			width="117"
			height="69"
			rx="5"
			fill="none"
			stroke={pal.hi}
			stroke-opacity="0.35"
			stroke-width="1"
		/>
	</svg>
</div>

<style>
	.cnd-wonder-art {
		position: relative;
		overflow: hidden;
		flex-shrink: 0;
		border-radius: 7px;
		border: 1px solid color-mix(in srgb, var(--w-col, var(--cnd-gold)) 45%, var(--cnd-border));
		box-shadow:
			inset 0 0 0 1px rgba(255, 240, 198, 0.14),
			0 2px 6px rgba(0, 0, 0, 0.28);
	}

	.cnd-wa-md {
		width: 102px;
		height: 62px;
	}

	.cnd-wa-sm {
		width: 44px;
		height: 28px;
		border-radius: 5px;
	}

	.cnd-wa-xs {
		width: 34px;
		height: 22px;
		border-radius: 4px;
	}

	.cnd-wonder-art svg {
		display: block;
	}
</style>
