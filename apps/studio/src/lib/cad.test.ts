// @vitest-environment node
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import facts from "../../e2e/files/facts.json";
import { checked, faceAt, formatOf, measure, type Part, parseObj, parseStl, scaled, toObj, toStl, together } from "./cad";
import { decode, lengthOf, parseDxf, boxOf, shapes, toSvg } from "./dxf";
import { fromOcct } from "./occt";

const root = `${import.meta.dirname}/../..`, bytes = (name: string) => { const b = readFileSync(`${root}/${name}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; }, drawing = (name: string) => parseDxf(decode(bytes(name)));
const near = (a: number, b: number, part: number) => expect(Math.abs(a / b - 1), `${a} and ${b}`).toBeLessThan(part);
const occt = await (createRequire(import.meta.url)("occt-import-js") as () => Promise<Parameters<typeof fromOcct>[0]>)();

// The expected numbers in facts.json come from CadQuery and ezdxf, which made these files.
describe("3D files", () => {
  it.each([["STEP", "public/examples/bearing-bracket.step"], ["IGES", "e2e/files/bracket.igs"]] as const)("reads %s and measures it", (format, file) => {
    const all = together(fromOcct(occt, format, bytes(file)).parts.map(measure)), want = facts.bracket;
    near(all.volume, want.volume, 0.0005); near(all.area, want.area, 0.0005); all.size.forEach((v, i) => near(v, want.size[i]!, 0.0002)); all.centre.forEach((v, i) => expect(Math.abs(v - want.centre[i]!)).toBeLessThan(0.1)); expect([all.closed, all.loose]).toEqual(format === "STEP" ? [true, false] : [false, true]);
  });
  it("finds the size of a hole", () => {
    const [part] = fromOcct(occt, "STEP", bytes("public/examples/bearing-bracket.step")).parts, faces = part!.faces!.map(([first]) => faceAt(part!, first)!), round = faces.filter((f) => f.shape === "round").map((f) => f.diameter!);
    expect(round.filter((d) => Math.abs(d - 40) < 0.05)).toHaveLength(1); expect(round.filter((d) => Math.abs(d - 11) < 0.02)).toHaveLength(4); expect(faces.some((f) => f.shape === "flat")).toBe(true);
    near(faces.reduce((n, f) => n + f.area, 0), facts.bracket.area, 0.002);
  });
  it("keeps the names and places of an assembly's parts", () => {
    const model = fromOcct(occt, "STEP", bytes("e2e/files/assembly.step")), sizes = Object.fromEntries(model.parts.map((p) => [p.name, measure(p)]));
    expect(Object.keys(sizes).sort()).toEqual(["Disc", "Shaft"]); near(sizes.Shaft!.volume, facts.assembly.volumes[0]!, 0.002); near(sizes.Disc!.volume, facts.assembly.volumes[1]!, 0.002); expect(sizes.Disc!.min[2]).toBeCloseTo(30, 3);
  });
  it("reads an STL file, and writes one that is the same", () => {
    const part = parseStl(bytes("e2e/files/bracket.stl")), m = measure(part); near(m.volume, facts.bracket.volume, 0.003); expect(m.closed).toBe(true);
    const again = measure(parseStl(toStl([part]))); near(again.volume, m.volume, 1e-6); expect(again.triangles).toBe(m.triangles);
    const obj = parseObj(toObj([part])); expect(obj).toHaveLength(1); near(measure(obj[0]!).volume, m.volume, 1e-6);
  });
  it("sees that a part is open", () => { const p = parseStl(bytes("e2e/files/bracket.stl")); expect(measure({ ...p, index: p.index.slice(3) }).closed).toBe(false); });
  it("does not trust an exact part with a face missing", () => { const p = fromOcct(occt, "STEP", bytes("public/examples/bearing-bracket.step")).parts[0]!, m = measure({ ...p, index: p.index.slice((p.faces![0]![1] + 1) * 3) }); expect([m.closed, m.loose]).toEqual([false, false]); });
  it("measures a cube in text form, a long way from zero, in inches", () => {
    const c = [0, 1].flatMap((x) => [0, 1].flatMap((y) => [0, 1].map((z) => [x + 1000, y, z]))), quads = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
    const text = `solid cube\n${quads.flatMap(([a, b, d, e]) => [[a, b, d], [a, d, e]]).map((t) => `facet normal 0 0 0\nouter loop\n${t.map((i) => `vertex ${c[i!]!.join(" ")}`).join("\n")}\nendloop\nendfacet`).join("\n")}\nendsolid`;
    const model = scaled({ kind: "3d", format: "STL", hasUnit: false, parts: [parseStl(new TextEncoder().encode(text).buffer as ArrayBuffer)] }, 25.4), m = measure(model.parts[0]!); near(m.volume, 25.4 ** 3, 1e-4); expect(m.closed).toBe(true); near(m.centre[0], 25.4 * 1000.5, 1e-6);
  });
  it("refuses damaged files and closed formats in plain words", () => {
    expect(() => parseStl(bytes("e2e/files/bracket.stl").slice(0, 5000))).toThrow(/cut short/); expect(() => parseObj("v 0 0 0\nf 1 2 3")).toThrow(/missing corner/);
    expect(() => fromOcct(occt, "STEP", new TextEncoder().encode("ISO-10303-21; nonsense").buffer as ArrayBuffer)).toThrow(/did not find/);
    expect(() => formatOf("house.dwg")).toThrow(/save it as DXF/); expect(() => formatOf("photo.png")).toThrow(/opens STEP/); expect(formatOf("A.STP")).toBe("STEP");
    expect(() => checked({ kind: "3d", format: "STL", hasUnit: false, parts: [{ name: "x", positions: Float32Array.of(NaN, 0, 0), index: Uint32Array.of(0, 0, 0) } as Part] })).toThrow(/not numbers/);
  });
});

describe("DXF drawings", () => {
  it("measures a gasket with its holes", () => {
    const d = drawing("public/examples/gasket.dxf"), all = shapes(d.lines); expect(d.unit).toBe("mm"); expect(d.layers).toEqual(["CUT", "NOTES"]); expect(d.labels[0]!.text).toBe("Gasket, 2 mm rubber");
    expect(all).toHaveLength(1); expect(all[0]!.holes).toHaveLength(5); near(all[0]!.area, facts.gasket.area, 0.0005); near(d.lines.reduce((n, l) => n + lengthOf(l), 0), facts.gasket.length, 0.0005); near(all[0]!.perimeter, facts.gasket.length, 0.0005);
  });
  it("draws every common kind of line where ezdxf does", () => {
    const d = drawing("e2e/files/mixed.dxf"), own = d.lines.filter((l) => !l.note), b = boxOf(own), want = facts.mixed;
    expect(d.unit).toBe("in"); near(own.reduce((n, l) => n + lengthOf(l), 0), want.length, 0.001); [b.x, b.y, b.x + b.w, b.y + b.h].forEach((v, i) => expect(Math.abs(v - want.box[i]!)).toBeLessThan(0.002));
    expect(d.skipped.hatch).toBe(1); expect(d.lines.some((l) => l.note)).toBe(true); expect(d.labels.map((l) => l.text)).toContain("Two lines bold"); expect(d.labels.length).toBeGreaterThan(1);
  });
  it("joins four loose lines into one outline", () => { expect(shapes(drawing("e2e/files/mixed.dxf").lines).some((s) => Math.abs(s.area - 12) < 1e-6)).toBe(true); });
  it("gives the section properties of an angle", () => {
    const [s] = shapes(drawing("e2e/files/angle.dxf").lines), A1 = 800, A2 = 900, y = (A1 * 5 + A2 * 55) / 1700, x = (A1 * 40 + A2 * 5) / 1700; near(s!.area, 1700, 1e-9); near(s!.centre[0], x, 1e-9); near(s!.centre[1], y, 1e-9);
    near(s!.ix, (80 * 10 ** 3) / 12 + A1 * (y - 5) ** 2 + (10 * 90 ** 3) / 12 + A2 * (55 - y) ** 2, 1e-9); near(s!.iy, (10 * 80 ** 3) / 12 + A1 * (40 - x) ** 2 + (90 * 10 ** 3) / 12 + A2 * (x - 5) ** 2, 1e-9);
  });
  it("refuses what is not a drawing", () => { expect(() => parseDxf("hello\nthere")).toThrow(/not a DXF/); expect(() => parseDxf("0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF")).toThrow(/nothing drawn/); });
  it("stops at blocks that contain each other", () => {
    const block = (a: string, b: string) => `0\nBLOCK\n2\n${a}\n10\n0\n20\n0\n0\nINSERT\n2\n${b}\n10\n0\n20\n0\n0\nENDBLK\n`; expect(() => parseDxf(`0\nSECTION\n2\nBLOCKS\n${block("A", "B")}${block("B", "A")}0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nINSERT\n2\nA\n10\n0\n20\n0\n0\nENDSEC\n0\nEOF`)).toThrow(/contain each other/);
  });
  it("saves an SVG in real millimetres", () => { const d = drawing("public/examples/gasket.dxf"); expect(toSvg(d, d.lines.filter((l) => l.layer === "CUT"), 1)).toMatch(/^<svg [^>]*width="166.4mm" height="106.4mm"/); });
});
