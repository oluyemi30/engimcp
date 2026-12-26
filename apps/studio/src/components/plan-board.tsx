"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { runTool } from "@/lib/actions";
import { ARROWS, spot } from "@/lib/board";
import { clashes, fit, lines, longSide, moveTo, type Opening, openingLine, type Plan, PLANS, type Room, type Side, snap, tidy, toArguments } from "@/lib/plan";
import { NumberField } from "./number-field";

const PX = 44; // one metre on the drawing
const SIDES: Record<Side, string> = { south: "South (bottom)", north: "North (top)", west: "West (left)", east: "East (right)" };
let kept: { plan: Plan; name: string } | null = null;
type Pick = { kind: "room" | "opening"; id: number } | null;

export function PlanBoard({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [plan, setPlan] = useState<Plan>(() => kept?.plan ?? PLANS[0]!.plan), [name, setName] = useState(kept?.name ?? "My house");
  const [pick, setPick] = useState<Pick>({ kind: "room", id: 1 }), [note, setNote] = useState(""), [bad, setBad] = useState(false), [busy, start] = useTransition();
  const svg = useRef<SVGSVGElement>(null), held = useRef<{ what: "move" | "size" | "slide"; id: number; dx: number; dy: number } | null>(null);
  useEffect(() => { kept = { plan, name }; }, [plan, name]);

  const [site, setSite] = useState({ w: 14, h: 11 }), reach = { w: Math.max(...plan.rooms.map((r) => r.x + r.width), 8), h: Math.max(...plan.rooms.map((r) => r.y + r.depth), 6) };
  // The paper grows when a room reaches its edge, but never while a room is being dragged.
  const settle = (p = plan) => setSite({ w: Math.max(10, Math.ceil(Math.max(...p.rooms.map((r) => r.x + r.width), 0)) + 2), h: Math.max(8, Math.ceil(Math.max(...p.rooms.map((r) => r.y + r.depth), 0)) + 2) });
  const W = site.w * PX, H = site.h * PX, sx = (m: number) => (m + 0.8) * PX, sy = (m: number) => H - (m + 0.8) * PX;
  const wrong = clashes(plan), room = pick?.kind === "room" ? plan.rooms.find((r) => r.id === pick.id) : undefined, opening = pick?.kind === "opening" ? plan.openings.find((o) => o.id === pick.id) : undefined;
  const parent = opening && plan.rooms.find((r) => r.id === opening.room);
  const say = (text: string, isBad = false) => { setNote(text); setBad(isBad); };

  /** Openings stay inside their wall when a room gets smaller. */
  const put = (next: Room) => setPlan((p) => ({ ...p, rooms: p.rooms.map((r) => (r.id === next.id ? next : r)), openings: p.openings.map((o) => (o.room === next.id ? { ...o, offset: fit(next, o.wall, o.offset, o.width) } : o)) }));
  const putOpening = (next: Opening) => setPlan((p) => { const r = p.rooms.find((v) => v.id === next.room)!, width = Math.min(next.width, longSide(r, next.wall) - 0.3); return { ...p, openings: p.openings.map((o) => (o.id === next.id ? { ...next, width, offset: fit(r, next.wall, next.offset, width) } : o)) }; });
  const metres = (e: React.PointerEvent): [number, number] => { const [x, y] = spot(svg.current!, e); return [x / PX - 0.8, (H - y) / PX - 0.8]; };
  function drag(e: React.PointerEvent) {
    const h = held.current; if (!h) return;
    const [x, y] = metres(e);
    if (h.what === "slide") { const o = plan.openings.find((v) => v.id === h.id), r = plan.rooms.find((v) => v.id === o?.room); if (o && r) putOpening({ ...o, offset: (o.wall === "north" || o.wall === "south" ? x - r.x : y - r.y) - h.dx }); return; }
    const r = plan.rooms.find((v) => v.id === h.id); if (!r) return;
    if (h.what === "move") return put(moveTo(plan, r, x - h.dx, y - h.dy));
    const near = lines(plan, r.id);
    put({ ...r, width: Math.max(1, Number((snap(x, near.x) - r.x).toFixed(3))), depth: Math.max(1, Number((snap(y, near.y) - r.y).toFixed(3))) });
  }
  const drop = () => { if (held.current) { held.current = null; settle(); } };
  function addRoom() {
    if (plan.rooms.length >= 40) return say("A plan can have 40 rooms here.", true);
    const id = Math.max(0, ...plan.rooms.map((r) => r.id)) + 1, next = { ...plan, rooms: [...plan.rooms, { id, name: `Room ${id}`, x: plan.rooms.length ? tidy(reach.w) : 0, y: 0, width: 3, depth: 3 }] };
    setPlan(next); settle(next); setPick({ kind: "room", id }); say("Drag the room into place, and its corner to change its size.");
  }
  function addOpening(type: "door" | "window") {
    const r = room ?? parent; if (!r) return say("Choose a room first.", true);
    const id = Math.max(0, ...plan.openings.map((o) => o.id)) + 1, width = type === "door" ? 0.9 : 1.2, busyAt = (wall: Side) => plan.openings.some((o) => o.room === r.id && o.wall === wall);
    const wall = (type === "door" ? (["south", "north", "west", "east"] as const) : (["north", "south", "east", "west"] as const)).find((s) => !busyAt(s)) ?? "south";
    setPlan({ ...plan, openings: [...plan.openings, { id, type, room: r.id, wall, offset: fit(r, wall, (longSide(r, wall) - width) / 2, width), width }] });
    setPick({ kind: "opening", id }); say(`Drag the ${type} along its wall, or choose another wall.`);
  }
  const remove = () => { if (!pick) return; setPlan({ ...plan, rooms: pick.kind === "room" ? plan.rooms.filter((r) => r.id !== pick.id) : plan.rooms, openings: plan.openings.filter((o) => (pick.kind === "room" ? o.room !== pick.id : o.id !== pick.id)) }); setPick(null); };
  const make = () => {
    if (!plan.rooms.length) return say("Add a room first.", true);
    if (wrong.size) return say("Some rooms overlap. Move the red ones apart.", true);
    start(async () => {
      const reply = await runTool("generate_floor_plan", toArguments(plan, name), projectId).catch(() => ({ ok: false as const, message: "Studio lost its connection. Try again." }));
      if (!reply.ok) return say(reply.message, true);
      if (reply.data.status === "error") return say([reply.data.error?.message, ...(reply.data.error?.details ?? []).map((d) => d.message)].filter(Boolean).join(". "), true);
      router.push(`/executions/${reply.data.execution_id}`);
    });
  };
  const area = plan.rooms.reduce((n, r) => n + r.width * r.depth, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Start from an example">{PLANS.map((p) => <button key={p.name} type="button" className="button" onClick={() => { setPlan(p.plan); settle(p.plan); setName(p.name); setPick(null); say(""); }}>{p.name}</button>)}<button type="button" className="button" onClick={() => { const empty = { rooms: [], openings: [], height: 3 }; setPlan(empty); settle(empty); setPick(null); say(""); }}>Empty site</button></div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Add to the plan"><button type="button" className="button" onClick={addRoom}>Add a room</button><button type="button" className="button" onClick={() => addOpening("door")}>Add a door</button><button type="button" className="button" onClick={() => addOpening("window")}>Add a window</button></div>
      <div className="overflow-x-auto rounded-panel border border-line">
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Floor plan" className="drawing-grid block max-h-[42rem] w-full min-w-[36rem] select-none" onPointerMove={drag} onPointerUp={drop} onPointerLeave={drop} onPointerDown={(e) => { if (e.target === svg.current) setPick(null); }}>
          {plan.rooms.map((r) => { const on = room?.id === r.id, clash = wrong.has(r.id), size = Math.min(17, (r.width * PX) / Math.max(5, r.name.length * 0.62)), upright = r.width * PX < 90 && r.depth > r.width; return (
            <g key={r.id} tabIndex={0} role="button" className="cursor-move touch-none" aria-label={`${r.name}, ${r.width} by ${r.depth} metres${clash ? ", overlaps another room" : ""}`} aria-pressed={on} onFocus={() => setPick({ kind: "room", id: r.id })}
              onPointerDown={(e) => { const [x, y] = metres(e); held.current = { what: "move", id: r.id, dx: x - r.x, dy: y - r.y }; setPick({ kind: "room", id: r.id }); }}
              onKeyDown={(e) => { const by = ARROWS[e.key]; if (by) { e.preventDefault(); put({ ...r, x: Math.max(0, tidy(r.x + by[0] * 0.1)), y: Math.max(0, tidy(r.y - by[1] * 0.1)) }); } else if (e.key === "Delete" || e.key === "Backspace") remove(); }}>
              <rect x={sx(r.x)} y={sy(r.y + r.depth)} width={r.width * PX} height={r.depth * PX} fill={clash ? "var(--color-red)" : "var(--color-paper)"} fillOpacity={clash ? 0.25 : 1} stroke={clash ? "var(--color-red)" : "var(--color-ink)"} strokeWidth={8} />
              {on && <rect x={sx(r.x) + 8} y={sy(r.y + r.depth) + 8} width={r.width * PX - 16} height={r.depth * PX - 16} fill="none" stroke="var(--color-blue)" strokeWidth={2} strokeDasharray="6 4" />}
              <g transform={`translate(${sx(r.x + r.width / 2)} ${sy(r.y + r.depth / 2)})${upright ? " rotate(-90)" : ""}`} textAnchor="middle" fill="var(--color-ink)"><text y={-2} fontWeight={600} fontSize={upright ? 15 : size}>{r.name}</text>{r.depth * PX > 60 && <text y={17} fontSize={13} fill="var(--color-soft)">{r.width} × {r.depth} m</text>}</g>
            </g>); })}
          {plan.openings.map((o) => { const r = plan.rooms.find((v) => v.id === o.room); if (!r) return null; const [x0, y0, x1, y1] = openingLine(r, o), on = opening?.id === o.id, flat = y0 === y1, inward = o.wall === "south" || o.wall === "west" ? 1 : -1, len = o.width * PX; return (
            <g key={o.id} tabIndex={0} role="button" className="cursor-pointer touch-none" aria-label={`${o.type === "door" ? "Door" : "Window"} in ${r.name}, ${o.wall} wall`} aria-pressed={on} onFocus={() => setPick({ kind: "opening", id: o.id })}
              onPointerDown={(e) => { e.stopPropagation(); const [x, y] = metres(e); held.current = { what: "slide", id: o.id, dx: (flat ? x - r.x : y - r.y) - o.offset, dy: 0 }; setPick({ kind: "opening", id: o.id }); }}
              onKeyDown={(e) => { const by = ARROWS[e.key]; if (by) { e.preventDefault(); putOpening({ ...o, offset: o.offset + (flat ? by[0] : -by[1]) * 0.1 }); } else if (e.key === "Delete" || e.key === "Backspace") remove(); }}>
              <line x1={sx(x0)} y1={sy(y0)} x2={sx(x1)} y2={sy(y1)} stroke="transparent" strokeWidth={24} />
              <line x1={sx(x0)} y1={sy(y0)} x2={sx(x1)} y2={sy(y1)} stroke="var(--color-paper)" strokeWidth={9} />
              {o.type === "window" ? <g stroke={on ? "var(--color-orange)" : "var(--color-blue)"} strokeWidth={2}>{[-3.5, 3.5].map((d) => <line key={d} x1={sx(x0) + (flat ? 0 : d)} y1={sy(y0) + (flat ? d : 0)} x2={sx(x1) + (flat ? 0 : d)} y2={sy(y1) + (flat ? d : 0)} />)}</g>
                : <path fill="none" stroke={on ? "var(--color-orange)" : "var(--color-civil)"} strokeWidth={2} d={flat ? `M${sx(x0)} ${sy(y0)}V${sy(y0) - inward * len}A${len} ${len} 0 0 ${inward > 0 ? 1 : 0} ${sx(x1)} ${sy(y1)}` : `M${sx(x0)} ${sy(y0)}H${sx(x0) + inward * len}A${len} ${len} 0 0 ${inward > 0 ? 0 : 1} ${sx(x1)} ${sy(y1)}`} />}
            </g>); })}
          {room && <rect x={sx(room.x + room.width) - 8} y={sy(room.y + room.depth) - 8} width={16} height={16} rx={3} fill="var(--color-orange)" stroke="var(--color-ink)" strokeWidth={2} className="cursor-nesw-resize touch-none" aria-hidden="true" onPointerDown={(e) => { e.stopPropagation(); held.current = { what: "size", id: room.id, dx: 0, dy: 0 }; }} />}
          <g transform={`translate(${W - 26} 34)`} aria-hidden="true"><path d="M0-20l8 18-8-4-8 4z" fill="var(--color-ink)" /><text y={16} textAnchor="middle" fontSize={14} fontWeight={600} fill="var(--color-ink)">N</text></g>
          <g aria-hidden="true" stroke="var(--color-soft)" fill="var(--color-soft)"><path d={`M${PX * 0.5} ${H - 12}h${PX * 2}m0-4v8m${-PX * 2}-8v8`} fill="none" strokeWidth={1.5} /><text x={PX * 2.7} y={H - 8} fontSize={12} stroke="none">2 m</text></g>
        </svg>
      </div>
      <p role="status" className={`min-h-6 max-w-prose ${bad ? "text-red" : ""}`}>{note || (wrong.size ? "The red rooms overlap." : "Drag rooms, doors and windows. Rooms that meet share one wall.")}</p>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="panel space-y-4">
          <h2>{room ? "Room" : opening ? (opening.type === "door" ? "Door" : "Window") : "Choose a room, door or window"}</h2>
          {room && <div key={room.id} className="flex flex-wrap items-end gap-3">
            <label className="w-52">Name<input className="field mt-1" value={room.name} maxLength={40} onChange={(e) => put({ ...room, name: e.target.value })} /></label>
            <NumberField label="Width in metres" value={room.width} set={(v) => { if (v >= 0.6 && v <= 50) put({ ...room, width: v }); }} /><NumberField label="Depth in metres" value={room.depth} set={(v) => { if (v >= 0.6 && v <= 50) put({ ...room, depth: v }); }} />
            <button type="button" className="button" onClick={remove}>Remove the room</button></div>}
          {opening && parent && <div key={opening.id} className="flex flex-wrap items-end gap-3">
            <label className="w-48">Wall of {parent.name}<select className="field mt-1" value={opening.wall} onChange={(e) => putOpening({ ...opening, wall: e.target.value as Side })}>{(Object.keys(SIDES) as Side[]).map((k) => <option key={k} value={k}>{SIDES[k]}</option>)}</select></label>
            <NumberField label="Width in metres" value={opening.width} set={(v) => { if (v >= 0.3 && v <= 10) putOpening({ ...opening, width: v }); }} />
            <button type="button" className="button" onClick={remove}>Remove the {opening.type}</button></div>}
          {!pick && <p className="text-soft">Press one in the drawing to change it.</p>}
        </section>
        <section className="panel space-y-4">
          <h2>Drawing and 3D model</h2>
          <div className="flex flex-wrap items-end gap-3"><label className="w-60">Name<input className="field mt-1" value={name} maxLength={50} onChange={(e) => setName(e.target.value)} /></label><NumberField label="Wall height in metres" value={plan.height} set={(v) => { if (v >= 1.8 && v <= 10) setPlan({ ...plan, height: v }); }} /></div>
          <p>{plan.rooms.length} {plan.rooms.length === 1 ? "room" : "rooms"}, about <span className="number">{Math.round(area * 10) / 10} m²</span> between the middles of the walls.</p>
          <button type="button" className="button button-primary" disabled={busy} onClick={make}>{busy ? "Checking" : "Make the drawing and 3D model"}</button>
          <p className="text-soft">You approve it on the next page. You get a DXF file with the plan and four elevations, a 3D model, and the area of each room and wall. It is a concept, not a construction drawing.</p>
        </section>
      </div>
    </div>
  );
}
