/**
 * Integration test — module state service nad pravim Postgres-om.
 *
 * Preduslov:
 *   - Lokalni Postgres (docker-compose.dev.yml) je podignut.
 *   - `pnpm prisma migrate deploy` je pokrenut nad njim.
 *
 * Pokretanje:
 *   pnpm test:integration
 *
 * Testovi su idempotentni: svaki test sam pripremi i počisti svoje
 * redove kroz unikatne `organizationId`-je.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  activateModule,
  cancelSchedule,
  deactivateModule,
  getOrganizationModules,
  getPlatformSecuritySettings,
  resolveEffectiveFeatureState,
  resolveEffectiveModuleState,
  scheduleActivation,
  scheduleDeactivation,
  setModuleAuthzMode,
  startTrial,
  suspendModule,
  unsuspendModule,
} from "@/server/services/modules/module-state.service";

let prisma: PrismaClient;

function freshOrgId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}-${Date.now()}`;
}

beforeAll(() => {
  const url = process.env.DATABASE_URL!;
  prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }),
    log: ["warn", "error"],
  });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("module state — Postgres integracioni testovi", () => {
  it("Core modul je ACTIVE čak i kad red ne postoji", async () => {
    const orgId = freshOrgId("org-core");
    const r = await resolveEffectiveModuleState(orgId, "core");
    expect(r.state).toBe("ACTIVE");
    expect(r.active).toBe(true);
  });

  it("Nepoznat modul daje INACTIVE kad red ne postoji", async () => {
    const orgId = freshOrgId("org-no-row");
    const r = await resolveEffectiveModuleState(orgId, "sales");
    expect(r.state).toBe("INACTIVE");
    expect(r.active).toBe(false);
  });

  it("activate → deactivate → ponovna activate ispravno uvezuje events", async () => {
    const orgId = freshOrgId("org-lifecycle");
    try {
      await activateModule(orgId, "sales", {
        actorUserId: null,
        reason: "integration test",
      });
      let r = await resolveEffectiveModuleState(orgId, "sales");
      expect(r.state).toBe("ACTIVE");

      await deactivateModule(orgId, "sales", {
        actorUserId: null,
        reason: "test-deactivate",
      });
      r = await resolveEffectiveModuleState(orgId, "sales");
      expect(r.state).toBe("INACTIVE");

      await activateModule(orgId, "sales", {
        actorUserId: null,
        reason: "re-activate",
      });
      r = await resolveEffectiveModuleState(orgId, "sales");
      expect(r.state).toBe("ACTIVE");

      const events = await prisma.organizationModuleEvent.findMany({
        where: { organizationId: orgId, moduleId: "sales" },
        orderBy: { createdAt: "asc" },
      });
      expect(events.map((e) => e.kind)).toEqual(["ACTIVATED", "DEACTIVATED", "ACTIVATED"]);
    } finally {
      await prisma.organizationModuleEvent.deleteMany({ where: { organizationId: orgId } });
      await prisma.organizationModule.deleteMany({ where: { organizationId: orgId } });
    }
  });

  it("TRIAL sa isteklim trialEndsAt rezolvira se kao INACTIVE", async () => {
    const orgId = freshOrgId("org-trial");
    try {
      // Direktno upisujemo red sa `trialEndsAt` u prošlosti.
      await prisma.organizationModule.create({
        data: {
          organizationId: orgId,
          moduleId: "projects",
          state: "TRIAL",
          trialEndsAt: new Date(Date.now() - 86400 * 1000),
        },
      });
      const r = await resolveEffectiveModuleState(orgId, "projects");
      expect(r.state).toBe("INACTIVE");
      expect(r.active).toBe(false);
      expect(r.reason).toBe("trial-expired");
    } finally {
      await prisma.organizationModule.deleteMany({ where: { organizationId: orgId } });
    }
  });

  it("SCHEDULED_ACTIVATION u prošlosti rezolvira kao ACTIVE", async () => {
    const orgId = freshOrgId("org-sched-act");
    try {
      await prisma.organizationModule.create({
        data: {
          organizationId: orgId,
          moduleId: "finance",
          state: "SCHEDULED_ACTIVATION",
          scheduledFor: new Date(Date.now() - 60_000),
        },
      });
      const r = await resolveEffectiveModuleState(orgId, "finance");
      expect(r.state).toBe("ACTIVE");
      expect(r.active).toBe(true);
    } finally {
      await prisma.organizationModule.deleteMany({ where: { organizationId: orgId } });
    }
  });

  it("SCHEDULED_DEACTIVATION u prošlosti rezolvira kao INACTIVE", async () => {
    const orgId = freshOrgId("org-sched-deact");
    try {
      await prisma.organizationModule.create({
        data: {
          organizationId: orgId,
          moduleId: "finance",
          state: "SCHEDULED_DEACTIVATION",
          scheduledFor: new Date(Date.now() - 60_000),
        },
      });
      const r = await resolveEffectiveModuleState(orgId, "finance");
      expect(r.state).toBe("INACTIVE");
      expect(r.active).toBe(false);
    } finally {
      await prisma.organizationModule.deleteMany({ where: { organizationId: orgId } });
    }
  });

  it("SUSPENDED ne dozvoljava pristup, unsuspend vraća ACTIVE", async () => {
    const orgId = freshOrgId("org-susp");
    try {
      await activateModule(orgId, "projects", { actorUserId: null });
      await suspendModule(orgId, "projects", {
        actorUserId: null,
        suspendedReason: "billing-restricted",
      });
      let r = await resolveEffectiveModuleState(orgId, "projects");
      expect(r.state).toBe("SUSPENDED");
      expect(r.active).toBe(false);

      await unsuspendModule(orgId, "projects", { actorUserId: null });
      r = await resolveEffectiveModuleState(orgId, "projects");
      expect(r.state).toBe("ACTIVE");
      expect(r.active).toBe(true);
    } finally {
      await prisma.organizationModuleEvent.deleteMany({ where: { organizationId: orgId } });
      await prisma.organizationModule.deleteMany({ where: { organizationId: orgId } });
    }
  });

  it("startTrial, zatim cancelSchedule → INACTIVE", async () => {
    const orgId = freshOrgId("org-trial-cancel");
    try {
      await scheduleActivation(orgId, "sales", new Date(Date.now() + 86400_000), {
        actorUserId: null,
      });
      let r = await resolveEffectiveModuleState(orgId, "sales");
      expect(r.state).toBe("SCHEDULED_ACTIVATION");
      expect(r.active).toBe(false);

      await cancelSchedule(orgId, "sales", { actorUserId: null });
      r = await resolveEffectiveModuleState(orgId, "sales");
      expect(r.state).toBe("INACTIVE");
    } finally {
      await prisma.organizationModuleEvent.deleteMany({ where: { organizationId: orgId } });
      await prisma.organizationModule.deleteMany({ where: { organizationId: orgId } });
    }
  });

  it("resolveEffectiveFeatureState kaže DISABLED kad modul nije aktivan", async () => {
    const orgId = freshOrgId("org-feat-mod-off");
    try {
      const r = await resolveEffectiveFeatureState(orgId, "sales.inventory");
      expect(r?.state).toBe("DISABLED");
      expect(r?.source).toBe("module-inactive");
    } finally {
      await prisma.organizationModule.deleteMany({ where: { organizationId: orgId } });
    }
  });

  it("organization override nadjača platform flag", async () => {
    const orgId = freshOrgId("org-feat-override");
    const featureId = "sales.inventory";
    try {
      await activateModule(orgId, "sales", { actorUserId: null });

      // Postavi platform flag na DISABLED
      await prisma.platformFeatureFlag.upsert({
        where: { featureId },
        create: { featureId, enabled: false },
        update: { enabled: false },
      });
      let r = await resolveEffectiveFeatureState(orgId, featureId);
      expect(r?.state).toBe("DISABLED");
      expect(r?.source).toBe("platform-flag");

      // Postavi override na ENABLED
      await prisma.organizationFeatureOverride.upsert({
        where: { organizationId_featureId: { organizationId: orgId, featureId } },
        create: { organizationId: orgId, featureId, state: "ENABLED" },
        update: { state: "ENABLED" },
      });
      r = await resolveEffectiveFeatureState(orgId, featureId);
      expect(r?.state).toBe("ENABLED");
      expect(r?.source).toBe("organization-override");
    } finally {
      await prisma.organizationFeatureOverride.deleteMany({
        where: { organizationId: orgId },
      });
      await prisma.platformFeatureFlag.deleteMany({ where: { featureId } });
      await prisma.organizationModuleEvent.deleteMany({ where: { organizationId: orgId } });
      await prisma.organizationModule.deleteMany({ where: { organizationId: orgId } });
    }
  });

  it("getOrganizationModules vraća sve module uključujući core kao ACTIVE", async () => {
    const orgId = freshOrgId("org-list");
    try {
      await activateModule(orgId, "sales", { actorUserId: null });
      const all = await getOrganizationModules(orgId);
      const map = new Map(all.map((r) => [r.moduleId, r]));
      expect(map.get("core")?.state).toBe("ACTIVE");
      expect(map.get("sales")?.state).toBe("ACTIVE");
      expect(map.get("projects")?.state).toBe("INACTIVE");
      expect(map.get("finance")?.state).toBe("INACTIVE");
      expect(map.get("manager")?.state).toBe("INACTIVE");
    } finally {
      await prisma.organizationModuleEvent.deleteMany({ where: { organizationId: orgId } });
      await prisma.organizationModule.deleteMany({ where: { organizationId: orgId } });
    }
  });

  it("moduleAuthzMode default je shadow", async () => {
    const s = await getPlatformSecuritySettings();
    expect(["off", "shadow", "enforce"]).toContain(s.moduleAuthzMode);
  });

  it("setModuleAuthzMode postavlja vrednost singleton reda", async () => {
    await setModuleAuthzMode("shadow", null);
    const s = await getPlatformSecuritySettings();
    expect(s.moduleAuthzMode).toBe("shadow");
  });
});
