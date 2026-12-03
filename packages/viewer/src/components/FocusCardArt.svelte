<script lang="ts">
	import type { FocusType } from "civ-new-dawn-engine";

	interface Props {
		focusType: FocusType;
	}

	let { focusType }: Props = $props();
	const uid = $props.id();

	// A small atlas of places, rather than symbols: each plate shares the same
	// limestone, sea-green shadows and copperplate finish as the game table.
	const PALETTES: Record<
		FocusType,
		{ sky: string; horizon: string; distant: string; middle: string; land: string; sun: string }
	> = {
		culture: { sky: "#77556d", horizon: "#d2a69b", distant: "#9c888e", middle: "#647c74", land: "#294c49", sun: "#f2d9bd" },
		economy: { sky: "#ad8651", horizon: "#e4caa0", distant: "#a4a28a", middle: "#6e9790", land: "#294e50", sun: "#f1dfb8" },
		growth: { sky: "#788e76", horizon: "#d0d5ae", distant: "#98ac8c", middle: "#6d8d70", land: "#365b4b", sun: "#e9dfba" },
		industry: { sky: "#ab7160", horizon: "#e4b79a", distant: "#aa9b84", middle: "#718980", land: "#31524e", sun: "#f3d9b8" },
		military: { sky: "#875459", horizon: "#cb9a87", distant: "#9a8182", middle: "#667b77", land: "#304c4a", sun: "#edcbb2" },
		science: { sky: "#344f69", horizon: "#91a7ad", distant: "#718991", middle: "#476b71", land: "#213f47", sun: "#eee4c9" },
	};

	const pal = $derived(PALETTES[focusType]);
	const stone = "#eee3cb";
	const stoneShade = "#b8baa4";
	const ink = "#244643";
	const brass = "#b99b6c";
</script>

<div class="cnd-focus-art" data-focus-art={focusType} aria-hidden="true">
	<svg viewBox="0 0 180 80" width="100%" height="100%" preserveAspectRatio="xMidYMid slice">
		<defs>
			<linearGradient id={`fa-sky-${uid}`} x1="0" y1="0" x2="0" y2="1">
				<stop offset="0%" stop-color={pal.sky} />
				<stop offset="100%" stop-color={pal.horizon} />
			</linearGradient>
			<linearGradient id={`fa-stone-${uid}`} x1="0" y1="0" x2="0.25" y2="1">
				<stop offset="0%" stop-color="#f5ebd6" />
				<stop offset="100%" stop-color="#cecfb7" />
			</linearGradient>
			<linearGradient id={`fa-water-${uid}`} x1="0" y1="0" x2="0" y2="1">
				<stop offset="0%" stop-color={pal.middle} />
				<stop offset="100%" stop-color={pal.land} />
			</linearGradient>
			<pattern id={`fa-etch-${uid}`} width="4" height="4" patternUnits="userSpaceOnUse">
				<path d="M0 3.5H4" stroke="#fff7e2" stroke-width="0.3" opacity="0.1" />
			</pattern>
		</defs>

		<rect width="180" height="80" fill={`url(#fa-sky-${uid})`} />

		{#if focusType === "culture"}
			<!-- The acropolis: pale colonnades against a plum evening sky. -->
			<circle cx="137" cy="22" r="14" fill={pal.sun} opacity="0.9" />
			<circle cx="137" cy="22" r="18" fill="none" stroke={pal.sun} stroke-width="0.45" opacity="0.45" />
			<path d="M0 45L24 35L41 40L68 28L103 43L131 35L158 41L180 33V80H0Z" fill={pal.distant} />
			<path d="M0 57Q31 40 61 48T117 46Q146 42 180 53V80H0Z" fill={pal.middle} />
			<path d="M123 49H152V45H162V51H180V63H123Z" fill={ink} opacity="0.3" />
			<path d="M49 32H120V61H49Z" fill={ink} />
			<path d="M120 32L131 38V62H120Z" fill="#809283" />
			<path d="M43 29L84 10L126 29Z" fill={stone} />
			<path d="M53 27L84 14L114 27Z" fill="#a7a58d" />
			<path d="M60 26L84 17L107 26Z" fill="#d9cdb1" />
			<path d="M84 18V25M74 22L77 25M94 22L91 25" fill="none" stroke={stone} stroke-width="1" />
			<circle cx="84" cy="23" r="2" fill={stone} />
			<path d="M43 29H126V33H43Z" fill={stone} />
			<path d="M44 31H126" stroke={brass} stroke-width="0.8" />
			{#each [50, 63, 76, 89, 102, 115] as x (x)}
				<g transform={`translate(${x} 34)`}>
					<path d="M0 0H7L6 24H1Z" fill={`url(#fa-stone-${uid})`} />
					<path d="M5.5 2L5 24" stroke="#8f9b88" stroke-width="1.1" />
					<path d="M2 3V23" stroke="#fff3d9" stroke-width="0.6" />
					<path d="M-1 0H8M-1 25H8" stroke={stone} stroke-width="2" />
				</g>
			{/each}
			<path d="M46 59H127V62H46Z M40 63H132V66H40Z M34 67H138V70H34Z" fill={stone} />
			<path d="M40 66H132M34 70H138" stroke={stoneShade} stroke-width="1" />
			<path d="M19 62V40M29 63V46M156 65V47" stroke={ink} stroke-width="1.5" />
			<path d="M19 26C11 42 12 53 19 57C26 53 26 41 19 26Z M29 37C23 48 24 57 29 59C35 55 34 47 29 37Z" fill={ink} />
			<path d="M156 35C150 45 150 55 156 59C162 55 162 44 156 35Z" fill={pal.land} />
			<path d="M0 67Q18 61 35 71Q70 75 102 73Q145 67 180 61V80H0Z" fill={pal.land} />
			<path d="M37 74Q71 77 103 75M140 72L166 67" fill="none" stroke={stoneShade} stroke-width="0.6" opacity="0.5" />

		{:else if focusType === "economy"}
			<!-- A merchant vessel arriving at a limestone harbour. -->
			<circle cx="38" cy="23" r="14" fill={pal.sun} />
			<path d="M0 42L18 37L35 42L57 34L75 43L104 38L129 43L151 33L180 38V61H0Z" fill={pal.distant} />
			<path d="M0 46Q26 42 50 46T105 46T180 44V80H0Z" fill={`url(#fa-water-${uid})`} />
			<path d="M129 43H139V36H149V30H161V38H180V55H129Z" fill={stoneShade} />
			<path d="M140 37H148V49H140Z M151 32H159V49H151Z M163 39H173V49H163Z" fill={stone} />
			<path d="M143 41H145V45H143Z M154 36H156V40H154Z M166 42H169V46H166Z" fill={ink} />
			<path d="M152 30L155 25L159 30Z" fill="#9d7560" />
			<path d="M171 19H177L179 49H168Z" fill={`url(#fa-stone-${uid})`} />
			<path d="M170 17H178V21H170Z M173 11H175V16H173Z" fill={ink} />
			<path d="M168 17L174 12L180 17Z" fill="#8f6954" />
			<path d="M129 49H180V55H129Z" fill={ink} />
			<path d="M133 53H180" stroke={stone} stroke-width="1" opacity="0.5" />
			<path d="M60 54L129 51L119 62H72Z" fill="#674e3d" />
			<path d="M63 54L126 52L122 56L67 58Z" fill="#c39a6f" />
			<path d="M72 60L118 59" stroke={stone} stroke-width="0.6" opacity="0.7" />
			<path d="M94 11V54M75 26V54M123 52L138 44" stroke={ink} stroke-width="1.5" />
			<path d="M97 15Q113 24 121 44L97 46Z" fill={stone} />
			<path d="M92 17Q76 26 77 44L92 46Z" fill="#e6dcc0" />
			<path d="M72 29Q62 34 57 48L72 47Z" fill="#d2c8a9" />
			<path d="M99 18Q104 33 101 44M89 22Q82 33 81 42" fill="none" stroke="#b8b79c" stroke-width="0.8" />
			<path d="M94 11L105 14L94 17Z" fill="#975d50" />
			<path d="M77 28L94 11L123 50M58 48L75 27" fill="none" stroke={ink} stroke-width="0.55" opacity="0.55" />
			<path d="M43 58H57M81 66H125M22 65H62M136 61H162M122 71H171M50 72H90M6 54H31" stroke={stone} stroke-width="0.7" opacity="0.45" />
			<path d="M3 62Q20 57 30 63L41 80H0Z" fill={pal.land} />
			<path d="M0 66L19 64L29 69L4 72Z" fill="#718d7a" />
			<path d="M52 18L55 16L58 18M60 23L62 21L65 23" fill="none" stroke={ink} stroke-width="0.7" opacity="0.7" />

		{:else if focusType === "growth"}
			<!-- Irrigated terraces and an aqueduct across a green valley. -->
			<circle cx="131" cy="21" r="13" fill={pal.sun} opacity="0.95" />
			<path d="M0 42L24 27L45 37L73 23L94 40L117 30L138 39L162 25L180 35V80H0Z" fill={pal.distant} />
			<path d="M0 53Q30 34 63 48Q103 36 138 49Q163 40 180 44V80H0Z" fill={pal.middle} />
			<path d="M23 32H139V37H23Z" fill={stone} />
			<path d="M23 35H139" stroke={brass} stroke-width="0.8" />
			{#each [26, 42, 58, 74, 90, 106, 122] as x (x)}
				<g transform={`translate(${x} 37)`}>
					<path d="M0 22V0H16V22H12V10A4 4 0 0 0 4 10V22Z" fill={`url(#fa-stone-${uid})`} />
					<path d="M2 21V10A6 6 0 0 1 14 10V21" fill="none" stroke="#a5af98" stroke-width="0.7" />
					<path d="M7 1V4M2 5L4 6M12 6L14 5" stroke={stoneShade} stroke-width="0.7" />
				</g>
			{/each}
			<path d="M0 60Q41 44 78 57T153 57L180 54V80H0Z" fill="#819266" />
			<path d="M0 66Q39 50 79 63T156 63L180 60" fill="none" stroke="#bdc096" stroke-width="3" />
			<path d="M0 73Q40 57 80 70T160 70L180 67" fill="none" stroke="#496c50" stroke-width="5" />
			<path d="M0 77Q40 62 80 75T160 76L180 73" fill="none" stroke="#a7af7e" stroke-width="2" />
			<path d="M95 80Q129 69 102 61Q80 52 96 48" fill="none" stroke="#ddd2ad" stroke-width="3" />
			<path d="M146 36H159V47H146Z" fill={stone} />
			<path d="M143 36L152 29L162 36Z" fill="#956f55" />
			<path d="M150 40H154V47H150Z" fill={ink} />
			<path d="M164 47V35M15 61V47" stroke={ink} stroke-width="1.2" />
			<path d="M164 24C158 35 159 42 164 44C169 41 170 34 164 24Z" fill={pal.land} />
			<path d="M8 45Q6 36 15 34Q25 32 27 41Q29 48 20 50Q10 51 8 45Z" fill={pal.land} />
			<path d="M11 41Q16 36 23 40" fill="none" stroke="#759577" stroke-width="1.4" />
			<path d="M8 75L9 70M16 72L17 67M24 70L25 65M33 68L34 63M42 67L43 62" stroke={pal.land} stroke-width="0.8" opacity="0.55" />

		{:else if focusType === "industry"}
			<!-- A stonemason's workshop and mill, with a working lifting crane. -->
			<circle cx="35" cy="23" r="14" fill={pal.sun} opacity="0.9" />
			<path d="M0 45L26 34L52 44L78 29L108 38L135 30L159 42L180 35V80H0Z" fill={pal.distant} />
			<path d="M0 58Q32 47 63 54T121 48Q153 46 180 52V80H0Z" fill={pal.middle} />
			<path d="M145 51Q116 66 138 80H180V55Z" fill={`url(#fa-water-${uid})`} />
			<path d="M54 31H117V62H54Z" fill={`url(#fa-stone-${uid})`} />
			<path d="M117 31L129 37V62H117Z" fill="#899b87" />
			<path d="M101 12H110V28H101Z" fill={stone} />
			<path d="M99 11H112V15H99Z" fill="#d6c6ab" />
			<path d="M47 32L83 14L123 32Z" fill="#87594b" />
			<path d="M48 32L83 18L119 32Z" fill="#b98265" />
			<path d="M57 29H111M67 25H102M78 21H92" stroke="#e1b58b" stroke-width="0.65" opacity="0.7" />
			<path d="M49 32H123V35H49Z" fill={stone} />
			<path d="M64 62V47A8 8 0 0 1 80 47V62Z M92 62V47A8 8 0 0 1 108 47V62Z" fill={ink} />
			<path d="M68 61V48A5 5 0 0 1 73 43M96 61V48A5 5 0 0 1 101 43" fill="none" stroke="#718777" stroke-width="1.2" />
			<path d="M57 40H62M81 39H91M109 40H115M55 51H61M82 50H90M109 51H117M83 58H91" stroke="#a2ad96" stroke-width="0.7" />
			<path d="M30 62V20L61 15M30 32L50 17M25 62H36" fill="none" stroke={ink} stroke-width="2" stroke-linejoin="round" />
			<path d="M55 17V40" stroke={ink} stroke-width="0.9" />
			<path d="M49 39L56 36L63 39L56 42Z" fill={stone} />
			<path d="M49 39V46L56 49V42Z" fill="#b6baa1" />
			<path d="M56 42L63 39V46L56 49Z" fill="#7f9481" />
			<circle cx="125" cy="52" r="14" fill={ink} stroke={brass} stroke-width="2.5" />
			<circle cx="125" cy="52" r="10.8" fill="none" stroke={stoneShade} stroke-width="0.7" />
			<path d="M125 39V65M112 52H138M116 43L134 61M116 61L134 43" stroke={brass} stroke-width="1.5" />
			<circle cx="125" cy="52" r="3" fill={stone} />
			<path d="M0 67Q37 58 65 67Q96 63 118 72L128 80H0Z" fill={pal.land} />
			<path d="M38 61L48 57L59 61L49 65Z M56 67L68 62L79 66L67 71Z M20 69L30 65L40 69L30 73Z" fill={stone} />
			<path d="M38 61V69L49 73V65Z M56 67V74L67 78V71Z M20 69V75L30 79V73Z" fill={stoneShade} />
			<path d="M49 65L59 61V69L49 73Z M67 71L79 66V73L67 78Z M30 73L40 69V75L30 79Z" fill="#718979" />
			<path d="M146 64H165M145 71H176M153 77H170" stroke={stone} stroke-width="0.6" opacity="0.5" />

		{:else if focusType === "military"}
			<!-- A fortified ridge above a winding approach through the hills. -->
			<circle cx="40" cy="24" r="15" fill={pal.sun} opacity="0.9" />
			<path d="M0 46L25 29L48 43L72 26L100 44L128 26L156 39L180 25V80H0Z" fill={pal.distant} />
			<path d="M0 61L25 47L45 53L70 43L98 50L124 43L151 52L180 40V80H0Z" fill={pal.middle} />
			<path d="M28 80L55 59L76 46L118 46L145 61L168 80Z" fill={pal.land} />
			<path d="M60 40H68V44H74V40H81V44H111V40H118V44H124V40H132V59H60Z" fill={`url(#fa-stone-${uid})`} />
			<path d="M83 18H107V53H83Z" fill={`url(#fa-stone-${uid})`} />
			<path d="M107 20L115 24V53H107Z" fill="#87988b" />
			<path d="M81 15H87V19H92V15H98V19H103V15H109V23H81Z" fill={stone} />
			<path d="M83 25H107" stroke={brass} stroke-width="0.9" />
			<path d="M92 30A3 3 0 0 1 98 30V38H92Z" fill={ink} />
			<path d="M93 29V37" stroke="#8fa28d" stroke-width="0.7" />
			<path d="M53 33H59V37H64V33H70V59H53Z" fill={stone} />
			<path d="M124 31H130V35H135V31H141V59H124Z" fill={stone} />
			<path d="M62 43H65V50H62Z M130 41H133V48H130Z" fill={ink} />
			<path d="M87 59V51A8 8 0 0 1 103 51V59Z" fill={ink} />
			<path d="M90 59V51A5 5 0 0 1 100 51V59" fill="none" stroke="#788c7a" stroke-width="0.8" />
			<path d="M94 15V4" stroke={ink} stroke-width="1.2" />
			<path d="M95 5L110 7L104 10L95 10Z" fill="#b97a65" />
			<path d="M55 55H84M106 55H139M71 48H81M108 48H122M85 40H91M99 40H107M87 31H91M99 31H105" stroke="#a2ac96" stroke-width="0.7" />
			<path d="M95 59Q116 65 98 69Q78 74 87 80" fill="none" stroke="#c5bf9e" stroke-width="4" />
			<path d="M0 74Q17 64 41 66L61 80H0Z M136 80Q154 63 180 62V80Z" fill="#284541" />
			<path d="M22 69L27 56L31 69Z M155 68L159 52L164 68Z M165 66L169 56L173 66Z" fill={ink} />
			<path d="M61 65L73 59M120 62L134 68M52 73L65 67" stroke="#7b9680" stroke-width="0.7" opacity="0.6" />

		{:else}
			<!-- A hilltop observatory and armillary under a blue-slate sky. -->
			<path d="M140 9A10 10 0 1 0 151 22A8 8 0 0 1 140 9Z" fill={pal.sun} />
			<g fill={pal.sun}>
				<circle cx="18" cy="15" r="0.85" /><circle cx="41" cy="9" r="0.65" />
				<circle cx="55" cy="22" r="0.7" /><circle cx="102" cy="10" r="0.8" />
				<circle cx="119" cy="20" r="0.65" /><circle cx="164" cy="14" r="0.75" />
				<circle cx="171" cy="33" r="0.6" /><circle cx="33" cy="31" r="0.65" />
			</g>
			<path d="M18 15L33 31L55 22M102 10L119 20" fill="none" stroke={pal.sun} stroke-width="0.45" opacity="0.3" />
			<path d="M22 24V30M19 27H25" stroke={pal.sun} stroke-width="0.7" />
			<path d="M0 49L28 38L49 46L72 36L103 48L133 37L156 46L180 38V80H0Z" fill={pal.distant} />
			<path d="M0 61Q28 45 55 53T111 52Q148 43 180 57V80H0Z" fill={pal.middle} />
			<path d="M49 36H102V63H49Z" fill={`url(#fa-stone-${uid})`} />
			<path d="M102 38L111 43V63H102Z" fill="#849e94" />
			<path d="M53 35A23 23 0 0 1 99 35Z" fill={`url(#fa-stone-${uid})`} />
			<path d="M76 12Q64 21 65 35M76 12Q88 21 87 35" fill="none" stroke="#9cae9c" stroke-width="1" />
			<path d="M76 13V34" stroke="#9cae9c" stroke-width="1" />
			<path d="M49 35H103V39H49Z" fill={stone} />
			<path d="M50 38H103" stroke={brass} stroke-width="0.8" />
			<path d="M73 9H79V13H73Z" fill={brass} />
			<path d="M76 5V9" stroke={stone} stroke-width="0.9" />
			{#each [56, 71, 86] as x (x)}
				<path d={`M${x} 62V48a5 5 0 0 1 10 0V62Z`} fill={ink} />
				<path d={`M${x + 2} 60V49a3 3 0 0 1 3 -3`} fill="none" stroke="#7c9990" stroke-width="0.7" />
			{/each}
			<path d="M31 51H49V64H31Z M29 48H49V52H29Z" fill={stoneShade} />
			<path d="M36 55H41V62H36Z" fill={ink} />
			<path d="M44 64H111V67H44Z M39 68H115V71H39Z" fill={stone} />
			<g transform="translate(135 39)">
				<path d="M-9 24H9L5 21H-5Z M-2 14H2V22H-2Z" fill={stone} />
				<circle r="15" fill={pal.land} opacity="0.6" />
				<circle r="15" fill="none" stroke={brass} stroke-width="1.4" />
				<ellipse rx="7" ry="15" transform="rotate(24)" fill="none" stroke={stone} stroke-width="0.9" />
				<ellipse rx="16" ry="5" transform="rotate(-25)" fill="none" stroke={stone} stroke-width="1.2" />
				<path d="M-7-17L7 17" stroke={brass} stroke-width="1" />
				<circle r="3.3" fill={stone} />
			</g>
			<path d="M0 72Q24 62 42 73Q79 77 108 72T180 61V80H0Z" fill={pal.land} />
			<path d="M48 75Q78 79 102 76M128 71L146 67" fill="none" stroke={stoneShade} stroke-width="0.6" opacity="0.45" />
			<path d="M164 63V47M157 66V54" stroke={pal.land} stroke-width="1.1" />
			<path d="M164 36C158 47 158 56 164 59C170 55 170 47 164 36Z M157 44C153 52 153 59 157 61C161 59 161 51 157 44Z" fill={pal.land} />
		{/if}

		<!-- Fine printed hatching unifies the six plates without glow or filters. -->
		<rect width="180" height="80" fill={`url(#fa-etch-${uid})`} pointer-events="none" />
		<path d="M0 0.5H180M0 79.5H180" stroke={stone} stroke-opacity="0.25" stroke-width="1" />
	</svg>
</div>

<style>
	.cnd-focus-art {
		position: relative;
		width: 100%;
		height: var(--focus-art-height, 72px);
		flex-shrink: 0;
		overflow: hidden;
		border-radius: 3px;
		background: #385650;
		box-shadow: 0 0 0 1px rgba(37, 61, 52, 0.12);
	}

	.cnd-focus-art svg {
		display: block;
		width: 100%;
		height: 100%;
	}

	@media (max-width: 760px) {
		.cnd-focus-art {
			height: var(--focus-art-height, 64px);
		}
	}
</style>
