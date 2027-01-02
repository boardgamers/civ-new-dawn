import {
	collectUndoneIndices,
	EVENT_DIAL_SECTIONS,
	GOVERNMENTS,
	hexKey,
	WONDER_BY_ID,
	type EventIcon,
	type FocusType,
	type GameState,
	type HexCoord,
	type LogEntry,
	type Move,
	type WonderCategory,
} from "civ-new-dawn-engine";
import { BARBARIAN_DIRECTION_KEY } from "./barbarian-forecast.js";
import { EVENT_ICON_META, FOCUS_META } from "./ui-helpers.js";

export type JournalFilter = "all" | "move" | "event";

export type JournalTextSegment = { kind: "text"; text: string } | { kind: "coord"; label: string; coord: HexCoord };

export interface JournalPill {
	label: string;
	tone: "gain" | "loss" | "gold" | "neutral";
}

export interface JournalWonderChange {
	category: WonderCategory;
	categoryLabel: string;
	kind: "cycled" | "revealed" | "discount";
	wonderName?: string;
	discount?: number;
}

export interface JournalCombatSummary {
	outcomeText: string;
	won: boolean;
	attackerScore: number;
	defenderScore: number;
	attackerBoosts: number;
	attackerRerolls: number;
	defenderBoosts: number;
	defenderRerolls: number;
}

export interface JournalRow {
	id: string;
	logIndex: number;
	/** Present when a different seat acts inside a shared Event Dial / Draft / Combat block. */
	actorSeat?: number;
	text: string;
	segments: JournalTextSegment[];
	pills?: JournalPill[];
	combat?: JournalCombatSummary;
	wonderMarket?: JournalWonderChange[];
	tone?: "default" | "accent" | "danger" | "victory";
}

export interface JournalBlock {
	id: string;
	kind: "init" | "draft" | "turn" | "eventDial" | "event" | "drop" | "gameEnd";
	round: number;
	/** Log index to jump to when replaying from this block. */
	replayIndex: number;
	/** Primary player seat for player turn blocks (drives left border & emblem). */
	playerSeat?: number;
	/** Primary Focus Card played for turn blocks. */
	focusType?: FocusType;
	/** Header title (e.g. "Military · Slot 5", "Event Dial · World Wonders", "Victory"). */
	title: string;
	/** Optional compact header badge (e.g. "Slot 5", "Section 3"). */
	badge?: string;
	/** Event icons for Event Dial blocks. */
	eventIcons?: EventIcon[];
	rows: JournalRow[];
}

const FOCUS_BY_MOVE: Partial<Record<Move["type"], FocusType>> = {
	playCulture: "culture",
	playEconomy: "economy",
	playGrowth: "growth",
	playIndustry: "industry",
	playMilitary: "military",
	playScience: "science",
};

const WONDER_CATEGORY_LABEL: Record<WonderCategory, string> = {
	cultural: "Cultural",
	economic: "Economic",
	military: "Military",
	scientific: "Scientific",
};

function isWonderCategory(raw: string): raw is WonderCategory {
	return raw === "cultural" || raw === "economic" || raw === "military" || raw === "scientific";
}

function humanizeWonderId(id: string): string {
	const direct = WONDER_BY_ID[id];
	if (direct) {
		return direct.name;
	}
	return id
		.split("_")
		.filter(Boolean)
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join(" ");
}

function humanizeFocusOrGov(raw: string): string {
	if (raw in FOCUS_META) {
		return FOCUS_META[raw as FocusType].label;
	}
	if (raw in GOVERNMENTS) {
		return GOVERNMENTS[raw as keyof typeof GOVERNMENTS].name;
	}
	if (raw === "none") {
		return "None";
	}
	return raw;
}

/** Replaces raw engine IDs / arrows with human-readable typography. */
export function cleanJournalText(raw: string): string {
	let text = raw.replace(/\s*->\s*/g, " → ");
	// Replace any known snake_case wonder IDs (e.g. hanging_gardens, jebel_barkal)
	text = text.replace(/\b([a-z]+(?:_[a-z]+)+)\b/g, (match) => (WONDER_BY_ID[match] ? WONDER_BY_ID[match].name : match));
	// Replace single-word wonder IDs only in known wonder contexts ("seized colossus", "built pyramids")
	text = text.replace(/\b(seized|built|cycled to|revealed)\s+([a-z_]+)\b/gi, (_m, verb: string, id: string) => {
		const w = WONDER_BY_ID[id.toLowerCase()];
		return w ? `${verb} ${w.name}` : `${verb} ${id}`;
	});
	// Clean lowercase focus/government names in common phrases
	text = text.replace(/\bupgraded ([a-z]+) to\b/g, (_m, f: string) => `upgraded ${humanizeFocusOrGov(f)} to`);
	text = text.replace(/\(\+(\d+) ([a-z]+)\)/g, (_m, n: string, f: string) => `(+${n} ${humanizeFocusOrGov(f)})`);
	text = text.replace(/Trade Token on ([a-z]+)\b/g, (_m, f: string) => `Trade Token on ${humanizeFocusOrGov(f)}`);
	text = text.replace(/Government \(([a-z]+)\)/g, (_m, g: string) => `Government (${humanizeFocusOrGov(g)})`);
	text = text.replace(/\b(\d+) caravan\(s\), (\d+) trade\(s\)/g, (_m, c: string, t: string) => {
		const cNum = Number(c);
		const tNum = Number(t);
		const cPart = `${cNum} caravan${cNum === 1 ? "" : "s"}`;
		return tNum > 0 ? `${cPart}, ${tNum} trade${tNum === 1 ? "" : "s"}` : cPart;
	});
	text = text.replace(/\b(\d+) army action\(s\)/g, (_m, a: string) => {
		const aNum = Number(a);
		return `${aNum} army move${aNum === 1 ? "" : "s"}`;
	});
	text = text.replace(/\b(\d+) district\(s\), (\d+) reinforced\b/g, (_m, d: string, r: string) => {
		const dNum = Number(d);
		const rNum = Number(r);
		const parts: string[] = [];
		if (dNum > 0) {
			parts.push(`${dNum} district${dNum === 1 ? "" : "s"}`);
		}
		if (rNum > 0) {
			parts.push(`${rNum} reinforced`);
		}
		return parts.length > 0 ? parts.join(", ") : "no change";
	});
	text = text.replace(/\b(\d+) district\(s\)/g, (_m, d: string) => {
		const dNum = Number(d);
		return `${dNum} district${dNum === 1 ? "" : "s"}`;
	});
	return text;
}

/** Strips redundant leading "<PlayerName> " when already displayed in the card header. */
function stripLeadingActor(text: string, playerName: string | undefined): string {
	if (!playerName) {
		return text;
	}
	if (text.startsWith(`${playerName} `)) {
		const rest = text.slice(playerName.length + 1);
		return rest.charAt(0).toUpperCase() + rest.slice(1);
	}
	if (text.startsWith(`${playerName}'s `)) {
		const rest = text.slice(playerName.length + 3);
		return rest.charAt(0).toUpperCase() + rest.slice(1);
	}
	return text;
}

/** Tokenizes formatted text into plain spans and clickable `(q, r)` map coordinate chips. */
export function tokenizeJournalText(text: string, state: GameState): JournalTextSegment[] {
	const segments: JournalTextSegment[] = [];
	const coordRe = /\(?(-?\d+)\s*,\s*(-?\d+)\)?/g;
	let lastIdx = 0;
	for (const match of text.matchAll(coordRe)) {
		const idx = match.index ?? 0;
		const q = Number(match[1]);
		const r = Number(match[2]);
		const key = hexKey({ q, r });
		if (!state.map[key]) {
			continue;
		}
		if (idx > lastIdx) {
			segments.push({ kind: "text", text: text.slice(lastIdx, idx) });
		}
		segments.push({ kind: "coord", label: `(${q}, ${r})`, coord: { q, r } });
		lastIdx = idx + match[0].length;
	}
	if (lastIdx < text.length) {
		segments.push({ kind: "text", text: text.slice(lastIdx) });
	}
	return segments.length > 0 ? segments : [{ kind: "text", text }];
}

/** Parses `"World Wonder market updated (cultural: cycled to hanging_gardens; ...)"` into structured rows. */
export function parseWonderMarketUpdate(summary: string): JournalWonderChange[] | null {
	const m = summary.match(/^World Wonder market updated \((.+)\)$/);
	if (!m) {
		return null;
	}
	const items: JournalWonderChange[] = [];
	for (const rawPart of m[1]!.split(";")) {
		const part = rawPart.trim();
		const colonIdx = part.indexOf(":");
		if (colonIdx === -1) {
			continue;
		}
		const catRaw = part.slice(0, colonIdx).trim().toLowerCase();
		if (!isWonderCategory(catRaw)) {
			continue;
		}
		const detail = part.slice(colonIdx + 1).trim();
		const cycled = detail.match(/^cycled to\s+(.+)$/i);
		if (cycled) {
			items.push({
				category: catRaw,
				categoryLabel: WONDER_CATEGORY_LABEL[catRaw],
				kind: "cycled",
				wonderName: humanizeWonderId(cycled[1]!.trim()),
			});
			continue;
		}
		const revealed = detail.match(/^revealed\s+(.+)$/i);
		if (revealed) {
			items.push({
				category: catRaw,
				categoryLabel: WONDER_CATEGORY_LABEL[catRaw],
				kind: "revealed",
				wonderName: humanizeWonderId(revealed[1]!.trim()),
			});
			continue;
		}
		const discount = detail.match(/^discount\s+(\d+)$/i);
		if (discount) {
			items.push({
				category: catRaw,
				categoryLabel: WONDER_CATEGORY_LABEL[catRaw],
				kind: "discount",
				discount: Number(discount[1]),
			});
		}
	}
	return items.length > 0 ? items : null;
}

/** Parses `"Event Dial advanced to section 3: wonder"` into section number and icons. */
function parseEventDialHeader(summary: string): { sectionNum: number; icons: EventIcon[] } | null {
	const m = summary.match(/^Event Dial advanced to section (\d+):\s*(.+)$/);
	if (!m) {
		return null;
	}
	const sectionNum = Number(m[1]);
	const section = EVENT_DIAL_SECTIONS[sectionNum - 1];
	const icons = section ? [...section.icons] : [];
	return { sectionNum, icons };
}

/** Parses combat outcome event strings like `"bezecnik captured Fort at 3,-1 (9 vs 6)"`. */
function parseCombatOutcome(
	summary: string
): { text: string; attackerScore: number; defenderScore: number; won: boolean } | null {
	const m = summary.match(/^(.+?)\s+\((\d+)\s+vs\s+(\d+)\)$/);
	if (!m) {
		return null;
	}
	const text = m[1]!;
	const attackerScore = Number(m[2]);
	const defenderScore = Number(m[3]);
	const repelled = /was repelled/i.test(text);
	return {
		text,
		attackerScore,
		defenderScore,
		won: !repelled && attackerScore > defenderScore,
	};
}

/** Extracts `(slot N, ...)` from a main Focus Card summary for a clean header badge + tighter body text. */
function extractSlotAndCleanCardSummary(
	rawSummary: string,
	playerName: string | undefined
): { slotBadge?: string; bodyText: string } {
	let text = stripLeadingActor(cleanJournalText(rawSummary), playerName);
	// "Resolved Military Tradition (slot 5, 1 army move)" -> slotBadge: "Slot 5", bodyText: "Military Tradition · 1 army move"
	const m = text.match(/^Resolved\s+([^(]+?)\s*\(slot\s+(\d+)(?:(?:,\s*|:\s*)(.+))?\)$/i);
	if (m) {
		const cardName = m[1]!.trim();
		const slotNum = m[2]!;
		const detail = m[3]?.trim();
		return {
			slotBadge: `Slot ${slotNum}`,
			bodyText: detail ? `${cardName} · ${detail}` : cardName,
		};
	}
	return { bodyText: text };
}

function makeRow(
	state: GameState,
	logIndex: number,
	rawText: string,
	opts?: {
		actorSeat?: number;
		stripPlayerName?: string;
		pills?: JournalPill[];
		combat?: JournalCombatSummary;
		wonderMarket?: JournalWonderChange[];
		tone?: JournalRow["tone"];
	}
): JournalRow {
	const cleaned = opts?.stripPlayerName
		? stripLeadingActor(cleanJournalText(rawText), opts.stripPlayerName)
		: cleanJournalText(rawText);
	return {
		id: `row-${logIndex}`,
		logIndex,
		actorSeat: opts?.actorSeat,
		text: cleaned,
		segments: tokenizeJournalText(cleaned, state),
		pills: opts?.pills,
		combat: opts?.combat,
		wonderMarket: opts?.wonderMarket,
		tone: opts?.tone,
	};
}

function isCombatEventSummary(summary: string): boolean {
	return /\(\d+\s+vs\s+\d+\)$/.test(summary);
}

/**
 * Groups and formats `state.log` into Clash-inspired chronological-within-block, newest-first journal cards.
 */
export function buildJournalBlocks(state: GameState, filter: JournalFilter = "all"): JournalBlock[] {
	const undone = collectUndoneIndices(state.log, state.log.length);
	const active: { entry: LogEntry; idx: number }[] = [];
	for (let i = 0; i < state.log.length; i += 1) {
		const entry = state.log[i]!;
		if (entry.type === "undo" || undone.has(i)) {
			continue;
		}
		active.push({ entry, idx: i });
	}

	const blocks: JournalBlock[] = [];
	let pos = 0;

	while (pos < active.length) {
		const { entry, idx } = active[pos]!;

		// 1. Setup / Init entry
		if (entry.type === "init") {
			blocks.push({
				id: `init-${idx}`,
				kind: "init",
				round: 0,
				replayIndex: idx,
				title: "Game Setup",
				rows: [makeRow(state, idx, entry.simple ?? `Started ${entry.players}-player Terra Incognita game`)],
			});
			pos += 1;
			continue;
		}

		// 2. Skip standalone Round N begins markers (round dividers already separate rounds cleanly!)
		if (entry.type === "roundEnd") {
			pos += 1;
			continue;
		}

		// 3. Leader Draft group
		if (entry.type === "move" && entry.move.type === "draftLeader") {
			const rows: JournalRow[] = [];
			const startIdx = idx;
			while (pos < active.length) {
				const cur = active[pos]!;
				if (cur.entry.type !== "move" || cur.entry.move.type !== "draftLeader") {
					break;
				}
				const pl = state.players[cur.entry.player];
				rows.push(
					makeRow(state, cur.idx, cur.entry.summary, {
						actorSeat: cur.entry.player,
						stripPlayerName: pl?.name,
					})
				);
				pos += 1;
			}
			blocks.push({
				id: `draft-${startIdx}`,
				kind: "draft",
				round: 0,
				replayIndex: startIdx,
				title: "Leader Draft",
				rows,
			});
			continue;
		}

		// 4. Event Dial round-end block (groups Event Dial header + Barbarian Spawn/Move + Wonder Market + Districts + Governments)
		if (entry.type === "event") {
			const dial = parseEventDialHeader(entry.summary);
			if (dial) {
				const startIdx = idx;
				const round = entry.round;
				const rows: JournalRow[] = [];
				const titleIcons = dial.icons.map((ic) => EVENT_ICON_META[ic].short).join(" & ");
				pos += 1;

				while (pos < active.length) {
					const cur = active[pos]!;
					if (cur.entry.type === "roundEnd") {
						pos += 1;
						break;
					}
					if (cur.entry.type === "gameEnd") {
						break;
					}
					if (cur.entry.type === "event") {
						if (parseEventDialHeader(cur.entry.summary)) {
							break;
						}
						// Structured World Wonder market update
						const wonderChanges = parseWonderMarketUpdate(cur.entry.summary);
						if (wonderChanges) {
							rows.push(
								makeRow(state, cur.idx, "World Wonder Market", {
									wonderMarket: wonderChanges,
								})
							);
							pos += 1;
							continue;
						}
						// Barbarian movement with compass direction pill
						const barbMove = cur.entry.summary.match(/^Barbarians moved \(roll (\d+), (\d+) moved\/raided\)$/);
						if (barbMove) {
							const roll = Number(barbMove[1]);
							const moved = Number(barbMove[2]);
							const dir = BARBARIAN_DIRECTION_KEY.find((d) => d.roll === roll);
							const dirLabel = dir ? `${dir.roll} · ${dir.arrow} ${dir.short}` : `Roll ${roll}`;
							rows.push(
								makeRow(state, cur.idx, `Barbarians moved (${moved} unit${moved === 1 ? "" : "s"})`, {
									pills: [{ label: `Die ${dirLabel}`, tone: "loss" }],
									tone: "danger",
								})
							);
							pos += 1;
							continue;
						}
						// Barbarian spawn
						const barbSpawn = cur.entry.summary.match(/^Barbarian spawned at ([A-Z]) \(([^)]+)\)$/);
						if (barbSpawn) {
							rows.push(
								makeRow(state, cur.idx, `Barbarian spawned at ${barbSpawn[2]}`, {
									pills: [{ label: `Spawn ${barbSpawn[1]}`, tone: "loss" }],
									tone: "danger",
								})
							);
							pos += 1;
							continue;
						}
						rows.push(makeRow(state, cur.idx, cur.entry.summary));
						pos += 1;
						continue;
					}
					if (
						cur.entry.type === "move" &&
						(cur.entry.move.type === "resolveDistrict" ||
							cur.entry.move.type === "adoptGovernment" ||
							cur.entry.move.type === "upgradeFocusCard")
					) {
						const pl = state.players[cur.entry.player];
						rows.push(
							makeRow(state, cur.idx, cur.entry.summary, {
								actorSeat: cur.entry.player,
								stripPlayerName: pl?.name,
							})
						);
						pos += 1;
						continue;
					}
					break;
				}

				blocks.push({
					id: `dial-${startIdx}`,
					kind: "eventDial",
					round,
					replayIndex: startIdx,
					title: titleIcons ? `Event Dial · ${titleIcons}` : "Event Dial",
					badge: `Section ${dial.sectionNum}/6`,
					eventIcons: dial.icons,
					rows: rows.length > 0 ? rows : [makeRow(state, startIdx, entry.summary)],
				});
				continue;
			}
		}

		// 5. Player Focus Card Turn block (groups Focus Card + Combat boosts/outcome + Tech upgrades + Explore + Capitalism)
		if (entry.type === "move") {
			const focusType = FOCUS_BY_MOVE[entry.move.type];
			const seat = entry.player;
			const player = state.players[seat];
			const startIdx = idx;
			const round = entry.round;
			const rows: JournalRow[] = [];

			const { slotBadge, bodyText } = extractSlotAndCleanCardSummary(entry.summary, player?.name);
			rows.push(makeRow(state, idx, bodyText));
			pos += 1;

			// Absorb follow-up prompts & combat resolutions belonging to this turn!
			let attBoosts = 0;
			let attRerolls = 0;
			let defBoosts = 0;
			let defRerolls = 0;
			let combatStartIdx: number | null = null;

			const flushDanglingCombat = () => {
				if (combatStartIdx !== null && (attBoosts > 0 || attRerolls > 0 || defBoosts > 0 || defRerolls > 0)) {
					const pills: JournalPill[] = [];
					if (attBoosts > 0) {
						pills.push({ label: `+${attBoosts} Combat`, tone: "gain" });
					}
					if (attRerolls > 0) {
						pills.push({ label: `Reroll ×${attRerolls}`, tone: "gold" });
					}
					if (defBoosts > 0) {
						pills.push({ label: `Def +${defBoosts}`, tone: "loss" });
					}
					if (defRerolls > 0) {
						pills.push({ label: `Def Reroll ×${defRerolls}`, tone: "loss" });
					}
					rows.push(makeRow(state, combatStartIdx, "Combat in progress", { pills }));
				}
				attBoosts = 0;
				attRerolls = 0;
				defBoosts = 0;
				defRerolls = 0;
				combatStartIdx = null;
			};

			while (pos < active.length) {
				const cur = active[pos]!;
				if (cur.entry.type === "move" && cur.entry.move.type === "combatBoost") {
					if (combatStartIdx === null) {
						combatStartIdx = cur.idx;
					}
					const isAttacker = cur.entry.player === seat;
					if (cur.entry.move.mode === "addStrength") {
						if (isAttacker) {
							attBoosts += 1;
						} else {
							defBoosts += 1;
						}
					} else if (cur.entry.move.mode === "reroll") {
						if (isAttacker) {
							attRerolls += 1;
						} else {
							defRerolls += 1;
						}
					}
					pos += 1;
					continue;
				}
				if (cur.entry.type === "event" && isCombatEventSummary(cur.entry.summary)) {
					const parsed = parseCombatOutcome(cur.entry.summary);
					if (parsed) {
						const outcomeClean = stripLeadingActor(cleanJournalText(parsed.text), player?.name);
						rows.push(
							makeRow(state, cur.idx, outcomeClean, {
								combat: {
									outcomeText: outcomeClean,
									won: parsed.won,
									attackerScore: parsed.attackerScore,
									defenderScore: parsed.defenderScore,
									attackerBoosts: attBoosts,
									attackerRerolls: attRerolls,
									defenderBoosts: defBoosts,
									defenderRerolls: defRerolls,
								},
								tone: parsed.won ? "accent" : "danger",
							})
						);
						attBoosts = 0;
						attRerolls = 0;
						defBoosts = 0;
						defRerolls = 0;
						combatStartIdx = null;
						pos += 1;
						continue;
					}
				}
				if (
					cur.entry.type === "move" &&
					cur.entry.player === seat &&
					(cur.entry.move.type === "upgradeFocusCard" ||
						cur.entry.move.type === "placeExploredTile" ||
						cur.entry.move.type === "skipExplore" ||
						cur.entry.move.type === "resolveBonusSlotOne")
				) {
					flushDanglingCombat();
					const pills: JournalPill[] = [];
					if (cur.entry.move.type === "upgradeFocusCard") {
						pills.push({ label: "Tech Upgrade", tone: "gold" });
					} else if (cur.entry.move.type === "placeExploredTile") {
						pills.push({ label: "Explored", tone: "gain" });
					} else if (cur.entry.move.type === "resolveBonusSlotOne") {
						pills.push({ label: "Capitalism", tone: "gold" });
					}
					rows.push(
						makeRow(state, cur.idx, cur.entry.summary, {
							stripPlayerName: player?.name,
							pills: pills.length > 0 ? pills : undefined,
						})
					);
					pos += 1;
					continue;
				}
				break;
			}
			flushDanglingCombat();

			blocks.push({
				id: `turn-${startIdx}`,
				kind: "turn",
				round,
				replayIndex: startIdx,
				playerSeat: seat,
				focusType,
				title: focusType ? FOCUS_META[focusType].label : "Action",
				badge: slotBadge,
				rows,
			});
			continue;
		}

		// 6. Standalone event / drop / gameEnd
		if (entry.type === "gameEnd") {
			blocks.push({
				id: `end-${idx}`,
				kind: "gameEnd",
				round: entry.round,
				replayIndex: idx,
				title: "Game Over",
				rows: [makeRow(state, idx, entry.summary, { tone: "victory" })],
			});
			pos += 1;
			continue;
		}
		if (entry.type === "drop") {
			blocks.push({
				id: `drop-${idx}`,
				kind: "drop",
				round: entry.round,
				replayIndex: idx,
				playerSeat: entry.player,
				title: "Player Left",
				rows: [makeRow(state, idx, entry.summary, { tone: "danger" })],
			});
			pos += 1;
			continue;
		}
		if (entry.type === "event") {
			const wonderChanges = parseWonderMarketUpdate(entry.summary);
			blocks.push({
				id: `ev-${idx}`,
				kind: "event",
				round: entry.round,
				replayIndex: idx,
				title: wonderChanges ? "World Wonder Market" : "Event",
				rows: [
					makeRow(state, idx, wonderChanges ? "World Wonder Market" : entry.summary, {
						wonderMarket: wonderChanges ?? undefined,
					}),
				],
			});
			pos += 1;
			continue;
		}
		pos += 1;
	}

	const filtered =
		filter === "all"
			? blocks
			: blocks.filter((b) =>
					filter === "move"
						? b.kind === "turn" || b.kind === "draft"
						: b.kind === "eventDial" || b.kind === "event" || b.kind === "drop" || b.kind === "gameEnd"
				);

	// Newest-first block order, chronological step order inside each block (Clash convention).
	return filtered.reverse();
}
