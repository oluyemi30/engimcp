# 0005: A hosted server without accounts

Accepted, December 2026.

Most people want to add EngiMCP to an assistant by pasting an address, without installing anything.
`engimcp_api.public` is a separate, smaller server for that. It runs from `Dockerfile.vercel` on
Vercel, with ngspice in the image, and the website forwards `/mcp` to it.

It has no sign-in, so it exposes only calculation tools without side effects, from every discipline
that has them. It refuses to start if any other kind of tool is present. It writes no inputs or results to a database
or a log. The hosting provider still sees requests, as with any website.

One instance runs at most 24 requests at once and 600 a minute, then answers 429. The limit is not
per user, because AI clients call from shared addresses.

OpenBench, KiCad export, 3D parts, firmware, projects and history stay in the local version, because they need files,
approval or an owner.
