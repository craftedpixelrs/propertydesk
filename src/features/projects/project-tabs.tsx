"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo } from "react";

import { cn } from "@/lib/utils";

/**
 * Faza 10 — tabovi stranice projekta.
 *
 * Trenutno postoje: Pregled, Tok, Jedinice, Timeline, Nedostaci, Troškovi.
 * Tabovi ne drže stanje — svaki je samostalna ruta. Komponenta sama zna
 * da li je neki tab aktivan iz pathname-a. Tabovi koji zavise od modula
 * (npr. „Troškovi" iz Projects + Finance share-a) mogu se sakriti u
 * budućnosti ako je modul neaktivan.
 */

export interface ProjectTabDef {
  key: string;
  label: string;
  hrefSuffix: string; // relativno u odnosu na /projekti/[id]
  disabled?: boolean;
}

const DEFAULT_TABS: ProjectTabDef[] = [
  { key: "pregled", label: "Pregled", hrefSuffix: "" },
  { key: "tok", label: "Tok", hrefSuffix: "/tok" },
  { key: "jedinice", label: "Jedinice", hrefSuffix: "/jedinice" },
  { key: "timeline", label: "Timeline", hrefSuffix: "/timeline" },
  { key: "nedostaci", label: "Nedostaci", hrefSuffix: "/nedostaci" },
];

export function ProjectTabs({
  projectId,
  tabs = DEFAULT_TABS,
}: {
  projectId: string;
  tabs?: ProjectTabDef[];
}) {
  const pathname = usePathname();
  const base = `/projekti/${projectId}`;

  const items = useMemo(
    () =>
      tabs.map((tab) => {
        const href = `${base}${tab.hrefSuffix}`;
        const active =
          tab.hrefSuffix === ""
            ? pathname === base
            : pathname === href || pathname.startsWith(href + "/");
        return { ...tab, href, active };
      }),
    [tabs, base, pathname],
  );

  return (
    <nav
      role="tablist"
      aria-label="Delovi projekta"
      className="-mx-4 mb-4 flex items-center gap-1 overflow-x-auto border-b border-[var(--color-border)] px-4 pb-0 text-sm"
    >
      {items.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          role="tab"
          aria-current={tab.active ? "page" : undefined}
          aria-disabled={tab.disabled || undefined}
          className={cn(
            "relative inline-flex min-w-max items-center gap-1.5 border-b-2 px-3 py-2 transition-colors",
            tab.disabled && "pointer-events-none opacity-50",
            tab.active
              ? "border-[var(--color-brand-600)] font-medium text-[var(--color-foreground)]"
              : "border-transparent text-[var(--color-foreground-muted)] hover:border-[var(--color-border)] hover:text-[var(--color-foreground)]",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
