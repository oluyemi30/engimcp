import type { Metadata } from "next";
import { CopyButton } from "@/components/buttons";
import { get } from "@/lib/api";
import type { PlatformStatus } from "@/lib/types";

export const metadata: Metadata = { title: "Connect AI" };
const DECISION = { allow: "Runs without asking", ask: "Asks you first", deny: "Blocked" };
const Command = ({ children }: { children: string }) => <pre tabIndex={0} className="overflow-x-auto rounded-panel bg-graphite p-3 font-sans">{children}</pre>;

export default async function Connect() {
  const status = await get<PlatformStatus>("/api/status");
  // Set by the desktop app, which has its own copy of the engine.
  const own = process.env.ENGIMCP_CLIENT_CONFIG;
  const config = own ? JSON.stringify({ mcpServers: { engimcp: JSON.parse(own) } }, null, 2) : "";
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <h1>Connect an AI assistant</h1>
        <p>EngiMCP works with any assistant that supports MCP. The assistant is the chat, and EngiMCP does the engineering. Every call it makes shows up under Executions.</p>
      </div>
      <section className="panel space-y-3">
        <h2>On this computer</h2>
        {config ? (
          <>
            <p>Copy this into your assistant&apos;s MCP settings. In Claude Desktop, open Settings, then Developer, then Edit Config.</p>
            <Command>{config}</Command>
            <CopyButton text={config} />
          </>
        ) : (
          <>
            <p>Print the configuration, then paste it into your assistant&apos;s MCP settings.</p>
            <Command>engimcp connect client</Command>
          </>
        )}
        <p>Then ask: “Calculate the resistor for an LED on 12 V, with a 2 V forward voltage and 20 mA.”</p>
      </section>
      <section className="panel space-y-3">
        <h2>Over HTTP</h2>
        <p>While the server runs, clients on this computer can use the address below. Send the token from the <code className="font-sans">api_token</code> file in your EngiMCP folder as a bearer token.</p>
        <Command>{`${process.env.ENGIMCP_API_URL ?? "http://127.0.0.1:8765"}/mcp`}</Command>
      </section>
      <section className="panel space-y-3">
        <h2>What an assistant may do</h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
          {Object.entries(status.permissions).map(([name, d]) => <div key={name} className="contents"><dt>{name}</dt><dd className={d === "deny" ? "text-ash" : d === "ask" ? "text-amber" : "text-green"}>{DECISION[d]}</dd></div>)}
        </dl>
        <p className="text-ash">Change one with <code className="font-sans">engimcp config set artifact:write deny</code></p>
      </section>
    </div>
  );
}
