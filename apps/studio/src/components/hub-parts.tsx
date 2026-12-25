import Link from "next/link";
import { ACCESS, categoryName, type Listing, reportUrl, TRUST } from "@/lib/hub";
import { ConnectWizard } from "./hub";

const TONE = { official: "border-green text-green", verified: "border-hub text-hub", unverified: "border-edge text-soft" };
export const Trust = ({ of }: { of: Listing }) => <span className={`rounded-full border px-2.5 py-0.5 text-sm font-medium whitespace-nowrap ${TONE[of.trust ?? "unverified"]}`}>{TRUST[of.trust ?? "unverified"].label}</span>;

export function HubNav({ here }: { here: string }) {
  return (
    <nav aria-label="MCP Hub"><ul className="flex flex-wrap gap-x-6 border-b border-line">
      {[["/hub", "Explore"], ["/hub/connections", "My connections"], ["/hub/submit", "Submit a server"]].map(([href, label]) => (
        <li key={href}><Link href={href!} aria-current={href === here ? "page" : undefined} className={`flex min-h-11 items-center border-b-2 ${href === here ? "border-orange font-medium" : "border-transparent text-soft hover:text-ink"}`}>{label}</Link></li>
      ))}
    </ul></nav>
  );
}

export function ServerList({ servers, link }: { servers: Listing[]; link: (s: Listing) => string }) {
  return (
    <ul className="grid gap-3 lg:grid-cols-2">
      {servers.map((s) => (
        <li key={s.id}><Link href={link(s)} className="tile flex-col items-stretch gap-2">
          <span className="flex items-start justify-between gap-3"><span className="font-medium [overflow-wrap:anywhere]">{s.name}</span><Trust of={s} /></span>
          <span className="line-clamp-3 text-soft">{s.description}</span>
          <span className="mt-auto text-sm text-soft">{s.publisher.name}{s.categories?.length ? `. ${s.categories.map(categoryName).join(", ")}` : ""}</span>
        </Link></li>
      ))}
    </ul>
  );
}

const Row = ({ name, children }: { name: string; children: React.ReactNode }) => <><dt className="text-soft">{name}</dt><dd className="[overflow-wrap:anywhere]">{children}</dd></>;
const Out = ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>;

export function ServerDetails({ s, known }: { s: Listing; known: boolean }) {
  const trust = TRUST[s.trust ?? "unverified"], transports = [...new Set(s.connect.map((w) => ({ stdio: "On your computer (stdio)", http: "Remote (Streamable HTTP)", manual: "Installed by hand" })[w.type]))];
  return (
    <div className="space-y-6">
      <div className="max-w-prose space-y-2">
        <h1 className="flex flex-wrap items-center gap-3"><span className="[overflow-wrap:anywhere]">{s.name}</span> <Trust of={s} /></h1>
        <p>{s.description}</p>
      </div>
      {s.status === "suspended" && <p role="alert" className="rounded-panel border border-red p-4 text-red">Withdrawn. {s.status_reason}</p>}
      {s.status === "unmaintained" && <p className="rounded-panel border border-amber p-4">Not maintained. {s.status_reason}</p>}
      <section className="rounded-panel border border-edge p-4 sm:p-5">
        <h2>Before you use it</h2>
        <p className="mt-1 max-w-prose">{trust.text}{s.review && ` Reviewed by ${s.review.by} on ${s.review.date}.`}</p>
        {(s.access?.length || s.warnings?.length || !known) ? <ul className="mt-3 max-w-prose list-disc space-y-1 pl-5">
          {s.access?.map((a) => <li key={a}>{ACCESS[a] ?? a}</li>)}
          {s.warnings?.map((w) => <li key={w} className="text-amber">{w}</li>)}
          {!known && <li className="text-amber">It comes from the public MCP Registry, which does not check what a server does.</li>}
        </ul> : null}
      </section>
      {s.status !== "suspended" && <section className="panel space-y-4"><h2>Connect it</h2><ConnectWizard listing={s} known={known} /></section>}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="panel space-y-3">
          <h2>About</h2>
          <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-[9rem_minmax(0,1fr)]">
            <Row name="Publisher">{s.publisher.url ? <Out href={s.publisher.url}>{s.publisher.name}</Out> : s.publisher.name}</Row>
            <Row name="Version">{s.version}{s.released && `, released ${s.released}`}</Row>
            <Row name="License">{s.license === "Unknown" ? "Not stated. Look in the repository" : s.license}</Row>
            <Row name="Runs">{transports.join(", ")}</Row>
            {s.needs?.length ? <Row name="Needs">{s.needs.join(". ")}</Row> : null}
            <Row name="Systems">{s.systems?.length ? s.systems.map((x) => ({ windows: "Windows", macos: "macOS", linux: "Linux" })[x]).join(", ") : "Not stated"}</Row>
            {s.repository && <Row name="Source"><Out href={s.repository}>{s.repository.replace("https://", "")}</Out></Row>}
            {s.documentation && s.documentation !== s.repository && <Row name="Instructions"><Out href={s.documentation}>{s.documentation.replace("https://", "")}</Out></Row>}
            {s.registry_name && <Row name="Registry name">{s.registry_name}</Row>}
            {s.checked && <Row name="Listing checked">{s.checked}</Row>}
          </dl>
          <p><Out href={reportUrl(s)}>Report a problem with this server</Out></p>
        </section>
        <section className="panel space-y-3">
          <h2>Tools</h2>
          {s.tools?.length ? <>
            <p className="text-soft">{s.tools_from === "tested" ? "Read from the running server." : "From the publisher's own documentation. EngiMCP has not run it."}</p>
            <ul tabIndex={0} aria-label="Tools" className="max-h-96 columns-1 overflow-auto sm:columns-2">{s.tools.map((t) => <li key={t} className="break-inside-avoid [overflow-wrap:anywhere]">{t}</li>)}</ul>
          </> : <p className="text-soft">Not listed here. Keep it in My connections and test it to see its tools.</p>}
        </section>
      </div>
    </div>
  );
}
