import type { Built } from "./build-part";
import type { Design } from "./design";

type Reply = { id: number; built?: Built; text?: string; failed?: "engine" | "build" };
/** Sends designs to the CAD engine. Only the newest picture is built, and a build that hangs can be stopped. */
export class PartShop {
  private worker: Worker | null = null; private n = 0; private done = 0; private waiting = new Map<number, { ok: (r: Reply) => void; no: (e: Error) => void }>();
  private ask(design: Design, want: "view" | "save" | "step"): Promise<Reply> {
    // The engine keeps some memory after each build, so it starts afresh now and then.
    if (this.done > 200 && !this.waiting.size) this.stop();
    const worker = (this.worker ??= this.start()), id = ++this.n;
    return new Promise((ok, no) => { this.waiting.set(id, { ok, no }); worker.postMessage({ id, from: location.origin, design, want }); });
  }
  private start() {
    const w = new Worker(new URL("./part-worker.ts", import.meta.url), { type: "module" });
    w.onmessage = ({ data }: MessageEvent<Reply>) => { this.done++; const one = this.waiting.get(data.id); this.waiting.delete(data.id); if (data.failed === "engine") one?.no(new Error("The CAD engine did not start.")); else if (data.failed) one?.no(new Error("This part could not be built.")); else one?.ok(data); };
    w.onerror = () => { const all = [...this.waiting.values()]; this.stop(); for (const o of all) o.no(new Error("The CAD engine stopped. Undo the last change and try again.")); };
    return w;
  }
  view = async (d: Design) => (await this.ask(d, "view")).built!;
  fine = async (d: Design) => (await this.ask(d, "save")).built!;
  step = async (d: Design) => (await this.ask(d, "step")).text!;
  stop() { this.worker?.terminate(); this.worker = null; this.done = 0; const all = [...this.waiting.values()]; this.waiting.clear(); for (const o of all) o.no(new Error("Stopped.")); }
}
