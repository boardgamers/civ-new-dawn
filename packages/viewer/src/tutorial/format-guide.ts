import { createGameIconSvg, GAME_ICON_LABELS, isGameIconKind } from "../lib/game-icons.js";

/**
 * Appends text containing `**bold**` and `{icon:<kind>}` tokens as safe DOM nodes.
 * Uses only TextNodes and createElement/createElementNS (no innerHTML).
 */
export function appendFormattedInline(doc: Document, parent: Node, raw: string, iconSize = 15): void {
	// Keep regex state local to each call so nested bold+icon recursion cannot reset lastIndex.
	const tokenRe = /(\*\*([^*]+)\*\*|\{icon:([a-zA-Z]+)\})/g;
	let cursor = 0;
	let match: RegExpExecArray | null;
	while ((match = tokenRe.exec(raw)) !== null) {
		if (match.index > cursor) {
			parent.appendChild(doc.createTextNode(raw.slice(cursor, match.index)));
		}
		const boldInner = match[2];
		const iconKind = match[3];
		if (boldInner !== undefined) {
			const strong = doc.createElement("strong");
			strong.className = "cnd-tut-strong";
			appendFormattedInline(doc, strong, boldInner, iconSize);
			parent.appendChild(strong);
		} else if (iconKind !== undefined && isGameIconKind(iconKind)) {
			const wrap = doc.createElement("span");
			wrap.className = "cnd-inline-icon-wrap";
			wrap.title = GAME_ICON_LABELS[iconKind];
			wrap.appendChild(createGameIconSvg(doc, iconKind, iconSize));
			parent.appendChild(wrap);
		} else {
			parent.appendChild(doc.createTextNode(match[0]));
		}
		cursor = match.index + match[0].length;
	}
	if (cursor < raw.length) {
		parent.appendChild(doc.createTextNode(raw.slice(cursor)));
	}
}

export function hydrateFormattedElement(el: HTMLElement, iconSize = 15): void {
	const raw = el.textContent ?? "";
	if (!raw) {
		return;
	}
	const doc = el.ownerDocument;
	const frag = doc.createDocumentFragment();
	appendFormattedInline(doc, frag, raw, iconSize);
	el.replaceChildren(frag);
}

const STEP_PREFIX_RE = /^(\d+\/\d+)\s*·\s*(.+)$/;

/**
 * Hydrates the tutorial card heading (`1/4 · Title`), styling the step counter
 * separately from the title and hydrating any `{icon:...}` tokens.
 */
export function hydrateTutorialHeading(headingEl: HTMLElement, iconSize = 15): void {
	const raw = headingEl.textContent ?? "";
	if (!raw) {
		return;
	}
	const doc = headingEl.ownerDocument;
	const frag = doc.createDocumentFragment();
	const prefix = STEP_PREFIX_RE.exec(raw);
	if (prefix) {
		const stepBadge = doc.createElement("span");
		stepBadge.className = "cnd-tut-step-num";
		stepBadge.textContent = prefix[1]!;
		frag.appendChild(stepBadge);

		const titleSpan = doc.createElement("span");
		titleSpan.className = "cnd-tut-title-text";
		appendFormattedInline(doc, titleSpan, prefix[2]!, iconSize);
		frag.appendChild(titleSpan);
	} else {
		appendFormattedInline(doc, frag, raw, iconSize);
	}
	headingEl.replaceChildren(frag);
}

/**
 * Renders lightweight structured tutorial copy into semantic blocks inside `container`:
 * - `Next: ...` -> highlighted action callout
 * - `Section label:` (single short line ending with `:`) -> uppercase eyebrow subhead
 * - `- ...` -> bulleted list (`<ul class="cnd-tut-list">`)
 * - Plain lines -> lead `<p class="cnd-tut-lead">` or note `<p class="cnd-tut-note">`
 */
export function renderStructuredTutorialText(container: HTMLElement, raw: string, iconSize = 14): void {
	const doc = container.ownerDocument;
	const frag = doc.createDocumentFragment();
	const lines = raw
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line.length > 0);

	let activeList: HTMLUListElement | null = null;
	let hasRenderedLead = false;

	for (const line of lines) {
		if (line.startsWith("- ")) {
			if (!activeList) {
				activeList = doc.createElement("ul");
				activeList.className = "cnd-tut-list";
				frag.appendChild(activeList);
			}
			const li = doc.createElement("li");
			appendFormattedInline(doc, li, line.slice(2).trim(), iconSize);
			activeList.appendChild(li);
			continue;
		}

		activeList = null;

		if (line.startsWith("Next:")) {
			const callout = doc.createElement("div");
			callout.className = "cnd-tut-next";

			const badge = doc.createElement("span");
			badge.className = "cnd-tut-next-label";
			badge.textContent = "Next";

			const body = doc.createElement("span");
			body.className = "cnd-tut-next-body";
			appendFormattedInline(doc, body, line.slice("Next:".length).trim(), iconSize);

			callout.append(badge, body);
			frag.appendChild(callout);
			hasRenderedLead = true;
			continue;
		}

		if (line.endsWith(":") && line.length <= 42 && !line.includes(". ")) {
			const subhead = doc.createElement("div");
			subhead.className = "cnd-tut-subhead";
			appendFormattedInline(doc, subhead, line.slice(0, -1).trim(), iconSize);
			frag.appendChild(subhead);
			continue;
		}

		const p = doc.createElement("p");
		p.className = hasRenderedLead ? "cnd-tut-note" : "cnd-tut-lead";
		appendFormattedInline(doc, p, line, iconSize);
		frag.appendChild(p);
		hasRenderedLead = true;
	}

	container.replaceChildren(frag);
}
