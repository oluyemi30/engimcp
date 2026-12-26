import type { Listing } from "./hub";

export type Origin = "calculated" | "generated" | "simulated" | "measured" | "inspected";

/** One line of working. Results from before 0.4 have none. */
export interface Step { title: string; formula: string; numbers: string; value: number | null; unit: string; meaning: string }

export interface ToolResult {
  status: "success" | "error" | "approval_required";
  tool: string;
  execution_id: string;
  result: Record<string, unknown> | null;
  units: Record<string, string>;
  method: string;
  assumptions: string[];
  warnings: string[];
  working?: Step[];
  validation: { checks: { name: string; passed: boolean; detail: string }[]; physically_verified: false };
  provenance: { origin: Origin; engine: string; version: string } | null;
  error: { code: string; message: string; details: { field: string; message: string }[] } | null;
}

export interface Schema {
  type?: string;
  items?: Schema;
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

/** What GET /api/firmware/{name} returns. A result is null when its tool could not run. */
export interface Firmware {
  name: string;
  folder: string;
  project: ToolResult;
  check: ToolResult;
  builds: (Execution & { environment: string; succeeded: boolean | null })[];
}
export interface FirmwareProject {
  description: string | null;
  includes: string[];
  source_files: { file: string; lines: number; bytes: number }[];
  environments: {
    name: string; is_default: boolean; platform: string | null; board_id: string | null; frameworks: string[];
    board: { name: string; mcu: string | null; clock_hz: number | null; ram_bytes: number | null; flash_bytes: number | null } | null;
    dependencies: { name: string; version: string | null; pinned: boolean }[];
    build_flags: string[]; monitor_speed: number | null; runs_project_code: string[];
  }[];
}
export interface FirmwareCheck {
  ready_to_build: boolean;
  findings: { severity: "error" | "warning" | "info"; environment: string | null; message: string }[];
}

export interface CheckResult { reachable: boolean; message: string; seconds: number; server_name: string; server_version: string; tools: string[] }
export interface Connection {
  id: string; name: string; listing: Listing; way: number; inputs: Record<string, string>; enabled: boolean;
  command: string | null; check: CheckResult | null; checked_at: string | null; created_at: string;
}

export interface WorkflowInfo {
  id: string; name: string; discipline: string; description: string; basis: string[]; limits: string[];
  steps: { id: string; title: string; tool: string; optional: boolean }[]; example: Record<string, unknown>; input_schema: Schema;
}
export interface WorkflowRun {
  id: string; project_id: string; workflow_id: string; status: "running" | "waiting" | "success" | "error"; inputs: Record<string, unknown>;
  steps: { id: string; title: string; tool: string; status: string; execution_id: string | null; note: string; unit?: string }[];
  conclusions: { text: string; detail: string; passed: boolean | null }[];
  created_at: string; finished_at: string | null; results?: Record<string, ToolResult | null>;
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
