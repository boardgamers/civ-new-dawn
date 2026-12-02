#!/usr/bin/env node
/**
 * Private-beta BGS publisher for `new-dawn` ("New Dawn: Terra Incognita").
 *
 * Credentials are read from BGS_TOKEN_FILE or ~/.bgs and are NEVER logged or printed.
 *
 * Usage:
 *   node scripts/publish-bgs.mjs --dry-run
 *   node scripts/publish-bgs.mjs [--grant=<user>] [--pictogram=assets/pictogram.svg]
 *     [--screenshot-light=<path>] [--screenshot-dark=<path>] [--link-request=<slug>]
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { collectViewerFiles, uploadViewerFiles } from "./viewer-files.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const GAME_SLUG = "new-dawn";
const VERSION_NUM = 1;
const VERSION_PATH = `/admin/gameinfo/${GAME_SLUG}/${VERSION_NUM}`;
const VIEWER_DIR = path.join(rootDir, "packages/viewer/dist");
const VIEWER_ENTRY = "new-dawn-viewer.iife.js";
const VIEWER_STYLES = ["new-dawn-viewer.css"];
const RULES_PATH = path.join(rootDir, "docs/rules.md");
const MANIFEST_PATH = path.join(rootDir, "bgs-gameinfo.json");
const DEFAULT_PICTOGRAM = path.join(rootDir, "assets/pictogram.svg");

function parseArgs(argv) {
	const opts = {
		dryRun: false,
		base: process.env.BGS_API_BASE || "https://admin.boardgamers.space/api",
		tokenFile: process.env.BGS_TOKEN_FILE || path.join(homedir(), ".bgs"),
		grants: [],
		pictogram: DEFAULT_PICTOGRAM,
		screenshotLight: null,
		screenshotDark: null,
		linkRequest: null,
		allowReplace: false,
	};
	for (const arg of argv) {
		if (arg === "--dry-run") {
			opts.dryRun = true;
		} else if (arg === "--allow-replace") {
			opts.allowReplace = true;
		} else if (arg.startsWith("--base=")) {
			opts.base = arg.slice("--base=".length).replace(/\/+$/, "");
		} else if (arg.startsWith("--grant=")) {
			const val = arg.slice("--grant=".length).trim();
			if (val) {
				opts.grants.push(val);
			}
		} else if (arg.startsWith("--pictogram=")) {
			opts.pictogram = path.resolve(rootDir, arg.slice("--pictogram=".length));
		} else if (arg.startsWith("--screenshot-light=")) {
			opts.screenshotLight = path.resolve(rootDir, arg.slice("--screenshot-light=".length));
		} else if (arg.startsWith("--screenshot-dark=")) {
			opts.screenshotDark = path.resolve(rootDir, arg.slice("--screenshot-dark=".length));
		} else if (arg.startsWith("--link-request=")) {
			opts.linkRequest = arg.slice("--link-request=".length).trim() || null;
		} else if (arg === "--help" || arg === "-h") {
			console.log(
				"Usage: node scripts/publish-bgs.mjs [--dry-run] [--allow-replace] [--grant=<user>] [--pictogram=<file>] [--screenshot-light=<file>] [--screenshot-dark=<file>] [--link-request=<slug>]"
			);
			process.exit(0);
		} else {
			throw new Error(`Unknown argument: ${arg}`);
		}
	}
	return opts;
}

function guessImageContentType(filePath) {
	const ext = path.extname(filePath).toLowerCase();
	if (ext === ".svg") {
		return "image/svg+xml";
	}
	if (ext === ".png") {
		return "image/png";
	}
	if (ext === ".webp") {
		return "image/webp";
	}
	if (ext === ".jpg" || ext === ".jpeg") {
		return "image/jpeg";
	}
	throw new Error(`Unsupported image extension for ${filePath}`);
}

function packEngineTarball(expectedName, expectedVersion) {
	const packDir = mkdtempSync(path.join(tmpdir(), "new-dawn-pack-"));
	try {
		execFileSync("pnpm", ["--filter", expectedName, "pack", "--pack-destination", packDir], {
			cwd: rootDir,
			stdio: "pipe",
		});
		const safeName = expectedName.replace(/^@/, "").replace(/\//g, "-");
		const tgzPath = path.join(packDir, `${safeName}-${expectedVersion}.tgz`);
		assert(existsSync(tgzPath), `Expected packed engine tarball at ${tgzPath}`);
		const bytes = readFileSync(tgzPath);
		return { filename: path.basename(tgzPath), bytes };
	} finally {
		rmSync(packDir, { recursive: true, force: true });
	}
}

async function main() {
	const opts = parseArgs(process.argv.slice(2));

	// 1. Validate local manifest, engine package, viewer dist, rules, and pictogram
	const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
	const enginePkg = JSON.parse(readFileSync(path.join(rootDir, "packages/engine/package.json"), "utf8"));
	const rulesContent = readFileSync(RULES_PATH, "utf8");

	assert.equal(manifest.public, false, "bgs-gameinfo.json must have public: false for private beta publish");
	assert.equal(
		"unlisted" in manifest,
		false,
		"bgs-gameinfo.json must omit `unlisted` to avoid Mongo code-40 conflict on first create"
	);
	assert.match(
		manifest.viewer.topLevelVariable,
		/^[A-Za-z_$][A-Za-z0-9_$]*$/,
		"viewer.topLevelVariable must be a valid JS identifier"
	);
	assert.equal(manifest.engine.package.name, enginePkg.name, "Engine package name mismatch");
	assert.equal(manifest.engine.package.version, enginePkg.version, "Engine package version mismatch");
	assert(
		existsSync(path.join(rootDir, "packages/engine", manifest.engine.entryPoint)),
		`Missing built engine entryPoint: packages/engine/${manifest.engine.entryPoint}`
	);
	assert(
		rulesContent.startsWith("# New Dawn: Terra Incognita\n"),
		"docs/rules.md must begin with H1 '# New Dawn: Terra Incognita'"
	);
	assert(manifest.tutorial?.sections?.length === 2, "Expected 2 tutorial sections in bgs-gameinfo.json");
	assert(manifest.tutorial?.chapters?.length === 6, "Expected 6 tutorial chapters in bgs-gameinfo.json");

	const viewerSummary = await collectViewerFiles(VIEWER_DIR, VIEWER_ENTRY, VIEWER_STYLES);
	const tarball = packEngineTarball(manifest.engine.package.name, manifest.engine.package.version);
	const hasPictogram = Boolean(opts.pictogram && existsSync(opts.pictogram));
	const hasLightShot = Boolean(opts.screenshotLight && existsSync(opts.screenshotLight));
	const hasDarkShot = Boolean(opts.screenshotDark && existsSync(opts.screenshotDark));

	if (opts.dryRun) {
		const tokenPresent = existsSync(opts.tokenFile);
		console.log("✔ Dry-run validation succeeded for BGS private beta publish (NO network writes performed):");
		console.log(`  Game slug:       ${GAME_SLUG} (v${VERSION_NUM}, public=${manifest.public})`);
		console.log(`  Display title:   ${manifest.displayTitle.title} — ${manifest.displayTitle.subtitle}`);
		console.log(
			`  Engine package:  ${manifest.engine.package.name}@${manifest.engine.package.version} (${tarball.filename}, ${tarball.bytes.length} bytes)`
		);
		console.log(`  Engine entry:    ${manifest.engine.entryPoint}`);
		console.log(`  Viewer global:   window.${manifest.viewer.topLevelVariable}`);
		console.log(
			`  Viewer bundle:   ${viewerSummary.bundle} (${viewerSummary.files.map((f) => `${f.name} [${f.bytes.length} B]`).join(", ")})`
		);
		console.log(
			`  Tutorials:       ${manifest.tutorial.sections.length} sections, ${manifest.tutorial.chapters.length} chapters (${manifest.tutorial.chapters.map((c) => c.id).join(", ")})`
		);
		console.log(`  Rules CMS page:  PUT /admin/page/${GAME_SLUG}:rules/en (${rulesContent.length} chars, H1 verified)`);
		console.log(
			`  Pictogram:       ${hasPictogram ? `${path.relative(rootDir, opts.pictogram)} (${readFileSync(opts.pictogram).length} bytes)` : "none"}`
		);
		console.log(
			`  Screenshots:     light=${hasLightShot ? opts.screenshotLight : "none"}, dark=${hasDarkShot ? opts.screenshotDark : "none"}`
		);
		console.log(`  Link request:    ${opts.linkRequest ?? "none (pass --link-request=<slug>)"}`);
		console.log(`  Beta grants:     ${opts.grants.length > 0 ? opts.grants.join(", ") : "none (pass --grant=<user>)"}`);
		console.log(`  Token file:      ${tokenPresent ? "present (redacted)" : "not found"}`);
		return;
	}

	// 2. Read token securely (never printed!)
	assert(existsSync(opts.tokenFile), `Missing BGS admin token file at ${opts.tokenFile}`);
	const token = readFileSync(opts.tokenFile, "utf8").trim();
	assert(token.length > 0, "BGS admin token file is empty");

	async function request(apiPath, method = "GET", body, contentType) {
		const headers = { Authorization: `Bearer ${token}` };
		let payload;
		if (body !== undefined) {
			if (contentType) {
				headers["Content-Type"] = contentType;
				payload = body;
			} else {
				headers["Content-Type"] = "application/json";
				payload = JSON.stringify(body);
			}
		}
		const init = payload !== undefined ? { method, headers, body: payload } : { method, headers };
		const response = await fetch(`${opts.base}${apiPath}`, init);
		if (!response.ok) {
			throw new Error(`${method} ${apiPath}: ${response.status} ${(await response.text()).slice(0, 800)}`);
		}
		const ct = response.headers.get("content-type") || "";
		return ct.includes("application/json") ? response.json() : response.text();
	}

	// 3. Check existing versions & register v1 (safely omitting `unlisted` on first create!)
	const versions = await request(`/admin/gameinfo/${GAME_SLUG}/versions`);
	if (versions.length > 0 && !opts.allowReplace) {
		const existing = await request(VERSION_PATH);
		if (versions.length !== 1 || existing.public !== false || existing.viewer?.url || existing.engine?.package?.url) {
			throw new Error(
				`${GAME_SLUG} already has published assets. Pass --allow-replace after reviewing its current version.`
			);
		}
	}

	const createPayload = {
		...manifest,
		// Omit `unlisted` on initial create to avoid Mongo code-40 conflict; preserve only on update if desired
		public: false,
	};
	await request(VERSION_PATH, "PUT", createPayload);
	console.log(`Registered private ${GAME_SLUG} v${VERSION_NUM}.`);

	// 4. Upload engine tarball
	await request(`${VERSION_PATH}/engine`, "POST", tarball.bytes, "application/octet-stream");
	console.log(`Uploaded engine tarball (${tarball.filename}, ${tarball.bytes.length} bytes).`);

	// 5. Upload viewer dist files under content-hashed bundle dir & byte-verify
	const uploadedViewer = await uploadViewerFiles(VIEWER_DIR, VIEWER_ENTRY, VIEWER_STYLES, (query, bytes) =>
		request(`${VERSION_PATH}/viewer/file?${query}`, "POST", bytes, "application/octet-stream")
	);
	console.log(`Uploaded & byte-verified viewer bundle ${uploadedViewer.bundle}.`);

	// 6. Save version with hosted viewer URL, scriptBytes & stylesheets (preserving hosted engine.package.url)
	const current = await request(VERSION_PATH);
	await request(VERSION_PATH, "PUT", {
		...current,
		...manifest,
		alias: current.alias ?? null,
		public: false,
		engine: {
			...manifest.engine,
			package: {
				...current.engine?.package,
				...manifest.engine.package,
				...(current.engine?.package?.url ? { url: current.engine.package.url } : {}),
			},
		},
		viewer: {
			...manifest.viewer,
			url: uploadedViewer.url,
			scriptBytes: uploadedViewer.scriptBytes,
			dependencies: {
				scripts: [],
				stylesheets: uploadedViewer.stylesheets,
			},
		},
	});
	console.log("Updated viewer URL, scriptBytes, stylesheets, and tutorial metadata.");

	// 7. Upload rules page to CMS
	await request(`/admin/page/${GAME_SLUG}:rules/en`, "PUT", {
		title: "New Dawn: Terra Incognita — how to play",
		content: rulesContent,
	});
	console.log(`Uploaded rules page to /admin/page/${GAME_SLUG}:rules/en.`);

	// 8. Upload pictogram SVG/PNG if present
	if (hasPictogram) {
		const picBytes = readFileSync(opts.pictogram);
		await request(
			`/admin/gameinfo/${GAME_SLUG}/assets/pictogram`,
			"PUT",
			picBytes,
			guessImageContentType(opts.pictogram)
		);
		console.log(`Uploaded pictogram asset from ${path.relative(rootDir, opts.pictogram)}.`);
	}

	// 9. Upload optional dark/light showcase screenshots & wire gallery
	if (hasLightShot || hasDarkShot) {
		const primaryPath = hasLightShot ? opts.screenshotLight : opts.screenshotDark;
		const primaryBytes = readFileSync(primaryPath);
		await request(
			`/admin/gameinfo/${GAME_SLUG}/assets/screenshot-atlas`,
			"PUT",
			primaryBytes,
			guessImageContentType(primaryPath)
		);
		let darkKey;
		if (hasLightShot && hasDarkShot) {
			const darkBytes = readFileSync(opts.screenshotDark);
			await request(
				`/admin/gameinfo/${GAME_SLUG}/assets/screenshot-atlas-dark`,
				"PUT",
				darkBytes,
				guessImageContentType(opts.screenshotDark)
			);
			darkKey = "screenshot-atlas-dark";
		}
		await request(`/admin/gameinfo/${GAME_SLUG}/gallery`, "PUT", {
			gallery: [
				{
					asset: "screenshot-atlas",
					...(darkKey ? { darkAsset: darkKey } : {}),
					caption: "3D Historical Atlas Tabletop View",
				},
			],
		});
		console.log("Uploaded showcase screenshot(s) and updated gallery.");
	}

	// 10. Optional link-request endpoint
	if (opts.linkRequest) {
		await request(`/admin/gameinfo/${GAME_SLUG}/link-request`, "POST", {
			requestSlug: opts.linkRequest,
			clearUnlisted: true,
		});
		console.log(`Linked game request slug "${opts.linkRequest}" to ${GAME_SLUG}.`);
	}

	// 11. Optional beta access grants
	for (const usernameOrEmail of opts.grants) {
		const grant = await request(`/admin/gameinfo/${GAME_SLUG}/beta-users`, "POST", { usernameOrEmail });
		console.log(`Granted ${grant.username} access to v${grant.maxVersion}.`);
	}

	// 12. Verify saved private release & hosted assets
	const saved = await request(VERSION_PATH);
	assert.equal(saved.public, false, "Saved version must remain private (public: false)");
	assert(saved.engine?.package?.url, "Missing saved engine.package.url");
	assert.equal(saved.viewer?.url, uploadedViewer.url, "Saved viewer.url mismatch");
	for (const url of [saved.engine.package.url, uploadedViewer.url, ...uploadedViewer.stylesheets]) {
		const res = await fetch(url, { method: "HEAD" });
		assert(res.ok, `Hosted asset unavailable: ${url} (${res.status})`);
	}
	console.log("✔ Private beta publication, hosted assets, and rules verified.");
}

main().catch((err) => {
	console.error("Publish failed:", err instanceof Error ? err.message : err);
	process.exit(1);
});
