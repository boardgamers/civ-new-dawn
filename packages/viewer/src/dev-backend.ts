import type { ViewerEmitter } from "@boardgamers/protocol/viewer";
import {
	applyMove,
	getExpectedActor,
	initGame,
	LEADER_BY_ID,
	moveAICore,
	wrapper,
	type GameState,
	type Move,
} from "civ-new-dawn-engine";

export interface DevSandboxConfig {
	players: number;
	seed: string;
	leaderDraft: boolean;
}

export class DevBackend {
	private emitter: ViewerEmitter<GameState, Move>;
	private history: GameState[] = [];
	private state: GameState;
	private darkTheme = true;
	private followActive = true;
	private manualSeat = 0;
	private autoPlayTimer: ReturnType<typeof setInterval> | null = null;
	private listeners = new Set<() => void>();
	public config: DevSandboxConfig;

	constructor(emitter: ViewerEmitter<GameState, Move>, initial: Partial<DevSandboxConfig> = {}) {
		this.emitter = emitter;
		this.config = {
			players: initial.players ?? 3,
			seed: initial.seed ?? "terra-incognita-1",
			leaderDraft: initial.leaderDraft ?? false,
		};
		this.state = this.createInitialState(this.config);

		this.emitter.on("move", (move) => {
			this.handleMove(move);
		});
		this.emitter.on("fetchState", () => {
			this.pushState();
		});
		this.emitter.on("undo", () => {
			this.undo();
		});
		this.emitter.on("ready", () => {
			this.pushAll();
		});

		this.pushAll();
	}

	subscribe(fn: () => void): () => void {
		this.listeners.add(fn);
		return () => {
			this.listeners.delete(fn);
		};
	}

	private notify(): void {
		for (const fn of this.listeners) {
			fn();
		}
	}

	private createInitialState(cfg: DevSandboxConfig): GameState {
		const gs = initGame(cfg.players, { leaderDraft: cfg.leaderDraft }, cfg.seed);
		for (const p of gs.players) {
			const leader = LEADER_BY_ID[p.leader];
			p.name = leader.civilization;
		}
		return gs;
	}

	getState(): GameState {
		return this.state;
	}

	isDark(): boolean {
		return this.darkTheme;
	}

	isFollowActive(): boolean {
		return this.followActive;
	}

	getCurrentSeat(): number {
		if (this.followActive) {
			return getExpectedActor(this.state) ?? 0;
		}
		return Math.min(this.manualSeat, this.state.players.length - 1);
	}

	isAutoPlaying(): boolean {
		return this.autoPlayTimer !== null;
	}

	canUndo(): boolean {
		return this.history.length > 0;
	}

	private pushState(): void {
		const seat = this.getCurrentSeat();
		this.emitter.emit("player", { index: seat });
		this.emitter.emit("state", wrapper.stripSecret(this.state, seat));
		this.emitter.emit("undo:available", this.history.length > 0);
	}

	private pushAll(): void {
		this.emitter.emit("theme", { dark: this.darkTheme });
		this.pushState();
	}

	private handleMove(move: Move): void {
		let clonedMove: Move;
		try {
			// Mirror BGS host postMessage / structuredClone boundary in local dev
			clonedMove = structuredClone(move);
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			this.emitter.emit("move:result", { move, ok: false, error: message });
			return;
		}

		const expected = getExpectedActor(this.state);
		const actor = this.followActive ? expected : this.manualSeat;
		if (actor === undefined) {
			this.emitter.emit("move:result", { move: clonedMove, ok: false, error: "Game has already ended" });
			return;
		}
		try {
			const prev = structuredClone(this.state);
			const next = applyMove(this.state, clonedMove, actor);
			this.history.push(prev);
			if (this.history.length > 100) {
				this.history.shift();
			}
			this.state = next;
			this.emitter.emit("move:result", { move: clonedMove, ok: true });
			this.pushState();
			this.notify();
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			this.emitter.emit("move:result", { move: clonedMove, ok: false, error: message });
		}
	}

	reset(partial?: Partial<DevSandboxConfig>): void {
		this.stopAutoPlay();
		this.config = { ...this.config, ...partial };
		this.history = [];
		this.state = this.createInitialState(this.config);
		if (this.manualSeat >= this.state.players.length) {
			this.manualSeat = 0;
		}
		this.pushState();
		this.notify();
	}

	setSeat(seat: number | "follow"): void {
		if (seat === "follow") {
			this.followActive = true;
		} else {
			this.followActive = false;
			this.manualSeat = Math.max(0, Math.min(seat, this.state.players.length - 1));
		}
		this.pushState();
		this.notify();
	}

	toggleTheme(): void {
		this.darkTheme = !this.darkTheme;
		this.emitter.emit("theme", { dark: this.darkTheme });
		this.notify();
	}

	undo(): void {
		this.stopAutoPlay();
		const prev = this.history.pop();
		if (!prev) {
			return;
		}
		this.state = prev;
		this.pushState();
		this.notify();
	}

	stepAI(): void {
		if (this.state.ended) {
			this.stopAutoPlay();
			return;
		}
		const actor = getExpectedActor(this.state);
		if (actor === undefined) {
			this.stopAutoPlay();
			return;
		}
		const prev = structuredClone(this.state);
		this.state = moveAICore(this.state, actor);
		this.history.push(prev);
		if (this.history.length > 100) {
			this.history.shift();
		}
		this.pushState();
		this.notify();
		if (this.state.ended) {
			this.stopAutoPlay();
		}
	}

	toggleAutoPlay(): void {
		if (this.autoPlayTimer !== null) {
			this.stopAutoPlay();
		} else {
			this.autoPlayTimer = setInterval(() => {
				this.stepAI();
			}, 360);
			this.notify();
		}
	}

	stopAutoPlay(): void {
		if (this.autoPlayTimer !== null) {
			clearInterval(this.autoPlayTimer);
			this.autoPlayTimer = null;
			this.notify();
		}
	}

	destroy(): void {
		this.stopAutoPlay();
		this.listeners.clear();
	}
}
