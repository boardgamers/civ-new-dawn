import { createTutorial, type TutorialMount } from "@boardgamers/protocol/tutorial";
import { mountTutorialGuide } from "@boardgamers/protocol/tutorial/dom";
import { wrapper } from "civ-new-dawn-engine";
import { mount, tick, unmount } from "svelte";
import App from "./components/App.svelte";
import { hydrateInlineGameIcons } from "./lib/game-icons.js";
import { ViewerStore } from "./lib/viewer-state.svelte.js";
import "./styles/theme.css";
import { lessons } from "./tutorial/lessons.js";
import "./tutorial/tutorial.css";

export const mountTutorial: TutorialMount = async (target, { chapter, onProgress, nextChapter }) => {
	const lesson = lessons.find((entry) => entry.id === chapter);
	if (!lesson) {
		throw new Error(`Unknown tutorial chapter: ${chapter}`);
	}

	target.classList.add("cnd-tutorial-session");
	const guide = document.createElement("div");
	guide.className = "cnd-tutorial-guide-host";
	const game = document.createElement("div");
	game.className = "cnd-tutorial-game-host";
	target.replaceChildren(guide, game);

	let storage: Storage | undefined;
	try {
		storage = localStorage;
	} catch {
		/* Private browsing or sandboxed iframes may block storage. */
	}

	const store = new ViewerStore();
	store.setPlayer(0);
	store.setTheme(true);
	// Default to 2D cartographic strategy view inside tutorials for instant crisp hex targeting (player can switch to 3D anytime)
	store.setMapView("2d");

	const controller = await createTutorial({
		...lesson,
		storage,
		onProgress,
	});

	store.configure({
		sendMove: (move) => {
			void controller.play(move).finally(() => {
				store.movePending = false;
			});
			return true;
		},
	});

	const unsubscribe = controller.subscribe(({ state, busy, canContinue, completed }) => {
		store.setState(wrapper.stripSecret(state, 0));
		store.tutorialBlocked = busy || canContinue || completed;
		store.clearError();
	});

	const app = mount(App, { target: game, props: { store } });
	await tick();

	const cleanupGuide = mountTutorialGuide(guide, controller, { nextChapter });
	// Hydrate `{icon:<kind>}` tokens synchronously after mountTutorialGuide updates textContent.
	const renderGuideIcons = () => {
		for (const headingEl of guide.querySelectorAll<HTMLElement>(".bgs-tutorial-heading strong")) {
			hydrateInlineGameIcons(headingEl, 16);
		}
		for (const pEl of guide.querySelectorAll<HTMLElement>(".bgs-tutorial-body p, .bgs-tutorial-feedback")) {
			hydrateInlineGameIcons(pEl, 15);
		}
	};
	const unsubscribeIcons = controller.subscribe(renderGuideIcons);
	const resize = new ResizeObserver(() => {
		target.style.setProperty("--tutorial-height", `${guide.getBoundingClientRect().height}px`);
	});
	resize.observe(guide);

	return () => {
		resize.disconnect();
		unsubscribeIcons();
		cleanupGuide();
		unsubscribe();
		controller.destroy();
		store.destroy();
		void unmount(app);
		target.classList.remove("cnd-tutorial-session");
		target.replaceChildren();
	};
};
