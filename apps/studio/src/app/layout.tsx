import type { Metadata } from "next";
import Link from "next/link";
import "@fontsource/barlow/400.css";
import "@fontsource/barlow/500.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow-semi-condensed/600.css";
import "./globals.css";
import { Logo } from "@/components/logo";
import { Nav } from "@/components/nav";
import { get } from "@/lib/api";
import type { PlatformStatus } from "@/lib/types";

export const metadata: Metadata = { title: { default: "EngiMCP Studio", template: "%s, EngiMCP Studio" }, description: "Engineering Without Boundaries." };
export const dynamic = "force-dynamic";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const status = await get<PlatformStatus>("/api/status").catch(() => null);
  return (
    <html lang="en">
      <body className="font-sans">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:p-3">Skip to content</a>
        <div className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-[14rem_minmax(0,1fr)]">
          <header className="relative flex items-center justify-between p-4 md:sticky md:top-0 md:block md:h-screen md:overflow-y-auto md:border-r md:border-line md:bg-paper md:px-4 md:py-6 print:hidden">
            <Link href="/" className="flex items-center gap-2 font-display text-2xl font-semibold md:mb-8 md:px-3"><Logo />EngiMCP</Link>
            <Nav waiting={status?.awaiting_approval ?? 0} />
          </header>
          <main id="main" className="mx-auto w-full max-w-[80rem] min-w-0 p-4 pb-16 md:p-8">{children}</main>
        </div>
      </body>
    </html>
  );
}
