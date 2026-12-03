import "./viewer.js";
import "./styles/dev.css";
import { DevBackend } from "./dev-backend.js";
import { TUTORIAL_CHAPTERS } from "./tutorial/lessons.js";

const root = document.getElementById("dev-root");
if (!root) {
	throw new Error("Missing #dev-root element");
}

const tutorialOptionsHtml = TUTORIAL_CHAPTERS.map(
	(ch, idx) => `<option value="${ch.id}">${idx + 1}. ${ch.title}</option>`
).join("");

root.innerHTML = `
	<div id="dev-shell" style="display:flex;flex-direction:column;width:100vw;height:100dvh;overflow:hidden;">
		<details id="dev-tools">
			<summary><span class="dev-status-dot"></span> PLAYTEST TABLE <span class="dev-tools-hint">Sandbox controls & tutorials</span><span class="dev-tools-chevron">⌄</span></summary>
		<div id="dev-bar" style="display:flex;align-items:center;gap:8px;padding:5px 10px;background:#18130e;border-bottom:1px solid rgba(200,155,75,0.34);font-family:Inter,system-ui,sans-serif;font-size:12.5px;color:#e9dfc8;flex-wrap:wrap;z-index:200;flex-shrink:0;">
			<strong style="color:#e3be76;font-size:12px;letter-spacing:0.06em;text-transform:uppercase;">Sandbox</strong>
			<label style="display:inline-flex;align-items:center;gap:4px;">
				Players
				<select id="dev-players" style="background:#261f18;color:#e9dfc8;border:1px solid rgba(200,155,75,0.36);border-radius:5px;padding:2px 6px;font-size:12.5px;">
					<option value="2">2P</option>
					<option value="3" selected>3P</option>
					<option value="4">4P</option>
					<option value="5">5P</option>
				</select>
			</label>
			<label style="display:inline-flex;align-items:center;gap:4px;">
				Seed
				<input id="dev-seed" type="text" value="terra-incognita-1" style="width:128px;background:#261f18;color:#e9dfc8;border:1px solid rgba(200,155,75,0.36);border-radius:5px;padding:2px 6px;font-size:12.5px;" />
			</label>
			<label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;">
				<input id="dev-draft" type="checkbox" />
				Draft
			</label>
			<button id="dev-new" type="button" style="background:#33281d;color:#e3be76;border:1px solid rgba(200,155,75,0.48);border-radius:5px;padding:3px 9px;font-size:12px;font-weight:600;cursor:pointer;">New</button>
			<span style="width:1px;height:16px;background:rgba(233,223,200,0.16);"></span>
			<label style="display:inline-flex;align-items:center;gap:4px;">
				Seat
				<select id="dev-seat" style="background:#261f18;color:#e9dfc8;border:1px solid rgba(200,155,75,0.36);border-radius:5px;padding:2px 6px;font-size:12.5px;"></select>
			</label>
			<label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;" title="Play as your selected Seat while all other seats are played automatically by AI">
				<input id="dev-ai-opponents" type="checkbox" checked />
				vs AI
			</label>
			<button id="dev-ai-step" type="button" style="background:#2b2219;color:#e9dfc8;border:1px solid rgba(233,223,200,0.2);border-radius:5px;padding:3px 9px;font-size:12px;font-weight:600;cursor:pointer;">AI Step</button>
			<button id="dev-ai-auto" type="button" style="background:#2b2219;color:#e9dfc8;border:1px solid rgba(233,223,200,0.2);border-radius:5px;padding:3px 9px;font-size:12px;font-weight:600;cursor:pointer;">Auto AI</button>
			<button id="dev-undo" type="button" style="background:#2b2219;color:#e9dfc8;border:1px solid rgba(233,223,200,0.2);border-radius:5px;padding:3px 9px;font-size:12px;font-weight:600;cursor:pointer;">Undo</button>
			<span style="width:1px;height:16px;background:rgba(233,223,200,0.16);"></span>
			<label style="display:inline-flex;align-items:center;gap:4px;">
				<select id="dev-tutorial-select" style="background:#261f18;color:#e3be76;border:1px solid rgba(200,155,75,0.42);border-radius:5px;padding:2px 6px;font-size:12px;">
					${tutorialOptionsHtml}
				</select>
			</label>
			<button id="dev-tutorial-launch" type="button" style="background:#3a2c1c;color:#f3d488;border:1px solid rgba(218,175,96,0.62);border-radius:5px;padding:3px 10px;font-size:12px;font-weight:700;cursor:pointer;">Learn / Tutorials</button>
			<button id="dev-theme" type="button" style="margin-left:auto;background:#2b2219;color:#e3be76;border:1px solid rgba(200,155,75,0.38);border-radius:5px;padding:3px 9px;font-size:12px;font-weight:600;cursor:pointer;">Light Mode</button>
		</div>
		</details>
		<div id="app" style="flex:1;min-height:0;position:relative;overflow:hidden;"></div>
	</div>
`;

const maybeApi = window.newDawn;
if (!maybeApi) {
	throw new Error("window.newDawn failed to register");
}
const api = maybeApi;

const playersEl = document.getElementById("dev-players") as HTMLSelectElement;
const seedEl = document.getElementById("dev-seed") as HTMLInputElement;
const draftEl = document.getElementById("dev-draft") as HTMLInputElement;
const newBtn = document.getElementById("dev-new") as HTMLButtonElement;
const seatEl = document.getElementById("dev-seat") as HTMLSelectElement;
const aiOpponentsEl = document.getElementById("dev-ai-opponents") as HTMLInputElement;
const aiStepBtn = document.getElementById("dev-ai-step") as HTMLButtonElement;
const aiAutoBtn = document.getElementById("dev-ai-auto") as HTMLButtonElement;
const undoBtn = document.getElementById("dev-undo") as HTMLButtonElement;
const tutorialSelectEl = document.getElementById("dev-tutorial-select") as HTMLSelectElement;
const tutorialLaunchBtn = document.getElementById("dev-tutorial-launch") as HTMLButtonElement;
const themeBtn = document.getElementById("dev-theme") as HTMLButtonElement;

let backend: DevBackend | null = null;
let inTutorial = false;

function syncBar(): void {
	if (inTutorial || !backend) {
		tutorialLaunchBtn.textContent = "Back to Sandbox";
		aiOpponentsEl.disabled = true;
		aiStepBtn.disabled = true;
		aiAutoBtn.disabled = true;
		undoBtn.disabled = true;
		return;
	}
	tutorialLaunchBtn.textContent = "Learn / Tutorials";
	aiOpponentsEl.disabled = false;
	aiStepBtn.disabled = false;
	aiAutoBtn.disabled = false;
	const state = backend.getState();
	const currentVal = backend.isFollowActive() ? "follow" : String(backend.getCurrentSeat());
	const optionsHtml = [
		`<option value="follow">Follow Active</option>`,
		...state.players.map((p) => `<option value="${p.seat}">Seat ${p.seat + 1}: ${p.name}</option>`),
	].join("");
	if (seatEl.innerHTML !== optionsHtml) {
		seatEl.innerHTML = optionsHtml;
	}
	seatEl.value = currentVal;
	aiOpponentsEl.checked = backend.isAiOpponents();
	aiAutoBtn.textContent = backend.isAutoPlaying() ? "Pause AI" : "Auto AI";
	aiAutoBtn.style.borderColor = backend.isAutoPlaying() ? "#e0b85c" : "rgba(255,255,255,0.2)";
	undoBtn.disabled = !backend.canUndo();
	themeBtn.textContent = backend.isDark() ? "Light Mode" : "Dark Mode";
}

function startSandbox(): void {
	backend?.destroy();
	api.destroy();
	inTutorial = false;
	const emitter = api.launch("#app");
	backend = new DevBackend(emitter, {
		players: Number(playersEl.value) || 3,
		seed: seedEl.value.trim() || "terra-incognita-1",
		leaderDraft: draftEl.checked,
		aiOpponents: aiOpponentsEl.checked,
	});
	backend.subscribe(syncBar);
	syncBar();
}

async function startTutorial(chapterId: string): Promise<void> {
	const idx = TUTORIAL_CHAPTERS.findIndex((c) => c.id === chapterId);
	const chapter = idx >= 0 ? TUTORIAL_CHAPTERS[idx]! : TUTORIAL_CHAPTERS[0]!;
	const next = idx >= 0 && idx + 1 < TUTORIAL_CHAPTERS.length ? TUTORIAL_CHAPTERS[idx + 1]! : undefined;
	tutorialSelectEl.value = chapter.id;
	backend?.destroy();
	api.destroy();
	backend = null;
	inTutorial = true;
	syncBar();
	await api.launchTutorial("#app", {
		chapter: chapter.id,
		nextChapter: next
			? {
					title: next.title,
					open: () => {
						void startTutorial(next.id);
					},
				}
			: undefined,
	});
}

newBtn.addEventListener("click", () => {
	if (inTutorial) {
		startSandbox();
		return;
	}
	backend?.reset({
		players: Number(playersEl.value),
		seed: seedEl.value.trim() || `seed-${Math.floor(Math.random() * 10000)}`,
		leaderDraft: draftEl.checked,
	});
});

playersEl.addEventListener("change", () => {
	if (inTutorial) {
		startSandbox();
		return;
	}
	backend?.reset({
		players: Number(playersEl.value),
		seed: seedEl.value.trim() || "terra-incognita-1",
		leaderDraft: draftEl.checked,
	});
});

seatEl.addEventListener("change", () => {
	if (!backend) {
		return;
	}
	if (seatEl.value === "follow") {
		backend.setSeat("follow");
	} else {
		backend.setSeat(Number(seatEl.value));
	}
});

aiOpponentsEl.addEventListener("change", () => backend?.setAiOpponents(aiOpponentsEl.checked));
aiStepBtn.addEventListener("click", () => backend?.stepAI());
aiAutoBtn.addEventListener("click", () => backend?.toggleAutoPlay());
undoBtn.addEventListener("click", () => backend?.undo());
themeBtn.addEventListener("click", () => backend?.toggleTheme());

tutorialLaunchBtn.addEventListener("click", () => {
	if (inTutorial) {
		startSandbox();
	} else {
		void startTutorial(tutorialSelectEl.value);
	}
});

tutorialSelectEl.addEventListener("change", () => {
	if (inTutorial) {
		void startTutorial(tutorialSelectEl.value);
	}
});

const urlTutorial = new URLSearchParams(window.location.search).get("tutorial");
if (urlTutorial) {
	void startTutorial(urlTutorial);
} else {
	startSandbox();
}
