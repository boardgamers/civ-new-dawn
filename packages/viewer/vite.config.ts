import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

export default defineConfig({
	base: "./",
	plugins: [svelte()],
	define: {
		"process.env.NODE_ENV": JSON.stringify("production"),
	},
	server: {
		port: 5188,
		strictPort: false,
	},
	build: {
		cssCodeSplit: false,
		sourcemap: false,
		lib: {
			entry: "src/viewer.ts",
			name: "newDawnBundle",
			formats: ["iife"],
			fileName: () => "new-dawn-viewer.iife.js",
		},
		rollupOptions: {
			output: {
				assetFileNames: (assetInfo) => {
					if (assetInfo.names?.some((n) => n.endsWith(".css")) || assetInfo.name?.endsWith(".css")) {
						return "new-dawn-viewer.css";
					}
					return "assets/[name][extname]";
				},
			},
		},
	},
});
