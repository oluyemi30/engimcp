# MCP gateway

The gateway uses the low-level server of the official MCP Python SDK, version 2. It builds the tool
list from the registry on every request, so turning a module off takes effect at once.

- **stdio**: `engimcp mcp`. The AI client starts this command.
- **Streamable HTTP**: `/mcp` on the API server. It is stateless and needs the API token.

- **Hosted**: `python -m engimcp_api.public`, a separate app without sign-in, storage or tools that
  write. See [decision 5](decisions/0005-hosted-server.md).

Each tool publishes an input schema and an output schema. Results come back as structured content,
with the same JSON as text for older clients. An engineering error is a normal result with
`isError: true` and a code, so that the assistant can correct itself. An unknown tool is a protocol
error.

Two tools belong to the gateway: `inspect_modules`, and `inspect_execution`, which reads a stored
result, for example after a person approved a call. There is no tool for approving a call or changing
settings.
