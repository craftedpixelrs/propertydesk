import "server-only";
import { getJob, registerJob } from "@/server/jobs";
import { expireDueReservations } from "@/server/services/reservations.service";
import { expireStaleReservationRequests } from "@/server/services/reservations/reservation-requests.service";
import { runClientFollowUp } from "@/server/services/ops/client-followup";
import { runProjectDeadlineReminders } from "@/server/services/projects/process-reminders";
import { expireDueProtections } from "@/server/services/agencies/registrations.service";
import { notifyBuyerProtectionsExpiringSoon } from "@/server/services/agencies/protection-jobs";
import {
  markInstallmentsOverdue,
  notifyDueSoonInstallments,
} from "@/server/services/sales/installments-jobs";
import { notifyTrialsExpiring } from "@/server/services/subscriptions/jobs";
import { expireEndedSubscriptions } from "@/server/services/subscriptions/expire.service";
import { runBackupVerify } from "@/server/services/monitoring/backup-verify.service";
import { purgeExpiredDeletedDocuments } from "@/server/services/documents-purge.service";
import { generateMonthlyDuesForAllOrganizations } from "@/server/services/manager/dues.service";
import { drainOutbox } from "@/server/services/integrations/outbox.service";
// Side-effect import: registers all billing cron jobs into the shared registry.
import "@/server/services/billing/jobs/definitions";

/**
 * Registers all scheduled jobs exactly once. Importing this module has the
 * side effect of populating the job registry. The `/api/v1/jobs/[name]` route
 * imports it so the registry is warm before dispatching.
 *
 * Registration is guarded so hot-reload / repeated imports don't throw.
 */
function ensure(name: string, register: () => void): void {
  if (!getJob(name)) register();
}

ensure("expire-reservations", () =>
  registerJob({
    name: "expire-reservations",
    description:
      "Označava istekle odobrene rezervacije (expiresAt u prošlosti) i vraća jedinice u status 'Dostupno'.",
    suggestedCron: "*/15 * * * *",
    run: async () => {
      const { processed, errors } = await expireDueReservations();
      return { processed, updated: processed, errors };
    },
  }),
);

ensure("expire-reservation-requests", () =>
  registerJob({
    name: "expire-reservation-requests",
    description:
      "Ističe javne zahteve za rezervaciju kojima je prošao rok, bez čekanja da neko otvori listu.",
    suggestedCron: "*/15 * * * *",
    run: async () => {
      const { expired } = await expireStaleReservationRequests();
      return { processed: expired, updated: expired, errors: 0 };
    },
  }),
);

ensure("expire-buyer-protection", () =>
  registerJob({
    name: "expire-buyer-protection",
    description:
      "Označava istekle zaštićene registracije agencijskih kupaca (protectionEndsAt u prošlosti) kao EXPIRED.",
    suggestedCron: "0 * * * *",
    run: async () => {
      const { processed, errors } = await expireDueProtections();
      return { processed, updated: processed, errors };
    },
  }),
);

ensure("mark-installments-overdue", () =>
  registerJob({
    name: "mark-installments-overdue",
    description:
      "Prelazi rate sa isteklim rokom u status OVERDUE i propagira status plana plaćanja.",
    suggestedCron: "0 3 * * *",
    run: async () => {
      const { processed, errors } = await markInstallmentsOverdue();
      return { processed, updated: processed, errors };
    },
  }),
);

ensure("due-soon-notifications", () =>
  registerJob({
    name: "due-soon-notifications",
    description:
      "Obavesti odgovorne korisnike o ratama koje dospevaju u narednih 7 dana, kao i o kupcima čija zaštita ističe.",
    suggestedCron: "30 6 * * *",
    run: async () => {
      const [installments, protections, followUp] = await Promise.all([
        notifyDueSoonInstallments(),
        notifyBuyerProtectionsExpiringSoon(),
        runClientFollowUp(),
      ]);
      return {
        processed: installments.processed + protections.processed + followUp.processed,
        errors: installments.errors + protections.errors + followUp.errors,
        details: {
          installments,
          protections,
          followUp,
        },
      };
    },
  }),
);

ensure("project-deadline-reminders", () =>
  registerJob({
    name: "project-deadline-reminders",
    description:
      "Pravi zadatke za rokove iz toka projekta (do 7 dana unapred) i za istek dozvola (do 30 dana unapred). Idempotentan — isti rok ne pravi drugi zadatak.",
    suggestedCron: "15 7 * * *",
    run: async () => {
      const { processed, errors } = await runProjectDeadlineReminders();
      return { processed, updated: processed, errors };
    },
  }),
);

ensure("expire-subscriptions", () =>
  registerJob({
    name: "expire-subscriptions",
    description:
      "Istekli trial i istekli plaćeni periodi: pretplata EXPIRED/RESTRICTED, organizacija RESTRICTED (pristup se gasi).",
    suggestedCron: "15 4 * * *",
    run: async () => {
      const { processed, errors } = await expireEndedSubscriptions();
      return { processed, updated: processed, errors };
    },
  }),
);

ensure("trial-expiration-notifications", () =>
  registerJob({
    name: "trial-expiration-notifications",
    description:
      "Obavesti vlasnike organizacija čiji probni period ističe u narednih 7 dana. Istovremeno gasi već istekle trial/periode.",
    suggestedCron: "0 7 * * *",
    run: async () => {
      const expired = await expireEndedSubscriptions();
      const { processed, errors } = await notifyTrialsExpiring();
      return {
        processed: processed + expired.processed,
        updated: processed + expired.processed,
        errors: errors + expired.errors,
        details: { expired, notifications: { processed, errors } },
      };
    },
  }),
);

ensure("backup-verify", () =>
  registerJob({
    name: "backup-verify",
    description:
      "Nedeljna provera integriteta najsvežijeg pg_dump fajla. Beleži rezultat u system_health_check i šalje email upozorenje na 2 uzastopna neuspeha.",
    // Weekly, Sundays at 04:30 (server time). Runs after most nightly
    // backups have finished but before any Monday morning traffic.
    suggestedCron: "30 4 * * 0",
    run: async () => {
      const { outcome } = await runBackupVerify();
      return {
        processed: 1,
        updated: outcome.status === "OK" ? 1 : 0,
        errors: outcome.status === "FAIL" ? 1 : 0,
        details: {
          status: outcome.status,
          message: outcome.message,
          fileName: outcome.fileName,
          fileSize: outcome.fileSize,
        },
      };
    },
  }),
);

ensure("purge-deleted-documents", () =>
  registerJob({
    name: "purge-deleted-documents",
    description:
      "Briše sa storage-a (S3/local) objekte dokumenata koji su u aplikaciji obrisani pre 45 dana.",
    suggestedCron: "0 4 * * *",
    run: async () => {
      const { processed, errors } = await purgeExpiredDeletedDocuments();
      return { processed, updated: processed, errors };
    },
  }),
);

ensure("drain-module-outbox", () =>
  registerJob({
    name: "drain-module-outbox",
    description:
      "Faza 8: isporučuje outbox događaje između modula (sales/projects → finance, itd.). Handler mora biti registrovan; nedostajući → SKIPPED. Idempotentan po idempotencyKey.",
    suggestedCron: "* * * * *",
    run: async () => {
      const { processed, delivered, failed, skipped } = await drainOutbox({
        batchSize: 100,
      });
      return {
        processed,
        updated: delivered,
        errors: failed,
        details: { delivered, failed, skipped },
      };
    },
  }),
);

ensure("manager-generate-dues", () =>
  registerJob({
    name: "manager-generate-dues",
    description:
      "Prvog u mesecu generiše mesečna zaduženja (zajedničku taksu) za sve aktivne zgrade svih MANAGER organizacija. Idempotentan - postojeća zaduženja za isti period se preskaču.",
    // Run on the 1st of every month at 02:00 UTC. Admins can trigger it
    // manually from the jobs page any time to catch up missed periods.
    suggestedCron: "0 2 1 * *",
    run: async () => {
      const { processed, created, errors } = await generateMonthlyDuesForAllOrganizations();
      return { processed, updated: created, errors };
    },
  }),
);
