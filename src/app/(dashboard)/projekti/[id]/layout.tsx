import type { ReactNode } from "react";

import { ProjectTabs } from "@/features/projects/project-tabs";

/**
 * Faza 10 — zajednički tab bar za stranicu projekta.
 *
 * Svaka /projekti/[id]/<ruta> dobija isti tab bar. Podaci se ne učitavaju
 * ovde — svaki child ima svoj data flow — samo se zajednička navigacija
 * drži na jednom mestu.
 */
export default async function ProjectLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <div className="space-y-2">
      <ProjectTabs projectId={id} />
      <div>{children}</div>
    </div>
  );
}
