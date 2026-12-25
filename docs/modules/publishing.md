# Publish a server or a module

## An MCP server

1. Publish your package on npm or PyPI, or host the server over Streamable HTTP.
2. Write a listing. In Studio, open MCP Hub, then Submit a server. Or copy one of
   [the existing files](../../packages/hub/src/engimcp_hub/servers) and run
   `engimcp hub validate my-server.json`.
3. Send it with the [submission form](https://github.com/oluyemi30/engimcp/issues/new?template=mcp_server.yml).

| State | How it looks on GitHub |
| --- | --- |
| Draft | Only on your computer |
| Submitted | An open issue with the label `hub: submitted` |
| Under review | The label `hub: under review` |
| Approved | A merged pull request that adds the file |
| Rejected | The issue is closed, with the reason |
| Suspended | `"status": "suspended"` in the file, with the reason |

### For maintainers: before you approve

- The package exists at that version, and its page links to the same repository.
- The publisher's name matches the owner of the repository. When the server is in the MCP Registry,
  use its registry name, which the registry ties to an account or a domain.
- The license is the one in the repository.
- `access` and `warnings` say the worst that it can do.
- `trust` stays `unverified`. Set `verified` only after you read the code, and fill in `review`.
- `uv run pytest tests/unit/test_hub.py` passes. CI runs it too.

To update a listing, change the version and check all of this again. Git keeps the earlier versions.

## An engineering module

A module runs inside EngiMCP, so it needs more trust than a listing. See
[module development](module-development.md). Module packages that are not part of this repository do
not load until a person trusts them with `engimcp modules trust`. Propose one with an
[integration request](https://github.com/oluyemi30/engimcp/issues/new?template=integration_request.md).
