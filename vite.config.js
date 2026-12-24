import { libraryPlugin } from "./scripts/build-bank-index.js";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { VitePWA } from "vite-plugin-pwa";
import { execFileSync } from "node:child_process";
function revision() {
  try {
    return (
      process.env.GITHUB_SHA ||
      execFileSync("git", ["rev-parse", "HEAD"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      })
    ).slice(0, 7);
  } catch {
    return "local";
  }
}
export default defineConfig({
  define: { __REVISION__: JSON.stringify(revision()) },
  base: process.env.GITHUB_REPOSITORY
    ? "/" + process.env.GITHUB_REPOSITORY.split("/")[1] + "/"
    : "/",
  plugins: [
    vue(),
    libraryPlugin(),
    {
      name: "version",
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "version.json",
          source: JSON.stringify({
            version: revision(),
            release: process.env.npm_package_version,
            buildTime: new Date().toISOString(),
          }),
        });
      },
    },
    VitePWA({
      injectRegister: false,
      manifest: {
        name: "Praxis",
        lang: "zh-CN",
        short_name: "Praxis",
        theme_color: "#113f39",
        icons: [{ src: "icon.svg", sizes: "any", type: "image/svg+xml" }],
      },
      workbox: {
        cleanupOutdatedCaches: true,
        globIgnores: ["banks/**"],
        globPatterns: ["**/*.{js,css,html,svg,webmanifest,xlsx}"],
      },
    }),
  ],
});
