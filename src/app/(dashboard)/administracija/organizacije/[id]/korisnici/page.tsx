import Link from "next/link";
import { notFound } from "next/navigation";

import { prisma } from "@/server/db/prisma";
import { requireSuperAdmin } from "@/server/permissions/require";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/formatters/date";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function OrgUsersTab({ params }: PageProps) {
  await requireSuperAdmin();
  const { id: organizationId } = await params;

  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { id: true },
  });
  if (!org) notFound();

  const members = await prisma.member.findMany({
    where: { organizationId },
    orderBy: { createdAt: "asc" },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          deactivatedAt: true,
          banned: true,
          emailVerified: true,
          twoFactorEnabled: true,
          createdAt: true,
        },
      },
    },
  });

  return (
    <section className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Članovi ({members.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {members.length === 0 ? (
            <div className="text-sm text-neutral-500">Nema članova.</div>
          ) : (
            <ul className="divide-y divide-[var(--color-border)]">
              {members.map((m) => {
                const isInactive = Boolean(m.user.deactivatedAt) || Boolean(m.user.banned);
                return (
                  <li key={m.id} className="flex flex-col gap-1 py-2 text-sm sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="font-medium">{m.user.name || m.user.email}</div>
                      <div className="text-xs text-neutral-500">{m.user.email}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <Badge tone="info">{m.role}</Badge>
                      {m.user.twoFactorEnabled ? <Badge tone="success">2FA</Badge> : null}
                      {m.user.emailVerified ? null : <Badge tone="warning">neverifikovan</Badge>}
                      {isInactive ? (
                        <Badge tone="danger">deaktiviran</Badge>
                      ) : null}
                      <span className="text-neutral-500">
                        od {formatDate(m.createdAt)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
      <div className="text-xs text-neutral-500">
        Upravljanje ulogama po organizaciji ide kroz{" "}
        <Link href="/administracija/role" className="underline">
          /administracija/role
        </Link>
        .
      </div>
    </section>
  );
}
