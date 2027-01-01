import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

registerHooks({
	resolve(specifier, context, nextResolve) {
		if (specifier.endsWith(".js") && specifier.startsWith(".") && context.parentURL?.includes("/viewer/src/")) {
			const source = new URL(specifier.replace(/\.js$/, ".ts"), context.parentURL);
			if (existsSync(source)) {
				return nextResolve(source.href, context);
			}
		}
		return nextResolve(specifier, context);
	},
});

const { appendFormattedInline, hydrateTutorialHeading, renderStructuredTutorialText } =
	await import("../src/tutorial/format-guide.ts");
import {
	getFocusSlot,
	getPlayerCapital,
	getTerrainDifficulty,
	hexDistance,
	hexKey,
	hexNeighbors,
} from "civ-new-dawn-engine";
const { caravansLesson, combatLesson, lessons } = await import("../src/tutorial/lessons.ts");

function makeFakeDoc() {
	function makeNode(tag, text = "") {
		const node = {
			tag,
			className: "",
			title: "",
			attrs: {},
			children: [],
			_text: text,
			get textContent() {
				if (this.tag === "#text") {
					return this._text;
				}
				return this.children.map((c) => c.textContent).join("");
			},
			set textContent(val) {
				this._text = String(val);
				if (this.tag !== "#text") {
					this.children = val ? [makeNode("#text", String(val))] : [];
				}
			},
			setAttribute(k, v) {
				this.attrs[k] = String(v);
			},
			appendChild(child) {
				if (child.tag === "#fragment") {
					this.children.push(...child.children);
					child.children = [];
				} else {
					this.children.push(child);
				}
				return child;
			},
			append(...items) {
				for (const item of items) {
					this.appendChild(typeof item === "string" ? makeNode("#text", item) : item);
				}
			},
			replaceChildren(...items) {
				this.children = [];
				this.append(...items);
			},
		};
		node.ownerDocument = doc;
		return node;
	}

	const doc = {
		createElement: (tag) => makeNode(tag),
		createElementNS: (_ns, tag) => makeNode(tag),
		createTextNode: (text) => makeNode("#text", text),
		createDocumentFragment: () => makeNode("#fragment"),
	};
	return doc;
}

describe("Tutorial guide formatter & lesson copy", () => {
	it("renders bold text, nested inline icons, bullets, subheads, and Next callouts without hanging", () => {
		const doc = makeFakeDoc();
		const container = doc.createElement("div");
		renderStructuredTutorialText(
			container,
			[
				"**Industry** founds a {icon:city} City.",
				"New City rules:",
				"- Within **2 hexes** of territory",
				"- **+2** per matching {icon:resource} **Resource**",
				"Next: Click **Industry** → press **Confirm**.",
			].join("\n")
		);

		assert.equal(container.children.length, 4);
		assert.equal(container.children[0].className, "cnd-tut-lead");
		assert.equal(container.children[1].className, "cnd-tut-subhead");
		assert.equal(container.children[2].tag, "ul");
		assert.equal(container.children[2].children.length, 2);
		assert.equal(container.children[3].className, "cnd-tut-next");
		assert.equal(container.textContent.includes("**"), false);
		assert.equal(container.textContent.includes("{icon:"), false);
	});

	it("splits step counter prefix cleanly in tutorial headings", () => {
		const doc = makeFakeDoc();
		const heading = doc.createElement("strong");
		heading.textContent = "1/4 · {icon:city} Cities & {icon:wonder} World Wonders";
		hydrateTutorialHeading(heading, 15);
		assert.equal(heading.children[0].className, "cnd-tut-step-num");
		assert.equal(heading.children[0].textContent, "1/4");
		assert.equal(heading.children[1].className, "cnd-tut-title-text");
		assert.equal(heading.textContent.includes("{icon:"), false);
	});

	it("hydrates every step and completion across all 6 tutorial chapters cleanly", () => {
		const doc = makeFakeDoc();
		for (const lesson of lessons) {
			const state = lesson.initialState();
			const entries = [...lesson.steps, ...(lesson.completion ? [lesson.completion] : [])];
			for (const entry of entries) {
				const fields = [entry.title, entry.text, entry.hint, entry.success].filter(Boolean);
				for (const rawField of fields) {
					const field = typeof rawField === "function" ? rawField(state) : rawField;
					assert.equal(field.includes("—"), false, `Unexpected em dash in ${lesson.id}: ${field}`);
					const host = doc.createElement("div");
					if (rawField === entry.text) {
						renderStructuredTutorialText(host, field);
					} else {
						appendFormattedInline(doc, host, field);
					}
					assert.equal(host.textContent.includes("{icon:"), false, `Unhydrated icon token in ${lesson.id}: ${field}`);
					assert.equal(host.textContent.includes("**"), false, `Unmatched bold markers in ${lesson.id}: ${field}`);
				}
			}
		}
	});

	it("Chapter 3 requires Kumasi trade and preserves +2 Culture Trade Tokens after Round 1", () => {
		const initial = caravansLesson.initialState();
		const cap = getPlayerCapital(initial, 0);
		assert.ok(cap);
		const kumasi = Object.values(initial.map).find((sp) => sp.cityState?.id === "kumasi");
		assert.ok(kumasi && hexDistance(cap.coord, kumasi.coord) === 2);
		const mid = hexNeighbors(cap.coord)
			.map((c) => initial.map[hexKey(c)])
			.find((sp) => sp && hexDistance(sp.coord, kumasi.coord) === 1 && sp.terrain !== "water");
		assert.ok(mid);

		const step2 = caravansLesson.steps.find((s) => s.id === "trade-city-state");
		assert.ok(step2?.validateMove);

		// Trading with a non-Kumasi space must be rejected by Step 2
		const badErr = step2.validateMove(initial, {
			type: "playEconomy",
			caravanActions: [{ deployAt: cap.coord, path: [mid.coord] }],
		});
		assert.equal(typeof badErr, "string");

		const goodMove = {
			type: "playEconomy",
			caravanActions: [{ deployAt: cap.coord, path: [mid.coord, kumasi.coord] }],
		};
		assert.equal(step2.validateMove(initial, goodMove), undefined);

		const after = caravansLesson.move(initial, goodMove);
		assert.equal(step2.complete?.(after), true);
		assert.equal(getFocusSlot(after.players[0], "culture").tradeTokens, 2);
	});

	it("Chapter 4 opens in an exact tie so spending +1 Combat genuinely flips the outcome", () => {
		const initial = combatLesson.initialState();
		const cap = getPlayerCapital(initial, 0);
		assert.ok(cap);
		const fort = Object.values(initial.map).find(
			(sp) => sp.fort?.owner === null && hexDistance(sp.coord, cap.coord) === 2
		);
		assert.ok(fort);
		const mid = hexNeighbors(cap.coord)
			.map((c) => initial.map[hexKey(c)])
			.find((sp) => sp && hexDistance(sp.coord, fort.coord) === 1 && sp.terrain !== "water");
		assert.ok(mid);

		const battle = combatLesson.move(initial, {
			type: "playMilitary",
			armyActions: [{ deployAt: cap.coord, path: [mid.coord, fort.coord] }],
		});
		assert.equal(battle.pending?.kind, "combat");
		const c = battle.pending.combat;
		const nearForts = Object.values(initial.map).filter(
			(sp) => sp.fort?.owner === null && hexDistance(sp.coord, cap.coord) <= 6
		);
		for (const f of nearForts) {
			const atk = c.attackerDie + c.attackerBaseBonus;
			const def = c.defenderDie + getTerrainDifficulty(initial.players[0], f.terrain) + 3;
			assert.ok(atk <= def && atk + 2 > def, `Expected fort ${f.key} to require 1-2 tokens (${atk} vs ${def})`);
		}

		const boosted = combatLesson.move(battle, { type: "combatBoost", mode: "addStrength" });
		// Same-turn Undo must work cleanly inside the tutorial combat modal too!
		const undone = combatLesson.move(boosted, { type: "undo" });
		assert.equal(undone.pending?.kind, "combat");
		assert.equal(undone.pending.combat.attackerTokensSpent, 0);
		assert.equal(getFocusSlot(undone.players[0], "military").tradeTokens, 2);

		const reboosted = combatLesson.move(undone, { type: "combatBoost", mode: "addStrength" });
		const resolved = combatLesson.move(reboosted, { type: "combatBoost", mode: "confirm" });
		assert.equal(resolved.pending, null);
		assert.equal(resolved.map[fort.key].fort?.owner, 0);
	});
});
