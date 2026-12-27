# The website on Vercel

The project `engimcp` serves https://www.engimcp.space from `apps/site`: a static Vite build with two

The address without `www` forwards to it, and https://engimcp.vercel.app keeps working. Give people the `www`
MCP address: some MCP clients do not follow a forward.
pages, `/` and `/hub/`. Settings are in `apps/site/vercel.json`. There are no environment variables.

The build also reads `packages/hub/src/engimcp_hub/servers` and `apps/studio/src/lib/hub.ts`, so files
outside the root folder must stay available to it, which is Vercel's default.

`/mcp` is forwarded to the second project, described in [backend](backend.md).

Before a deployment: `cd apps/site && npm ci && npm run build && npm run preview`. Deploy a preview
first, open `/` and `/hub/`, then deploy the same commit to production.

Studio is not on Vercel. It needs the engineering engine, your files and your approvals, so it runs on
your computer, from the desktop app or with `engimcp start`.
