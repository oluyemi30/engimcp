// These stay separate files next to the pages, so that they load only when a page needs them.
import { cpSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const folder = (name) => join(import.meta.dirname, "../public", name), from = (name) => dirname(fileURLToPath(import.meta.resolve(name)));
const copy = (source, to, names) => { mkdirSync(folder(to), { recursive: true }); for (const name of names) cpSync(join(source, name), join(folder(to), name)); };
// The STEP and IGES reader stays replaceable, with its own licence (LGPL 2.1).
copy(from("occt-import-js"), "occt", ["occt-import-js.js", "occt-import-js.wasm", "license.occt-import-js.txt", "license.occt.txt"]);
// The CAD engine that makes parts, also replaceable, with its own licence (LGPL 2.1).
copy(dirname(fileURLToPath(import.meta.resolve("replicad-opencascadejs/package.json"))) + "/dist", "occt-make", ["replicad_single.js", "replicad_single.wasm"]);
copy(dirname(fileURLToPath(import.meta.resolve("replicad-opencascadejs/package.json"))), "occt-make", ["LICENSE"]);
// The MuJoCo physics engine, Apache License 2.0.
copy(from("@mujoco/mujoco"), "mujoco", ["mujoco.js", "mujoco.wasm"]);
if (!readFileSync(join(folder("mujoco"), "mujoco.wasm")).subarray(0, 4).equals(Buffer.from([0, 0x61, 0x73, 0x6d]))) throw new Error("The physics engine is damaged. Run npm ci again.");
