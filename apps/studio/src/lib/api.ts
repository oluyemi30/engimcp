import "server-only";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const BASE = process.env.ENGIMCP_API_URL ?? "http://127.0.0.1:8765";

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** The token stays on the server. The browser never receives it. */
async function token(): Promise<string> {
  if (process.env.ENGIMCP_API_TOKEN) return process.env.ENGIMCP_API_TOKEN;
  const home = process.env.ENGIMCP_HOME || join(homedir(), ".engimcp");
  try {
    return (await readFile(join(home, "api_token"), "utf8")).trim();
  } catch {
    throw new ApiError("EngiMCP has no API token yet. Run: engimcp init", 0);
  }
}

export async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" };
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, { ...init, headers, cache: "no-store" });
  } catch {
    throw new ApiError("The EngiMCP server is not running. Start it with: engimcp start", 0);
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { detail?: unknown };
    const detail = typeof body.detail === "string" ? body.detail : `the request failed (${response.status})`;
    throw new ApiError(detail, response.status);
  }
  return response;
}

export async function get<T>(path: string): Promise<T> {
  return (await request(path)).json() as Promise<T>;
}

export async function post<T>(path: string, body?: unknown): Promise<T> {
  const response = await request(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
  return response.json() as Promise<T>;
}

export const remove = (path: string) => request(path, { method: "DELETE" });
