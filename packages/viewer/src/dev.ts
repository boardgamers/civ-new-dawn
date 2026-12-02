import "./viewer.js";
import { DevBackend } from "./dev-backend.js";

const root = document.getElementById("dev-root");
if (!root) {
	throw new Error("Missing #dev-root element");
}

root.innerHTML = `
	<div id="dev-shell" style="display:flex;flex-direction:column;width:100vw;height:100dvh;overflow:hidden;">
		<div id="dev-bar" style="display:flex;align-items:center;gap:8px;padding:4px 10px;background:#070d17;border-bottom:1px solid rgba(224,184,92,0.3);font-family:Inter,system-ui,sans-serif;font-size:12px;color:#e8dfc8;flex-wrap:wrap;z-index:200;flex-shrink:0;">
			<strong style="color:#f5d68a;font-size:11px;letter-spacing:0.06em;text-transform:uppercase;">Sandbox</strong>
			<label style="display:inline-flex;align-items:center;gap:4px;">
				Players
				<select id="dev-players" style="background:#121f34;color:#f0e8d4;border:1px solid rgba(224,184,92,0.35);border-radius:5px;padding:2px 6px;font-size:12px;">
					<option value="2">2P</option>
					<option value="3" selected>3P</option>
					<option value="4">4P</option>
					<option value="5">5P</option>
				</select>
			</label>
			<label style="display:inline-flex;align-items:center;gap:4px;">
				Seed
				<input id="dev-seed" type="text" value="terra-incognita-1" style="width:128px;background:#121f34;color:#f0e8d4;border:1px solid rgba(224,184,92,0.35);border-radius:5px;padding:2px 6px;font-size:12px;" />
			</label>
			<label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;">
				<input id="dev-draft" type="checkbox" />
				Draft
			</label>
			<button id="dev-new" type="button" style="background:#1c3152;color:#f5d68a;border:1px solid rgba(224,184,92,0.45);border-radius:5px;padding:2px 8px;font-size:11.5px;font-weight:600;cursor:pointer;">New</button>
			<span style="width:1px;height:16px;background:rgba(255,255,255,0.14);"></span>
			<label style="display:inline-flex;align-items:center;gap:4px;">
				Seat
				<select id="dev-seat" style="background:#121f34;color:#f0e8d4;border:1px solid rgba(224,184,92,0.35);border-radius:5px;padding:2px 6px;font-size:12px;"></select>
			</label>
			<button id="dev-ai-step" type="button" style="background:#1a2b46;color:#e8dfc8;border:1px solid rgba(255,255,255,0.2);border-radius:5px;padding:2px 8px;font-size:11.5px;font-weight:600;cursor:pointer;">AI Step</button>
			<button id="dev-ai-auto" type="button" style="background:#1a2b46;color:#e8dfc8;border:1px solid rgba(255,255,255,0.2);border-radius:5px;padding:2px 8px;font-size:11.5px;font-weight:600;cursor:pointer;">Auto AI</button>
			<button id="dev-undo" type="button" style="background:#1a2b46;color:#e8dfc8;border:1px solid rgba(255,255,255,0.2);border-radius:5px;padding:2px 8px;font-size:11.5px;font-weight:600;cursor:pointer;">Undo</button>
			<button id="dev-theme" type="button" style="margin-left:auto;background:#1a2b46;color:#f5d68a;border:1px solid rgba(224,184,92,0.35);border-radius:5px;padding:2px 8px;font-size:11.5px;font-weight:600;cursor:pointer;">Light Mode</button>
		</div>
		<div id="app" style="flex:1;min-height:0;position:relative;overflow:hidden;"></div>
	</div>
`;

const api = window["civ-new-dawn"];
if (!api) {
	throw new Error('window["civ-new-dawn"] failed to register');
}

const emitter = api.launch("#app");
const backend = new DevBackend(emitter, {
	players: 3,
	seed: "terra-incognita-1",
	leaderDraft: false,
});

const playersEl = document.getElementById("dev-players") as HTMLSelectElement;
const seedEl = document.getElementById("dev-seed") as HTMLInputElement;
const draftEl = document.getElementById("dev-draft") as HTMLInputElement;
const newBtn = document.getElementById("dev-new") as HTMLButtonElement;
const seatEl = document.getElementById("dev-seat") as HTMLSelectElement;
const aiStepBtn = document.getElementById("dev-ai-step") as HTMLButtonElement;
const aiAutoBtn = document.getElementById("dev-ai-auto") as HTMLButtonElement;
const undoBtn = document.getElementById("dev-undo") as HTMLButtonElement;
const themeBtn = document.getElementById("dev-theme") as HTMLButtonElement;

function syncBar(): void {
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
	aiAutoBtn.textContent = backend.isAutoPlaying() ? "Pause AI" : "Auto AI";
	aiAutoBtn.style.borderColor = backend.isAutoPlaying() ? "#e0b85c" : "rgba(255,255,255,0.2)";
	undoBtn.disabled = !backend.canUndo();
	themeBtn.textContent = backend.isDark() ? "Light Mode" : "Dark Mode";
}

newBtn.addEventListener("click", () => {
	backend.reset({
		players: Number(playersEl.value),
		seed: seedEl.value.trim() || `seed-${Math.floor(Math.random() * 10000)}`,
		leaderDraft: draftEl.checked,
	});
});

playersEl.addEventListener("change", () => {
	backend.reset({
		players: Number(playersEl.value),
		seed: seedEl.value.trim() || "terra-incognita-1",
		leaderDraft: draftEl.checked,
	});
});

seatEl.addEventListener("change", () => {
	if (seatEl.value === "follow") {
		backend.setSeat("follow");
	} else {
		backend.setSeat(Number(seatEl.value));
	}
});

aiStepBtn.addEventListener("click", () => backend.stepAI());
aiAutoBtn.addEventListener("click", () => backend.toggleAutoPlay());
undoBtn.addEventListener("click", () => backend.undo());
themeBtn.addEventListener("click", () => backend.toggleTheme());

backend.subscribe(syncBar);
syncBar();
