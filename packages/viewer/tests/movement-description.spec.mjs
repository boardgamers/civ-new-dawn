import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { getFocusCard, getMovementBonus, initGame } from "civ-new-dawn-engine";
import { compile } from "svelte/compiler";
import { render } from "svelte/server";

registerHooks({
	resolve(specifier, context, nextResolve) {
		if (specifier.endsWith(".js") && specifier.startsWith(".") && context.parentURL?.includes("/viewer/src/")) {
			const source = new URL(specifier.replace(/\.js$/, ".ts"), context.parentURL);
			if (existsSync(source)) {
				return nextResolve(source.href, context);
			}
		}
		// Lucide's bundler-oriented entry uses extensionless relative imports.
		if (specifier.startsWith(".") && context.parentURL?.includes("/lucide-svelte/")) {
			for (const suffix of [".js", "/index.js"]) {
				const source = new URL(`${specifier}${suffix}`, context.parentURL);
				if (existsSync(source)) {
					return nextResolve(source.href, context);
				}
			}
		}
		return nextResolve(specifier, context);
	},
	load(url, context, nextLoad) {
		if (url.endsWith(".svelte")) {
			return {
				format: "module",
				shortCircuit: true,
				source: compile(readFileSync(new URL(url), "utf8"), { filename: new URL(url).pathname, generate: "server" }).js
					.code,
			};
		}
		return nextLoad(url, context);
	},
});

const { getDynamicFocusCardSegments, getFocusCardPreview } = await import("../src/lib/ui-helpers.ts");
const { default: FocusRow } = await import("../src/components/FocusRow.svelte");

function fixture(focus = "economy", index = 4, cardId = `${focus}_1`) {
	const state = initGame(2, {}, "movement-description");
	const player = state.players[0];
	player.leader = "cleopatra";
	player.government = null;
	player.wonders = [];
	player.diplomacy = [];
	const slot = player.focusRow.find((s) => s.focusType === focus);
	player.focusRow.splice(player.focusRow.indexOf(slot), 1);
	player.focusRow.splice(index, 0, slot);
	slot.cardId = cardId;
	slot.tier = getFocusCard(cardId).tier;
	slot.tradeTokens = 3;
	return { state, player, slot };
}
function text(segments) {
	return segments.map((segment) => (segment.kind === "icon" ? `[${segment.icon}]` : segment.text)).join("");
}
function range(segments) {
	return Number(text(segments).match(/up to (\d+)/)[1]);
}
function preview(f, selectedFocus = null, spendTokens = 0) {
	return getFocusCardPreview(f.state, f.player, f.slot, selectedFocus, spendTokens);
}
function cardDescription(html, focus) {
	const card = html.split(`data-focus-card="${focus}"`)[1].split("</button>")[0];
	return card
		.match(/<p class="cnd-card-desc[^"]*"[^>]*>([\s\S]*?)<\/p>/)[1]
		.replace(/<svg[\s\S]*?<\/svg>/g, "")
		.replace(/<[^>]*>/g, "")
		.replace(/\s+/g, " ")
		.trim();
}

describe("Focus movement descriptions", () => {
	it("includes Trajan's passive in Foreign Trade without raising its terrain ceiling", () => {
		const f = fixture();
		assert.equal(range(preview(f).segments), 5);
		f.player.leader = "trajan";
		assert.equal(range(preview(f).segments), 6);
		assert.equal(preview(f).effectiveSlot, 4);
		assert.match(text(preview(f).segments), /difficulty\] ≤ 4/);
	});

	it("uses the engine's stacked movement bonuses for both unit kinds at every tier", () => {
		for (const focus of ["economy", "military"]) {
			for (const tier of [1, 2, 3, 4]) {
				const f = fixture(focus, 4, `${focus}_${tier}`);
				f.player.leader = "trajan";
				f.player.wonders = ["great_lighthouse"];
				const kind = focus === "economy" ? "caravan" : "army";
				const expected = 4 + (tier >= 3 ? 2 : 1) + getMovementBonus(f.state, 0, kind, f.slot.cardId);
				assert.equal(range(preview(f).segments), expected);
			}
		}
		const f = fixture("economy", 4, "unique_wilhelmina");
		f.player.leader = "wilhelmina";
		f.player.wonders = ["great_lighthouse"];
		assert.equal(range(preview(f).segments), 8);
	});

	it("shows selected token spending, but never applies it to unselected cards", () => {
		const f = fixture();
		assert.equal(range(preview(f, "economy", 1).segments), 6);
		assert.equal(range(preview(f, "military", 1).segments), 5);
		assert.equal(range(preview(f, null, 3).segments), 5);
		assert.equal(range(preview(f, "economy", 3).segments), 6, "slot strength caps at five");
		const military = fixture("military");
		assert.equal(range(preview(military, "military", 1).segments), 6);
		assert.match(text(preview(military, "military", 1).segments), /combat\] \+5/);
	});

	it("preserves the two strength-one positions and passive slot shifts", () => {
		const first = fixture("economy", 0);
		assert.equal(preview(first, "economy", 1).effectiveSlot, 1);
		assert.equal(range(preview(first, "economy", 1).segments), 2);
		assert.equal(preview(first, "economy", 2).effectiveSlot, 2);
		const f = fixture("economy", 3);
		f.player.wonders = ["colossus"];
		assert.equal(preview(f).effectiveSlot, 4);
		assert.equal(preview(f, "economy", 1).effectiveSlot, 5);
	});

	it("shifts Culture and Science, but spends Industry/Growth tokens without raising terrain", () => {
		for (const focus of ["culture", "science"]) {
			const f = fixture(focus, 2);
			assert.equal(preview(f, focus, 1).effectiveSlot, 3);
			assert.equal(preview(f, "economy", 1).effectiveSlot, 2);
		}
		const industry = fixture("industry", 2);
		const production = preview(industry, "industry", 2);
		assert.equal(production.effectiveSlot, 2);
		assert.match(text(production.segments), /difficulty\] ≤ 2/);
		assert.match(text(production.segments), /base 4 Prod/);
		assert.match(text(preview(industry, "economy", 2).segments), /base 2 Prod/);
		const growth = fixture("growth", 2);
		assert.equal(preview(growth, "growth", 2).effectiveSlot, 2);
		assert.match(text(preview(growth, "growth", 2).segments), /difficulty\] ≤ 2/);
		assert.match(text(preview(growth, "growth", 2).segments), /\+2 extra reinforce/);
		assert.doesNotMatch(text(preview(growth, "economy", 2).segments), /extra reinforce/);
	});

	it("keeps the existing segment API and does not mutate state", () => {
		const f = fixture();
		const before = JSON.stringify(f.state);
		assert.equal(range(getDynamicFocusCardSegments(f.state, f.player, f.slot, 4)), 5);
		preview(f, "economy", 2);
		assert.equal(JSON.stringify(f.state), before);
	});

	it("renders token-aware selected descriptions in FocusRow without leaking them to other cards", () => {
		const f = fixture();
		const props = { state: f.state, player: f.player, canAct: true, selectedFocus: "economy", onSelectFocus() {} };
		const base = render(FocusRow, { props }).body;
		const spent = render(FocusRow, { props: { ...props, spendTokens: 1 } }).body;
		assert.match(cardDescription(base, "economy"), /up to 5/);
		assert.match(cardDescription(spent, "economy"), /up to 6/);
		for (const focus of ["culture", "science", "military", "industry", "growth"]) {
			assert.equal(cardDescription(spent, focus), cardDescription(base, focus));
		}
		const deselected = render(FocusRow, { props: { ...props, selectedFocus: null, spendTokens: 1 } }).body;
		assert.match(cardDescription(deselected, "economy"), /up to 5/);
	});
});
