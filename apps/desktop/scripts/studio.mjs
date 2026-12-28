// Builds Studio as a folder that runs without npm, in out/studio.
import { execFileSync } from "node:child_process";
import { cpSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const studio = resolve(import.meta.dirname, "../../studio"), out = resolve(import.meta.dirname, "../out/studio");
execFileSync(process.execPath, [join(studio, "scripts/engines.mjs")], { stdio: "inherit" });
execFileSync(process.execPath, [join(studio, "node_modules/next/dist/bin/next"), "build"], { cwd: studio, stdio: "inherit", env: { ...process.env, STUDIO_STANDALONE: "1" } });
rmSync(out, { recursive: true, force: true });
cpSync(join(studio, ".next/standalone"), out, { recursive: true, dereference: true });
cpSync(join(studio, ".next/static"), join(out, ".next/static"), { recursive: true });
cpSync(join(studio, "public"), join(out, "public"), { recursive: true });
