// The STEP and IGES reader stays a separate, replaceable file with its own licence (LGPL 2.1).
import { cpSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const from = dirname(fileURLToPath(import.meta.resolve("occt-import-js"))), to = join(import.meta.dirname, "../public/occt");
mkdirSync(to, { recursive: true });
for (const name of ["occt-import-js.js", "occt-import-js.wasm", "license.occt-import-js.txt", "license.occt.txt"]) cpSync(join(from, name), join(to, name));
