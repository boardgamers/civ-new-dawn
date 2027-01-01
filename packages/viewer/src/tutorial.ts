import { createTutorial, type TutorialMount } from "@boardgamers/protocol/tutorial";
import { mountTutorialGuide } from "@boardgamers/protocol/tutorial/dom";
import { wrapper } from "civ-new-dawn-engine";
import { mount, tick, unmount } from "svelte";
import App from "./components/App.svelte";
import { isPlatformHosted, listenForTutorialTheme } from "./lib/platform-theme.js";
import { ViewerStore } from "./lib/viewer-state.svelte.js";
import "./styles/theme.css";
import {
	hydrateFormattedElement,
	hydrateTutorialHeading,
	renderStructuredTutorialText,
} from "./tutorial/format-guide.js";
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
	store.isTutorial = true;
	store.platformHosted = isPlatformHosted(window);
	store.setPlayer(0);
	store.setTheme(true);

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

	let lastRawState: typeof controller.snapshot.state | null = null;
	const unsubscribe = controller.subscribe(({ state, busy, canContinue, completed }) => {
		if (state !== lastRawState) {
			lastRawState = state;
			store.setState(wrapper.stripSecret(state, 0));
		}
		store.tutorialBlocked = busy || canContinue || completed;
		store.clearError();
	});

	const cleanupTheme = listenForTutorialTheme(target, (dark) => store.setTheme(dark));
	const app = mount(App, { target: game, props: { store } });
	await tick();

	const cleanupGuide = mountTutorialGuide(guide, controller, { nextChapter });
	// Enhance the protocol guide with structured blocks, inline formatting/icons, and a clear Continue CTA.
	const bodyEl = guide.querySelector<HTMLElement>(".bgs-tutorial-body");
	const bodyParagraphs = bodyEl ? Array.from(bodyEl.querySelectorAll<HTMLParagraphElement>(":scope > p")) : [];
	const rawTextEl = bodyParagraphs[0] ?? null;
	const hintEl = bodyParagraphs[1] ?? null;
	const errorEl = bodyParagraphs[2] ?? null;
	let contentEl: HTMLDivElement | null = null;
	if (rawTextEl) {
		contentEl = document.createElement("div");
		contentEl.className = "cnd-tut-content";
		rawTextEl.hidden = true;
		rawTextEl.after(contentEl);
	}
	if (hintEl) {
		hintEl.classList.add("cnd-tut-hint");
	}
	const continueBtn = guide.querySelector<HTMLButtonElement>('button[aria-label="Continue"]');
	if (continueBtn) {
		const label = document.createElement("span");
		label.className = "cnd-continue-label";
		label.textContent = "Continue";
		continueBtn.prepend(label);
	}
	const restartBtn = guide.querySelector<HTMLButtonElement>('button[aria-label="Back to start"]');

	const renderGuideContent = ({
		step,
		busy,
		canContinue,
		completed,
	}: {
		step: number;
		busy: boolean;
		canContinue: boolean;
		completed: boolean;
	}) => {
		for (const headingEl of guide.querySelectorAll<HTMLElement>(".bgs-tutorial-heading strong")) {
			hydrateTutorialHeading(headingEl, 15);
		}
		if (rawTextEl && contentEl) {
			const raw = rawTextEl.textContent ?? "";
			renderStructuredTutorialText(contentEl, raw, 14);
			rawTextEl.textContent = "";
		}
		if (hintEl) {
			hydrateFormattedElement(hintEl, 14);
		}
		if (errorEl) {
			hydrateFormattedElement(errorEl, 14);
		}
		for (const feedbackEl of guide.querySelectorAll<HTMLElement>(".bgs-tutorial-feedback")) {
			hydrateFormattedElement(feedbackEl, 14);
		}
		if (continueBtn) {
			continueBtn.classList.toggle("cnd-continue-cta", canContinue && !completed && !busy);
		}
		if (restartBtn) {
			restartBtn.disabled = busy || (step === 0 && !completed);
		}
	};
	const unsubscribeIcons = controller.subscribe(renderGuideContent);
	// The lesson floats over the board; only the roster follows its expanded height.
	const topbar = game.querySelector<HTMLElement>(".cnd-topbar");
	const focusRow = game.querySelector<HTMLElement>(".cnd-focus-dock");
	const syncLayout = () => {
		for (const [property, element] of [
			["--tutorial-panel-height", guide],
			["--tutorial-topbar-height", topbar],
			["--tutorial-focus-height", focusRow],
		] as const) {
			if (element) {
				target.style.setProperty(property, `${Math.ceil(element.getBoundingClientRect().height)}px`);
			}
		}
	};
	const resize = new ResizeObserver(syncLayout);
	for (const element of [guide, topbar, focusRow]) {
		if (element) {
			resize.observe(element);
		}
	}
	syncLayout();

	return () => {
		cleanupTheme();
		resize.disconnect();
		unsubscribeIcons();
		cleanupGuide();
		unsubscribe();
		controller.destroy();
		store.destroy();
		void unmount(app);
		target.classList.remove("cnd-tutorial-session");
		for (const property of ["--tutorial-panel-height", "--tutorial-topbar-height", "--tutorial-focus-height"]) {
			target.style.removeProperty(property);
		}
		target.replaceChildren();
	};
};
