<script lang="ts">
	export type GameIconKind =
		| "victory"
		| "tech"
		| "city"
		| "district"
		| "fort"
		| "control"
		| "trade"
		| "army"
		| "caravan"
		| "wonder"
		| "difficulty";

	interface Props {
		kind?: GameIconKind;
		name?: GameIconKind;
		size?: number;
		color?: string;
		class?: string;
	}

	let { kind, name, size = 16, color, class: className = "" }: Props = $props();

	const resolvedKind = $derived<GameIconKind>(kind ?? name ?? "difficulty");

	const DEFAULT_COLORS: Record<GameIconKind, string> = {
		victory: "var(--cnd-gold-bright)",
		tech: "var(--cnd-focus-science)",
		city: "var(--cnd-text)",
		district: "var(--cnd-focus-growth)",
		fort: "color-mix(in srgb, var(--cnd-text) 78%, var(--cnd-gold))",
		control: "var(--cnd-focus-culture)",
		trade: "var(--cnd-focus-economy)",
		army: "var(--cnd-focus-military)",
		caravan: "var(--cnd-focus-economy)",
		wonder: "var(--cnd-gold-bright)",
		difficulty: "var(--cnd-gold-bright)",
	};

	const fillColor = $derived(color ?? DEFAULT_COLORS[resolvedKind]);
</script>

<svg
	class={`cnd-game-icon ${className}`.trim()}
	data-game-icon={resolvedKind}
	viewBox="0 0 20 20"
	width={size}
	height={size}
	fill="none"
	aria-hidden="true"
>
	{#if resolvedKind === "victory"}
		<!-- Solid gold chalice -->
		<path
			d="M5 2.5H15V7.6C15 10.7 12.8 13.1 10 13.1C7.2 13.1 5 10.7 5 7.6V2.5Z"
			fill={fillColor}
		/>
		<path
			d="M5 4.2H2.5V6.6C2.5 8.5 3.6 9.8 5.4 10.1"
			stroke={fillColor}
			stroke-width="1.8"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
		<path
			d="M15 4.2H17.5V6.6C17.5 8.5 16.4 9.8 14.6 10.1"
			stroke={fillColor}
			stroke-width="1.8"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
		<rect x="8.6" y="12.5" width="2.8" height="3.2" fill={fillColor} />
		<rect x="5.5" y="15.4" width="9" height="2.4" rx="1" fill={fillColor} />
	{:else if resolvedKind === "tech"}
		<!-- Solid Aegean-blue flask with liquid highlight -->
		<rect x="6.5" y="2" width="7" height="2" rx="1" fill={fillColor} />
		<path
			d="M7.8 3.8H12.2V7.6L16.8 15.1C17.4 16.2 16.7 17.8 15.4 17.8H4.6C3.3 17.8 2.6 16.2 3.2 15.1L7.8 7.6V3.8Z"
			fill={fillColor}
		/>
		<path
			d="M6.4 12.6H13.6L14.8 14.8C15 15.2 14.7 15.7 14.2 15.7H5.8C5.3 15.7 5 15.2 5.2 14.8L6.4 12.6Z"
			fill="rgba(255, 248, 228, 0.34)"
		/>
	{:else if resolvedKind === "city"}
		<!-- Solid warm-ivory pitched-roof settlement house (zero tiny windows) -->
		<path d="M10 2.2L1.8 9.2H4.2V17.6H15.8V9.2H18.2L10 2.2Z" fill={fillColor} />
		<path d="M8.1 17.6V12.5C8.1 11.5 8.9 10.7 10 10.7C11.1 10.7 11.9 11.5 11.9 12.5V17.6H8.1Z" fill="var(--cnd-bg-panel-solid)" />
	{:else if resolvedKind === "district"}
		<!-- Solid sage 4-square courtyard plaza -->
		<rect x="2.2" y="2.2" width="6.8" height="6.8" rx="1.6" fill={fillColor} />
		<rect x="11" y="2.2" width="6.8" height="6.8" rx="1.6" fill={fillColor} />
		<rect x="2.2" y="11" width="6.8" height="6.8" rx="1.6" fill={fillColor} />
		<rect x="11" y="11" width="6.8" height="6.8" rx="1.6" fill={fillColor} />
	{:else if resolvedKind === "fort"}
		<!-- Solid stone 3-merlon bastion with arch -->
		<path
			d="M2.4 3.2H5.8V6.2H8.3V3.2H11.7V6.2H14.2V3.2H17.6V17.6H2.4V3.2Z"
			fill={fillColor}
		/>
		<path
			d="M7.6 17.6V12.6C7.6 11.2 8.7 10.1 10 10.1C11.3 10.1 12.4 11.2 12.4 12.6V17.6H7.6Z"
			fill="var(--cnd-bg-panel-solid)"
		/>
	{:else if resolvedKind === "control"}
		<!-- Solid hex control token with center emblem -->
		<polygon points="10,1.6 17.3,5.8 17.3,14.2 10,18.4 2.7,14.2 2.7,5.8" fill={fillColor} />
		<circle cx="10" cy="10" r="2.7" fill="var(--cnd-bg-panel-solid)" />
	{:else if resolvedKind === "trade"}
		<!-- Solid gold coin with crisp 4-point center star -->
		<circle cx="10" cy="10" r="8" fill={fillColor} />
		<polygon
			points="10,4.6 11.5,8.5 15.4,10 11.5,11.5 10,15.4 8.5,11.5 4.6,10 8.5,8.5"
			fill="var(--cnd-bg-panel-solid)"
		/>
	{:else if resolvedKind === "army"}
		<!-- Solid Venetian-crimson kite shield -->
		<path
			d="M10 1.8L17.2 4.6V9.7C17.2 13.8 14.2 16.8 10 18.4C5.8 16.8 2.8 13.8 2.8 9.7V4.6L10 1.8Z"
			fill={fillColor}
		/>
		<path
			d="M10 5.4V14.2M6.8 8.8H13.2"
			stroke="var(--cnd-bg-panel-solid)"
			stroke-width="1.9"
			stroke-linecap="round"
		/>
	{:else if resolvedKind === "caravan"}
		<!-- Solid ochre covered merchant caravan wagon -->
		<path
			d="M3.2 11.2V8.2C3.2 5.1 5.7 3.2 9.4 3.2H11.4C14.7 3.2 16.8 5.2 16.8 8.2V11.2H3.2Z"
			fill={fillColor}
		/>
		<rect x="2.2" y="11.2" width="15.6" height="2.4" rx="1" fill={fillColor} />
		<path d="M9.6 3.5V11" stroke="var(--cnd-bg-panel-solid)" stroke-width="1.2" opacity="0.55" />
		<circle cx="6.2" cy="15.8" r="2.3" fill={fillColor} />
		<circle cx="6.2" cy="15.8" r="0.8" fill="var(--cnd-bg-panel-solid)" />
		<circle cx="13.8" cy="15.8" r="2.3" fill={fillColor} />
		<circle cx="13.8" cy="15.8" r="0.8" fill="var(--cnd-bg-panel-solid)" />
	{:else if resolvedKind === "wonder"}
		<!-- Solid gilded classical temple pediment & 3 bold columns (Wonders ONLY) -->
		<polygon points="10,2 18.2,6.6 1.8,6.6" fill={fillColor} />
		<rect x="2.4" y="6.8" width="15.2" height="1.6" rx="0.5" fill={fillColor} />
		<rect x="3.8" y="8.8" width="2.6" height="6.2" rx="0.4" fill={fillColor} />
		<rect x="8.7" y="8.8" width="2.6" height="6.2" rx="0.4" fill={fillColor} />
		<rect x="13.6" y="8.8" width="2.6" height="6.2" rx="0.4" fill={fillColor} />
		<rect x="1.8" y="15.4" width="16.4" height="2.4" rx="0.8" fill={fillColor} />
	{:else if resolvedKind === "difficulty"}
		<!-- Bold filled faceted mountain-ridge terrain-difficulty emblem -->
		<path
			d="M1.4 16.8L7.4 5.2L11.2 11.4L14.2 7.2L18.6 16.8H1.4Z"
			fill={fillColor}
		/>
		<path
			d="M7.4 5.2L9.4 16.8H7.5L6.4 11.4L7.4 5.2Z"
			fill="var(--cnd-bg-panel-solid)"
			opacity="0.34"
		/>
		<path
			d="M14.2 7.2L15.7 16.8H14.1L13.5 12.2L14.2 7.2Z"
			fill="var(--cnd-bg-panel-solid)"
			opacity="0.34"
		/>
		<polygon points="7.4,5.2 5.9,8.2 7.4,7.5 8.8,8.3" fill="rgba(255, 250, 236, 0.72)" />
	{/if}
</svg>

<style>
	.cnd-game-icon {
		display: inline-block;
		flex-shrink: 0;
		vertical-align: middle;
	}
</style>
