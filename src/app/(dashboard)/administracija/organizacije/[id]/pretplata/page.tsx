import Link from "next/link";
import { notFound } from "next/navigation";

import { prisma } from "@/server/db/prisma";
import { requireSuperAdmin } from "@/server/permissions/require";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/formatters/date";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function OrgSubscriptionTab({ params }: PageProps) {
  await requireSuperAdmin();
  const { id: organizationId } = await params;

  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: {
      id: true,
      name: true,
      subscription: {
        select: {
          status: true,
          billingCycle: true,
          price: true,
          currency: true,
          trialStartsAt: true,
          trialEndsAt: true,
          currentPeriodStart: true,
          currentPeriodEnd: true,
          nextBillingDate: true,
          cancelAtPeriodEnd: true,
          plan: { select: { code: true, name: true } },
        },
      },
    },
  });
  if (!org) notFound();

  const sub = org.subscription;

  return (
    <section className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Pretplata</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
          <Row label="Plan" value={sub?.plan?.name ?? sub?.plan?.code ?? "—"} />
          <Row label="Status" value={sub?.status ?? "—"} />
          <Row label="Ciklus" value={sub?.billingCycle ?? "—"} />
          <Row
            label="Cena"
            value={sub ? `${sub.price.toString()} ${sub.currency}` : "—"}
          />
          <Row label="Trial od" value={sub?.trialStartsAt ? formatDate(sub.trialStartsAt) : "—"} />
          <Row label="Trial do" value={sub?.trialEndsAt ? formatDate(sub.trialEndsAt) : "—"} />
          <Row
            label="Tekući period"
            value={
              sub?.currentPeriodStart && sub?.currentPeriodEnd
                ? `${formatDate(sub.currentPeriodStart)} — ${formatDate(sub.currentPeriodEnd)}`
                : "—"
            }
          />
          <Row
            label="Sledeća faktura"
            value={sub?.nextBillingDate ? formatDate(sub.nextBillingDate) : "—"}
          />
          <Row
            label="Otkazuje se na kraju perioda"
            value={sub?.cancelAtPeriodEnd ? "Da" : "Ne"}
          />
        </CardContent>
      </Card>
      <div className="text-xs text-neutral-500">
        Detalje o fakturama, uplatama i izmeni plana vidite u{" "}
        <Link href="/administracija/naplata" className="underline">
          Naplata
        </Link>{" "}
        sekciji administracije. Faza 9 (paketi i limiti) će ovde dodati
        direktnu promenu plana i trial produženja.
      </div>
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
