import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type ProxyOptions } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { THEME_OPTIONS } from "./src/settings/theme-options";
import { themeBoot } from "./vendor/theme/theme-vite.js";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function devProxy(env: Record<string, string>): Record<string, ProxyOptions> {
  return {
    "/satchel-api": {
      target: `http://127.0.0.1:${env.PORT || 8807}`,
      rewrite: (url) => url.replace(/^\/satchel-api/, ""),
      ws: true,
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, REPO_ROOT, "");
  const rawBase = process.env.SATCHEL_BASE ?? env.SATCHEL_BASE ?? "/satchel/";
  const base = rawBase.endsWith("/") ? rawBase : `${rawBase}/`;

  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      themeBoot(THEME_OPTIONS),
      VitePWA({
        strategies: "injectManifest",
        srcDir: "src",
        filename: "sw.ts",
        registerType: "prompt",
        injectRegister: false,
        includeManifestIcons: false,
        manifest: {
          id: base,
          name: "Satchel",
          short_name: "Satchel",
          description: "A small messenger, with an Ideas inbox Claude can read.",
          lang: "en",
          display: "standalone",
          scope: base,
          start_url: base,
          // Android's share sheet lists Satchel. GET, so it is a
          // plain navigation the worker's fallback already answers; text and
          // links only. Safari ignores it, and nothing else depends on it.
          share_target: {
            action: `${base}share`,
            method: "GET",
            enctype: "application/x-www-form-urlencoded",
            params: { title: "title", text: "text", url: "url" },
          },
          theme_color: "#9E4502",
          background_color: "#F0F3F6",
          icons: [
            { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
            { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
            { src: "pwa-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          ],
        },
        injectManifest: {
          globPatterns: ["**/*.{js,css,html,png,svg,woff2}"],
        },
      }),
    ],
    server: { port: 5175, strictPort: true, proxy: devProxy(env) },
    preview: { port: 4175, strictPort: true, proxy: devProxy(env) },
  };
});
