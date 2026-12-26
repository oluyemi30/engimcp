# The hosted MCP server

The project `engimcp-server` runs `Dockerfile.vercel` as a container on Vercel. It is
`engimcp_api.public`: the calculation modules, with ngspice, and nothing that writes. See
[decision 0005](../architecture/decisions/0005-hosted-server.md).

It stores nothing and needs no secrets. `PORT` is set by the host. Long simulations, firmware builds
and anything that needs a disk do not belong there.

Check a deployment with an MCP client, or in Studio: add the EngiMCP hosted server from the MCP Hub,
then choose Test connection. It should answer with 49 tools.
