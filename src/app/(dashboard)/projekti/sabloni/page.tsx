import { requirePermission } from "@/server/permissions/require";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { listTemplatesForOrganization } from "@/server/services/projects/templates.service";

export default async function ProjectTemplatesPage() {
  const ctx = await requirePermission("project.read");
  const templates = await listTemplatesForOrganization(ctx.organization.organizationId);

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Šabloni projekata</h2>
        <p className="mt-1 text-sm text-neutral-600">
          Sistemski šablon je polazna tačka i ne može se brisati. Napravite
          sopstveni klon ako želite da menjate faze, korake ili stavke.
        </p>
      </div>

      {templates.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-neutral-500">
            Nema dostupnih šablona. Pokrenite{" "}
            <code>pnpm db:seed:project-template</code> na lokalnoj bazi da
            dodate sistemski šablon.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {templates.map((tpl) => (
            <Card key={tpl.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-2">
                <div>
                  <CardTitle className="text-base">{tpl.name}</CardTitle>
                  <div className="mt-1 text-xs text-neutral-500">
                    {tpl.description ?? "—"}
                  </div>
                </div>
                <div className="flex flex-col gap-1">
                  <Badge tone={tpl.kind === "SYSTEM" ? "info" : "success"}>
                    {tpl.kind === "SYSTEM" ? "sistemski" : "organizacijski"}
                  </Badge>
                  {tpl.isDefault ? (
                    <Badge tone="brand">podrazumevano</Badge>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent className="text-xs text-neutral-500">
                {tpl.phaseCount} faza · {tpl.stepCount} koraka
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
