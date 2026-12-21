import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig(() => {
  // Resolve the project directory in an ESM-compatible way.
  const projectRoot = path.dirname(fileURLToPath(import.meta.url));

  // Use the repository subpath for GitHub Pages deployments.
  // Local development continues to use the root path.
  const isGitHubPages = process.env.GITHUB_PAGES === "true";

  return {
    base: isGitHubPages ? "/Emberfall-WebGame/" : "/",

    plugins: [
      react(),
      tailwindcss(),

      // Copies src/assets into dist/src/assets so existing
      // unbundled assets remain available in production builds.
      // Do not remove this plugin.
      {
        name: "copy-unbundled-src-assets",
        apply: "build",
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }

          const distDir = path.resolve(projectRoot, "dist");
          const srcAssets = path.resolve(projectRoot, "src/assets");
          const distAssets = path.resolve(distDir, "src/assets");

          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {
              recursive: true,
              force: true,
            });
          }
        },
      },
    ],

    resolve: {
      alias: {
        "@": path.resolve(projectRoot, "."),
      },
    },

    server: {
      // Allow requests forwarded through the cloud preview proxy.
      allowedHosts: true as const,

      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify this behaviour.
      hmr: process.env.DISABLE_HMR !== "true",

      // Disable file watching during AI Studio agent edits.
      watch: process.env.DISABLE_HMR === "true" ? null : {},
    },
  };
});
