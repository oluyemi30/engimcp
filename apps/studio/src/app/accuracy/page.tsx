import type { Metadata } from "next";
import Link from "next/link";
import cases from "@/lib/accuracy.json";
import { quantity } from "@/lib/format";

export const metadata: Metadata = { title: "Accuracy" };

/** Only what the code of each tool really does. */
const CODES: [string, string, string, string][] = [
  ["calculate_concrete_beam", "Concrete beam in bending", "ACI 318-19", "Shear, deflection, cracks, bar spacing and anchorage"],
  ["calculate_column_buckling", "Steel column", "AISC 360, equations E3-2 to E3-4, without the resistance factor", "Local and torsional buckling, and load off the centre"],
  ["calculate_bolt", "Bolt torque and preload", "Proof strengths and stress areas from ISO 898-1", "Shear, fatigue and the stiffness of the joint"],
  ["calculate_cable", "Cable size", "Resistivity from IEC 60028 for copper and IEC 60889 for aluminium. Not a wiring code", "Current rating, short circuits and protection"],
  ["calculate_bearing_capacity", "Footing", "General equation with Vesić factors, not a design code", "Settlement, groundwater and sloping loads"],
  ["calculate_gear_pair", "Spur gears", "Standard gear geometry, not AGMA 2001 or ISO 6336", "Bending and surface strength of the teeth"],
  ["calculate_pressure_vessel", "Pressure vessel", "Lamé equations, not ASME VIII or EN 13445", "Ends, nozzles, welds and corrosion"],
  ["calculate_shaft", "Shaft", "Von Mises criterion, not a design code", "Fatigue, keyways and critical speed"],
  ["analyze_beam", "Beam", "Elastic beam theory, not a design code", "Strength, buckling sideways and self-weight"],
];

export default function Accuracy() {
  const fields = [...new Set(cases.map((c) => c.field))], right = cases.filter((c) => c.agrees).length;
  return (
    <div className="space-y-10">
      <div className="max-w-prose space-y-2">
        <h1>Accuracy</h1>
        <p>{right} of {cases.length} comparisons with published answers agree. The same comparisons are part of our tests, so they run each time the code changes.</p>
        <p>This checks the arithmetic. It does not check that a tool suits your job: the assumptions and warnings on each result are for that.</p>
      </div>
      <section className="space-y-3">
        <h2>Against published answers</h2>
        <div tabIndex={0} role="region" aria-label="Comparisons" className="panel relative overflow-x-auto">
          <table className="w-full">
            <thead className="text-soft"><tr>{["Problem", "Published", "EngiMCP", ""].map((h, i) => <th key={i} scope="col" className="py-2 pr-5 font-normal">{h || <span className="sr-only">Agrees</span>}</th>)}</tr></thead>
            {fields.map((f) => (
              <tbody key={f}><tr><th colSpan={4} scope="rowgroup" className="border-t border-edge pt-4 pb-1 font-semibold">{f}</th></tr>
                {cases.filter((c) => c.field === f).map((c) => (
                  <tr key={c.title} className="border-t border-line">
                    <td className="py-2 pr-5"><Link href={`/tools/${c.tool}`}>{c.title}</Link><span className="block text-soft">{c.source}</span></td>
                    <td className="number py-2 pr-5 whitespace-nowrap">{quantity(c.published, c.unit)}</td><td className="number py-2 pr-5 whitespace-nowrap">{quantity(c.engimcp, c.unit)}</td>
                    <td className={`py-2 ${c.agrees ? "text-green" : "font-semibold text-red"}`}>{c.agrees ? "Agrees" : "Differs"}</td>
                  </tr>))}</tbody>))}
          </table>
        </div>
      </section>
      <section className="space-y-3">
        <h2>Which code each tool follows</h2>
        <p className="max-w-prose">Most tools use general theory. Check your local design code before you build anything.</p>
        <div tabIndex={0} role="region" aria-label="Design codes" className="panel relative overflow-x-auto">
          <table className="w-full">
            <thead className="text-soft"><tr>{["Tool", "Follows", "Does not check"].map((h) => <th key={h} scope="col" className="py-2 pr-5 font-normal">{h}</th>)}</tr></thead>
            <tbody>{CODES.map(([tool, name, code, not]) => <tr key={tool} className="border-t border-line"><td className="py-2 pr-5"><Link href={`/tools/${tool}`}>{name}</Link></td><td className="py-2 pr-5">{code}</td><td className="py-2">{not}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
