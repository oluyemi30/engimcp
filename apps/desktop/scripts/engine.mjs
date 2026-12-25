// Puts a private copy of Python and EngiMCP in out/engine. Nothing has to be installed on the user's computer.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "../../.."), out = resolve(import.meta.dirname, "../out"), engine = join(out, "engine");
const windows = process.platform === "win32";
const uv = (...args) => execFileSync("uv", args, { cwd: root, stdio: ["ignore", "pipe", "inherit"], encoding: "utf8" });

rmSync(engine, { recursive: true, force: true });
const store = join(out, "python");
uv("python", "install", "3.13", "--install-dir", store, "--no-bin");
const source = readdirSync(store).find((n) => n.startsWith("cpython-3.13."));
cpSync(realpathSync(join(store, source)), engine, { recursive: true, verbatimSymlinks: true });
const python = windows ? join(engine, "python.exe") : join(engine, "bin", "python3.13");
const lib = windows ? join(engine, "Lib") : join(engine, "lib", "python3.13");
rmSync(join(lib, "EXTERNALLY-MANAGED"), { force: true });

const list = join(out, "requirements.txt");
uv("export", "--locked", "--no-dev", "--no-emit-workspace", "--no-hashes", "--quiet", "--output-file", list);
// Our own packages go in as built wheels. Installed from their folders, uv links them to this checkout,
// which works here and on no other computer.
const wheels = join(out, "wheels");
rmSync(wheels, { recursive: true, force: true });
uv("build", "--all-packages", "--wheel", "--quiet", "--out-dir", wheels);
const own = readdirSync(wheels).filter((n) => n.startsWith("engimcp") && n.endsWith(".whl") && !n.startsWith("engimcp_workspace")).map((n) => join(wheels, n));
uv("pip", "install", "--python", python, "--link-mode", "copy", "--requirement", list);
uv("pip", "install", "--python", python, "--link-mode", "copy", "--no-deps", ...own);

// Leave out what the app never uses.
const packages = join(lib, "site-packages");
for (const name of ["test", "idlelib", "tkinter", "turtledemo", "ensurepip", "lib2to3", "site-packages/pip"]) rmSync(join(lib, name), { recursive: true, force: true });
for (const name of ["include", "share", "tcl", "Scripts", "lib/pkgconfig", "lib/tcl9.0", "lib/tk9.0", "lib/tcl8.6", "lib/tk8.6"]) rmSync(join(engine, name), { recursive: true, force: true });
for (const name of ["sympy", "scipy", "numpy"]) {
  for (const entry of readdirSync(join(packages, name), { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory() && entry.name === "tests") rmSync(join(entry.parentPath, entry.name), { recursive: true, force: true });
  }
}
// Compile now: the installed folder may be read-only, and file dates change during installation.
execFileSync(python, ["-m", "compileall", "-q", "-j", "0", "--invalidation-mode", "unchecked-hash", lib], { stdio: "inherit" });
const links = readdirSync(packages).filter((n) => n.endsWith(".pth") && /engimcp|editable/.test(n));
if (links.length) throw new Error(`the engine points outside itself: ${links.join(", ")}`);
if (!existsSync(join(packages, "engimcp_cli"))) throw new Error("EngiMCP was not installed in the engine");
console.log(execFileSync(python, ["-I", "-m", "engimcp_cli.main", "--version"], { encoding: "utf8" }).trim());
