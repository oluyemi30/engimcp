/** The drawing behind the floor plan. generate_floor_plan checks it again and makes the files. Sizes are in metres, with y going north. */
export interface Room { id: number; name: string; x: number; y: number; width: number; depth: number }
export type Side = "north" | "south" | "east" | "west";
export interface Opening { id: number; type: "door" | "window"; room: number; wall: Side; offset: number; width: number }
export interface Plan { rooms: Room[]; openings: Opening[]; height: number }

export const tidy = (v: number) => Number((Math.round(v * 20) / 20).toFixed(2));
export const overlaps = (a: Room, b: Room) => a.id !== b.id && Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1e-4 && Math.min(a.y + a.depth, b.y + b.depth) - Math.max(a.y, b.y) > 1e-4;
export const clashes = (plan: Plan) => new Set(plan.rooms.filter((r) => plan.rooms.some((o) => overlaps(r, o))).map((r) => r.id));

/** Pull a side onto the side of another room when it is close, so that two rooms share one wall. */
export function snap(value: number, lines: number[], reach = 0.25): number {
  const near = lines.reduce<number | null>((best, l) => (Math.abs(l - value) <= reach && (best === null || Math.abs(l - value) < Math.abs(best - value)) ? l : best), null);
  return near ?? tidy(value);
}
export const lines = (plan: Plan, not: number) => { const others = plan.rooms.filter((r) => r.id !== not); return { x: others.flatMap((r) => [r.x, r.x + r.width]), y: others.flatMap((r) => [r.y, r.y + r.depth]) }; };

/** Moves a room and keeps it on the site. The nearer of its two sides decides the snap. */
export function moveTo(plan: Plan, room: Room, x: number, y: number): Room {
  const near = lines(plan, room.id), pull = (v: number, size: number, at: number[]) => { const a = snap(v, at), b = snap(v + size, at) - size, hitA = at.includes(a), hitB = at.some((l) => Math.abs(l - b - size) < 1e-9); return Math.max(0, Number((hitB && (!hitA || Math.abs(b - v) < Math.abs(a - v)) ? b : a).toFixed(3))); };
  return { ...room, x: pull(x, room.width, near.x), y: pull(y, room.depth, near.y) };
}
export const longSide = (r: Room, wall: Side) => (wall === "north" || wall === "south" ? r.width : r.depth);
export const MARGIN = 0.15;
export const fit = (r: Room, wall: Side, offset: number, width: number) => tidy(Math.max(MARGIN, Math.min(longSide(r, wall) - width - MARGIN, offset)));
/** From and to, on the wall's own line. */
export function openingLine(r: Room, o: Opening): [number, number, number, number] {
  if (o.wall === "south" || o.wall === "north") { const y = o.wall === "south" ? r.y : r.y + r.depth; return [r.x + o.offset, y, r.x + o.offset + o.width, y]; }
  const x = o.wall === "west" ? r.x : r.x + r.width; return [x, r.y + o.offset, x, r.y + o.offset + o.width];
}
export const toArguments = (plan: Plan, name: string) => ({
  name: name.trim().replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "floor-plan", wall_height: plan.height,
  rooms: plan.rooms.map(({ name: n, x, y, width, depth }) => ({ name: n, x, y, width, depth })),
  openings: plan.openings.flatMap(({ type, room, wall, offset, width }) => { const r = plan.rooms.find((v) => v.id === room); return r ? [{ type, room: r.name, wall, offset, width }] : []; }),
});

const room = (id: number, name: string, x: number, y: number, width: number, depth: number): Room => ({ id, name, x, y, width, depth });
const hole = (id: number, type: "door" | "window", r: number, wall: Side, offset: number, width: number): Opening => ({ id, type, room: r, wall, offset, width });
export const PLANS: { name: string; plan: Plan }[] = [
  { name: "One-bedroom flat", plan: { height: 3, rooms: [room(1, "Living room", 0, 0, 5, 4), room(2, "Kitchen", 5, 0, 3, 4), room(3, "Bedroom", 0, 4, 4.5, 3.6), room(4, "Bathroom", 4.5, 4, 3.5, 3.6)],
    openings: [hole(1, "door", 1, "south", 0.6, 0.9), hole(2, "window", 1, "west", 1.2, 1.5), hole(3, "door", 1, "east", 1.5, 0.9), hole(4, "window", 2, "south", 0.9, 1.2), hole(5, "door", 3, "south", 3, 0.8), hole(6, "window", 3, "north", 1.4, 1.5), hole(7, "door", 4, "west", 0.4, 0.8), hole(8, "window", 4, "north", 1.4, 0.6)] } },
  { name: "Three-bedroom bungalow", plan: { height: 3, rooms: [room(1, "Living room", 0, 0, 5.4, 4.8), room(2, "Dining", 5.4, 0, 3.6, 4.8), room(3, "Kitchen", 9, 0, 3.6, 4.8), room(4, "Corridor", 0, 4.8, 12.6, 1.3), room(5, "Bedroom 1", 0, 6.1, 3.8, 4), room(6, "Bathroom", 3.8, 6.1, 1.9, 4), room(7, "Bedroom 2", 5.7, 6.1, 3.4, 4), room(8, "Bedroom 3", 9.1, 6.1, 3.5, 4)],
    openings: [hole(1, "door", 1, "south", 2.2, 1.2), hole(2, "window", 1, "west", 1.5, 1.8), hole(3, "door", 1, "east", 1.8, 1.2), hole(4, "window", 2, "south", 1, 1.5), hole(5, "door", 2, "east", 1.8, 0.9), hole(6, "window", 3, "east", 1.6, 1.2), hole(7, "door", 1, "north", 2.2, 0.9), hole(8, "door", 5, "south", 1.4, 0.9), hole(9, "window", 5, "north", 1.2, 1.5), hole(10, "door", 6, "south", 0.5, 0.8), hole(11, "window", 6, "north", 0.6, 0.6), hole(12, "door", 7, "south", 1.2, 0.9), hole(13, "window", 7, "north", 0.9, 1.5), hole(14, "door", 8, "south", 1.2, 0.9), hole(15, "window", 8, "north", 1, 1.5), hole(16, "door", 3, "south", 1.2, 0.9)] } },
  { name: "Two classrooms", plan: { height: 3.3, rooms: [room(1, "Classroom A", 0, 0, 9, 7), room(2, "Classroom B", 9, 0, 9, 7)],
    openings: [hole(1, "door", 1, "south", 0.6, 1.2), hole(2, "window", 1, "north", 1, 2), hole(3, "window", 1, "north", 5.5, 2), hole(4, "window", 1, "south", 4, 2), hole(5, "door", 2, "south", 0.6, 1.2), hole(6, "window", 2, "north", 1, 2), hole(7, "window", 2, "north", 5.5, 2), hole(8, "window", 2, "south", 4, 2)] } },
];
