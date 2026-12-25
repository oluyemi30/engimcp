# Local and cloud

| | On your computer | Hosted |
| --- | --- | --- |
| Tools | All of them | Calculations only |
| Transport | stdio, and HTTP on this computer | Streamable HTTP at `https://engimcp.vercel.app/mcp` |
| Projects, history, files | Yes, in `~/.engimcp` | No |
| Engineering programs, boards, your files | Yes | Never. A cloud server cannot reach your computer |
| Sign-in | A token on this computer | None. It has no private data to protect |
| Limits | Time and memory for each tool | Also 24 requests at once and 600 a minute, for everyone together |

A server from the Hub is connected by your AI client. For a remote server that needs a sign-in, the
client opens the publisher's page and keeps the result. EngiMCP does not take part, so it never holds
those credentials.

## Not built

User accounts, shared workspaces, usage limits for each user, cloud storage, remote jobs, and a store
for other servers' credentials. They need a hosted database, an identity provider, a worker that can
run for minutes, and money every month. Nothing in EngiMCP pretends to have them.
