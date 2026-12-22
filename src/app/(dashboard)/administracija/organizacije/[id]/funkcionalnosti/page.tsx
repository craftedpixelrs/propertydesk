import { notFound } from "next/navigation";

import { prisma } from "@/server/db/prisma";
import { requireSuperAdmin } from "@/server/permissions/require";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getModules } from "@/modules/registry";
import { resolveEffectiveFeatureState } from "@/server/services/modules/module-state.service";
import type { ModuleManifest } from "@/modules/types";

import {
  clearFeatureOverrideAction,
  setFeatureOverrideAction,
} from "./actions";

interface PageProps {
  params: Promise<{ id: string }>;
}

type OverrideRow = Awaited<
  ReturnType<typeof prisma.organizationFeatureOverride.findMany>
>[number];

type EffectiveRow = Awaited<ReturnType<typeof resolveEffectiveFeatureState>>;

export default async function OrgFeaturesTab({ params }: PageProps) {
  await requireSuperAdmin();
  const { id: organizationId } = await params;

  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { id: true },
  });
  if (!org) notFound();

  const manifests = getModules();
  const overrides = await prisma.organizationFeatureOverride.findMany({
    where: { organizationId },
  });
  const overrideMap = new Map(overrides.map((o) => [o.featureId, o]));

  // Pre-compute efektivna stanja za sve funkcionalnosti — JSX ne sme da
  // renderuje Promise-eve iz .map, pa prvo rešavamo sve async pozive.
  const featuresByModule = await Promise.all(
    manifests.map(async (manifest) => {
      const rows = await Promise.all(
        manifest.features.map(async (feature) => ({
          feature,
          effective: await resolveEffectiveFeatureState(organizationId, feature.id),
          override: overrideMap.get(feature.id) ?? null,
        })),
      );
      return { manifest, rows };
    }),
  );

  return (
    <section className="space-y-4">
      <p className="text-sm text-neutral-600">
        Funkcionalnosti su pod kontrolom pojedinačnih modula. Ako je modul
        INACTIVE, funkcionalnost je blokirana bez obzira na override.
        Override ima prioritet nad globalnim platform flag-om.
      </p>

      {featuresByModule.map(({ manifest, rows }) => (
        <ModuleCard
          key={manifest.id}
          manifest={manifest}
          rows={rows}
          organizationId={org.id}
        />
      ))}
    </section>
  );
}

interface ModuleCardProps {
  manifest: ModuleManifest;
  organizationId: string;
  rows: Array<{
    feature: ModuleManifest["features"][number];
    effective: EffectiveRow;
    override: OverrideRow | null;
  }>;
}

function ModuleCard({ manifest, organizationId, rows }: ModuleCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span>{manifest.name}</span>
          <Badge tone="neutral" className="font-mono">
            {manifest.id}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {rows.map(({ feature, effective, override }) => (
          <div
            key={feature.id}
            className="flex flex-col gap-2 border-b border-[var(--color-border)] py-2 last:border-b-0 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium">{feature.name}</span>
                <Badge
                  tone={effective?.state === "ENABLED" ? "success" : "danger"}
                >
                  {effective?.state ?? "n/a"}
                </Badge>
                <Badge tone="neutral" className="text-[10px]">
                  src: {effective?.source ?? "—"}
                </Badge>
                {override ? (
                  <Badge tone="violet">override: {override.state}</Badge>
                ) : null}
              </div>
              <div className="text-xs text-neutral-500">
                <span className="font-mono">{feature.id}</span>
                {" · "}
                default: {feature.defaultEnabled ? "enabled" : "disabled"}
              </div>
              <div className="mt-1 text-xs text-neutral-500">
                {feature.description}
              </div>
            </div>
            <div className="flex gap-2">
              <form action={setFeatureOverrideAction}>
                <input type="hidden" name="organizationId" value={organizationId} />
                <input type="hidden" name="featureId" value={feature.id} />
                <input type="hidden" name="state" value="ENABLED" />
                <Button type="submit" size="sm" variant="outline">
                  Omogući
                </Button>
              </form>
              <form action={setFeatureOverrideAction}>
                <input type="hidden" name="organizationId" value={organizationId} />
                <input type="hidden" name="featureId" value={feature.id} />
                <input type="hidden" name="state" value="DISABLED" />
                <Button type="submit" size="sm" variant="outline">
                  Onemogući
                </Button>
              </form>
              {override ? (
                <form action={clearFeatureOverrideAction}>
                  <input type="hidden" name="organizationId" value={organizationId} />
                  <input type="hidden" name="featureId" value={feature.id} />
                  <Button type="submit" size="sm" variant="outline">
                    Resetuj
                  </Button>
                </form>
              ) : null}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
