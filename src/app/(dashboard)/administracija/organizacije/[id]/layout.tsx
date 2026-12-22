import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { prisma } from "@/server/db/prisma";
import { requireSuperAdmin } from "@/server/permissions/require";
import { Badge } from "@/components/ui/badge";

interface LayoutProps {
  children: ReactNode;
  params: Promise<{ id: string }>;
}

const TABS: Array<{ key: string; label: string; href: (id: string) => string }> = [
  { key: "overview", label: "Pregled", href: (id) => `/administracija/organizacije/${id}` },
  {
    key: "modules",
    label: "Moduli",
    href: (id) => `/administracija/organizacije/${id}/moduli`,
  },
  {
    key: "features",
    label: "Funkcionalnosti",
    href: (id) => `/administracija/organizacije/${id}/funkcionalnosti`,
  },
  {
    key: "subscription",
    label: "Pretplata",
    href: (id) => `/administracija/organizacije/${id}/pretplata`,
  },
  {
    key: "limits",
    label: "Limiti",
    href: (id) => `/administracija/organizacije/${id}/limiti`,
  },
  {
    key: "integrations",
    label: "Integracije",
    href: (id) => `/administracija/organizacije/${id}/integracije`,
  },
  {
    key: "users",
    label: "Korisnici",
    href: (id) => `/administracija/organizacije/${id}/korisnici`,
  },
  {
    key: "activity",
    label: "Aktivnost",
    href: (id) => `/administracija/organizacije/${id}/aktivnost`,
  },
];

export default async function PlatformOrgDetailLayout({ children, params }: LayoutProps) {
  await requireSuperAdmin();
  const { id } = await params;

  const org = await prisma.organization.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      createdAt: true,
      profile: {
        select: {
          type: true,
          status: true,
          verificationStatus: true,
        },
      },
    },
  });
  if (!org) notFound();

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-sm text-neutral-500">
            <Link href="/administracija/organizacije" className="hover:underline">
              Organizacije
            </Link>{" "}
            / <span className="font-mono text-xs">{org.id}</span>
          </div>
          <h2 className="mt-1 text-xl font-semibold">{org.name}</h2>
          <div className="mt-1 flex flex-wrap gap-2 text-sm">
            {org.profile?.type ? (
              <Badge tone="info">{org.profile.type}</Badge>
            ) : null}
            {org.profile?.status ? (
              <Badge
                tone={
                  org.profile.status === "ACTIVE"
                    ? "success"
                    : org.profile.status === "SUSPENDED" || org.profile.status === "CLOSED"
                      ? "danger"
                      : "neutral"
                }
              >
                {org.profile.status}
              </Badge>
            ) : null}
            {org.profile?.verificationStatus ? (
              <Badge tone="neutral">{org.profile.verificationStatus}</Badge>
            ) : null}
          </div>
        </div>
      </div>

      <nav
        className="flex flex-wrap gap-2 border-b border-[var(--color-border)] pb-3"
        aria-label="Organizacija tabovi"
      >
        {TABS.map((tab) => (
          <Link
            key={tab.key}
            href={tab.href(org.id)}
            className="rounded-md border border-[var(--color-border)] px-3 py-1.5 text-sm hover:bg-[var(--color-surface-inset)]"
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      {children}
    </section>
  );
}
