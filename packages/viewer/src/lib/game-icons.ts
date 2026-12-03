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
	| "difficulty"
	| "government"
	| "event"
	| "resource"
	| "naturalWonder"
	| "combat";

// Shared mineral inks: antique brass, limestone, and the six atlas colours.
// Keep semantic theme tokens so the same engravings work on dark tables and
// light card stock; fallback colours also make standalone SVGs self-contained.
export const GAME_ICON_COLORS: Record<GameIconKind, string> = {
	victory: "var(--cnd-gold, #b99b6c)",
	tech: "var(--cnd-focus-science, #7295ab)",
	city: "var(--cnd-text, #eee3cb)",
	district: "var(--cnd-focus-growth, #78977b)",
	fort: "var(--cnd-text-muted, #b8baa4)",
	control: "var(--cnd-focus-culture, #a1849c)",
	trade: "var(--cnd-focus-economy, #b59863)",
	army: "var(--cnd-focus-military, #b57973)",
	caravan: "var(--cnd-focus-economy, #b59863)",
	wonder: "var(--cnd-gold, #b99b6c)",
	difficulty: "var(--cnd-text-muted, #b8baa4)",
	government: "var(--cnd-gold, #b99b6c)",
	event: "var(--cnd-accent-sea-bright, #85aaa0)",
	resource: "var(--cnd-gold, #b99b6c)",
	naturalWonder: "var(--cnd-focus-growth, #78977b)",
	combat: "var(--cnd-focus-military, #b57973)",
};

export const GAME_ICON_LABELS: Record<GameIconKind, string> = {
	victory: "Victory Card",
	tech: "Tech Dial",
	city: "City",
	district: "District",
	fort: "Fort",
	control: "Control Token",
	trade: "Trade Token",
	army: "Army",
	caravan: "Caravan",
	wonder: "World Wonder",
	difficulty: "Terrain Difficulty",
	government: "Government",
	event: "Event Dial",
	resource: "Resource",
	naturalWonder: "Natural Wonder",
	combat: "Combat Strength",
};

export type IconShape =
	| {
			tag: "path";
			d: string;
			fill?: "main" | "cutout" | string;
			stroke?: "main" | "cutout" | string;
			strokeWidth?: string;
			strokeLinecap?: "round";
			strokeLinejoin?: "round";
			opacity?: string;
	  }
	| {
			tag: "rect";
			x: string;
			y: string;
			width: string;
			height: string;
			rx?: string;
			fill?: "main" | "cutout" | string;
	  }
	| {
			tag: "circle";
			cx: string;
			cy: string;
			r: string;
			fill?: "main" | "cutout" | string;
			stroke?: "main" | "cutout" | string;
			strokeWidth?: string;
	  }
	| {
			tag: "polygon";
			points: string;
			fill?: "main" | "cutout" | string;
			stroke?: "main" | "cutout" | string;
			strokeWidth?: string;
	  };

export const GAME_ICON_SHAPES: Record<GameIconKind, readonly IconShape[]> = {
	victory: [
		{ tag: "path", d: "M5 2.5H15V7.6C15 10.7 12.8 13.1 10 13.1C7.2 13.1 5 10.7 5 7.6V2.5Z", fill: "main" },
		{
			tag: "path",
			d: "M5 4.2H2.5V6.6C2.5 8.5 3.6 9.8 5.4 10.1",
			stroke: "main",
			strokeWidth: "1.8",
			strokeLinecap: "round",
			strokeLinejoin: "round",
		},
		{
			tag: "path",
			d: "M15 4.2H17.5V6.6C17.5 8.5 16.4 9.8 14.6 10.1",
			stroke: "main",
			strokeWidth: "1.8",
			strokeLinecap: "round",
			strokeLinejoin: "round",
		},
		{ tag: "rect", x: "8.6", y: "12.5", width: "2.8", height: "3.2", fill: "main" },
		{ tag: "rect", x: "5.5", y: "15.4", width: "9", height: "2.4", rx: "1", fill: "main" },
	],
	tech: [
		{ tag: "rect", x: "6.5", y: "2", width: "7", height: "2", rx: "1", fill: "main" },
		{
			tag: "path",
			d: "M7.8 3.8H12.2V7.6L16.8 15.1C17.4 16.2 16.7 17.8 15.4 17.8H4.6C3.3 17.8 2.6 16.2 3.2 15.1L7.8 7.6V3.8Z",
			fill: "main",
		},
		{
			tag: "path",
			d: "M6.4 12.6H13.6L14.8 14.8C15 15.2 14.7 15.7 14.2 15.7H5.8C5.3 15.7 5 15.2 5.2 14.8L6.4 12.6Z",
			fill: "rgba(244, 234, 214, 0.3)",
		},
	],
	city: [
		{ tag: "path", d: "M10 2.2L1.8 9.2H4.2V17.6H15.8V9.2H18.2L10 2.2Z", fill: "main" },
		{
			tag: "path",
			d: "M8.1 17.6V12.5C8.1 11.5 8.9 10.7 10 10.7C11.1 10.7 11.9 11.5 11.9 12.5V17.6H8.1Z",
			fill: "cutout",
		},
	],
	district: [
		{ tag: "rect", x: "2.2", y: "2.2", width: "6.8", height: "6.8", rx: "1.6", fill: "main" },
		{ tag: "rect", x: "11", y: "2.2", width: "6.8", height: "6.8", rx: "1.6", fill: "main" },
		{ tag: "rect", x: "2.2", y: "11", width: "6.8", height: "6.8", rx: "1.6", fill: "main" },
		{ tag: "rect", x: "11", y: "11", width: "6.8", height: "6.8", rx: "1.6", fill: "main" },
	],
	fort: [
		{ tag: "path", d: "M2.4 3.2H5.8V6.2H8.3V3.2H11.7V6.2H14.2V3.2H17.6V17.6H2.4V3.2Z", fill: "main" },
		{
			tag: "path",
			d: "M7.6 17.6V12.6C7.6 11.2 8.7 10.1 10 10.1C11.3 10.1 12.4 11.2 12.4 12.6V17.6H7.6Z",
			fill: "cutout",
		},
	],
	control: [
		{ tag: "polygon", points: "10,1.6 17.3,5.8 17.3,14.2 10,18.4 2.7,14.2 2.7,5.8", fill: "main" },
		{ tag: "circle", cx: "10", cy: "10", r: "2.7", fill: "cutout" },
	],
	trade: [
		{ tag: "circle", cx: "10", cy: "10", r: "8", fill: "main" },
		{ tag: "polygon", points: "10,4.6 11.5,8.5 15.4,10 11.5,11.5 10,15.4 8.5,11.5 4.6,10 8.5,8.5", fill: "cutout" },
	],
	army: [
		{
			tag: "path",
			d: "M10 1.8L17.2 4.6V9.7C17.2 13.8 14.2 16.8 10 18.4C5.8 16.8 2.8 13.8 2.8 9.7V4.6L10 1.8Z",
			fill: "main",
		},
		{ tag: "path", d: "M10 5.4V14.2M6.8 8.8H13.2", stroke: "cutout", strokeWidth: "1.9", strokeLinecap: "round" },
	],
	caravan: [
		{ tag: "path", d: "M3.2 11.2V8.2C3.2 5.1 5.7 3.2 9.4 3.2H11.4C14.7 3.2 16.8 5.2 16.8 8.2V11.2H3.2Z", fill: "main" },
		{ tag: "rect", x: "2.2", y: "11.2", width: "15.6", height: "2.4", rx: "1", fill: "main" },
		{ tag: "path", d: "M9.6 3.5V11", stroke: "cutout", strokeWidth: "1.2", opacity: "0.55" },
		{ tag: "circle", cx: "6.2", cy: "15.8", r: "2.3", fill: "main" },
		{ tag: "circle", cx: "6.2", cy: "15.8", r: "0.8", fill: "cutout" },
		{ tag: "circle", cx: "13.8", cy: "15.8", r: "2.3", fill: "main" },
		{ tag: "circle", cx: "13.8", cy: "15.8", r: "0.8", fill: "cutout" },
	],
	wonder: [
		{ tag: "polygon", points: "10,2 18.2,6.6 1.8,6.6", fill: "main" },
		{ tag: "rect", x: "2.4", y: "6.8", width: "15.2", height: "1.6", rx: "0.5", fill: "main" },
		{ tag: "rect", x: "3.8", y: "8.8", width: "2.6", height: "6.2", rx: "0.4", fill: "main" },
		{ tag: "rect", x: "8.7", y: "8.8", width: "2.6", height: "6.2", rx: "0.4", fill: "main" },
		{ tag: "rect", x: "13.6", y: "8.8", width: "2.6", height: "6.2", rx: "0.4", fill: "main" },
		{ tag: "rect", x: "1.8", y: "15.4", width: "16.4", height: "2.4", rx: "0.8", fill: "main" },
	],
	difficulty: [
		{ tag: "path", d: "M1.4 16.8L7.4 5.2L11.2 11.4L14.2 7.2L18.6 16.8H1.4Z", fill: "main" },
		{ tag: "path", d: "M7.4 5.2L9.4 16.8H7.5L6.4 11.4L7.4 5.2Z", fill: "cutout", opacity: "0.34" },
		{ tag: "path", d: "M14.2 7.2L15.7 16.8H14.1L13.5 12.2L14.2 7.2Z", fill: "cutout", opacity: "0.34" },
		{ tag: "polygon", points: "7.4,5.2 5.9,8.2 7.4,7.5 8.8,8.3", fill: "rgba(244, 234, 214, 0.72)" },
	],
	government: [
		{ tag: "path", d: "M2.5 15.2L3.8 6.4L7.6 10L10 4.6L12.4 10L16.2 6.4L17.5 15.2H2.5Z", fill: "main" },
		{ tag: "rect", x: "2.8", y: "16", width: "14.4", height: "2.1", rx: "0.9", fill: "main" },
	],
	event: [
		{ tag: "circle", cx: "10", cy: "10", r: "8", stroke: "main", strokeWidth: "1.8" },
		{ tag: "polygon", points: "13.8,6.2 11.4,11.4 6.2,13.8 8.6,8.6", fill: "main" },
		{ tag: "circle", cx: "10", cy: "10", r: "1.4", fill: "cutout" },
	],
	resource: [
		{ tag: "polygon", points: "10,2 18,10 10,18 2,10", fill: "main" },
		{ tag: "polygon", points: "10,5.2 14.8,10 10,14.8 5.2,10", fill: "rgba(244, 234, 214, 0.3)" },
	],
	naturalWonder: [
		{ tag: "polygon", points: "10,1.6 12.4,7.6 18.4,10 12.4,12.4 10,18.4 7.6,12.4 1.6,10 7.6,7.6", fill: "main" },
		{ tag: "circle", cx: "10", cy: "10", r: "2.2", fill: "#eee3cb" },
	],
	combat: [
		{
			tag: "path",
			d: "M16.8 3.2L15.6 7.4L7.4 15.6L5.6 13.8L13.8 5.6L16.8 3.2Z",
			fill: "main",
		},
		{
			tag: "path",
			d: "M3.2 3.2L4.4 7.4L12.6 15.6L14.4 13.8L6.2 5.6L3.2 3.2Z",
			fill: "main",
		},
		{
			tag: "path",
			d: "M4.5 12.4L7.6 15.5M4.2 15.8L6.2 13.8M15.5 12.4L12.4 15.5M15.8 15.8L13.8 13.8",
			stroke: "#b99b6c",
			strokeWidth: "1.9",
			strokeLinecap: "round",
		},
	],
};

export function isGameIconKind(value: string): value is GameIconKind {
	return Object.prototype.hasOwnProperty.call(GAME_ICON_SHAPES, value);
}

export function resolveIconPaint(paint: "main" | "cutout" | string | undefined, mainColor: string): string | undefined {
	if (!paint) {
		return undefined;
	}
	if (paint === "main") {
		return mainColor;
	}
	if (paint === "cutout") {
		return "var(--cnd-icon-cutout, var(--cnd-bg-panel-solid, #193b39))";
	}
	return paint;
}

const SVG_NS = "http://www.w3.org/2000/svg";

export function createGameIconSvg(doc: Document, kind: GameIconKind, size = 15, color?: string): SVGSVGElement {
	const mainColor = color ?? GAME_ICON_COLORS[kind];
	const svg = doc.createElementNS(SVG_NS, "svg");
	svg.setAttribute("class", "cnd-game-icon cnd-inline-game-icon");
	svg.setAttribute("data-game-icon", kind);
	svg.setAttribute("viewBox", "0 0 20 20");
	svg.setAttribute("width", String(size));
	svg.setAttribute("height", String(size));
	svg.setAttribute("fill", "none");
	svg.setAttribute("aria-hidden", "true");

	for (const shape of GAME_ICON_SHAPES[kind]) {
		const el = doc.createElementNS(SVG_NS, shape.tag);
		if (shape.tag === "path") {
			el.setAttribute("d", shape.d);
			if (shape.strokeLinecap) {
				el.setAttribute("stroke-linecap", shape.strokeLinecap);
			}
			if (shape.strokeLinejoin) {
				el.setAttribute("stroke-linejoin", shape.strokeLinejoin);
			}
			if (shape.opacity) {
				el.setAttribute("opacity", shape.opacity);
			}
		} else if (shape.tag === "rect") {
			el.setAttribute("x", shape.x);
			el.setAttribute("y", shape.y);
			el.setAttribute("width", shape.width);
			el.setAttribute("height", shape.height);
			if (shape.rx) {
				el.setAttribute("rx", shape.rx);
			}
		} else if (shape.tag === "circle") {
			el.setAttribute("cx", shape.cx);
			el.setAttribute("cy", shape.cy);
			el.setAttribute("r", shape.r);
		} else if (shape.tag === "polygon") {
			el.setAttribute("points", shape.points);
		}
		const fill = resolveIconPaint(shape.fill, mainColor);
		if (fill) {
			el.setAttribute("fill", fill);
		}
		if ("stroke" in shape) {
			const stroke = resolveIconPaint(shape.stroke, mainColor);
			if (stroke) {
				el.setAttribute("stroke", stroke);
			}
		}
		if ("strokeWidth" in shape && shape.strokeWidth) {
			el.setAttribute("stroke-width", shape.strokeWidth);
		}
		svg.append(el);
	}

	return svg;
}

const ICON_TOKEN_RE = /\{icon:([a-zA-Z]+)\}/g;

/**
 * Replaces `{icon:<kind>}` tokens inside an element's text with crisp inline
 * GameIcon SVGs, keeping surrounding text safe via TextNodes (no innerHTML).
 */
export function hydrateInlineGameIcons(el: HTMLElement, size = 15): void {
	const raw = el.textContent ?? "";
	if (!raw.includes("{icon:")) {
		return;
	}
	const doc = el.ownerDocument;
	const frag = doc.createDocumentFragment();
	let cursor = 0;
	ICON_TOKEN_RE.lastIndex = 0;
	let match: RegExpExecArray | null;
	while ((match = ICON_TOKEN_RE.exec(raw)) !== null) {
		const tokenStart = match.index;
		const kind = match[1]!;
		if (tokenStart > cursor) {
			frag.append(doc.createTextNode(raw.slice(cursor, tokenStart)));
		}
		if (isGameIconKind(kind)) {
			const wrap = doc.createElement("span");
			wrap.className = "cnd-inline-icon-wrap";
			wrap.title = GAME_ICON_LABELS[kind];
			wrap.append(createGameIconSvg(doc, kind, size));
			frag.append(wrap);
		} else {
			frag.append(doc.createTextNode(match[0]));
		}
		cursor = tokenStart + match[0].length;
	}
	if (cursor < raw.length) {
		frag.append(doc.createTextNode(raw.slice(cursor)));
	}
	el.replaceChildren(frag);
}
