# Local development

Developed and tested on Linux with Python 3.11 and 3.13 and Node.js 22. macOS and Windows have not
been tested yet.

```bash
uv sync
uv run engimcp init
uv run pytest
```

## ngspice

Install it with your package manager (`apt install ngspice`, `brew install ngspice`) or from
<https://ngspice.sourceforge.io/download.html>. If it is not on your PATH, run
`uv run engimcp config set ngspice_path /path/to/ngspice`.

## OpenBench

Keep it in its own folder next to this repository:

```bash
git clone https://github.com/shuvamk/openbench openbench-upstream
cd openbench-upstream
git checkout bb0af57a7df558d62d3f9f2ff16b07989f501293   # the version EngiMCP is tested with
npm ci
npm run build -w packages/mcp-openbench
npm run build -w packages/mcp-kicad
cd ../engimcp
uv run engimcp connect openbench ../openbench-upstream
```

The build writes only to `dist` folders that OpenBench's Git ignores.

## Studio

```bash
uv run engimcp start --detach
cd apps/studio
npm ci
npm run dev
```

Studio reads the API token from `~/.engimcp/api_token` on the server side and never sends it to the
browser. Set `ENGIMCP_API_URL` if the API is on another port.

`npm run e2e` starts its own API and Studio with an empty data folder. Run `npm run build` first. It
needs a browser: `npx playwright install chromium`, or set `CHROME_PATH`.
