// Materials and building blocks. Everything can be shown two ways: as a white drawing, or as the built thing.
// One moving line across the board decides which. There are no model files; the surface textures are calculated.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const TAU = Math.PI * 2, V = (x, y, z) => new THREE.Vector3(x, y, z);
export const shared = { cut: { value: 40 }, grow: { value: 1 } };
const ACROSS = "vec2(0.94, -0.34)"; // which way the change travels over the board

const HEAD = `uniform float cut; varying vec3 vWorldAt; varying vec3 vLocalAt;
float hash3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float grain(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;
// Surface textures: worn paint, brushed metal, cast metal, metal turned on a lathe, and moulded plastic.
const SURFACE = {
  paint: "float a = grain(vLocalAt * 3.0), b = grain(vLocalAt * 19.0); diffuseColor.rgb *= 0.86 + 0.16 * a + 0.08 * b; roughnessFactor = clamp(roughnessFactor + (b - 0.5) * 0.22 + (a - 0.5) * 0.2, 0.08, 1.0);",
  brushed: "float a = grain(vec3(vLocalAt.x * 2.0, vLocalAt.yz * 46.0)), b = grain(vLocalAt * 4.0); diffuseColor.rgb *= 0.8 + 0.28 * a; roughnessFactor = clamp(roughnessFactor + (a - 0.5) * 0.3 + (b - 0.5) * 0.16, 0.08, 1.0);",
  cast: "float a = grain(vLocalAt * 44.0), b = grain(vLocalAt * 5.0); diffuseColor.rgb *= 0.86 + 0.16 * a + 0.1 * b; roughnessFactor = clamp(roughnessFactor + (a - 0.5) * 0.24, 0.2, 1.0);",
  turned: "float r = length(vLocalAt.xy), a = grain(vec3(r * 30.0, 1.7, vLocalAt.z * 9.0)), b = grain(vec3(vLocalAt.xy * 3.0, 4.0)); diffuseColor.rgb *= 0.86 + 0.2 * a + 0.08 * b; roughnessFactor = clamp(roughnessFactor + (a - 0.5) * 0.26, 0.1, 1.0);",
  plastic: "float a = grain(vLocalAt * 42.0); diffuseColor.rgb *= 0.9 + 0.2 * a; roughnessFactor = clamp(roughnessFactor + (a - 0.5) * 0.16, 0.1, 1.0);",
};

/** Teaches a material to be a white drawing on one side of the line. `art` is for the board, whose drawing is in a picture. */
export function drafted(material, surface = "", art = false) {
  material.onBeforeCompile = (s) => {
    s.uniforms.cut = shared.cut;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWorldAt; varying vec3 vLocalAt;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvec4 placed = vec4(transformed, 1.0); vLocalAt = transformed;\n#ifdef USE_INSTANCING\nplaced = instanceMatrix * placed;\n#endif\nvWorldAt = (modelMatrix * placed).xyz;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\n${HEAD}`)
      .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
  float beyond = cut - dot(vWorldAt.xz, ${ACROSS});
  if (beyond > 0.0) {
    vec3 up = inverseTransformDirection(normalize(vNormal), viewMatrix);
    vec3 sheet = vec3(0.985, 0.99, 0.995) * (0.86 + 0.14 * clamp(up.y * 0.75 + up.x * -0.2 + 0.35, 0.0, 1.0));
    float rim = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))); sheet = mix(sheet, vec3(0.18, 0.31, 0.62), smoothstep(0.8, 0.93, rim) * 0.75);
    ${art ? "sheet = mix(sheet, vec3(0.13, 0.25, 0.56), texture2D(roughnessMap, vRoughnessMapUv).r * 0.8);" : ""}
    gl_FragColor = vec4(sheet, 1.0); return;
  }`)
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>\n{ ${SURFACE[surface] ?? ""} }`)
      .replace("#include <dithering_fragment>", "#include <dithering_fragment>\n  gl_FragColor.rgb = mix(vec3(0.11, 0.31, 0.85), gl_FragColor.rgb, smoothstep(0.0, 0.16, -beyond));");
  };
  material.customProgramCacheKey = () => `drafted-${surface}-${art}`;
  return material;
}

/** Lines of the drawing. They stop where the built thing starts. */
export const lineMaterial = new THREE.LineBasicMaterial({ color: "#23418f", transparent: true, opacity: 0.86, toneMapped: false });
lineMaterial.onBeforeCompile = (s) => {
  s.uniforms.cut = shared.cut;
  s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWorldAt;").replace("#include <project_vertex>", "#include <project_vertex>\nvWorldAt = (modelMatrix * vec4(transformed, 1.0)).xyz; gl_Position.z -= 0.0006 * gl_Position.w;");
  s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float cut; varying vec3 vWorldAt;").replace("#include <clipping_planes_fragment>", `if (cut - dot(vWorldAt.xz, ${ACROSS}) < 0.0) discard;`);
};

const make = (surface, color, roughness, metalness = 0, extra = {}) => drafted(new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra }), surface);
export const m = {
  white: make("paint", "#eceeed", 0.36), orange: make("paint", "#e2551f", 0.38), yellow: make("paint", "#eeb013", 0.4), oxide: make("paint", "#b8432a", 0.5), blue: make("paint", "#2c5c94", 0.38),
  steel: make("brushed", "#c9ced2", 0.3, 1), turned: make("turned", "#c4c9cd", 0.3, 1), dark: make("cast", "#2b3036", 0.55, 0.35), iron: make("cast", "#50575e", 0.52, 0.7), rubber: make("cast", "#17191b", 0.88),
  gold: make("brushed", "#e9b85e", 0.26, 1), copper: make("brushed", "#d07a42", 0.26, 1), resin: make("plastic", "#17191b", 0.52), glass: make("", "#10171d", 0.06, 0.35), sand: make("cast", "#b0956a", 0.95), concrete: make("cast", "#b9bcbb", 0.9),
  ceramic: make("plastic", "#c2a884", 0.55), lamp: make("", "#fff6e2", 0.3, 0, { emissive: "#ffe9bd", emissiveIntensity: 0.9 }), tail: make("", "#a31a10", 0.35, 0, { emissive: "#c81e10", emissiveIntensity: 0.4 }),
  green: make("plastic", "#2f7d4c", 0.5),
};

const plain = (g) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!["position", "normal", "uv"].includes(k)) n.deleteAttribute(k); n.morphAttributes = {}; return n; };
const holder = new THREE.Object3D();
/** Collects shapes, then turns them into one mesh for each material and one set of lines. That keeps drawing cheap. */
export class Part {
  constructor(parent, x = 0, y = 0, z = 0) { this.group = new THREE.Group(); this.group.position.set(x, y, z); parent?.add(this.group); this.solids = new Map(); this.edges = []; }
  add(geometry, material, at = [0, 0, 0], turn = [0, 0, 0], { sharp = 28, size = 1, lines = true, matrix } = {}) {
    if (!matrix) { if (!turn) turn = [0, 0, 0]; if (!at) at = [0, 0, 0]; holder.position.set(...at); holder.rotation.set(...turn); holder.scale.setScalar(size); holder.updateMatrix(); matrix = holder.matrix; }
    if (lines) this.edges.push(new THREE.EdgesGeometry(geometry, sharp).applyMatrix4(matrix));
    const g = plain(geometry.clone()).applyMatrix4(matrix);
    if (!this.solids.has(material)) this.solids.set(material, []);
    this.solids.get(material).push(g); return this;
  }
  box(w, h, d, material, at, turn, r = 0) { return this.add(r ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d), material, at, turn, r ? { sharp: 24 } : {}); }
  rod(r, h, material, at, turn, r2 = r, n = 32) { return this.add(new THREE.CylinderGeometry(r2, r, h, n), material, at, turn); }
  lathe(points, material, at, turn, n = 40) { return this.add(new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), n), material, at, turn); }
  /** A side view, given thickness and softened edges. */
  slab(points, depth, material, at = [0, 0, 0], turn, bevel = 0.05) {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    return this.add(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2 }).translate(0, 0, -depth / 2), material, at, turn);
  }
  bar(a, b, w, h, material) {
    holder.position.addVectors(a, b).multiplyScalar(0.5); holder.scale.setScalar(1); holder.up.set(0, 1, 0); if (Math.abs(b.y - a.y) > 0.999 * a.distanceTo(b)) holder.up.set(1, 0, 0);
    holder.lookAt(b); holder.updateMatrix(); return this.add(new THREE.BoxGeometry(w, h, a.distanceTo(b)), material, 0, 0, { matrix: holder.matrix.clone() });
  }
  done({ cast = true } = {}) {
    for (const [material, list] of this.solids) { const mesh = new THREE.Mesh(mergeGeometries(list), material); mesh.castShadow = cast; mesh.receiveShadow = true; this.group.add(mesh); }
    if (this.edges.length) { this.lines = new THREE.LineSegments(mergeGeometries(this.edges.map((g) => { for (const k of Object.keys(g.attributes)) if (k !== "position") g.deleteAttribute(k); return g; })), lineMaterial); this.group.add(this.lines); }
    return this.group;
  }
}
