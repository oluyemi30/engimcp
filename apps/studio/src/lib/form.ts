import { words } from "./format";
import type { Schema } from "./types";

export type FieldKind = "quantity" | "number" | "integer" | "text" | "choice" | "boolean" | "numbers" | "json";

export interface Field {
  name: string;
  label: string;
  kind: FieldKind;
  required: boolean;
  help: string;
  unit?: string;
  choices?: string[];
  /** The choices are numbers, so the argument has to be one too. */
  numeric?: boolean;
  placeholder: string;
  initial: string;
}

function kindOf(schema: Schema): FieldKind {
  if (schema["x-unit"]) return "quantity";
  if (schema.enum) return "choice";
  if (schema.type === "array" && schema.items?.type === "number") return "numbers";
  switch (schema.type) {
    case "number": return "number";
    case "integer": return "integer";
    case "boolean": return "boolean";
    case "string": return "text";
    default: return "json";
  }
}

export function fieldsOf(schema: Schema): Field[] {
  return Object.entries(schema.properties ?? {}).map(([name, outer]) => {
    // Optional fields arrive as anyOf [something, null]. Quantities are an anyOf of their own.
    const inner = outer["x-unit"] ? outer : (outer.anyOf?.find((s) => s.type !== "null") ?? outer);
    const target = inner.$ref ? (schema.$defs?.[inner.$ref.split("/").pop() ?? ""] ?? inner) : inner;
    const kind = kindOf(target);
    const example = outer.examples?.[0] ?? target.examples?.[0];
    const quoted = kind === "quantity" ? target.description?.match(/such as "(.+)"/)?.[1] : undefined;
    const fallback = outer.default ?? null;
    return {
      name,
      label: words(name),
      kind,
      required: schema.required?.includes(name) ?? false,
      help: outer.description && !outer.description.startsWith("Number in ") ? outer.description : "",
      unit: target["x-unit"],
      choices: target.enum?.map(String),
      numeric: target.enum?.some((c) => typeof c === "number"),
      placeholder: quoted ?? (example === undefined ? "" : String(example)),
      initial: fallback === null ? "" : typeof fallback === "object" ? JSON.stringify(fallback, null, 2) : String(fallback),
    };
  });
}

/** Turn what was typed into tool arguments. The server still validates everything. */
export function toArguments(fields: Field[], values: Record<string, string>):
  { arguments: Record<string, unknown> } | { errors: Record<string, string> } {
  const out: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  for (const field of fields) {
    const raw = (values[field.name] ?? "").trim();
    if (!raw) {
      if (field.required) errors[field.name] = `${field.label} is needed`;
      continue;
    }
    if (field.kind === "numbers") { // a column pasted from a spreadsheet works as well as a list
      const parts = raw.replace(/^\[|\]$/g, "").split(/[\s,;]+/).filter(Boolean), list = parts.map(Number);
      if (list.every(Number.isFinite)) out[field.name] = list;
      else errors[field.name] = `"${parts[list.findIndex((v) => !Number.isFinite(v))]?.slice(0, 20)}" is not a number`;
    } else if (field.kind === "json") {
      try {
        out[field.name] = JSON.parse(raw);
      } catch {
        errors[field.name] = "This is not valid JSON";
      }
    } else if (field.kind === "number" || field.kind === "integer") {
      const value = Number(raw);
      if (!Number.isFinite(value) || (field.kind === "integer" && !Number.isInteger(value))) {
        errors[field.name] = field.kind === "integer" ? "Enter a whole number" : "Enter a number";
      } else out[field.name] = value;
    } else if (field.kind === "boolean") out[field.name] = raw === "true";
    else if (field.numeric) out[field.name] = Number(raw);
    else out[field.name] = raw;
  }
  return Object.keys(errors).length ? { errors } : { arguments: out };
}
