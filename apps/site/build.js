// Copies the page and its self-hosted fonts into public/.
import { cpSync, mkdirSync } from "node:fs";

const fonts = {
  "barlow-400": "barlow/files/barlow-latin-400-normal",
  "barlow-500": "barlow/files/barlow-latin-500-normal",
  "barlow-semi-condensed-600": "barlow-semi-condensed/files/barlow-semi-condensed-latin-600-normal",
};
mkdirSync("public", { recursive: true });
cpSync("index.html", "public/index.html");
for (const [name, file] of Object.entries(fonts)) cpSync(`node_modules/@fontsource/${file}.woff2`, `public/${name}.woff2`);
