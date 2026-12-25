import { type NextRequest, NextResponse } from "next/server";

const allowed = new Set(["localhost", "127.0.0.1", "[::1]", ...(process.env.STUDIO_ALLOWED_HOSTS ?? "").split(",").filter(Boolean)]);

/** Studio acts with the API token, so a page that rebinds its DNS name to this computer must get nothing. */
export function proxy(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").toLowerCase().replace(/:\d+$/, "");
  return allowed.has(host) ? NextResponse.next() : new NextResponse("This host name is not allowed", { status: 421 });
}
