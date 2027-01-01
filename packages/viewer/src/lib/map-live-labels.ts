import type { HexCoord } from "civ-new-dawn-engine";
import type { LiveCallout, LiveFeedbackBatch } from "./live-feedback-types.js";

export const MAP_LABEL_LIFETIME = 2400;
const MAX_MAP_LABELS = 24;

export interface MapLiveLabel extends LiveCallout {
	key: string;
	coord: HexCoord;
	location: string;
	slot: number;
	createdAt: number;
	expiresAt: number;
}

interface LabelClock {
	now: () => number;
	setTimeout: (callback: () => void, delay: number) => ReturnType<typeof setTimeout>;
	clearTimeout: (timer: ReturnType<typeof setTimeout>) => void;
}

/** A bounded queue with one expiry timer. Slots survive newer batches at the same hex. */
export class MapLiveLabelQueue {
	private entries: MapLiveLabel[] = [];
	private timer: ReturnType<typeof setTimeout> | null = null;
	private onChange: (labels: MapLiveLabel[]) => void;
	private clock: LabelClock;

	constructor(
		onChange: (labels: MapLiveLabel[]) => void,
		clock: LabelClock = {
			now: Date.now,
			setTimeout: (callback, delay) => setTimeout(callback, delay),
			clearTimeout: (timer) => clearTimeout(timer),
		}
	) {
		this.onChange = onChange;
		this.clock = clock;
	}

	add(batch: LiveFeedbackBatch): void {
		const now = this.clock.now();
		this.entries = this.entries.filter((entry) => entry.expiresAt > now);
		if (batch.createdAt + MAP_LABEL_LIFETIME > now) {
			for (const callout of batch.callouts) {
				if (!callout.coord || this.entries.length >= MAX_MAP_LABELS) {
					continue;
				}
				const key = `${batch.id}:${callout.id}`;
				if (this.entries.some((entry) => entry.key === key)) {
					continue;
				}
				const location = `${callout.coord.q},${callout.coord.r}`;
				const occupied = new Set(
					this.entries.filter((entry) => entry.location === location).map((entry) => entry.slot)
				);
				let slot = 0;
				while (occupied.has(slot)) {
					slot += 1;
				}
				this.entries.push({
					...callout,
					coord: { ...callout.coord },
					key,
					location,
					slot,
					createdAt: batch.createdAt,
					expiresAt: batch.createdAt + MAP_LABEL_LIFETIME,
				});
			}
		}
		this.publish();
	}

	clear(): void {
		this.entries = [];
		this.publish();
	}

	private publish(): void {
		if (this.timer !== null) {
			this.clock.clearTimeout(this.timer);
		}
		this.timer = null;
		this.onChange([...this.entries]);
		if (this.entries.length === 0) {
			return;
		}
		const expiresAt = Math.min(...this.entries.map((entry) => entry.expiresAt));
		this.timer = this.clock.setTimeout(
			() => {
				this.timer = null;
				this.entries = this.entries.filter((entry) => entry.expiresAt > this.clock.now());
				this.publish();
			},
			Math.max(1, expiresAt - this.clock.now())
		);
	}
}
