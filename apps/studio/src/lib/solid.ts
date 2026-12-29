/** Materials, and sizes in words, for the CAD pages. */
export const MATERIALS: [string, number][] = [["Steel", 7850], ["Stainless steel", 8000], ["Aluminium", 2700], ["Brass", 8500], ["Copper", 8960], ["Titanium", 4430], ["PLA plastic", 1240], ["ABS plastic", 1040], ["Concrete", 2400], ["Hardwood", 700]];

export const num = (v: number) => (v === 0 ? "0" : Math.abs(v) >= 1e7 || Math.abs(v) < 1e-3 ? v.toExponential(3) : Number(v.toPrecision(6)).toLocaleString("en-GB", { maximumFractionDigits: 3 }));
export const area = (v: number) => (v >= 1e6 ? `${num(v / 1e6)} m²` : `${num(v)} mm²`), volume = (v: number) => (v >= 1e9 ? `${num(v / 1e9)} m³` : v >= 1e3 ? `${num(v / 1e3)} cm³` : `${num(v)} mm³`), mass = (kg: number) => (kg >= 1 ? `${num(kg)} kg` : `${num(kg * 1000)} g`);
export const save = (name: string, data: BlobPart, type: string) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000); };
export const stem = (name: string) => name.replace(/\.[^.]+$/, "");
