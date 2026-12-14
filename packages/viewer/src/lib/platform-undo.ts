/** A direct host launch may use its iframe URL without an outer frame (e.g. a test harness). */
export function isPlatformUndoHost(view: Window): boolean {
	return /^\/(?:resources\/)?game\/[^/]+\/\d+\/(?:iframe|tutorial\/[^/]+)\/?$/.test(view.location.pathname);
}

export interface PlatformUndoState {
	available: boolean;
	expiresAt: number | null;
}

export const EMPTY_PLATFORM_UNDO: PlatformUndoState = { available: false, expiresAt: null };

/** The boolean protocol event can arrive before or after a detailed host message. */
export function mergePlatformUndo(
	current: PlatformUndoState,
	available: boolean,
	expiresAt?: number | null
): PlatformUndoState {
	if (!available) {
		return { ...EMPTY_PLATFORM_UNDO };
	}
	return {
		available: true,
		// An undated boolean must not discard a deadline (even an elapsed one:
		// only a fresh explicit null or false can reopen an untimed window).
		expiresAt:
			expiresAt === null || (typeof expiresAt === "number" && Number.isFinite(expiresAt) && expiresAt > 0)
				? expiresAt
				: current.available
					? current.expiresAt
					: null,
	};
}

export function parsePlatformUndoMessage(data: unknown): { available: boolean; expiresAt?: number | null } | null {
	if (!data || typeof data !== "object") {
		return null;
	}
	const record = data as Record<string, unknown>;
	if ((record.type !== "undo:available" && record.type !== "undo:state") || typeof record.available !== "boolean") {
		return null;
	}
	if (!record.available) {
		return { available: false, expiresAt: null };
	}
	if (record.expiresAt === null) {
		return { available: true, expiresAt: null };
	}
	if (typeof record.expiresAt === "number" && Number.isFinite(record.expiresAt) && record.expiresAt > 0) {
		return { available: true, expiresAt: record.expiresAt };
	}
	return { available: true };
}

export function remainingUndoSeconds(undo: PlatformUndoState, now = Date.now()): number | null {
	if (!undo.available) {
		return 0;
	}
	return undo.expiresAt === null ? null : Math.max(0, Math.ceil((undo.expiresAt - now) / 1000));
}

export interface HostUndoVisibility {
	hosted: boolean;
	replay: boolean;
	analysis: boolean;
	spectator: boolean;
	pending: boolean;
	ended: boolean;
	movePending: boolean;
}

export function isHostUndoVisible(undo: PlatformUndoState, options: HostUndoVisibility, now = Date.now()): boolean {
	return (
		options.hosted &&
		undo.available &&
		(undo.expiresAt === null || undo.expiresAt > now) &&
		!options.replay &&
		!options.analysis &&
		!options.spectator &&
		!options.pending &&
		!options.ended &&
		!options.movePending
	);
}

export function canUseHostUndo(
	undo: PlatformUndoState,
	options: HostUndoVisibility & { locked: boolean },
	now = Date.now()
): boolean {
	return !options.locked && isHostUndoVisible(undo, options, now);
}

/** Verify source and origin: parent when framed, same window when launched directly. */
export function listenPlatformUndoMessages(
	view: Window,
	onUpdate: (available: boolean, expiresAt?: number | null) => void
): () => void {
	const framed = view.parent !== view;
	const origins = new Set(["https://boardgamers.space", "https://www.boardgamers.space", view.location.origin]);
	try {
		const referrer = view.document.referrer;
		if (referrer) {
			origins.clear();
			origins.add(new URL(referrer).origin);
		}
	} catch {
		// No usable referrer: accept only the standard host or same-origin local hosting.
	}
	const onMessage = (event: MessageEvent) => {
		if (
			framed
				? event.source !== view.parent || !origins.has(event.origin)
				: event.source !== view || event.origin !== view.location.origin
		) {
			return;
		}
		const parsed = parsePlatformUndoMessage(event.data);
		if (parsed) {
			onUpdate(parsed.available, parsed.expiresAt);
		}
	};
	view.addEventListener("message", onMessage);
	return () => view.removeEventListener("message", onMessage);
}
