import { ChatController } from "@boardgamers/protocol/chat";
import { registerViewer, type ViewerContext, type ViewerEmitter, type ViewerMount } from "@boardgamers/protocol/viewer";
import type { GameState, Move } from "civ-new-dawn-engine";
import { mount, unmount } from "svelte";
import App from "./components/App.svelte";
import { isPlatformHosted } from "./lib/platform-theme.js";
import { isPlatformUndoHost, listenPlatformUndoMessages } from "./lib/platform-undo.js";
import { ViewerStore } from "./lib/viewer-state.svelte.js";
import "./styles/theme.css";
import { mountTutorial } from "./tutorial.js";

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

function mountGame(context: ViewerContext<Move>): ViewerMount<GameState> {
	const store = new ViewerStore();
	const chat = new ChatController();
	store.platformHosted = isPlatformHosted(window);
	store.platformUndoHosted = isPlatformUndoHost(window);
	store.configure({
		sendMove: (move) => context.move(sanitizeUplinkPayload(move)),
		hostUndo: () => context.undo(),
		setReplayInfo: (info) => context.setReplayInfo(sanitizeUplinkPayload(info)),
		openChat: () => context.openChat(),
		updatePreference: (name, value) => context.updatePreference(name, value),
		chat,
		playerProfiles: {
			openPlayer: context.openPlayer,
			hoverPlayer: context.hoverPlayer,
			leavePlayer: context.leavePlayer,
		},
	});

	const stopUndoMessages = store.platformUndoHosted
		? listenPlatformUndoMessages(window, (available, expiresAt) => store.setPlatformUndo(available, expiresAt))
		: () => {};

	const app = mount(App, {
		target: context.target,
		props: {
			store,
		},
	});

	return {
		chat,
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
		onAvatars(avatars) {
			store.setAvatars(avatars);
		},
		onTheme(theme) {
			store.setTheme(theme.dark);
		},
		onUndoAvailable(available) {
			if (store.platformUndoHosted) {
				store.setPlatformUndo(available);
			}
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
			stopUndoMessages();
			chat.destroy();
			store.destroy();
			void unmount(app);
		},
	};
}

export const viewerRegistration = registerViewer<GameState, Move>("newDawn", mountGame, {
	tutorial: mountTutorial,
});

export type NewDawnWindowApi = typeof viewerRegistration & {
	launch: (selector: string) => ViewerEmitter<GameState, Move>;
};

declare global {
	interface Window {
		newDawn?: NewDawnWindowApi;
	}
}
