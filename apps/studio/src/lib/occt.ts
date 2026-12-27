import { CadError, type Model, type Part } from "./cad";

export interface Mesh { name?: string; color?: [number, number, number]; brep_faces?: { first: number; last: number }[]; attributes: { position: { array: ArrayLike<number> } }; index: { array: ArrayLike<number> } }
type Read = (data: Uint8Array, options: Record<string, unknown> | null) => { success: boolean; meshes: Mesh[] };
export interface Occt { ReadStepFile: Read; ReadIgesFile: Read; ReadBrepFile: Read }

export const METHODS = { STEP: "ReadStepFile", IGES: "ReadIgesFile", BREP: "ReadBrepFile" } as const;
/** How fine the triangles are: 0.02% of the part's size and 3 degrees round a curve, or less for a file so large that it would fill the memory. */
export const finish = (bytes: number) => ({ linearUnit: "millimeter", linearDeflectionType: "bounding_box_ratio", ...(bytes < 15e6 ? { linearDeflection: 0.0002, angularDeflection: 0.05 } : { linearDeflection: 0.001, angularDeflection: 0.35 }) });

/** Turns exact CAD surfaces into fine triangles, in millimetres. */
export const fromOcct = (occt: Occt, format: keyof typeof METHODS, data: ArrayBuffer): Model => fromMeshes(format, occt[METHODS[format]](new Uint8Array(data), finish(data.byteLength)));
export function fromMeshes(format: keyof typeof METHODS, got: { success: boolean; meshes: Mesh[] }): Model {
  const parts = (got.success ? got.meshes : []).filter((m) => m.index.array.length).map((m, i): Part => ({ name: !m.name || m.name.startsWith("Open CASCADE") ? `Part ${i + 1}` : m.name, color: m.color, positions: Float32Array.from(m.attributes.position.array), index: Uint32Array.from(m.index.array), faces: m.brep_faces?.map((f) => [f.first, f.last]) }));
  if (!parts.length) throw new CadError(`EngiMCP did not find a shape in this ${format} file. It may be damaged.`);
  return { kind: "3d", format, hasUnit: format !== "BREP", parts };
}
