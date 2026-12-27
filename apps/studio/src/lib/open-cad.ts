import { CadError, checked, formatOf, MAX_BYTES, type Model, parseObj, parseStl, type Part, UNITS } from "./cad";
import { decode, type Drawing, parseDxf } from "./dxf";
import { finish, fromMeshes, type Mesh, METHODS } from "./occt";

/** Opens a CAD file in this window. Nothing is uploaded. */
export async function openCad(name: string, size: number, read: () => Promise<ArrayBuffer>, stop: AbortSignal): Promise<Model | Drawing> {
  const format = formatOf(name);
  if (size > MAX_BYTES) throw new CadError("This file is larger than 200 MB, which is the most that opens here.");
  if (!size) throw new CadError("This file is empty.");
  const data = await read(); stop.throwIfAborted();
  switch (format) {
    case "DXF": return parseDxf(decode(data));
    case "STL": return checked({ kind: "3d", format, hasUnit: false, parts: [parseStl(data)] });
    case "OBJ": return checked({ kind: "3d", format, hasUnit: false, parts: parseObj(new TextDecoder().decode(data)) });
    case "3MF": return checked(await threeMf(data));
    default: return checked(await exact(format, data, stop));
  }
}

function exact(format: keyof typeof METHODS, data: ArrayBuffer, stop: AbortSignal) {
  return new Promise<Model>((done, fail) => {
    const worker = new Worker("/cad-worker.js"), end = (act: () => void) => { worker.terminate(); try { act(); } catch (e) { fail(e as Error); } }, broken = () => fail(new CadError(`EngiMCP could not read this ${format} file. It may be damaged, or too large for this computer's memory.`));
    stop.addEventListener("abort", () => end(() => fail(stop.reason as Error)));
    worker.onerror = () => end(broken);
    worker.onmessage = ({ data: got }: MessageEvent<{ failed?: true; success: boolean; meshes: Mesh[] }>) => end(() => (got.failed ? broken() : done(fromMeshes(format, got))));
    worker.postMessage({ method: METHODS[format], data, options: finish(data.byteLength) }, [data]);
  });
}

const MF_UNITS: Record<string, number> = { micron: 0.001, millimeter: UNITS.mm, centimeter: UNITS.cm, inch: UNITS.in, foot: UNITS.ft, meter: UNITS.m };
async function threeMf(data: ArrayBuffer): Promise<Model> {
  const [THREE, { ThreeMFLoader }, { unzipSync, strFromU8 }] = await Promise.all([import("three"), import("three/addons/loaders/3MFLoader.js"), import("three/addons/libs/fflate.module.js")]);
  let unit = 1, total = 0;
  try {
    // The sizes written in the archive are checked before anything is unpacked.
    const files = unzipSync(new Uint8Array(data), { filter: (f) => { total += f.originalSize; return total <= MAX_BYTES * 4 && /3D\/.*\.model$/i.test(f.name); } });
    if (total > MAX_BYTES * 4) throw new CadError("This 3MF file is too large to unpack here.");
    for (const f of Object.values(files)) unit = MF_UNITS[/<model[^>]*\sunit="(\w+)"/.exec(strFromU8(f.subarray(0, 4000)))?.[1] ?? "millimeter"] ?? 1;
    const group = new ThreeMFLoader().parse(data), parts: Part[] = []; group.updateMatrixWorld(true);
    group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const shape = (o.geometry as import("three").BufferGeometry).clone().applyMatrix4(o.matrixWorld), at = shape.getAttribute("position"), index = shape.getIndex();
      parts.push({ name: o.name || `Part ${parts.length + 1}`, positions: Float32Array.from(at.array, (v) => v * unit), index: index ? Uint32Array.from(index.array) : Uint32Array.from({ length: at.count }, (_, i) => i) });
    });
    return { kind: "3d", format: "3MF", hasUnit: true, parts };
  } catch (e) { if (e instanceof CadError) throw e; throw new CadError("This 3MF file is damaged, or it is not a 3MF file."); }
}
