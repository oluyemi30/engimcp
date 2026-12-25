# 0007: A Hub that describes servers and does not run them

Accepted, December 2026.

The Hub helps people to find MCP servers and to connect their AI client. Four choices shape it.

**EngiMCP is not a proxy.** It could connect to community servers itself and pass their tools on. Then
one bad server would sit behind EngiMCP's name, its approvals and its history. Instead, each AI client
connects to each server directly, and EngiMCP only produces the settings.

**A listing is data in this repository.** It is one JSON file, checked by a schema, and it changes by
pull request. Git gives the review, the history of versions and the withdrawal, without user accounts
or a server to run. A listing names a package, an exact version and one of two runners, `npx` or
`uvx`. It has no field for a free command.

**Trust says what a person did.** "EngiMCP" means that we made it. "Reviewed" needs a named reviewer,
a date and that exact version, and the schema refuses it otherwise. Everything else is "Not reviewed".
Results from the public MCP Registry are always "Not reviewed", whatever they claim.

**Testing a connection is the one time that code runs.** The person sees the full command and agrees
to it. The API compares the agreed text with the command it is about to run. The program starts in an
empty folder with a short list of environment variables. It still has the person's own rights, as it
would when their AI client starts it. Keys are used for that one test and never stored.

There are no accounts, cloud workspaces or stored credentials. Those need a hosted database, a
sign-in and someone to answer for them. See [cloud connections](../cloud-connections.md).
