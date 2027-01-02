import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { initGame } from "civ-new-dawn-engine";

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

const { buildJournalBlocks, parseWonderMarketUpdate, tokenizeJournalText } = await import("../src/lib/journal.ts");

describe("Clash-inspired Action Journal grouping & formatting", () => {
	it("groups Military combat boosts + confirm + outcome into one turn card and collapses +1 Combat tokens", () => {
		const state = initGame(2, {}, "journal-combat-group");
		state.players[0].name = "bezecnik";
		const targetKey = Object.keys(state.map)[0];
		const targetCoord = state.map[targetKey].coord;

		state.log.push(
			{
				type: "move",
				round: 8,
				player: 0,
				move: { type: "playMilitary", armyActions: [{ deployAt: targetCoord, path: [targetCoord] }] },
				summary: "bezecnik resolved Military Tradition (slot 5, 1 army action(s))",
			},
			{
				type: "move",
				round: 8,
				player: 0,
				move: { type: "combatBoost", mode: "addStrength" },
				summary: "bezecnik spent 1 Military Trade Token for +1 Combat Value",
			},
			{
				type: "move",
				round: 8,
				player: 0,
				move: { type: "combatBoost", mode: "addStrength" },
				summary: "bezecnik spent 1 Military Trade Token for +1 Combat Value",
			},
			{
				type: "move",
				round: 8,
				player: 0,
				move: { type: "combatBoost", mode: "confirm" },
				summary: "bezecnik confirmed combat roll",
			},
			{
				type: "event",
				round: 8,
				summary: `bezecnik captured Fort at ${targetKey} (9 vs 6)`,
			}
		);

		const blocks = buildJournalBlocks(state, "all");
		// Setup + 1 grouped Military turn block (NOT 5 separate cards!)
		assert.equal(blocks.length, 2);
		const milBlock = blocks[0];
		assert.equal(milBlock.kind, "turn");
		assert.equal(milBlock.round, 8);
		assert.equal(milBlock.focusType, "military");
		assert.equal(milBlock.badge, "Slot 5");
		assert.equal(milBlock.rows.length, 2);
		assert.equal(milBlock.rows[0].text, "Military Tradition · 1 army move");
		assert.ok(milBlock.rows[1].combat, "Expected collapsed combat summary row");
		assert.equal(milBlock.rows[1].combat.won, true);
		assert.equal(milBlock.rows[1].combat.attackerScore, 9);
		assert.equal(milBlock.rows[1].combat.defenderScore, 6);
		assert.equal(milBlock.rows[1].combat.attackerBoosts, 2);
		// Verify clickable coordinate chip parsed out of targetKey
		assert.ok(
			milBlock.rows[1].segments.some(
				(seg) => seg.kind === "coord" && seg.coord.q === targetCoord.q && seg.coord.r === targetCoord.r
			)
		);
	});

	it("groups Event Dial + World Wonder market update and humanizes all snake_case Wonder IDs", () => {
		const state = initGame(2, {}, "journal-wonder-market");
		state.log.push(
			{
				type: "event",
				round: 8,
				summary: "Event Dial advanced to section 3: wonder",
			},
			{
				type: "event",
				round: 8,
				summary:
					"World Wonder market updated (cultural: cycled to hanging_gardens; economic: cycled to colossus; military: cycled to jebel_barkal; scientific: cycled to pyramids)",
			},
			{
				type: "roundEnd",
				round: 8,
				summary: "Round 9 begins",
			}
		);

		const blocks = buildJournalBlocks(state, "event");
		assert.equal(blocks.length, 1);
		const dial = blocks[0];
		assert.equal(dial.kind, "eventDial");
		assert.equal(dial.title, "Event Dial · Wonders");
		assert.equal(dial.badge, "Section 3/6");
		assert.equal(dial.rows.length, 1);
		const wm = dial.rows[0].wonderMarket;
		assert.ok(wm && wm.length === 4);
		assert.deepEqual(
			wm.map((item) => [item.categoryLabel, item.kind, item.wonderName]),
			[
				["Cultural", "cycled", "Hanging Gardens"],
				["Economic", "cycled", "Colossus"],
				["Military", "cycled", "Jebel Barkal"],
				["Scientific", "cycled", "Pyramids"],
			]
		);
	});

	it("parses mixed Wonder market discounts and reveals cleanly", () => {
		const parsed = parseWonderMarketUpdate(
			"World Wonder market updated (cultural: discount 1; economic: revealed petra; military: discount 2; scientific: cycled to oxford_university)"
		);
		assert.ok(parsed);
		assert.equal(parsed[0].kind, "discount");
		assert.equal(parsed[0].discount, 1);
		assert.equal(parsed[1].kind, "revealed");
		assert.equal(parsed[1].wonderName, "Petra");
		assert.equal(parsed[3].kind, "cycled");
		assert.equal(parsed[3].wonderName, "Oxford University");
	});

	it("folds Science + Tech Upgrade into one turn block and hides undone tentative moves", () => {
		const state = initGame(2, {}, "journal-sci-undo");
		state.players[0].name = "Ada";
		state.log.push(
			{
				type: "move",
				round: 2,
				player: 0,
				undoable: true,
				move: { type: "playScience" },
				summary: "Ada resolved Astrology (slot 4, Tech Dial +4 -> 4)",
			},
			{
				type: "undo",
				round: 2,
				player: 0,
				undoneIndex: 1,
				summary: "Ada undid previous action",
			},
			{
				type: "move",
				round: 2,
				player: 0,
				move: { type: "playScience" },
				summary: "Ada resolved Astrology (slot 4, Tech Dial +4 -> 4)",
			},
			{
				type: "move",
				round: 2,
				player: 0,
				move: { type: "upgradeFocusCard", focusType: "economy", useUnique: false },
				summary: "Ada upgraded economy to Guilds (Tier 2)",
			}
		);

		const blocks = buildJournalBlocks(state, "move");
		assert.equal(blocks.length, 1);
		assert.equal(blocks[0].focusType, "science");
		assert.equal(blocks[0].rows.length, 2);
		assert.equal(blocks[0].rows[0].text, "Astrology · Tech Dial +4 → 4");
		assert.equal(blocks[0].rows[1].text, "Upgraded Economy to Guilds (Tier 2)");
		assert.deepEqual(blocks[0].rows[1].pills, [{ label: "Tech Upgrade", tone: "gold" }]);
	});

	it("only turns coordinates present on the current map into clickable coord chips", () => {
		const state = initGame(2, {}, "journal-coords");
		const realKey = Object.keys(state.map)[0];
		const segs = tokenizeJournalText(`Hit ${realKey} and ignored 999,999`, state);
		assert.equal(segs.filter((s) => s.kind === "coord").length, 1);
	});
});
