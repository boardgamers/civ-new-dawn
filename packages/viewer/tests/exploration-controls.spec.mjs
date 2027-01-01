import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { before, describe, it } from "node:test";
import { createContext, runInContext } from "node:vm";
import {
	getLegalExplorePlacements,
	hexKey,
	initGame,
	isMapEdge,
	MAP_TILES,
	transformTileCoords,
} from "civ-new-dawn-engine";
import { compile, parse } from "svelte/compiler";
import { render } from "svelte/server";
import { getExplorationControls, getSelectedExplorationPlacement } from "../src/lib/exploration-controls.ts";

// Match the existing SSR tests: resolve viewer TypeScript and compile Svelte in memory.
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

const actions = ["rotateLeft", "rotateRight", "flip", "move"];
const fit = (q, r, rotation, side = "A", contactCount = 4) => ({ anchor: { q, r }, rotation, side, contactCount });
const placementKey = (p) => `${p.side}:${hexKey(p.anchor)}:${p.rotation}`;

function freeze(value) {
	if (value && typeof value === "object" && !Object.isFrozen(value)) {
		Object.freeze(value);
		for (const child of Object.values(value)) {
			freeze(child);
		}
	}
	return value;
}

function controlsAt(placements, placement) {
	return getExplorationControls(
		placements,
		placements.filter((p) => p.side === placement.side).indexOf(placement),
		placement.side
	);
}

function resolveAction(placements, action) {
	if (action === null) {
		return null;
	}
	assert.deepEqual(Object.keys(action).sort(), ["index", "side"], "navigation is a selection, not a gameplay move");
	assert.ok(Number.isInteger(action.index) && action.index >= 0);
	const sameSide = placements.filter((p) => p.side === action.side);
	assert.ok(action.index < sameSide.length, "action indexes the selected side, not the combined placement list");
	const chosen = getSelectedExplorationPlacement(placements, action.index, action.side);
	assert.equal(chosen, sameSide[action.index]);
	return chosen;
}

function edgesOf(state) {
	return Object.values(state.map)
		.filter((sp) => sp.terrain !== "water" && isMapEdge(state.map, sp.coord))
		.sort((a, b) => a.coord.q - b.coord.q || a.coord.r - b.coord.r);
}

function exploreAt(state, edgeCoord) {
	return {
		...state,
		units: [...state.units, { id: "explorer", owner: 0, kind: "caravan", pos: edgeCoord }],
		unexploredTileStack: state.unexploredTileStack.slice(0, -1),
		pending: {
			kind: "exploreTile",
			player: 0,
			unitId: "explorer",
			unitKind: "caravan",
			edgeCoord,
			drawnTileId: state.unexploredTileStack.at(-1),
			remainingMoves: 0,
			focusSlotValue: 5,
			cardId: "economy_1",
		},
	};
}

describe("Exploration selection and transforms", () => {
	it("wraps stale and negative indexes within a side and falls back when that side has no fits", () => {
		const placements = freeze([fit(0, 0, 1, "B"), fit(1, 0, 2), fit(2, 0, 3, "B"), fit(3, 0, 4)]);
		for (const [index, side, expected] of [
			[0, "A", 1],
			[1, "A", 3],
			[6, "A", 1],
			[-1, "A", 3],
			[-7, "A", 3],
			[5, "B", 2],
			[-4, "B", 0],
		]) {
			assert.equal(getSelectedExplorationPlacement(placements, index, side), placements[expected]);
			assert.equal(getExplorationControls(placements, index, side).chosen, placements[expected]);
		}
		const onlyB = freeze([fit(0, 0, 0, "B"), fit(0, 0, 3, "B"), fit(1, 0, 0, "B")]);
		for (const [index, expected] of [
			[0, 0],
			[8, 2],
			[-1, 2],
		]) {
			const controls = getExplorationControls(onlyB, index, "A");
			assert.equal(controls.chosen, onlyB[expected]);
			assert.equal(getSelectedExplorationPlacement(onlyB, index, "A"), controls.chosen);
			assert.deepEqual(controls, getExplorationControls(onlyB, index, "B"));
			assert.equal(controls.flip, null);
			for (const name of actions) {
				if (controls[name]) {
					assert.equal(resolveAction(onlyB, controls[name]).side, "B");
				}
			}
		}
	});

	it("rotates to the next valid sparse angle in each direction, wrapping without changing anchor or side", () => {
		const placements = freeze([
			fit(4, -2, 2),
			fit(8, -2, 1),
			fit(4, -2, 1, "B"),
			fit(4, -2, 5),
			fit(4, -2, 0),
			fit(4, 3, 4),
		]);
		for (const [rotation, left, right] of [
			[0, 5, 2],
			[2, 0, 5],
			[5, 2, 0],
		]) {
			const chosen = placements.find((p) => hexKey(p.anchor) === "4,-2" && p.side === "A" && p.rotation === rotation);
			const controls = controlsAt(placements, chosen);
			assert.equal(controls.chosen, chosen);
			for (const [action, expected] of [
				[controls.rotateLeft, left],
				[controls.rotateRight, right],
			]) {
				const next = resolveAction(placements, action);
				assert.deepEqual(next.anchor, chosen.anchor);
				assert.equal(next.side, "A");
				assert.equal(next.rotation, expected);
			}
			const rotatedRight = resolveAction(placements, controls.rotateRight);
			assert.equal(resolveAction(placements, controlsAt(placements, rotatedRight).rotateLeft), chosen);
		}
	});

	it("flips only to the exact same anchor and rotation, and flipping twice restores the selection", () => {
		const placements = freeze([fit(7, -3, 5), fit(7, -3, 0, "B"), fit(8, -3, 5, "B"), fit(7, -3, 5, "B")]);
		const flipped = resolveAction(placements, controlsAt(placements, placements[0]).flip);
		assert.equal(flipped, placements[3]);
		assert.equal(resolveAction(placements, controlsAt(placements, flipped).flip), placements[0]);
		assert.equal(controlsAt(placements.slice(0, 3), placements[0]).flip, null);
	});

	it("disables unavailable transforms independently, including an empty placement list", () => {
		const chosen = fit(0, 0, 0);
		assert.deepEqual(getExplorationControls([chosen], 0, "A"), {
			chosen,
			rotateLeft: null,
			rotateRight: null,
			flip: null,
			move: null,
		});
		const oppositeElsewhere = [chosen, fit(1, 0, 1, "B")];
		assert.deepEqual(getExplorationControls(oppositeElsewhere, 0, "A"), getExplorationControls([chosen], 0, "A"));
		const flipOnly = [chosen, fit(0, 0, 0, "B")];
		const controls = getExplorationControls(flipOnly, 0, "A");
		assert.equal(resolveAction(flipOnly, controls.flip), flipOnly[1]);
		assert.equal(controls.rotateLeft, null);
		assert.equal(controls.rotateRight, null);
		assert.equal(controls.move, null);
		for (const side of ["A", "B"]) {
			assert.equal(getSelectedExplorationPlacement([], -12, side), null);
			assert.deepEqual(getExplorationControls([], 25, side), {
				chosen: null,
				rotateLeft: null,
				rotateRight: null,
				flip: null,
				move: null,
			});
		}
	});

	it("Move visits every spatially ordered anchor once per cycle despite interleaved contact rankings", () => {
		const placements = freeze([
			fit(-1, 4, 5, "A", 8),
			fit(-4, 2, 4, "A", 7),
			fit(-1, -3, 2, "A", 7),
			fit(-1, 4, 0, "A", 6),
			fit(8, 0, 3, "A", 6),
			fit(-4, 2, 2, "A", 5),
			fit(-1, -3, 5, "A", 5),
			fit(8, 0, 0, "A", 4),
			fit(0, 0, 5, "B", 4),
		]);
		const expected = ["8,0", "-4,2", "-1,-3", "-1,4"];
		for (const list of [placements, [...placements].reverse()]) {
			let chosen = placements[0];
			for (let cycle = 0; cycle < 2; cycle++) {
				const seen = [];
				for (const anchor of expected) {
					chosen = resolveAction(list, controlsAt(list, chosen).move);
					assert.equal(hexKey(chosen.anchor), anchor);
					assert.equal(chosen.side, "A");
					seen.push(anchor);
				}
				assert.equal(new Set(seen).size, expected.length);
			}
		}
	});

	it("Move preserves orientation if possible, otherwise uses circular distance and the smaller-angle tie break", () => {
		for (const [from, available, expected] of [
			[2, [4, 2, 1], 2],
			[0, [3, 5], 5],
			[5, [3, 0], 0],
			[5, [4, 0], 0],
			[0, [5, 1], 1],
		]) {
			for (const rotations of [available, [...available].reverse()]) {
				const placements = freeze([fit(0, 0, from), ...rotations.map((rotation) => fit(1, 0, rotation))]);
				const moved = resolveAction(placements, getExplorationControls(placements, 0, "A").move);
				assert.deepEqual(moved.anchor, { q: 1, r: 0 });
				assert.equal(moved.rotation, expected);
				assert.equal(moved.side, "A");
			}
		}
	});

	it("does not sort, rewrite, or annotate input placements and returns deterministic selections", () => {
		const placements = [fit(1, 0, 5), fit(0, 0, 2), fit(1, 0, 0), fit(1, 0, 5, "B")];
		const before = structuredClone(placements);
		freeze(placements);
		for (const side of ["A", "B"]) {
			for (const index of [-11, -1, 0, 1, 14]) {
				const controls = getExplorationControls(placements, index, side);
				assert.deepEqual(getExplorationControls(placements, index, side), controls);
				for (const action of actions) {
					resolveAction(placements, controls[action]);
				}
			}
		}
		assert.deepEqual(placements, before);
	});
});

function reachable(graph, start) {
	const seen = new Set([start]);
	const queue = [start];
	for (let i = 0; i < queue.length; i++) {
		for (const next of graph.get(queue[i])) {
			if (!seen.has(next)) {
				seen.add(next);
				queue.push(next);
			}
		}
	}
	return seen;
}

function assertAllFitsReachable(placements, label) {
	assert.ok(placements.length > 0, `${label}: fixture must exercise legal fits`);
	const graph = new Map(placements.map((p) => [placementKey(p), []]));
	const reverse = new Map(placements.map((p) => [placementKey(p), []]));
	assert.equal(graph.size, placements.length, `${label}: fits are unique`);
	for (const chosen of placements) {
		const controls = controlsAt(placements, chosen);
		assert.equal(controls.chosen, chosen);
		// Current tile faces have equal footprints, so every legal fit has an exact flip.
		assert.ok(controls.flip, `${label}: ${placementKey(chosen)} has no exact flip`);
		for (const action of actions) {
			const next = resolveAction(placements, controls[action]);
			if (!next) {
				continue;
			}
			assert.ok(graph.has(placementKey(next)), `${label}: ${action} invented a fit`);
			if (action === "flip") {
				assert.deepEqual(next.anchor, chosen.anchor);
				assert.equal(next.rotation, chosen.rotation);
				assert.notEqual(next.side, chosen.side);
			} else {
				assert.equal(next.side, chosen.side);
				if (action === "move") {
					assert.notDeepEqual(next.anchor, chosen.anchor);
				} else {
					assert.deepEqual(next.anchor, chosen.anchor);
					assert.notEqual(next.rotation, chosen.rotation);
				}
			}
			graph.get(placementKey(chosen)).push(placementKey(next));
			reverse.get(placementKey(next)).push(placementKey(chosen));
		}
	}
	const start = placementKey(placements[0]);
	const all = new Set(graph.keys());
	assert.deepEqual(reachable(graph, start), all, `${label}: some legal fits cannot be reached`);
	// Forward + reverse BFS proves reachability from *every* starting fit, without a quadratic sweep.
	assert.deepEqual(reachable(reverse, start), all, `${label}: navigation can get trapped`);
}

describe("Exploration controls against engine placements", () => {
	it("keeps A/B footprints equal for every current MAP_TILES face at all six rotations", () => {
		assert.ok(MAP_TILES.length > 0);
		for (const tile of MAP_TILES) {
			const offsets = (side) => tile.sides[side].map((sp) => hexKey(sp.offset)).sort();
			assert.deepEqual(offsets("A"), offsets("B"), `${tile.id}: exact flipping requires the same footprint`);
			for (let rotation = 0; rotation < 6; rotation++) {
				const footprint = (side) =>
					transformTileCoords(tile, side, { q: -7, r: 3 }, rotation)
						.map((sp) => sp.key)
						.sort();
				assert.deepEqual(footprint("A"), footprint("B"), `${tile.id}, rotation ${rotation}`);
			}
		}
	});

	for (const playerCount of [2, 3, 4, 5]) {
		it(`reaches every engine-approved fit from every selection on representative ${playerCount}-player edges`, () => {
			// One map per size and three separated edges cover sparse, multi-spot and fallback-contact fits.
			// Do not rebuild these maps in a global beforeEach or enumerate all tile/edge/seed combinations.
			const base = initGame(playerCount, {}, `exploration-controls-${playerCount}`);
			const edges = edgesOf(base);
			for (const edge of [edges[0], edges[Math.floor(edges.length / 2)], edges.at(-1)]) {
				const state = exploreAt(base, edge.coord);
				const before = structuredClone(state);
				freeze(state);
				const placements = getLegalExplorePlacements(state);
				const beforePlacements = structuredClone(placements);
				freeze(placements);
				assertAllFitsReachable(placements, `${playerCount}p at ${hexKey(edge.coord)}`);
				assert.deepEqual(state, before, "preview navigation must not mutate gameplay state");
				assert.deepEqual(placements, beforePlacements);
			}
		});
	}
});

function visible(html) {
	return html
		.replace(/<svg[\s\S]*?<\/svg>/g, "")
		.replace(/<[^>]*>/g, "")
		.replace(/\s+/g, " ")
		.trim();
}

function button(html, action) {
	const result = html.match(new RegExp(`<button\\b[^>]*data-explore-action="${action}"[^>]*>[\\s\\S]*?<\\/button>`));
	assert.ok(result, `missing ${action} button`);
	return result[0];
}

describe("Exploration prompt presentation and callback wiring", () => {
	let PromptModal;
	let state;
	before(async () => {
		({ default: PromptModal } = await import("../src/components/PromptModal.svelte"));
		const base = initGame(2, {}, "exploration-controls-2");
		const edges = edgesOf(base);
		state = freeze(exploreAt(base, edges[Math.floor(edges.length / 2)].coord));
	});

	function renderPrompt(overrides = {}) {
		return render(PromptModal, {
			props: {
				state,
				viewerSeat: 0,
				preferences: null,
				exploreIndex: 0,
				exploreSide: "A",
				onActivate() {},
				onMinimize() {},
				onExploreChange() {
					assert.fail("rendering must not navigate");
				},
				onSubmit() {
					assert.fail("rendering must not submit gameplay");
				},
				...overrides,
			},
		}).body;
	}

	it("renders accessible rotation icons and plain-language Flip, Move and Place controls without debug details", () => {
		const html = renderPrompt();
		for (const direction of ["left", "right"]) {
			const control = button(html, `rotate-${direction}`);
			assert.match(control, new RegExp(`aria-label="Rotate tile ${direction}"`));
			assert.match(control, /<svg\b[^>]*aria-hidden="true"/);
			assert.match(control, /title="[^"]*same spot/);
			assert.equal(visible(control), "");
		}
		for (const [action, text, tooltip] of [
			["flip", "Flip", /without moving or rotating/],
			["move", "Move tile", /next spot/],
			["place", "Place tile", /exactly as shown on the map/],
		]) {
			const control = button(html, action);
			assert.equal(visible(control), text);
			assert.match(control, /<svg\b/);
			assert.match(control, tooltip);
		}
		assert.doesNotMatch(visible(html), /anchor|contact|\bside [AB]\b|\brotation\b|\bfit \d|exp_\d|\(-?\d+,\s*-?\d+\)/i);
		assert.doesNotMatch(html, /data-explore-action="skip"/);
	});

	it("only gives controls to the pending actor, not another seat or a spectator", () => {
		const otherActivePlayer = { ...state, activePlayer: 1 };
		assert.match(renderPrompt({ state: otherActivePlayer }), /data-explore-action="place"/);
		for (const viewerSeat of [1, undefined]) {
			const html = renderPrompt({ state: otherActivePlayer, viewerSeat });
			assert.doesNotMatch(html, /data-explore-action=/);
			assert.ok(visible(html).includes(`Waiting for ${state.players[0].name} to place the tile`));
		}
	});

	it("explains a single legal orientation and disables both rotation buttons", () => {
		const base = initGame(3, {}, "exploration-controls-3");
		const singleOrientation = exploreAt(base, edgesOf(base).at(-1).coord);
		const controls = getExplorationControls(getLegalExplorePlacements(singleOrientation), 0, "A");
		assert.equal(controls.rotateLeft, null, "fixture should have one orientation at this anchor");
		const html = renderPrompt({ state: freeze(singleOrientation) });
		assert.match(visible(html), /Only one orientation fits here/);
		for (const action of ["rotate-left", "rotate-right"]) {
			assert.match(button(html, action), /\bdisabled(?:\s|>|=)/);
			assert.match(button(html, action), /No other orientation fits in this spot/);
		}
		assert.doesNotMatch(button(html, "flip"), /\bdisabled(?:\s|>|=)/);
	});

	it("shows Skip, not placement or navigation controls, when there are no legal fits", () => {
		const interior = Object.values(state.map).find((sp) => !isMapEdge(state.map, sp.coord));
		assert.ok(interior);
		const blocked = freeze({ ...state, pending: { ...state.pending, edgeCoord: interior.coord } });
		assert.deepEqual(getLegalExplorePlacements(blocked), []);
		const html = renderPrompt({ state: blocked });
		assert.equal(visible(button(html, "skip")), "Skip exploration");
		assert.match(visible(html), /no room for this tile/);
		assert.doesNotMatch(html, /data-explore-action="(?:rotate-left|rotate-right|flip|move|place)"/);
		assert.doesNotMatch(renderPrompt({ state: blocked, viewerSeat: undefined }), /data-explore-action=/);
	});

	it("runs the actual navigation handlers without submitting gameplay; only Place and Skip submit", () => {
		// SSR cannot dispatch events. Execute the component's own parsed callbacks with spies,
		// rather than testing a handwritten imitation or adding a browser dependency to this unit suite.
		const source = readFileSync(new URL("../src/components/PromptModal.svelte", import.meta.url), "utf8");
		const ast = parse(source, { modern: true });
		const change = ast.instance.content.body.find(
			(node) => node.type === "FunctionDeclaration" && node.id.name === "changeExploration"
		);
		assert.ok(change);
		const handlers = new Map();
		function visit(node) {
			if (!node || typeof node !== "object") {
				return;
			}
			if (node.type === "RegularElement" && node.name === "button") {
				const action = node.attributes.find((attr) => attr.name === "data-explore-action")?.value[0]?.data;
				if (action) {
					const expression = node.attributes.find((attr) => attr.name === "onclick").value.expression;
					handlers.set(action, source.slice(expression.start, expression.end));
				}
			}
			for (const child of Object.values(node)) {
				if (Array.isArray(child)) {
					child.forEach(visit);
				} else if (child && typeof child === "object") {
					visit(child);
				}
			}
		}
		visit(ast.fragment);
		const placements = freeze([
			fit(0, 0, 0),
			fit(0, 0, 2),
			fit(0, 0, 5),
			fit(0, 0, 0, "B"),
			fit(1, 0, 0),
			fit(1, 0, 0, "B"),
		]);
		const controls = getExplorationControls(placements, 0, "A");
		const navigations = [];
		const submissions = [];
		const context = createContext({
			isMyPrompt: true,
			exploreControls: controls,
			chosenExplore: controls.chosen,
			onExploreChange(index, side) {
				navigations.push({ index, side });
				context.exploreControls = getExplorationControls(placements, index, side);
				context.chosenExplore = context.exploreControls.chosen;
			},
			onSubmit(move) {
				submissions.push(structuredClone(move));
			},
		});
		runInContext(stripTypeScriptTypes(source.slice(change.start, change.end)), context);
		const click = (action) => {
			assert.ok(handlers.has(action), `missing ${action} callback`);
			runInContext(`(${handlers.get(action)})()`, context);
		};
		const navigationActions = [
			["rotate-left", "rotateLeft"],
			["rotate-right", "rotateRight"],
			["flip", "flip"],
			["move", "move"],
		];
		for (const [action, property] of navigationActions) {
			const expected = context.exploreControls[property];
			assert.ok(expected);
			click(action);
			assert.deepEqual(navigations.at(-1), expected);
			assert.equal(context.chosenExplore, resolveAction(placements, expected));
			assert.deepEqual(submissions, []);
		}
		assert.equal(navigations.length, 4);
		context.isMyPrompt = false;
		for (const [action] of navigationActions) {
			click(action);
		}
		context.isMyPrompt = true;
		context.exploreControls = getExplorationControls([], 0, "A");
		for (const [action] of navigationActions) {
			click(action);
		}
		assert.equal(navigations.length, 4, "non-actor and disabled navigation must be inert");
		assert.deepEqual(submissions, []);
		context.exploreControls = controlsAt(placements, context.chosenExplore);
		click("place");
		context.chosenExplore = null;
		click("skip");
		assert.deepEqual(submissions, [
			{ type: "placeExploredTile", anchor: { q: 1, r: 0 }, rotation: 0, side: "B" },
			{ type: "skipExplore" },
		]);
	});
});
