import Link from "next/link";
import { notFound } from "next/navigation";

import { prisma } from "@/server/db/prisma";
import { requireSuperAdmin } from "@/server/permissions/require";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/formatters/date";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function OrgOverviewTab({ params }: PageProps) {
  await requireSuperAdmin();
  const { id } = await params;

  const [org, memberCount] = await Promise.all([
    prisma.organization.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        slug: true,
        createdAt: true,
        profile: {
          select: {
            type: true,
            status: true,
            verificationStatus: true,
            legalName: true,
            taxNumber: true,
            city: true,
            country: true,
            phone: true,
            email: true,
            website: true,
          },
        },
        subscription: {
          select: {
            status: true,
            trialEndsAt: true,
            currentPeriodEnd: true,
          },
        },
      },
    }),
    prisma.member.count({ where: { organizationId: id } }),
  ]);
  if (!org) notFound();

  return (
    <section className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Osnovne informacije</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <Row label="ID" value={<span className="font-mono text-xs">{org.id}</span>} />
          <Row label="Slug" value={org.slug ?? "—"} />
          <Row label="Naziv" value={org.name} />
          <Row label="Pravno ime" value={org.profile?.legalName ?? "—"} />
          <Row label="PIB" value={org.profile?.taxNumber ?? "—"} />
          <Row
            label="Grad"
            value={
              org.profile?.city
                ? `${org.profile.city}${org.profile.country ? `, ${org.profile.country}` : ""}`
                : "—"
            }
          />
          <Row label="Telefon" value={org.profile?.phone ?? "—"} />
          <Row label="E-mail" value={org.profile?.email ?? "—"} />
          <Row label="Veb sajt" value={org.profile?.website ?? "—"} />
          <Row label="Kreirano" value={formatDate(org.createdAt)} />
          <Row label="Broj članova" value={memberCount.toString()} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Pretplata</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <Row label="Status" value={org.subscription?.status ?? "—"} />
          <Row
            label="Trial ističe"
            value={org.subscription?.trialEndsAt ? formatDate(org.subscription.trialEndsAt) : "—"}
          />
          <Row
            label="Period do"
            value={
              org.subscription?.currentPeriodEnd
                ? formatDate(org.subscription.currentPeriodEnd)
                : "—"
            }
          />
          <div className="col-span-full pt-2 text-xs text-neutral-500">
            Više detalja o pretplati u{" "}
            <Link
              href={`/administracija/organizacije/${org.id}/pretplata`}
              className="underline"
            >
              tabu Pretplata
            </Link>
            .
          </div>
        </CardContent>
      </Card>
    </section>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-[var(--color-border)] py-1 last:border-b-0">
      <span className="text-neutral-500">{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );
}
