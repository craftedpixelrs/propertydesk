"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Home } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * Faza 10 — Breadcrumbs izvedene iz pathname-a.
 *
 * Komponenta ne zna za nazive entiteta (ne radi fetch); segmente prevodi
 * kroz statički rečnik. Pozivaoci koji žele prikaz naslova dokumenta
 * (npr. "Projekat: Zemun") mogu da proslede `overrides` prop, pa će
 * zadnji segment biti zamenjen tim stringom.
 */

const LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  projekti: "Projekti",
  prodaje: "Prodaje",
  kupci: "Kupci",
  jedinice: "Jedinice",
  spratovi: "Spratovi",
  zgrade: "Zgrade",
  rezervacije: "Rezervacije",
  uplate: "Uplate",
  kalendar: "Kalendar",
  zadaci: "Zadaci",
  agencije: "Agencije",
  podesavanja: "Podešavanja",
  administracija: "Administracija",
  organizacije: "Organizacije",
  moduli: "Moduli",
  funkcionalnosti: "Funkcionalnosti",
  naplata: "Naplata",
  planovi: "Planovi",
  integracije: "Integracije",
  finansije: "Finansije",
  budzeti: "Budžeti",
  krediti: "Krediti",
  "cash-flow": "Cash flow",
  tok: "Tok projekta",
  nedostaci: "Nedostaci",
  timeline: "Timeline",
  sabloni: "Šabloni",
  troskovi: "Troškovi",
  dokumenti: "Dokumenti",
  izvestaji: "Izveštaji",
  izmena: "Izmena",
  nova: "Novo",
  novi: "Novo",
  pregled: "Pregled",
  aktivnost: "Aktivnost",
  limiti: "Limiti",
  pretplata: "Pretplata",
  korisnici: "Korisnici",
};

function labelFor(segment: string): string {
  if (LABELS[segment]) return LABELS[segment];
  // ID-like segments (cuid/uuid) → prikaži skraćenicu; hyphenated → spacify.
  if (/^(cl|c)[a-z0-9]{10,}$/i.test(segment)) return "…";
  if (/^[0-9a-f-]{20,}$/i.test(segment)) return "…";
  return segment.replace(/-/g, " ");
}

export function Breadcrumbs({
  overrides,
  className,
}: {
  overrides?: Record<string, string>;
  className?: string;
}) {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean);

  if (segments.length === 0) return null;

  const items = segments.map((segment, index) => {
    const href = "/" + segments.slice(0, index + 1).join("/");
    const label = overrides?.[segment] ?? labelFor(segment);
    return { segment, href, label, last: index === segments.length - 1 };
  });

  return (
    <nav
      aria-label="Breadcrumbs"
      className={cn(
        "flex items-center gap-1 text-xs text-[var(--color-foreground-muted)]",
        className,
      )}
    >
      <Link
        href="/dashboard"
        className="inline-flex items-center gap-1 hover:text-[var(--color-foreground)]"
      >
        <Home aria-hidden className="size-3" />
      </Link>
      {items.map((item) => (
        <span key={item.href} className="inline-flex items-center gap-1">
          <ChevronRight aria-hidden className="size-3 opacity-60" />
          {item.last ? (
            <span className="text-[var(--color-foreground)]">{item.label}</span>
          ) : (
            <Link
              href={item.href}
              className="hover:text-[var(--color-foreground)]"
            >
              {item.label}
            </Link>
          )}
        </span>
      ))}
    </nav>
  );
}
