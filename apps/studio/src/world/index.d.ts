export type View = "all" | "plan" | "beam" | "gears" | "chip" | "robot" | "pipes";
export interface World {
  resize(width: number, height: number): void;
  lighter(): boolean;
  visit(view: View): void;
  pointer(x: number, y: number): void;
  render(time: number, delta: number): void;
}
export function createWorld(canvas: HTMLCanvasElement, options: { small: boolean; still: boolean }): Promise<World>;
