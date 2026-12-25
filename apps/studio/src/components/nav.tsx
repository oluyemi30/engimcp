"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [["/", "Dashboard"], ["/tools", "Tools"], ["/projects", "Projects"], ["/firmware", "Firmware"], ["/modules", "Modules"], ["/executions", "Executions"], ["/connect", "Connect AI"]] as const;

export function Nav({ waiting }: { waiting: number }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <ul className="flex gap-1 md:flex-col">
        {PAGES.map(([href, label]) => {
          const here = href === "/" ? path === "/" : path.startsWith(href);
          return (
            <li key={href}>
              <Link href={href} aria-current={here ? "page" : undefined}
                className={`flex min-h-11 items-center gap-2 rounded-panel px-3 whitespace-nowrap ${here ? "bg-slate font-medium text-chalk shadow-[inset_0_-2px_var(--color-green)] md:shadow-[inset_3px_0_var(--color-green)]" : "text-ash hover:text-chalk"}`}>
                {label}
                {href === "/executions" && waiting > 0 && (
                  <span className="number rounded-full bg-amber px-2 text-sm font-semibold text-graphite">
                    {waiting}<span className="sr-only"> waiting for approval</span>
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
