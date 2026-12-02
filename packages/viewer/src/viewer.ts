import { registerViewer, type ViewerEmitter } from "@boardgamers/protocol/viewer";
import type { GameState, Move } from "civ-new-dawn-engine";
import { mount, unmount } from "svelte";
import App from "./components/App.svelte";
import { ViewerStore } from "./lib/viewer-state.svelte.js";
import "./styles/theme.css";

/**
 * Sanitizes any payload crossing the @boardgamers/protocol uplink boundary
 * (postMessage / structuredClone) so Svelte 5 `$state` Proxies can never leak out.
 */
function sanitizeUplinkPayload<T>(payload: T): T {
	if (payload === null || payload === undefined || typeof payload !== "object") {
		return payload;
	}
	return JSON.parse(JSON.stringify(payload)) as T;
}

export const viewerRegistration = registerViewer<GameState, Move>("civ-new-dawn", (context) => {
	const store = new ViewerStore();
	store.configure({
		sendMove: (move) => context.move(sanitizeUplinkPayload(move)),
		setReplayInfo: (info) => context.setReplayInfo(sanitizeUplinkPayload(info)),
	});

	const app = mount(App, {
		target: context.target,
		props: {
			store,
		},
	});

	return {
		onState(state) {
			store.setState(state);
		},
		onUpdate() {
			context.fetchState();
		},
		onPlayer(player) {
			store.setPlayer(player.index);
		},
		onMoveResult(result) {
			store.handleMoveResult(result);
		},
		onPreferences(preferences) {
			store.setPreferences(preferences);
		},
		onAvatars() {
			// Avatars acknowledged for protocol completeness
		},
		onTheme(theme) {
			store.setTheme(theme.dark);
		},
		onReplayStart() {
			store.startReplay();
		},
		onReplayTo(index) {
			store.replayTo(index);
		},
		onReplayEnd() {
			store.endReplay();
		},
		destroy() {
			store.destroy();
			void unmount(app);
		},
	};
});

export type CivNewDawnWindowApi = typeof viewerRegistration & {
	launch: (selector: string) => ViewerEmitter<GameState, Move>;
};

declare global {
	interface Window {
		"civ-new-dawn"?: CivNewDawnWindowApi;
	}
}
