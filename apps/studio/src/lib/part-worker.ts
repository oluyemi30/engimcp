import * as kit from "replicad";
import { buildPart, stepFile } from "./build-part";
import type { Design } from "./design";

// Builds away from the page, so that it never freezes and a long build can be stopped.
type Ask = { id: number; from: string; design: Design; want: "view" | "save" | "step" };
type Start = (o: { locateFile: (name: string) => string; print: () => void }) => Promise<Parameters<typeof kit.setOC>[0]>;
let engine: Promise<void> | null = null;
const load = (from: string) => (engine ??= (import(/* turbopackIgnore: true */ /* webpackIgnore: true */ `${from}/occt-make/replicad_single.js`) as Promise<{ default: Start }>).then((m) => m.default({ locateFile: (name) => `${from}/occt-make/${name}`, print: () => {} })).then((oc) => kit.setOC(oc)));
self.onmessage = async ({ data: { id, from, design, want } }: MessageEvent<Ask>) => {
  try { await load(from); } catch { return self.postMessage({ id, failed: "engine" }); }
  try {
    if (want === "step") return self.postMessage({ id, text: await stepFile(kit, design) });
    const built = buildPart(kit, design, want); self.postMessage({ id, built }, { transfer: built.part ? [built.part.positions.buffer, built.part.index.buffer] : [] });
  } catch { self.postMessage({ id, failed: "build" }); }
};
