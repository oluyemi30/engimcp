# The MCP Hub

| Part | Where |
| --- | --- |
| Listing format, search, registry search, connection test | `packages/hub` |
| The listings | `packages/hub/src/engimcp_hub/servers/*.json` |
| Kept connections | `core/src/engimcp_core/connections.py`, table `mcp_connections` |
| HTTP API | `services/api/src/engimcp_api/hub.py`, under `/api/hub` |
| Settings for each AI client | `apps/studio/src/lib/hub.ts`, shared with the website |
| Pages | `apps/studio/src/app/hub`, and `apps/site/hub` |
| Command line | `engimcp hub search`, `show` and `validate` |

The website and Studio read the same files. The website shows the list and the settings. Studio can
also search the public registry, keep connections and test them.

## The listing format

Version 1 is defined by `Listing` in `packages/hub/src/engimcp_hub/listing.py`. A new version of the
format gets a new `schema_version`. To see an example: `engimcp hub show filesystem`.

- `connect` has one to three ways: `stdio` (a package and an exact version), `http` (a Streamable HTTP
  address) or `manual` (steps for a person).
- `tools_from` says where the tool list comes from: `tested` (read from the running server),
  `publisher` (their documentation) or `unknown`.
- `access` says what the server can reach. A maintainer decides this, not the publisher.
- `status` is `active`, `unmaintained` or `suspended`. EngiMCP refuses to add or test a suspended
  server, also one that a person added earlier or found through the registry.

## The public MCP Registry

Search goes to `https://registry.modelcontextprotocol.io/v0.1/servers`, only when a person asks. The
search words are sent there. Entries that need extra arguments, or use a transport that we do not
support, show the publisher's page instead of guessed settings. Withdrawn entries are left out.

The tests use replies in the documented shape. They do not call the live registry.
