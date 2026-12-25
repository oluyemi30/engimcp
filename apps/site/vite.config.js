import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

// `npm run preview` sends the same security headers as the live site, so a blocked script or style shows up here first.
const { headers } = JSON.parse(readFileSync(new URL("./vercel.json", import.meta.url), "utf8"));
export default defineConfig({
  preview: { headers: Object.fromEntries(headers[0].headers.map(({ key, value }) => [key, value])) },
  // The React packages carry "use client" markers, which mean nothing in a plain web page.
  build: { rolldownOptions: { onLog(level, log, next) { if (log.code !== "MODULE_LEVEL_DIRECTIVE") next(level, log); } } },
});
