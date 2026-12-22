import { notFound } from "next/navigation";

import { prisma } from "@/server/db/prisma";
import { requireSuperAdmin } from "@/server/permissions/require";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/formatters/date";
import { getModules } from "@/modules/registry";
import { getOrganizationModules } from "@/server/services/modules/module-state.service";
import { previewModuleDeactivation } from "@/server/services/modules/impact-preview.service";
import type { ModuleId } from "@/modules/types";

import {
  activateModuleAction,
  cancelScheduleAction,
  deactivateModuleAction,
  startTrialAction,
  suspendModuleAction,
  unsuspendModuleAction,
} from "./actions";

interface PageProps {
  params: Promise<{ id: string }>;
}

const STATE_TONE: Record<string, "success" | "info" | "warning" | "neutral" | "danger"> = {
  ACTIVE: "success",
  TRIAL: "info",
  SUSPENDED: "warning",
  INACTIVE: "neutral",
  SCHEDULED_ACTIVATION: "info",
  SCHEDULED_DEACTIVATION: "warning",
};

export default async function OrgModulesTab({ params }: PageProps) {
  await requireSuperAdmin();
  const { id: organizationId } = await params;

  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { id: true, profile: { select: { type: true } } },
  });
  if (!org) notFound();

  const states = await getOrganizationModules(organizationId);
  const manifests = getModules();
  const previewByModule = new Map<
    ModuleId,
    Awaited<ReturnType<typeof previewModuleDeactivation>>
  >();
  for (const manifest of manifests) {
    if (manifest.id === "core") continue;
    previewByModule.set(
      manifest.id,
      await previewModuleDeactivation(organizationId, manifest.id),
    );
  }

  return (
    <section className="space-y-4">
      <p className="text-sm text-neutral-600">
        Moduli određuju koje funkcionalnosti su dostupne ovoj organizaciji.
        Core modul je uvek aktivan. Deaktivacija ne briše podatke — samo
        sakriva stranice i pauzira zadatke.
      </p>

      {manifests.map((manifest) => {
        const state = states.find((s) => s.moduleId === manifest.id)!;
        const preview = previewByModule.get(manifest.id);
        const applicable =
          !manifest.applicableTypes ||
          (org.profile?.type &&
            manifest.applicableTypes.includes(org.profile.type));

        return (
          <Card key={manifest.id}>
            <CardHeader className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <span>{manifest.name}</span>
                  <Badge tone={STATE_TONE[state.state] ?? "neutral"}>
                    {state.state}
                  </Badge>
                  {state.grandfathered ? (
                    <Badge tone="violet">grandfathered</Badge>
                  ) : null}
                  {!applicable ? (
                    <Badge tone="neutral">van primene za tip</Badge>
                  ) : null}
                </CardTitle>
                <div className="mt-1 text-xs text-neutral-500">
                  {manifest.description}
                </div>
                <div className="mt-1 text-xs text-neutral-500">
                  <span className="font-mono">{manifest.id}</span>
                  {state.trialEndsAt ? (
                    <> · trial ističe {formatDate(state.trialEndsAt)}</>
                  ) : null}
                  {state.scheduledAt ? (
                    <> · zakazano {formatDate(state.scheduledAt)}</>
                  ) : null}
                </div>
              </div>

              {manifest.id !== "core" ? (
                <div className="flex flex-wrap gap-2">
                  {state.state === "ACTIVE" || state.state === "TRIAL" ? (
                    <>
                      <form action={deactivateModuleAction}>
                        <input type="hidden" name="organizationId" value={org.id} />
                        <input type="hidden" name="moduleId" value={manifest.id} />
                        <Button type="submit" variant="outline" size="sm">
                          Deaktiviraj
                        </Button>
                      </form>
                      <form action={suspendModuleAction}>
                        <input type="hidden" name="organizationId" value={org.id} />
                        <input type="hidden" name="moduleId" value={manifest.id} />
                        <input
                          type="hidden"
                          name="suspendedReason"
                          value="billing-hold"
                        />
                        <Button type="submit" variant="outline" size="sm">
                          Pauziraj
                        </Button>
                      </form>
                    </>
                  ) : null}
                  {state.state === "SUSPENDED" ? (
                    <form action={unsuspendModuleAction}>
                      <input type="hidden" name="organizationId" value={org.id} />
                      <input type="hidden" name="moduleId" value={manifest.id} />
                      <Button type="submit" size="sm">
                        Nastavi
                      </Button>
                    </form>
                  ) : null}
                  {(state.state === "INACTIVE" ||
                    state.state === "SUSPENDED" ||
                    state.state === "SCHEDULED_ACTIVATION" ||
                    state.state === "SCHEDULED_DEACTIVATION") &&
                  applicable ? (
                    <>
                      <form action={activateModuleAction}>
                        <input type="hidden" name="organizationId" value={org.id} />
                        <input type="hidden" name="moduleId" value={manifest.id} />
                        <Button type="submit" size="sm">
                          Aktiviraj
                        </Button>
                      </form>
                      <form action={startTrialAction}>
                        <input type="hidden" name="organizationId" value={org.id} />
                        <input type="hidden" name="moduleId" value={manifest.id} />
                        <input type="hidden" name="trialDays" value="30" />
                        <Button type="submit" variant="outline" size="sm">
                          Trial 30 dana
                        </Button>
                      </form>
                    </>
                  ) : null}
                  {state.state === "SCHEDULED_ACTIVATION" ||
                  state.state === "SCHEDULED_DEACTIVATION" ? (
                    <form action={cancelScheduleAction}>
                      <input type="hidden" name="organizationId" value={org.id} />
                      <input type="hidden" name="moduleId" value={manifest.id} />
                      <Button type="submit" variant="outline" size="sm">
                        Otkaži zakazivanje
                      </Button>
                    </form>
                  ) : null}
                </div>
              ) : null}
            </CardHeader>

            {manifest.id !== "core" &&
            (state.state === "ACTIVE" || state.state === "TRIAL") &&
            preview ? (
              <CardContent className="space-y-2 border-t border-[var(--color-border)] text-xs text-neutral-600">
                <div className="font-medium">Impact pregleda deaktivacije:</div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <ImpactList
                    title="Sakriće se funkcije"
                    items={preview.hiddenFeatures.map((i) => i.title)}
                  />
                  <ImpactList
                    title="Pauziraće se zadaci"
                    items={preview.pausedJobs.map((i) => i.title)}
                  />
                  <ImpactList
                    title="Pauziraće se integracije"
                    items={preview.pausedIntegrations.map((i) => i.title)}
                  />
                  <ImpactList
                    title="Ostaje dostupno kroz drugi modul"
                    items={preview.stillAccessibleViaOtherModules.map((i) => i.title)}
                  />
                  <ImpactList
                    title="Čuvaju se podaci"
                    items={preview.preservedData.map((i) =>
                      i.recordCount !== undefined
                        ? `${i.title} (${i.recordCount})`
                        : i.title,
                    )}
                  />
                  <ImpactList
                    title="Moduli koji zavise od ovog"
                    items={preview.dependents}
                  />
                </div>
              </CardContent>
            ) : null}
          </Card>
        );
      })}
    </section>
  );
}

function ImpactList({ title, items }: { title: string; items: Array<string> }) {
  return (
    <div>
      <div className="font-medium text-neutral-500">{title}</div>
      {items.length === 0 ? (
        <div className="text-neutral-400">—</div>
      ) : (
        <ul className="ml-4 list-disc">
          {items.map((it) => (
            <li key={it}>{it}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
