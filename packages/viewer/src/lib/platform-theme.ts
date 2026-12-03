/** Presentation-only detection; normal standalone playtests keep their own theme control. */
export function isPlatformHosted(view: Window): boolean {
	return (
		view.parent !== view &&
		/^\/(?:resources\/)?game\/[^/]+\/\d+\/(?:iframe|tutorial\/[^/]+)\/?$/.test(view.location.pathname)
	);
}

/** Tutorials have no viewer emitter: receive the same theme envelope directly from their host. */
export function listenForTutorialTheme(target: HTMLElement, applyTheme: (dark: boolean) => void): () => void {
	const view = target.ownerDocument.defaultView;
	if (!view || !isPlatformHosted(view)) {
		return () => {};
	}
	const origins = new Set(["https://boardgamers.space", "https://www.boardgamers.space", view.location.origin]);
	try {
		const referrer = target.ownerDocument.referrer;
		if (referrer) {
			const origin = new URL(referrer).origin;
			origins.clear();
			origins.add(origin);
		}
	} catch {
		// With no usable referrer, accept only the normal BGS hosts or a same-origin local host.
	}
	const onMessage = (event: MessageEvent) => {
		if (
			event.source === view.parent &&
			origins.has(event.origin) &&
			event.data?.type === "theme" &&
			typeof event.data.dark === "boolean"
		) {
			applyTheme(event.data.dark);
		}
	};
	view.addEventListener("message", onMessage);
	return () => view.removeEventListener("message", onMessage);
}
