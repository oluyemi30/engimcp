import type { PointerEvent, KeyboardEvent } from "react";

/** Where the pointer is, in the units of the drawing. */
export function spot(svg: SVGSVGElement, e: PointerEvent): [number, number] {
  const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
  return [at.x, at.y];
}
export const press = (act: () => void) => (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); act(); } };
export const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
