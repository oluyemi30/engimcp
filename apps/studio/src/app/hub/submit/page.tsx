import type { Metadata } from "next";
import { SubmitForm } from "@/components/hub";
import { HubNav } from "@/components/hub-parts";
import { REPOSITORY } from "@/lib/hub";

export const metadata: Metadata = { title: "Submit a server" };

export default function Submit() {
  return (
    <div className="space-y-6">
      <div className="max-w-prose space-y-2"><h1>Submit a server</h1><p>Anyone can propose an MCP server. A listing is only a description: EngiMCP never runs what you send.</p></div>
      <HubNav here="/hub/submit" />
      <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
        <section className="panel"><SubmitForm /></section>
        <section className="space-y-3">
          <h2>What happens next</h2>
          <ol className="max-w-prose list-decimal space-y-2 pl-5">
            <li>Check the listing here, then send it on GitHub. You need a free GitHub account.</li>
            <li>A maintainer compares it with your repository and package, and asks questions there.</li>
            <li>When it is accepted, it joins the list as “Not reviewed”, with the next EngiMCP release.</li>
            <li>It becomes “Reviewed” only after a maintainer has read the code of that exact version.</li>
          </ol>
          <p className="max-w-prose">A listing that turns out to be unsafe is withdrawn, and EngiMCP then refuses to run it. <a href={`${REPOSITORY}/blob/main/docs/modules/publishing.md`} target="_blank" rel="noreferrer">Read the full rules</a></p>
        </section>
      </div>
    </div>
  );
}
