import { resolve } from "node:path";
import { defineConfig } from "vite";

const here = (file) => resolve(import.meta.dirname, file);
export default defineConfig({
  server: { fs: { allow: [here("../..")] } }, // the Hub page reads the listings and Studio's settings code
  build: { rollupOptions: { input: { home: here("index.html"), hub: here("hub/index.html") } } },
});
