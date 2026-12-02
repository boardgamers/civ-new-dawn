import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const ALLOWED_EXT = /\.(js|css|json|wasm|svg|png|jpe?g|webp|avif|gif|woff2?|ttf|mp3|ogg|wav)$/;

/**
 * Collects all viewer build files in `directory`, computes a deterministic content-hashed
 * bundle directory name (`assets-<sha256[0..20]>`), and validates entry + stylesheet presence.
 */
export async function collectViewerFiles(directory, entry, styles) {
	const files = [];
	async function walk(dir, prefix = "") {
		for (const item of await readdir(dir, { withFileTypes: true })) {
			const name = prefix + item.name;
			assert(!item.isSymbolicLink(), `Symlink in viewer build: ${name}`);
			if (item.isDirectory()) {
				await walk(join(dir, item.name), `${name}/`);
			} else if (ALLOWED_EXT.test(name) && !/^(engine|preview)\.(js|css)$/.test(name)) {
				files.push({ name, bytes: await readFile(join(dir, item.name)) });
			}
		}
	}
	await walk(directory);
	files.sort((a, b) => a.name.localeCompare(b.name));
	for (const name of [entry, ...styles]) {
		assert(
			files.some((file) => file.name === name),
			`Missing viewer asset: ${name}`
		);
	}
	const hash = createHash("sha256");
	for (const file of files) {
		hash.update(file.name).update("\0").update(file.bytes).update("\0");
	}
	const bundle = `assets-${hash.digest("hex").slice(0, 20)}`;
	return {
		bundle,
		files,
		scriptBytes: files.find((file) => file.name === entry).bytes.length,
	};
}

/**
 * Uploads every collected viewer build file under the shared content-hashed `bundle` dir
 * and byte-verifies each hosted URL against the original local bytes.
 */
export async function uploadViewerFiles(directory, entry, styles, upload) {
	const { bundle, files, scriptBytes } = await collectViewerFiles(directory, entry, styles);
	const urls = new Map();
	for (const file of files) {
		const saved = await upload(`filename=${encodeURIComponent(file.name)}&bundle=${bundle}`, file.bytes);
		const response = await fetch(saved.url, { signal: AbortSignal.timeout(60000) });
		assert(response.ok, `Viewer asset unavailable: ${file.name} (${response.status})`);
		assert(Buffer.from(await response.arrayBuffer()).equals(file.bytes), `Viewer asset mismatch: ${file.name}`);
		urls.set(file.name, saved.url);
	}
	return {
		bundle,
		url: urls.get(entry),
		scriptBytes,
		stylesheets: styles.map((name) => urls.get(name)),
	};
}
