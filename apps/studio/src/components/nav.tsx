"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const GROUPS: [string, [string, string][]][] = [
  ["Engineering", [["/", "Dashboard"], ["/ask", "Ask"], ["/workflows", "Workflows"], ["/tools", "Tools"], ["/projects", "Projects"], ["/executions", "Executions"]]],
  ["Design and simulate", [["/lab", "Simulations"], ["/robot", "Robot Lab"], ["/circuit", "Circuits"], ["/logic", "Logic gates"], ["/beam", "Draw a beam"], ["/plan", "Floor plan"], ["/design", "Design a part"], ["/cad", "CAD files"], ["/firmware", "Firmware"]]],
  ["Learn", [["/learn", "Lessons"], ["/formulas", "Formulas"], ["/learn/worksheet", "Worksheets"], ["/accuracy", "Accuracy"]]],
  ["Connect", [["/hub", "MCP Hub"], ["/hub/connections", "My connections"], ["/connect", "Connect AI"]]],
  ["Set up", [["/modules", "Modules"]]],
];
const HREFS = GROUPS.flatMap(([, pages]) => pages.map(([href]) => href));
/** The longest address that fits, so that My connections does not also mark MCP Hub. */
const current = (path: string) => HREFS.filter((h) => (h === "/" ? path === "/" : path === h || path.startsWith(`${h}/`))).sort((a, b) => b.length - a.length)[0];

const Count = ({ waiting }: { waiting: number }) => waiting > 0 && (
  <span className="number rounded-full bg-amber px-2 text-sm font-semibold text-paper">{waiting}<span className="sr-only"> waiting for approval</span></span>
);

function Pages({ waiting, here }: { waiting: number; here: string | undefined }) {
  return GROUPS.map(([group, pages]) => (
    <div key={group}>
      <h2 className="px-3 pb-1 font-sans text-base font-normal text-soft">{group}</h2>
      <ul>
        {pages.map(([href, label]) => (
          <li key={href}>
            <Link href={href} aria-current={href === here ? "page" : undefined}
              className={`flex min-h-11 items-center gap-2 rounded-panel px-3 md:min-h-10 ${href === here ? "bg-ink font-medium text-paper" : "hover:bg-concrete"}`}>
              {label}{href === "/executions" && <Count waiting={waiting} />}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  ));
}

export function Nav({ waiting }: { waiting: number }) {
  const path = usePathname(), here = current(path), menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => { if (menu.current) menu.current.open = false; }, [path]);
  return (
    <>
      <nav aria-label="Main" className="space-y-5 max-md:hidden"><Pages waiting={waiting} here={here} /></nav>
      <details ref={menu} className="md:hidden" onKeyDown={(e) => { if (e.key === "Escape" && menu.current) { menu.current.open = false; menu.current.querySelector("summary")?.focus(); } }}>
        <summary className="button list-none gap-2 [&::-webkit-details-marker]:hidden">Menu <Count waiting={waiting} /></summary>
        <nav aria-label="Main" className="absolute inset-x-0 z-20 mt-3 grid grid-cols-2 gap-x-3 gap-y-5 border-y border-line bg-paper p-4"><Pages waiting={waiting} here={here} /></nav>
      </details>
    </>
  );
}
