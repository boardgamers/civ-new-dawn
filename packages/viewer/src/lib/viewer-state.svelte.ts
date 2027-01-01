import type { ChatController } from "@boardgamers/protocol/chat";
import type { ViewerPreferences } from "@boardgamers/protocol/contracts";
import type { ViewerCommands } from "@boardgamers/protocol/viewer";

import type { GameState, Move } from "civ-new-dawn-engine";
import { getExpectedActor, wrapper } from "civ-new-dawn-engine";
import {
	canUseHostUndo,
	EMPTY_PLATFORM_UNDO,
	isHostUndoVisible,
	mergePlatformUndo,
	type PlatformUndoState,
} from "./platform-undo.js";
import {
	buildRecapFrames,
	canDeterministicReplay,
	findSinceLastTurnRange,
	readRecapSeenIndex,
	writeRecapSeenIndex,
	type RecapFrame,
	type RecapRange,
} from "./recap.js";
import { soundEngine } from "./sound.js";
import { isColorBlindMode } from "./ui-helpers.js";

export type PlayerProfiles = Pick<ViewerCommands<Move>, "openPlayer" | "hoverPlayer" | "leavePlayer">;

/**
 * Unwraps any Svelte 5 `$state` reactive proxies and returns a plain structured-cloneable copy.
 */
function toPlainClone<T>(value: T): T {
	const snap = $state.snapshot(value);
	try {
		return structuredClone(snap) as T;
	} catch {
		return JSON.parse(JSON.stringify(snap)) as T;
	}
}

export class ViewerStore {
	rawState = $state.raw<GameState | null>(null);
	playerIndex = $state<number | undefined>(undefined);
	darkTheme = $state<boolean>(true);
	mapView = $state<"3d" | "2d">("3d");
	preferences = $state.raw<ViewerPreferences | null>(null);
	avatars = $state.raw<readonly string[]>([]);
	isTutorial = false;
	platformHosted = false;
	platformUndoHosted = false;
	platformUndo = $state<PlatformUndoState>({ ...EMPTY_PLATFORM_UNDO });
	platformUndoLocked = $state(false);
	playerProfiles: PlayerProfiles | null = null;
	lastError = $state<string | null>(null);
	movePending = $state<boolean>(false);
	tutorialBlocked = $state<boolean>(false);

	// Sound & accessibility
	soundEnabled = $state<boolean>(true);
	colorBlind = $state<boolean>(false);

	// Chat support (protocol ChatController + platformChat fallback)
	chatController: ChatController | null = null;
	chatEnabled = $state<boolean>(false);
	chatUnread = $state<number>(0);
	private unsubscribeChat: (() => void) | null = null;
	private prevChatUnread = 0;

	// Replay & "Since my last turn" recap + live paced turn playback
	replayActive = $state<boolean>(false);
	replayIndex = $state<number>(0);
	recapActive = $state<boolean>(false);
	recapLiveAuto = $state<boolean>(false);
	recapFrames = $state.raw<RecapFrame[]>([]);
	recapIndex = $state<number>(0);
	recapPlaying = $state<boolean>(false);
	recapSeenIndex = $state<number>(0);
	private recapTimer: ReturnType<typeof setInterval> | null = null;
	private snapshots: GameState[] = [];
	private errorTimer: ReturnType<typeof setTimeout> | null = null;
	private pendingUndoLogLength: number | null = null;
	private undoTimer: ReturnType<typeof setTimeout> | null = null;
	private lastNotifiedLogLen = -1;

	// Callbacks wired by registerViewer
	private sendMoveFn: ((move: Move) => boolean) | null = null;
	private hostUndoFn: (() => boolean) | null = null;
	private setReplayInfoFn: ((info: { start: number; current: number; end: number }) => boolean) | null = null;
	private openChatFn: (() => boolean) | null = null;
	private updatePreferenceFn: ((name: string, value: string | boolean | null) => boolean) | null = null;

	isAnalysis = $derived((this.preferences as Record<string, unknown> | null)?.analysis === true);
	platformChatAvailable = $derived(this.preferences?.platformChat === true);
	showChatButton = $derived(!this.isTutorial && !this.isAnalysis && (this.chatEnabled || this.platformChatAvailable));

	recapRange = $derived.by((): RecapRange | null => {
		if (!this.rawState || this.isTutorial || this.replayActive) {
			return null;
		}
		return findSinceLastTurnRange(this.rawState, this.playerIndex);
	});

	recapUnreadCount = $derived.by((): number => {
		const range = this.recapRange;
		if (!range || !this.rawState) {
			return 0;
		}
		if (this.recapSeenIndex >= range.to) {
			return 0;
		}
		return Math.max(0, range.to - Math.max(range.from, this.recapSeenIndex));
	});

	activeRecapFrame = $derived.by((): RecapFrame | null => {
		if (!this.recapActive) {
			return null;
		}
		return this.recapFrames[this.recapIndex] ?? null;
	});

	/** The GameState currently displayed (platform replay, recap frame, or live state). */
	displayState = $derived.by((): GameState | null => {
		if (!this.rawState) {
			return null;
		}
		if (this.replayActive) {
			if (canDeterministicReplay(this.rawState)) {
				try {
					return wrapper.replay(this.rawState, { to: this.replayIndex });
				} catch {
					// Fall back to captured snapshots if replay fails
				}
			}
			if (this.snapshots.length > 0) {
				const idx = Math.max(0, Math.min(this.replayIndex, this.snapshots.length - 1));
				return this.snapshots[idx] ?? this.rawState;
			}
			return this.rawState;
		}
		if (this.recapActive) {
			return this.recapFrames[this.recapIndex]?.state ?? this.rawState;
		}
		return this.rawState;
	});

	configure(handlers: {
		sendMove: (move: Move) => boolean;
		hostUndo?: () => boolean;
		setReplayInfo?: (info: { start: number; current: number; end: number }) => boolean;
		openChat?: () => boolean;
		updatePreference?: (name: string, value: string | boolean | null) => boolean;
		chat?: ChatController;
		playerProfiles?: PlayerProfiles;
	}): void {
		this.sendMoveFn = handlers.sendMove;
		this.hostUndoFn = handlers.hostUndo ?? null;
		this.setReplayInfoFn = handlers.setReplayInfo ?? null;
		this.openChatFn = handlers.openChat ?? null;
		this.updatePreferenceFn = handlers.updatePreference ?? null;
		this.playerProfiles = handlers.playerProfiles ?? null;

		this.unsubscribeChat?.();
		this.unsubscribeChat = null;
		this.chatController = handlers.chat ?? null;
		if (this.chatController) {
			this.unsubscribeChat = this.chatController.subscribe((snap) => {
				this.chatEnabled = snap.enabled && !snap.disabled;
				const nextUnread = snap.unreadIds.length;
				const chatNotif = (this.preferences as Record<string, unknown> | null)?.chatNotifications !== false;
				if (nextUnread > this.prevChatUnread && chatNotif && !snap.open) {
					soundEngine.play("chat");
				}
				this.prevChatUnread = nextUnread;
				this.chatUnread = nextUnread;
			});
		}
	}

	private playFrameCue(frame: RecapFrame): void {
		const text = frame.summaries.join(" ").toLowerCase();
		if (
			text.includes("barbarian") ||
			text.includes("battle") ||
			text.includes("attacked") ||
			text.includes("captured")
		) {
			soundEngine.play("combat");
		} else if (text.includes("built ") && text.includes("wonder")) {
			soundEngine.play("wonder");
		} else if (frame.actorSeat === null) {
			soundEngine.play("event");
		} else {
			soundEngine.play("select");
		}
	}

	setState(state: GameState): void {
		const prevLen = this.rawState?.log.length ?? -1;
		const prevActor = this.rawState ? getExpectedActor(this.rawState) : undefined;
		this.rawState = state;
		this.movePending = false;

		if (prevLen >= 0 && state.log.length !== prevLen && this.recapActive) {
			this.endRecap();
		}

		this.recapSeenIndex = readRecapSeenIndex(state, this.playerIndex);

		let startedLivePlayback = false;
		if (
			!this.isTutorial &&
			!this.replayActive &&
			prevLen >= 1 &&
			state.log.length > prevLen &&
			canDeterministicReplay(state)
		) {
			const newEntries = state.log.slice(prevLen);
			const hasNotableEvent = newEntries.some(
				(e) =>
					e.type === "event" ||
					e.type === "roundEnd" ||
					e.type === "drop" ||
					(e.type === "move" && e.player !== this.playerIndex)
			);
			const reducedMotion =
				typeof window !== "undefined" &&
				typeof window.matchMedia === "function" &&
				window.matchMedia("(prefers-reduced-motion: reduce)").matches;
			if (hasNotableEvent && !reducedMotion && newEntries.length <= 16) {
				const frames = buildRecapFrames(state, prevLen, state.log.length);
				if (frames.length >= 1 && frames.length <= 10) {
					this.startLivePlayback(frames, prevActor);
					startedLivePlayback = true;
				}
			}
		}

		// Play subtle turn / event audio cues when a fresh state arrives without paced playback
		if (
			!startedLivePlayback &&
			!this.isTutorial &&
			this.lastNotifiedLogLen >= 0 &&
			state.log.length > this.lastNotifiedLogLen
		) {
			const nextActor = getExpectedActor(state);
			const latest = state.log[state.log.length - 1];
			if (this.playerIndex !== undefined && nextActor === this.playerIndex && prevActor !== this.playerIndex) {
				soundEngine.play("turn");
			} else if (latest?.type === "event" || latest?.type === "roundEnd") {
				soundEngine.play("event");
			}
		}
		this.lastNotifiedLogLen = state.log.length;

		// A refresh (including a newer opponent move) is not an undo acknowledgment.
		// Compare with the request's boundary, not the most recently received state.
		if (this.pendingUndoLogLength !== null && wrapper.logLength(state) < this.pendingUndoLogLength) {
			this.releaseHostUndo();
		}
		// Keep a compact snapshot list as fallback for legacy saves without replayBase
		const last = this.snapshots[this.snapshots.length - 1];
		if (!last || last.log.length !== state.log.length) {
			this.snapshots.push(state);
			if (this.snapshots.length > 250) {
				this.snapshots.shift();
			}
		}
		if (this.replayActive) {
			const maxIdx = this.replayMaxIndex();
			this.setReplayInfoFn?.({ start: 0, current: Math.min(this.replayIndex, maxIdx), end: maxIdx });
		}
	}

	private replayMaxIndex(): number {
		if (!this.rawState) {
			return 0;
		}
		return canDeterministicReplay(this.rawState) ? this.rawState.log.length : Math.max(0, this.snapshots.length - 1);
	}

	setPlatformUndo(available: boolean, expiresAt?: number | null): void {
		this.platformUndo = mergePlatformUndo(this.platformUndo, available, expiresAt);
		if (!available) {
			this.releaseHostUndo();
		}
	}

	private hostUndoVisibility() {
		return {
			hosted: this.platformUndoHosted,
			replay: this.replayActive,
			analysis: (this.preferences as Record<string, unknown> | null)?.analysis === true,
			spectator: this.playerIndex === undefined || !this.rawState?.players[this.playerIndex],
			pending: this.rawState?.pending != null,
			ended: this.rawState?.ended === true,
			movePending: this.movePending,
		};
	}

	showHostUndo(now = Date.now()): boolean {
		return isHostUndoVisible(this.platformUndo, this.hostUndoVisibility(), now);
	}

	canHostUndo(now = Date.now()): boolean {
		return canUseHostUndo(
			this.platformUndo,
			{
				...this.hostUndoVisibility(),
				locked: this.platformUndoLocked,
			},
			now
		);
	}

	private releaseHostUndo(): void {
		if (this.undoTimer !== null) {
			clearTimeout(this.undoTimer);
			this.undoTimer = null;
		}
		this.pendingUndoLogLength = null;
		this.platformUndoLocked = false;
	}

	requestHostUndo(): void {
		if (!this.canHostUndo() || !this.rawState) {
			return;
		}
		this.pendingUndoLogLength = wrapper.logLength(this.rawState);
		this.platformUndoLocked = true;
		this.undoTimer = setTimeout(() => {
			this.releaseHostUndo();
			this.showError("Undo request timed out. Please check the game state before retrying.");
		}, 10000);
		try {
			if (!this.hostUndoFn?.()) {
				this.releaseHostUndo();
			}
		} catch {
			this.releaseHostUndo();
			this.showError("Could not send the undo request. Please try again.");
		}
	}

	setPlayer(index: number | undefined): void {
		this.playerIndex = index;
		if (this.rawState) {
			this.recapSeenIndex = readRecapSeenIndex(this.rawState, index);
		}
	}

	setAvatars(avatars: readonly string[]): void {
		this.avatars = [...avatars];
	}

	setTheme(dark: boolean): void {
		this.darkTheme = dark;
	}

	toggleTheme(): void {
		this.darkTheme = !this.darkTheme;
	}

	setMapView(mode: "3d" | "2d"): void {
		this.mapView = mode;
	}

	toggleMapView(): void {
		this.mapView = this.mapView === "3d" ? "2d" : "3d";
	}

	setPreferences(prefs: ViewerPreferences): void {
		this.preferences = prefs;
		const rec = prefs as Record<string, unknown>;
		if (rec.mapView === "3d" || rec.mapView === "2d") {
			this.mapView = rec.mapView;
		}
		if (typeof rec.sound === "boolean") {
			this.soundEnabled = rec.sound;
			soundEngine.setEnabled(rec.sound);
		}
		this.colorBlind = isColorBlindMode(prefs);
	}

	toggleSound(): void {
		const next = !this.soundEnabled;
		this.soundEnabled = next;
		soundEngine.setEnabled(next);
		this.updatePreferenceFn?.("sound", next);
		if (next) {
			soundEngine.play("click");
		}
	}

	openPlatformChat(): void {
		this.openChatFn?.();
	}

	handleMoveResult(result: { ok: boolean; error?: string }): void {
		this.movePending = false;
		if (!result.ok) {
			this.releaseHostUndo();
			this.showError(result.error ?? "Move rejected by server");
		} else {
			this.clearError();
		}
	}

	showError(message: string): void {
		this.lastError = message;
		if (this.errorTimer !== null) {
			clearTimeout(this.errorTimer);
		}
		this.errorTimer = setTimeout(() => {
			this.lastError = null;
			this.errorTimer = null;
		}, 5000);
	}

	clearError(): void {
		this.lastError = null;
		if (this.errorTimer !== null) {
			clearTimeout(this.errorTimer);
			this.errorTimer = null;
		}
	}

	startReplay(): void {
		this.endRecap();
		this.replayActive = true;
		const maxIdx = this.replayMaxIndex();
		this.replayIndex = maxIdx;
		this.setReplayInfoFn?.({ start: 0, current: this.replayIndex, end: maxIdx });
	}

	replayTo(index: number): void {
		const maxIdx = this.replayMaxIndex();
		this.replayIndex = Math.max(0, Math.min(index, maxIdx));
		this.setReplayInfoFn?.({ start: 0, current: this.replayIndex, end: maxIdx });
	}

	endReplay(): void {
		this.replayActive = false;
	}

	private stopRecapTimer(): void {
		if (this.recapTimer !== null) {
			clearInterval(this.recapTimer);
			this.recapTimer = null;
		}
		this.recapPlaying = false;
	}

	markRecapSeen(): void {
		if (!this.rawState) {
			return;
		}
		const target = this.rawState.log.length;
		this.recapSeenIndex = target;
		writeRecapSeenIndex(this.rawState, this.playerIndex, target);
	}

	private startLivePlayback(frames: RecapFrame[], prevActor: number | undefined): void {
		this.stopRecapTimer();
		this.recapFrames = frames;
		this.recapIndex = 0;
		this.recapActive = true;
		this.recapLiveAuto = true;
		this.recapPlaying = true;
		this.markRecapSeen();
		if (frames[0]) {
			this.playFrameCue(frames[0]);
		}
		this.recapTimer = setInterval(() => {
			if (!this.recapActive) {
				this.stopRecapTimer();
				return;
			}
			if (this.recapIndex >= this.recapFrames.length - 1) {
				this.endRecap();
				const nextActor = this.rawState ? getExpectedActor(this.rawState) : undefined;
				if (this.playerIndex !== undefined && nextActor === this.playerIndex && prevActor !== this.playerIndex) {
					soundEngine.play("turn");
				}
				return;
			}
			this.recapIndex += 1;
			const frame = this.recapFrames[this.recapIndex];
			if (frame) {
				this.playFrameCue(frame);
			}
		}, 1250);
	}

	startRecap(): void {
		if (!this.rawState || this.replayActive || this.isTutorial) {
			return;
		}
		const range = findSinceLastTurnRange(this.rawState, this.playerIndex);
		if (!range) {
			return;
		}
		this.startRecapFrom(range.from);
	}

	startRecapFrom(fromLogIndex: number): void {
		if (!this.rawState || this.replayActive || this.isTutorial || !canDeterministicReplay(this.rawState)) {
			return;
		}
		const from = Math.max(1, Math.min(fromLogIndex, this.rawState.log.length - 1));
		const frames = buildRecapFrames(this.rawState, from, this.rawState.log.length);
		if (frames.length === 0) {
			return;
		}
		this.stopRecapTimer();
		this.recapFrames = frames;
		this.recapIndex = 0;
		this.recapActive = true;
		this.recapLiveAuto = false;
		this.markRecapSeen();
		soundEngine.play("click");
	}

	stepRecap(delta: number): void {
		if (!this.recapActive || this.recapFrames.length === 0) {
			return;
		}
		// Once the viewer navigates, this is historical recap, not a fresh live gain.
		this.recapLiveAuto = false;
		this.stopRecapTimer();
		const next = Math.max(0, Math.min(this.recapFrames.length - 1, this.recapIndex + delta));
		if (next !== this.recapIndex) {
			this.recapIndex = next;
			soundEngine.play("select");
		}
		if (next >= this.recapFrames.length - 1) {
			this.stopRecapTimer();
		}
	}

	toggleRecapPlay(): void {
		if (!this.recapActive || this.recapFrames.length === 0) {
			return;
		}
		this.recapLiveAuto = false;
		if (this.recapPlaying) {
			this.stopRecapTimer();
			return;
		}
		if (this.recapIndex >= this.recapFrames.length - 1) {
			this.recapIndex = 0;
		}
		this.recapPlaying = true;
		this.recapTimer = setInterval(() => {
			if (!this.recapActive || this.recapIndex >= this.recapFrames.length - 1) {
				this.stopRecapTimer();
				return;
			}
			this.recapIndex += 1;
			soundEngine.play("select");
		}, 1800);
	}

	endRecap(): void {
		this.stopRecapTimer();
		this.recapActive = false;
		this.recapLiveAuto = false;
		this.recapFrames = [];
		this.recapIndex = 0;
	}

	submitMove(move: Move): void {
		if (this.replayActive || this.recapActive) {
			soundEngine.play("error");
			this.showError("Cannot submit moves while viewing a replay");
			return;
		}
		this.clearError();
		this.markRecapSeen();
		this.movePending = true;
		if (move.type === "playIndustry" && move.buildWonderCategory) {
			soundEngine.play("wonder");
		} else if (move.type === "combatBoost") {
			soundEngine.play("combat");
		} else {
			soundEngine.play("confirm");
		}
		const plainMove = toPlainClone(move);
		const sent = this.sendMoveFn?.(plainMove) ?? false;
		if (!sent) {
			this.movePending = false;
		}
	}

	destroy(): void {
		this.stopRecapTimer();
		this.unsubscribeChat?.();
		this.unsubscribeChat = null;
		this.releaseHostUndo();
		this.playerProfiles?.leavePlayer();
		if (this.errorTimer !== null) {
			clearTimeout(this.errorTimer);
			this.errorTimer = null;
		}
		this.snapshots = [];
	}
}
