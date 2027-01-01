import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { before, describe, it } from "node:test";
import { createContext, runInContext } from "node:vm";
import { applyMove, initGame } from "civ-new-dawn-engine";
import { compile, parse } from "svelte/compiler";
import { render } from "svelte/server";
import {
	getTradeTokenPicker,
	getTradeTokenReward,
	pickTradeTokenTarget,
	tradeTokenPickerKey,
	tradeTokenRewardMove,
} from "../src/lib/trade-token-picker.ts";

registerHooks({
	resolve(specifier, context, nextResolve) {
		if (specifier.endsWith(".js") && specifier.startsWith(".") && context.parentURL?.includes("/viewer/src/")) {
			const source = new URL(specifier.replace(/\.js$/, ".ts"), context.parentURL);
			if (existsSync(source)) {
				return nextResolve(source.href, context);
			}
		}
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

function fixture(kind = "commercialHub", adjacent = "water", tokens = {}) {
	const state = initGame(2, {}, "trade-token-picker");
	state.activePlayer = 0;
	for (const slot of state.players[0].focusRow) {
		slot.tradeTokens = tokens[slot.focusType] ?? 0;
	}
	state.map["99,99"] = {
		key: "99,99",
		coord: { q: 99, r: 99 },
		terrain: "grassland",
		district: { owner: 0, type: "commercialHub" },
	};
	if (adjacent) {
		state.map["100,99"] = {
			key: "100,99",
			coord: { q: 100, r: 99 },
			terrain: adjacent === "water" ? "water" : "grassland",
			...(adjacent === "cityState" ? { cityState: { id: "geneva", conqueredBy: null } } : {}),
		};
	}
	state.pending =
		kind === "commercialHub"
			? { kind: "districtActivation", queue: [{ player: 0, districtKey: "99,99", districtType: "commercialHub" }] }
			: { kind: "bonusSlotOne", player: 0 };
	return state;
}

const fullRow = { culture: 3, economy: 3, growth: 3, industry: 3, military: 3, science: 3 };
const card = (picker, focus) => picker.cards.find((entry) => entry.focus === focus);
function freeze(value) {
	if (value && typeof value === "object" && !Object.isFrozen(value)) {
		Object.freeze(value);
		Object.values(value).forEach(freeze);
	}
	return value;
}

function assertMatchesEngine(state, targets) {
	const picker = getTradeTokenPicker(state, 0, targets);
	const move = tradeTokenRewardMove(picker);
	assert.ok(move);
	const after = applyMove(state, move, 0);
	assert.deepEqual(
		after.players[0].focusRow.map((slot) => slot.focusType),
		state.players[0].focusRow.map((slot) => slot.focusType)
	);
	for (const entry of picker.cards) {
		assert.equal(after.players[0].focusRow.find((slot) => slot.focusType === entry.focus).tradeTokens, entry.after);
		assert.ok(entry.after <= 3);
	}
	return picker;
}

describe("Trade Token reward selection and engine-exact preview", () => {
	it("reads +1 or +2 from the current Hub's real adjacency, not the generic description", () => {
		for (const [adjacent, amount, targets] of [
			[null, 1, ["economy"]],
			["water", 2, ["economy", "culture"]],
			["cityState", 2, ["economy", "economy"]],
			["forest", 1, ["economy"]],
		]) {
			const state = fixture("commercialHub", adjacent);
			assert.equal(getTradeTokenReward(state).amount, amount);
			assertMatchesEngine(state, targets);
		}
		const state = fixture();
		state.map["90,90"] = {
			key: "90,90",
			coord: { q: 90, r: 90 },
			terrain: "grassland",
			district: { owner: 0, type: "commercialHub" },
		};
		state.pending.queue.unshift({ player: 0, districtKey: "90,90", districtType: "commercialHub" });
		assert.equal(getTradeTokenReward(state).amount, 1, "inspect queue[0], not the previous district");
	});

	it("places each Commercial Hub token on the player's chosen card(s) without arbitrary auto-spill", () => {
		const state = fixture("commercialHub", "water", { economy: 2, military: 3, industry: 2 });
		state.players[0].focusRow.reverse();
		const picker = assertMatchesEngine(state, ["economy", "industry"]);
		assert.equal(card(picker, "economy").incoming, 1);
		assert.equal(card(picker, "industry").incoming, 1);
		assert.equal(picker.spill, 0);
		assert.equal(picker.lost, 0);
		assert.deepEqual(tradeTokenRewardMove(picker), {
			type: "resolveDistrict",
			targetFocus: "economy",
			targetFocuses: ["economy", "industry"],
		});
	});

	it("caps each chosen card at 3 with no auto-spill when over-allocating to a full card", () => {
		const picker = assertMatchesEngine(fixture("commercialHub", "water", { economy: 3 }), ["economy", "economy"]);
		assert.equal(card(picker, "economy").incoming, 0);
		assert.equal(card(picker, "military").incoming, 0);
		assert.equal(picker.spill, 0);
		assert.equal(picker.received, 0);
		assert.equal(picker.lost, 2);
	});

	it("reports partial and total loss honestly while allowing full-row confirmation", () => {
		const partial = assertMatchesEngine(fixture("commercialHub", "water", { economy: 2 }), ["economy", "economy"]);
		assert.equal(partial.received, 1);
		assert.equal(partial.lost, 1);
		assert.equal(partial.complete, true);
		assert.ok(tradeTokenRewardMove(partial));

		const total = assertMatchesEngine(fixture("commercialHub", "water", fullRow), ["economy", "economy"]);
		assert.equal(total.received, 0);
		assert.equal(total.lost, 2);
		assert.equal(total.complete, true);
		assert.ok(tradeTokenRewardMove(total));
	});

	it("matches Capitalism's distinct/same recipients and loss WITHOUT Hub-style spill", () => {
		for (const [tokens, targets, received, lost] of [
			[{}, ["culture", "science"], 2, 0],
			[{}, ["culture", "culture"], 2, 0],
			[{ culture: 2 }, ["culture", "culture"], 1, 1],
			[{ culture: 3, science: 3 }, ["culture", "science"], 0, 2],
			[fullRow, ["military", "military"], 0, 2],
		]) {
			const picker = assertMatchesEngine(fixture("bonusSlotOne", null, tokens), targets);
			assert.equal(picker.received, received);
			assert.equal(picker.lost, lost);
			assert.equal(picker.spill, 0);
			assert.deepEqual(tradeTokenRewardMove(picker), {
				type: "resolveBonusSlotOne",
				choice: "tokens",
				tokenTargets: targets,
			});
		}
	});

	it("selection is immutable, edits single-token and two-token choices cleanly, and cannot submit before completion", () => {
		const state = fixture("commercialHub", "forest");
		const original = structuredClone(state);
		freeze(state);
		const empty = getTradeTokenPicker(state, 0);
		assert.equal(empty.complete, false);
		assert.equal(empty.received, 0);
		assert.equal(tradeTokenRewardMove(empty), null);
		const selected = pickTradeTokenTarget(empty, "economy");
		assert.deepEqual(selected, ["economy"]);
		const picker = getTradeTokenPicker(state, 0, selected);
		assert.deepEqual(pickTradeTokenTarget(picker, "culture"), ["culture"]);
		assert.deepEqual(empty.targets, []);
		assert.deepEqual(state, original);
	});

	it("adds two bonus picks, allows the same card twice, and edits the second until undo/reset", () => {
		const state = fixture("bonusSlotOne");
		let picker = getTradeTokenPicker(state, 0);
		picker = getTradeTokenPicker(state, 0, pickTradeTokenTarget(picker, "science"));
		assert.equal(picker.complete, false);
		assert.equal(tradeTokenRewardMove(picker), null);
		picker = getTradeTokenPicker(state, 0, pickTradeTokenTarget(picker, "science"));
		assert.deepEqual(picker.targets, ["science", "science"]);
		assert.equal(card(picker, "science").incoming, 2);
		assert.deepEqual(pickTradeTokenTarget(picker, "growth"), ["science", "growth"]);
		assert.equal(getTradeTokenPicker(state, 0, picker.targets.slice(0, -1)).complete, false);
		assert.deepEqual(getTradeTokenPicker(state, 0, []).targets, []);
	});

	it("rejects non-actors, spectators, blocked interaction, dropped seats and ended states", () => {
		const state = fixture();
		state.activePlayer = 1; // District queue, not active player, determines the actor.
		assert.equal(getTradeTokenPicker(state, 0).enabled, true);
		for (const [seat, blocked] of [
			[1, false],
			[undefined, false],
			[0, true],
		]) {
			const picker = getTradeTokenPicker(state, seat, ["economy"], blocked);
			assert.equal(picker.enabled, false);
			assert.deepEqual(pickTradeTokenTarget(picker, "culture"), ["economy"]);
			assert.equal(tradeTokenRewardMove(picker), null);
		}
		state.players[0].dropped = true;
		assert.equal(getTradeTokenPicker(state, 0).enabled, false);
		state.ended = true;
		assert.equal(getTradeTokenPicker(state, 0), null);
		assert.equal(getTradeTokenPicker(null, 0), null);
	});

	it("scopes picks to district, actor, log and history changes; filters invalid targets", () => {
		const state = fixture();
		const key = tradeTokenPickerKey(state, 0);
		assert.notEqual(tradeTokenPickerKey(state, 1), key);
		assert.notEqual(tradeTokenPickerKey(state, undefined), key);
		assert.notEqual(tradeTokenPickerKey(state, 0, "recap:1"), key);
		assert.notEqual(tradeTokenPickerKey(state, 0, "replay:1"), key);
		const next = structuredClone(state);
		next.pending.queue[0].districtKey = "98,98";
		assert.notEqual(tradeTokenPickerKey(next, 0), key);
		next.pending = state.pending;
		next.log.push({ type: "event", round: 1, summary: "Changed history" });
		assert.notEqual(tradeTokenPickerKey(next, 0), key);
		assert.deepEqual(getTradeTokenPicker(state, 0, ["invalid", "economy", "science", "culture"]).targets, [
			"economy",
			"science",
		]);
	});

	it("does not invent tokens when the queued Hub no longer belongs to the player", () => {
		const state = fixture();
		state.map["99,99"].district.owner = 1;
		assert.equal(getTradeTokenReward(state).amount, 0);
		assert.equal(assertMatchesEngine(state, ["economy"]).received, 0);
	});
});

const visible = (html) =>
	html
		.replace(/<svg[\s\S]*?<\/svg>/g, "")
		.replace(/<[^>]*>/g, "")
		.replace(/\s+/g, " ")
		.trim();
function button(html, attribute) {
	const match = html.match(new RegExp(`<button\\b[^>]*${attribute}[^>]*>[\\s\\S]*?<\\/button>`));
	assert.ok(match, `missing button ${attribute}`);
	return match[0];
}
const disabled = /\bdisabled(?:\s|>|=)/;

describe("Existing Focus Row token picker and compact prompt SSR", () => {
	let FocusRow;
	let PromptModal;
	before(async () => {
		({ default: FocusRow } = await import("../src/components/FocusRow.svelte"));
		({ default: PromptModal } = await import("../src/components/PromptModal.svelte"));
	});

	function row(state, targets = [], seat = 0, blocked = false, overrides = {}) {
		return render(FocusRow, {
			props: {
				state,
				player: state.players[0],
				canAct: false,
				selectedFocus: null,
				tokenPicker: getTradeTokenPicker(state, seat, targets, blocked),
				onSelectFocus() {
					assert.fail("render cannot play a Focus action");
				},
				onPickTradeToken() {
					assert.fail("render cannot choose a recipient");
				},
				...overrides,
			},
		}).body;
	}
	function prompt(state, targets = [], seat = 0, blocked = false, overrides = {}) {
		return render(PromptModal, {
			props: {
				state,
				viewerSeat: seat,
				preferences: null,
				exploreIndex: 0,
				exploreSide: "A",
				tokenPicker: getTradeTokenPicker(state, seat, targets, blocked),
				onActivate() {},
				onMinimize() {},
				onExploreChange() {},
				onSubmit() {
					assert.fail("render cannot submit a move");
				},
				onConfirmTradeTokens() {
					assert.fail("render cannot confirm a reward");
				},
				...overrides,
			},
		}).body;
	}

	it("uses precisely the existing six keyboard buttons, preserving current pips and showing incoming/cap on them", () => {
		const state = fixture("commercialHub", "water", { economy: 2 });
		const html = row(state, ["economy", "military"]);
		assert.equal((html.match(/data-focus-card=/g) ?? []).length, 6);
		const chosen = button(html, 'data-focus-card="economy"');
		assert.match(chosen, /type="button"/);
		assert.match(chosen, /aria-pressed="true"/);
		assert.match(chosen, /aria-label="Economy: 2\/3 Trade Tokens, incoming \+1, becomes 3\/3, selected recipient/);
		assert.doesNotMatch(chosen, disabled);
		assert.equal((chosen.match(/cnd-token-pip [^"]*filled/g) ?? []).length, 2);
		assert.equal((chosen.match(/cnd-token-pip [^"]*incoming/g) ?? []).length, 1);
		assert.match(visible(chosen), /2\/3.*Chosen \+1 → 3\/3/);
		assert.match(visible(button(html, 'data-focus-card="military"')), /Chosen \+1 → 1\/3/);
		assert.doesNotMatch(html, /<select/);
	});

	it("never shows hover impacts, card slides, or token-spend previews in reward mode", () => {
		const state = fixture();
		const html = row(state, ["economy"], 0, false, {
			canAct: true,
			selectedFocus: "science",
			spendTokens: 3,
			hoveredFocus: "industry",
			hoverPreview: { badgeText: "ACTION FORECAST" },
		});
		assert.doesNotMatch(
			html,
			/data-hover-impact|ACTION FORECAST|class="[^"]*will-shift|class="[^"]*hovered|class="[^"]*playable/
		);
		assert.match(button(html, 'data-focus-card="science"'), /aria-pressed="false"/);
	});

	it("has no duplicate card list/dropdown, omits noisy overflow text when cards have room, and enables only explicit confirmation", () => {
		const state = fixture();
		const empty = prompt(state);
		assert.match(visible(empty), /Choose cards below for \+2 Trade Tokens/);
		assert.doesNotMatch(visible(empty), /Overflow goes automatically/);
		assert.match(button(empty, "data-token-confirm"), disabled);
		const one = prompt(state, ["economy"]);
		assert.match(visible(one), /Token 1: Economy/);
		assert.match(button(one, "data-token-confirm"), disabled);
		const chosen = prompt(state, ["economy", "culture"]);
		assert.match(visible(chosen), /Economy \+ Culture selected/);
		assert.doesNotMatch(button(chosen, "data-token-confirm"), disabled);
		assert.match(chosen, /aria-live="polite" aria-atomic="true"/);
		assert.doesNotMatch(chosen, /<select|data-focus-card=|cnd-modal-backdrop/);
		assert.match(visible(chosen), /adjacent to water or a City-State/);
	});

	it("keeps full cards selectable and full-row confirmation available with a clear loss warning", () => {
		const state = fixture("commercialHub", "water", fullRow);
		assert.match(visible(prompt(state)), /All cards are full/);
		const html = prompt(state, ["economy", "economy"]);
		assert.match(visible(html), /2 tokens will be lost/);
		assert.equal(visible(button(html, "data-token-confirm")), "Confirm · 0 gained, 2 lost");
		assert.doesNotMatch(button(html, "data-token-confirm"), disabled);
		const fullCard = button(row(state, ["economy", "economy"]), 'data-focus-card="economy"');
		assert.doesNotMatch(fullCard, disabled);
		assert.match(visible(fullCard), /3\/3.*Chosen Full/);
	});

	it("Capitalism stays nonblocking, supports undo/reset, and preserves alternate bonus effect buttons", () => {
		const state = fixture("bonusSlotOne", null, { culture: 2 });
		const html = prompt(state, ["culture", "culture"]);
		assert.doesNotMatch(html, /<select|cnd-modal-backdrop|data-focus-card=/);
		assert.match(html, /cnd-dock-prompt/);
		assert.match(visible(html), /Resolve Slot-1/);
		assert.match(visible(html), /Culture \+ Culture selected/);
		assert.match(visible(html), /Max 3 per card: 1 token will be lost/);
		assert.doesNotMatch(button(html, "data-token-undo"), disabled);
		assert.doesNotMatch(button(html, "data-token-reset"), disabled);
		assert.match(button(prompt(state, ["science"]), "data-token-confirm"), disabled);
		assert.match(visible(prompt(state, ["science"])), /Choose a card below for token 2/);
	});

	it("disables row/confirm for spectators, other actors, minimized prompts and blocked interaction", () => {
		const state = fixture();
		for (const [seat, blocked] of [
			[1, false],
			[undefined, false],
			[0, true],
		]) {
			const tokenPicker = getTradeTokenPicker(state, seat, ["economy"], blocked);
			const html = row(state, ["economy"], seat, blocked, { tokenPicker });
			for (const slot of state.players[0].focusRow) {
				assert.match(button(html, `data-focus-card="${slot.focusType}"`), disabled);
			}
			const promptHtml = prompt(state, ["economy"], seat, blocked, { tokenPicker, viewerSeat: seat });
			if (seat === 0) {
				assert.match(button(promptHtml, "data-token-confirm"), disabled);
			} else {
				assert.doesNotMatch(promptHtml, /data-token-confirm/);
			}
		}
		const minimized = prompt(state, ["economy"], 0, false, { minimized: true });
		assert.match(minimized, /\binert\b/);
		assert.match(button(minimized, "data-token-confirm"), disabled);
	});
});

function componentAst(name) {
	const source = readFileSync(new URL(`../src/components/${name}.svelte`, import.meta.url), "utf8");
	return { source, ast: parse(source, { modern: true }) };
}
function declarationCode(component, name) {
	const declaration = component.ast.instance.content.body.find(
		(node) => node.type === "FunctionDeclaration" && node.id.name === name
	);
	assert.ok(declaration, `missing ${name}`);
	return stripTypeScriptTypes(component.source.slice(declaration.start, declaration.end));
}

describe("Actual interaction callbacks and App safety guards", () => {
	it("card clicks choose only; reward hover/focus/blur cannot trigger action previews", () => {
		const component = componentAst("FocusRow");
		const picks = [];
		const actions = [];
		const hovers = [];
		const context = createContext({
			pickingTokens: true,
			rewardPicker: { enabled: true },
			canAct: true,
			selectedFocus: null,
			hoveredFocus: "economy",
			slot: { focusType: "economy" },
			onPickTradeToken: (focus) => picks.push(focus),
			onSelectFocus: (focus) => actions.push(focus),
			onHoverFocus: (focus) => hovers.push(focus),
		});
		runInContext(declarationCode(component, "selectCard"), context);
		runInContext('selectCard("economy")', context);
		assert.deepEqual(picks, ["economy"]);
		context.rewardPicker.enabled = false;
		runInContext('selectCard("science")', context);
		assert.deepEqual(picks, ["economy"]);
		assert.deepEqual(actions, []);
		let handlers;
		function visit(node) {
			if (!node || typeof node !== "object") {
				return;
			}
			if (
				node.type === "RegularElement" &&
				node.name === "button" &&
				node.attributes.some((attr) => attr.name === "data-focus-card")
			) {
				handlers = node.attributes;
			}
			for (const child of Object.values(node)) {
				if (Array.isArray(child)) {
					child.forEach(visit);
				} else if (child && typeof child === "object") {
					visit(child);
				}
			}
		}
		visit(component.ast.fragment);
		for (const name of ["onmouseenter", "onmouseleave", "onfocus", "onblur"]) {
			const expression = handlers.find((attr) => attr.name === name).value.expression;
			runInContext(`(${component.source.slice(expression.start, expression.end)})()`, context);
		}
		assert.deepEqual(hovers, []);
		context.pickingTokens = false;
		runInContext('selectCard("science")', context);
		assert.deepEqual(actions, ["science"], "normal Focus selection remains intact");
	});

	it("only an enabled complete explicit confirmation calls the reward handler; undo/reset never submit", () => {
		const component = componentAst("PromptModal");
		const calls = [];
		const context = createContext({
			canPickTokens: true,
			rewardPicker: { complete: false },
			onConfirmTradeTokens: () => calls.push("confirm"),
			onUndoTradeToken: () => calls.push("undo"),
			onResetTradeTokens: () => calls.push("reset"),
		});
		for (const name of ["confirmTradeTokens", "undoTradeToken"]) {
			runInContext(declarationCode(component, name), context);
		}
		runInContext("confirmTradeTokens(); undoTradeToken(); undoTradeToken(true)", context);
		assert.deepEqual(calls, ["undo", "reset"]);
		context.rewardPicker.complete = true;
		runInContext("confirmTradeTokens()", context);
		assert.deepEqual(calls, ["undo", "reset", "confirm"]);
		context.canPickTokens = false;
		runInContext("confirmTradeTokens(); undoTradeToken(); undoTradeToken(true)", context);
		assert.deepEqual(calls, ["undo", "reset", "confirm"]);
	});

	it("App's actual prompt gate blocks replay, recap, movePending, tutorial, minimization, ended and non-actor seats", () => {
		const component = componentAst("App");
		const declaration = component.ast.instance.content.body
			.flatMap((node) => node.declarations ?? [])
			.find((node) => node.id.name === "canResolvePrompt");
		const expression = declaration.init.arguments[0];
		const code = component.source.slice(expression.start, expression.end);
		const values = {
			gameState: fixture(),
			viewerSeat: 0,
			expectedSeat: 0,
			promptMinimized: false,
			store: { replayActive: false, recapActive: false, movePending: false, tutorialBlocked: false },
		};
		const allowed = (overrides = {}) => runInContext(code, createContext({ ...values, ...overrides }));
		assert.equal(allowed(), true);
		for (const flag of Object.keys(values.store)) {
			assert.equal(allowed({ store: { ...values.store, [flag]: true } }), false, flag);
		}
		assert.equal(allowed({ promptMinimized: true }), false);
		assert.equal(allowed({ viewerSeat: 1 }), false);
		assert.equal(allowed({ viewerSeat: undefined }), false);
		assert.equal(allowed({ gameState: { ...values.gameState, ended: true } }), false);
	});
});
