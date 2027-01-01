/**
 * Subtle procedural Web Audio cues for tabletop interactions (hover, click, confirm,
 * combat, Wonder built, Event Dial, turn chime, chat notification).
 * Zero external audio files; gracefully no-ops when muted or when AudioContext is unavailable.
 */

export type SoundCue =
	| "hover"
	| "click"
	| "select"
	| "confirm"
	| "combat"
	| "wonder"
	| "event"
	| "turn"
	| "chat"
	| "error";

class SoundEngine {
	private ctx: AudioContext | null = null;
	private enabled = true;
	private lastHoverMs = 0;

	setEnabled(enabled: boolean): void {
		this.enabled = enabled;
	}

	isEnabled(): boolean {
		return this.enabled;
	}

	private getContext(): AudioContext | null {
		if (!this.enabled || typeof window === "undefined") {
			return null;
		}
		const AudioCtor =
			window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!AudioCtor) {
			return null;
		}
		if (!this.ctx) {
			try {
				this.ctx = new AudioCtor();
			} catch {
				return null;
			}
		}
		if (this.ctx.state === "suspended") {
			void this.ctx.resume().catch(() => {});
		}
		return this.ctx;
	}

	private tone(
		ctx: AudioContext,
		freq: number,
		duration: number,
		gainVal: number,
		type: OscillatorType = "sine",
		delay = 0,
		endFreq?: number
	): void {
		const start = ctx.currentTime + delay;
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = type;
		osc.frequency.setValueAtTime(freq, start);
		if (endFreq !== undefined) {
			osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
		}
		gain.gain.setValueAtTime(0.0001, start);
		gain.gain.linearRampToValueAtTime(gainVal, start + Math.min(0.012, duration * 0.25));
		gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start(start);
		osc.stop(start + duration + 0.02);
	}

	play(cue: SoundCue): void {
		if (!this.enabled) {
			return;
		}
		if (cue === "hover") {
			const now = typeof performance !== "undefined" ? performance.now() : Date.now();
			if (now - this.lastHoverMs < 65) {
				return;
			}
			this.lastHoverMs = now;
		}
		const ctx = this.getContext();
		if (!ctx) {
			return;
		}
		try {
			switch (cue) {
				case "hover":
					this.tone(ctx, 640, 0.032, 0.018, "triangle", 0, 760);
					break;
				case "click":
					this.tone(ctx, 420, 0.045, 0.035, "triangle", 0, 310);
					break;
				case "select":
					this.tone(ctx, 440, 0.06, 0.04, "sine", 0, 560);
					break;
				case "confirm":
					this.tone(ctx, 440, 0.075, 0.05, "triangle", 0);
					this.tone(ctx, 659.25, 0.12, 0.05, "triangle", 0.065);
					break;
				case "combat":
					this.tone(ctx, 180, 0.11, 0.07, "sawtooth", 0, 95);
					this.tone(ctx, 290, 0.14, 0.055, "square", 0.07, 140);
					break;
				case "wonder":
					this.tone(ctx, 523.25, 0.12, 0.055, "triangle", 0);
					this.tone(ctx, 659.25, 0.12, 0.055, "triangle", 0.09);
					this.tone(ctx, 783.99, 0.22, 0.06, "triangle", 0.18);
					break;
				case "event":
					this.tone(ctx, 349.23, 0.11, 0.045, "sine", 0, 311.13);
					this.tone(ctx, 293.66, 0.16, 0.04, "sine", 0.1);
					break;
				case "turn":
					this.tone(ctx, 523.25, 0.09, 0.05, "sine", 0);
					this.tone(ctx, 783.99, 0.18, 0.055, "sine", 0.09);
					break;
				case "chat":
					this.tone(ctx, 740, 0.06, 0.035, "sine", 0);
					this.tone(ctx, 880, 0.09, 0.035, "sine", 0.055);
					break;
				case "error":
					this.tone(ctx, 220, 0.11, 0.055, "sawtooth", 0, 165);
					break;
			}
		} catch {
			// Ignore Web Audio errors in locked/headless environments.
		}
	}
}

export const soundEngine = new SoundEngine();
