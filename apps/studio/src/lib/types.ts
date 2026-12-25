export type Origin = "calculated" | "generated" | "simulated" | "measured" | "inspected";

export interface ToolResult {
  status: "success" | "error" | "approval_required";
  tool: string;
  execution_id: string;
  result: Record<string, unknown> | null;
  units: Record<string, string>;
  method: string;
  assumptions: string[];
  warnings: string[];
  validation: { checks: { name: string; passed: boolean; detail: string }[]; physically_verified: false };
  provenance: { origin: Origin; engine: string; version: string } | null;
  error: { code: string; message: string; details: { field: string; message: string }[] } | null;
}

export interface Schema {
  type?: string;
  title?: string;
  description?: string;
  default?: unknown;
  examples?: unknown[];
  enum?: (string | number)[];
  const?: string;
  anyOf?: Schema[];
  $ref?: string;
  $defs?: Record<string, Schema>;
  properties?: Record<string, Schema>;
  required?: string[];
  "x-unit"?: string;
}

export interface Tool {
  name: string;
  title: string;
  description: string;
  module_id: string;
  permissions: string[];
  timeout_seconds: number;
  read_only: boolean;
  limitations: string[];
  input_schema: Schema;
}

export interface Requirement { name: string; available: boolean; detail: string }

export interface Module {
  id: string;
  distribution: string;
  status: "ready" | "disabled" | "untrusted" | "failed";
  reason: string;
  manifest: {
    name: string;
    description: string;
    version: string;
    discipline: string;
    requires_engimcp: string;
    dependencies: string[];
    permissions: string[];
    validation: string;
    limitations: string[];
    requirements: { name: string; purpose: string; optional: boolean; install_url: string }[];
  } | null;
  tools: Omit<Tool, "input_schema">[];
  requirements: Requirement[];
}

export interface Execution {
  id: string;
  project_id: string;
  module_id: string;
  module_version: string;
  tool: string;
  source: string;
  status: string;
  duration_ms: number | null;
  created_at: string;
  arguments?: Record<string, unknown>;
  result?: ToolResult | null;
}

export interface Project { id: string; name: string; description: string; created_at: string; executions?: number }
export interface Artifact { id: string; filename: string; size: number; sha256: string; execution_id: string; created_at: string }

export interface PlatformStatus {
  version: string;
  modules: Record<string, Module["status"]>;
  engines: Requirement[];
  permissions: Record<string, "allow" | "ask" | "deny">;
  awaiting_approval: number;
}
