import type { ViewerPreferences } from "@boardgamers/protocol/contracts";
import type { ViewerCommands } from "@boardgamers/protocol/viewer";

import type { GameState, Move } from "civ-new-dawn-engine";
import { wrapper } from "civ-new-dawn-engine";
import {
	canUseHostUndo,
	EMPTY_PLATFORM_UNDO,
	isHostUndoVisible,
	mergePlatformUndo,
	type PlatformUndoState,
} from "./platform-undo.js";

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

	// Replay support
	replayActive = $state<boolean>(false);
	replayIndex = $state<number>(0);
	private snapshots: GameState[] = [];
	private errorTimer: ReturnType<typeof setTimeout> | null = null;
	private pendingUndoLogLength: number | null = null;
	private undoTimer: ReturnType<typeof setTimeout> | null = null;

	// Callback wired by registerViewer
	private sendMoveFn: ((move: Move) => boolean) | null = null;
	private hostUndoFn: (() => boolean) | null = null;
	private setReplayInfoFn: ((info: { start: number; current: number; end: number }) => boolean) | null = null;

	/** The GameState currently displayed (replay snapshot when replaying, live state otherwise). */
	displayState = $derived.by((): GameState | null => {
		if (!this.replayActive || !this.rawState) {
			return this.rawState;
		}
		if (this.rawState.seed) {
			try {
				return wrapper.replay(this.rawState, { to: this.replayIndex });
			} catch {
				// Fall back to captured snapshots when seed is stripped
			}
		}
		if (this.snapshots.length > 0) {
			const idx = Math.max(0, Math.min(this.replayIndex, this.snapshots.length - 1));
			return this.snapshots[idx] ?? this.rawState;
		}
		return this.rawState;
	});

	configure(handlers: {
		sendMove: (move: Move) => boolean;
		hostUndo?: () => boolean;
		setReplayInfo?: (info: { start: number; current: number; end: number }) => boolean;
		playerProfiles?: PlayerProfiles;
	}): void {
		this.sendMoveFn = handlers.sendMove;
		this.hostUndoFn = handlers.hostUndo ?? null;
		this.setReplayInfoFn = handlers.setReplayInfo ?? null;
		this.playerProfiles = handlers.playerProfiles ?? null;
	}

	setState(state: GameState): void {
		this.rawState = state;
		this.movePending = false;
		// A refresh (including a newer opponent move) is not an undo acknowledgment.
		// Compare with the request's boundary, not the most recently received state.
		if (this.pendingUndoLogLength !== null && wrapper.logLength(state) < this.pendingUndoLogLength) {
			this.releaseHostUndo();
		}
		// Keep a compact snapshot list when running without full seed (BGS stripped mode)
		const last = this.snapshots[this.snapshots.length - 1];
		if (!last || last.log.length !== state.log.length) {
			this.snapshots.push(state);
			if (this.snapshots.length > 250) {
				this.snapshots.shift();
			}
		}
		if (this.replayActive) {
			const maxIdx = this.rawState.seed ? this.rawState.log.length : Math.max(0, this.snapshots.length - 1);
			this.setReplayInfoFn?.({ start: 0, current: Math.min(this.replayIndex, maxIdx), end: maxIdx });
		}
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
		const prefMapView = (prefs as Record<string, unknown>).mapView;
		if (prefMapView === "3d" || prefMapView === "2d") {
			this.mapView = prefMapView;
		}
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
		this.replayActive = true;
		const maxIdx = this.rawState?.seed ? this.rawState.log.length : Math.max(0, this.snapshots.length - 1);
		this.replayIndex = maxIdx;
		this.setReplayInfoFn?.({ start: 0, current: this.replayIndex, end: maxIdx });
	}

	replayTo(index: number): void {
		const maxIdx = this.rawState?.seed ? this.rawState.log.length : Math.max(0, this.snapshots.length - 1);
		this.replayIndex = Math.max(0, Math.min(index, maxIdx));
		this.setReplayInfoFn?.({ start: 0, current: this.replayIndex, end: maxIdx });
	}

	endReplay(): void {
		this.replayActive = false;
	}

	submitMove(move: Move): void {
		if (this.replayActive) {
			this.showError("Cannot submit moves while viewing a replay");
			return;
		}
		this.clearError();
		this.movePending = true;
		const plainMove = toPlainClone(move);
		const sent = this.sendMoveFn?.(plainMove) ?? false;
		if (!sent) {
			this.movePending = false;
		}
	}

	destroy(): void {
		this.releaseHostUndo();
		this.playerProfiles?.leavePlayer();
		if (this.errorTimer !== null) {
			clearTimeout(this.errorTimer);
			this.errorTimer = null;
		}
		this.snapshots = [];
	}
}
