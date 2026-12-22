import { notFound } from "next/navigation";

import { prisma } from "@/server/db/prisma";
import { requireSuperAdmin } from "@/server/permissions/require";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function OrgLimitsTab({ params }: PageProps) {
  await requireSuperAdmin();
  const { id: organizationId } = await params;

  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: {
      id: true,
      subscription: {
        select: {
          plan: {
            select: {
              name: true,
              maxActiveProjects: true,
              maxUnits: true,
              maxMembers: true,
              maxAgencyConnections: true,
              maxManagedBuildings: true,
              maxManagedUnits: true,
            },
          },
        },
      },
    },
  });
  if (!org) notFound();

  const [activeProjects, activeUnits, members, agencyConnections, managedBuildings, managedUnits] =
    await Promise.all([
      prisma.project.count({ where: { organizationId, archivedAt: null } }),
      prisma.unit.count({ where: { organizationId, archivedAt: null } }),
      prisma.member.count({ where: { organizationId } }),
      prisma.agencyConnection.count({
        where: {
          OR: [
            { investorOrganizationId: organizationId },
            { agencyOrganizationId: organizationId },
          ],
        },
      }),
      prisma.managedBuilding.count({ where: { organizationId } }),
      prisma.managedUnit.count({ where: { organizationId } }),
    ]);

  const plan = org.subscription?.plan;

  return (
    <section className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Potrošnja i limiti</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
          <Row label="Plan" value={plan?.name ?? "—"} />
          <Row
            label="Aktivni projekti"
            current={activeProjects}
            limit={plan?.maxActiveProjects ?? null}
          />
          <Row
            label="Jedinice"
            current={activeUnits}
            limit={plan?.maxUnits ?? null}
          />
          <Row label="Članovi" current={members} limit={plan?.maxMembers ?? null} />
          <Row
            label="Agencijske veze"
            current={agencyConnections}
            limit={plan?.maxAgencyConnections ?? null}
          />
          <Row
            label="Zgrade (Manager)"
            current={managedBuildings}
            limit={plan?.maxManagedBuildings ?? null}
          />
          <Row
            label="Posebni delovi (Manager)"
            current={managedUnits}
            limit={plan?.maxManagedUnits ?? null}
          />
        </CardContent>
      </Card>
      <div className="text-xs text-neutral-500">
        Prekoračenje limita ne briše podatke — i dalje se čitaju. UI
        prikazuje warning banner kad se limit pređe. Faza 9 dodaje
        per-organizaciji override limita i Custom/Pilot pakete.
      </div>
    </section>
  );
}

interface RowProps {
  label: string;
  value?: React.ReactNode;
  current?: number;
  limit?: number | null;
}

function Row({ label, value, current, limit }: RowProps) {
  let display: React.ReactNode = value ?? "—";
  if (value === undefined && typeof current === "number") {
    display = limit != null ? (
      <span>
        {current} / {limit}
        {current > limit ? (
          <span className="ml-2 rounded bg-orange-100 px-1.5 py-0.5 text-[10px] text-orange-700">
            prekoračeno
          </span>
        ) : null}
      </span>
    ) : (
      <span>{current}</span>
    );
  }
  return (
    <div className="flex items-center justify-between gap-4 border-b border-[var(--color-border)] py-1 last:border-b-0">
      <span className="text-neutral-500">{label}</span>
      <span className="text-right">{display}</span>
    </div>
  );
}
