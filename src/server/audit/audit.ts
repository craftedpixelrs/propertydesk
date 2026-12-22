import "server-only";
import { headers } from "next/headers";
import { prisma } from "@/server/db/prisma";
import { logger } from "@/server/logger";
import type { Prisma } from "@prisma/client";

/**
 * Audit trail service.
 *
 * `AuditLog` records are conceptually immutable. This module intentionally
 * exposes only a `record()` function - there is no `update`, `delete`, or
 * `patch`. Application code has no path to mutate audit rows.
 */

export type AuditAction =
  // Authentication / accounts
  | "auth.sign_in"
  | "auth.sign_out"
  | "auth.password_reset_request"
  | "auth.password_reset_complete"
  | "auth.email_verified"
  | "auth.account_deactivated"
  | "auth.account_locked"
  | "auth.account_suspended"
  | "auth.account_unlocked"
  | "auth.profile_updated"
  | "auth.password_changed"
  | "auth.email_change_requested"
  // Organizations & tenancy
  | "organization.created"
  | "organization.updated"
  | "organization.suspended"
  | "organization.reactivated"
  | "organization.closed"
  | "organization.exported"
  | "organization.member_invited"
  | "organization.invitee_registered"
  | "organization.member_joined"
  | "organization.member_role_updated"
  | "organization.member_removed"
  | "organization.member_deactivated"
  | "organization.member_reactivated"
  // Platform administration
  | "platform.impersonation_started"
  | "platform.impersonation_stopped"
  | "platform.user_created"
  | "platform.user_updated"
  | "platform.user_banned"
  | "platform.user_unbanned"
  | "platform.plan_created"
  | "platform.plan_updated"
  | "platform.plan_deleted"
  | "platform.plan_archived"
  | "platform.plan_restored"
  | "platform.subscription_updated"
  | "role_override.set"
  | "role_override.reset"
  // Inventory & projects
  | "project.created"
  | "project.updated"
  | "project.deleted"
  | "project.archived"
  | "project.restored"
  | "building.created"
  | "building.updated"
  | "building.deleted"
  | "entrance.created"
  | "entrance.updated"
  | "entrance.deleted"
  | "floor.created"
  | "floor.updated"
  | "floor.deleted"
  | "unit.created"
  | "unit.updated"
  | "unit.price_changed"
  | "unit.status_changed"
  | "unit.archived"
  | "unit.restored"
  | "unit.imported"
  | "unit.exported"
  | "unit.import_batch"
  | "unit.bulk_updated"
  // CRM
  | "buyer.created"
  | "buyer.updated"
  | "buyer.assigned"
  | "buyer.archived"
  | "buyer.anonymized"
  | "task.created"
  | "task.updated"
  | "task.completed"
  | "activity.recorded"
  // Reservations & sales
  | "reservation.created"
  | "reservation.approved"
  | "reservation.rejected"
  | "reservation.canceled"
  | "reservation.expired"
  | "reservation.converted"
  | "sale.created"
  | "sale.updated"
  | "sale.status_changed"
  | "sale.canceled"
  | "payment_plan.created"
  | "payment_plan.updated"
  | "payment_plan.canceled"
  | "payment_plan.installment_added"
  | "payment_plan_template.created"
  | "payment_plan_template.updated"
  | "payment_plan_template.deleted"
  | "payment.created"
  | "payment.recorded"
  | "payment.reversed"
  // Agencies & commissions
  | "agency.connection_invited"
  | "agency.connection_accepted"
  | "agency.connection_suspended"
  | "agency.connection_terminated"
  | "agency.project_access_granted"
  | "agency.project_access_revoked"
  | "agency.buyer_registered"
  | "agency.self_registered"
  | "agency.verification_set"
  | "agency.connection_request_created"
  | "agency.connection_request_canceled"
  | "agency.connection_request_accepted"
  | "agency.connection_request_rejected"
  | "agency.buyer_registration_approved"
  | "agency.buyer_registration_rejected"
  | "commission.calculated"
  | "commission.approved"
  | "commission.invoiced"
  | "commission.paid"
  | "commission.adjusted"
  | "commission.canceled"
  // Documents
  | "document.uploaded"
  | "document.visibility_changed"
  | "document.deleted"
  | "document.storage_purged"
  // Comments
  | "comment.created"
  | "comment.deleted"
  // Billing - SaaS invoicing / subscriptions / payments
  | "billing.global_settings_updated"
  | "billing.org_settings_updated"
  | "billing.company_profile_updated"
  | "billing.bank_account_created"
  | "billing.bank_account_updated"
  | "billing.bank_account_deactivated"
  | "billing.plan_created"
  | "billing.plan_updated"
  | "billing.plan_archived"
  | "billing.subscription_created"
  | "billing.subscription_activated"
  | "billing.subscription_plan_changed"
  | "billing.subscription_cycle_changed"
  | "billing.subscription_price_changed"
  | "billing.subscription_trial_extended"
  | "billing.subscription_extended"
  | "billing.subscription_expired"
  | "billing.subscription_restricted"
  | "billing.subscription_suspended"
  | "billing.subscription_canceled"
  | "billing.subscription_reactivated"
  | "billing.invoice_created"
  | "billing.invoice_updated"
  | "billing.invoice_issued"
  | "billing.invoice_sent"
  | "billing.invoice_canceled"
  | "billing.invoice_voided"
  | "billing.invoice_marked_paid"
  | "billing.invoice_pdf_generated"
  | "billing.payment_recorded"
  | "billing.payment_allocated"
  | "billing.payment_reversed"
  | "billing.bank_statement_imported"
  | "billing.bank_statement_transaction_matched"
  | "billing.bank_statement_transaction_ignored"
  | "billing.reminder_sent"
  | "billing.overdue_transition"
  | "billing.sef_submitted"
  | "billing.sef_retry"
  | "billing.job_run"
  | "billing.email_template_updated"
  | "billing.email_template_test_sent"
  | "billing.exchange_rate_created"
  | "billing.exchange_rate_deleted"
  // Faza 8 - v1 launch closer
  | "sale_contract_template.created"
  | "sale_contract_template.updated"
  | "sale_contract_template.deleted"
  | "sale.contract_generated"
  | "sale.contract_sent"
  | "sale.contract_signed"
  | "sale.contract_canceled"
  | "sale.settlement_line_added"
  | "sale.settlement_line_removed"
  | "sale.handover_saved"
  | "sale.handover_completed"
  | "organization.message_templates_saved"
  | "organization.viber_updated"
  | "organization.viber_tested"
  | "reservation_request.created"
  | "reservation_request.confirmed"
  | "reservation_request.declined"
  | "reservation_request.expired"
  | "project.costs_updated"
  | "project.cloned"
  // Tok projekta (19 koraka u 5 faza od kupovine lokacije do klauzula kupcima).
  | "project.process_started"
  | "project.step_created"
  | "project.step_updated"
  | "project.step_deleted"
  | "project.step_item_added"
  | "project.step_item_updated"
  | "project.step_item_deleted"
  | "project.phase_submitted"
  | "project.phase_approved"
  | "project.phase_returned"
  | "project.phase_reopened"
  | "project.party_created"
  | "project.party_updated"
  | "project.party_deleted"
  | "project.expense_created"
  | "project.expense_updated"
  | "project.expense_deleted"
  | "project.expense_payment_created"
  | "project.expense_payment_updated"
  | "project.expense_payment_deleted"
  | "project.parcel_created"
  | "project.parcel_updated"
  | "project.parcel_deleted"
  | "project.land_deal_created"
  | "project.land_deal_updated"
  | "project.land_deal_deleted"
  | "project.land_deal_swap_added"
  | "project.land_deal_swap_updated"
  | "project.land_deal_swap_removed"
  | "project.microsite_toggled"
  | "buyer.kyc_updated"
  | "share_link.created"
  | "share_link.revoked"
  | "agency.referral_generated"
  | "agency.referral_rotated"
  | "document.shared"
  | "document.share_revoked"
  | "document.set_cover"
  | "document.reordered"
  | "onboarding.dismissed"
  | "onboarding.resurfaced"
  | "sale.tax_updated"
  | "sale.process_dates_updated"
  | "system.backup_verified"
  | "system.backup_verify_failed"
  // Property Desk internal team + marketing pipeline
  | "property_desk_team.member_added"
  | "property_desk_team.member_updated"
  | "property_desk_team.member_removed"
  | "marketing_lead.created"
  | "marketing_lead.updated"
  | "marketing_lead.stage_changed"
  | "marketing_lead.reopened"
  | "marketing_lead.assigned"
  | "marketing_lead.converted"
  | "marketing_lead.bulk_updated"
  // Faza 11 - Upravnici zgrada (building managers)
  | "manager.building_created"
  | "manager.building_updated"
  | "manager.building_archived"
  | "manager.building_restored"
  | "manager.entrance_created"
  | "manager.entrance_updated"
  | "manager.unit_created"
  | "manager.unit_updated"
  | "manager.unit_archived"
  | "manager.person_created"
  | "manager.person_updated"
  | "manager.ownership_assigned"
  | "manager.ownership_ended"
  | "manager.tariff_created"
  | "manager.tariff_updated"
  | "manager.dues_generated"
  | "manager.dues_payment_recorded"
  | "manager.dues_payment_reversed"
  | "manager.dues_reminder_sent"
  | "manager.dues_reminders_sent"
  | "manager.dues_writeoff"
  | "manager.dues_charge_written_off"
  | "manager.dues_adjustment_created"
  | "manager.dues_bank_statement_imported"
  | "manager.ticket_created"
  | "manager.ticket_updated"
  | "manager.ticket_status_changed"
  | "manager.ticket_work_logged"
  | "manager.ticket_closed"
  | "manager.expense_created"
  | "manager.supplier_created"
  | "manager.supplier_updated"
  | "manager.notice_created"
  | "manager.notice_published"
  | "manager.assembly_created"
  | "manager.assembly_updated"
  | "manager.assembly_voting_opened"
  | "manager.assembly_voting_closed"
  | "manager.assembly_canceled"
  | "manager.assembly_attendance_recorded"
  | "manager.agenda_item_added"
  | "manager.agenda_item_removed"
  | "manager.vote_cast"
  | "manager.minutes_generated"
  | "manager.resident_invited"
  | "manager.resident_accepted"
  | "manager.resident_revoked"
  | "manager.handover_requested"
  | "manager.handover_accepted"
  | "manager.handover_rejected"
  | "manager.handover_canceled"
  | "manager.import_batch"
  // Faza 2-5: modularna platforma (module/feature state management)
  | "platform.module_activated"
  | "platform.module_deactivated"
  | "platform.module_suspended"
  | "platform.module_unsuspended"
  | "platform.module_trial_started"
  | "platform.module_scheduled"
  | "platform.module_schedule_canceled"
  | "platform.feature_override_set"
  | "platform.feature_override_cleared"
  | "platform.rollback_triggered"
  // Faza 3: modularni pipeline shadow deny
  | "module.shadow_deny"
  | "feature.shadow_deny";

export interface RecordAuditInput {
  action: AuditAction;
  entityType: string;
  entityId?: string | null;
  organizationId?: string | null;
  actorUserId?: string | null;
  impersonatedByUserId?: string | null;
  previousValues?: unknown;
  newValues?: unknown;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/**
 * Fields that must never be persisted in the audit trail even if callers
 * accidentally pass them via `previousValues` / `newValues`.
 */
const REDACTED_FIELDS = new Set([
  "password",
  "passwordHash",
  "hashedPassword",
  "resetToken",
  "verificationToken",
  "accessToken",
  "refreshToken",
  "idToken",
  "sessionToken",
  "smtpPassword",
  "apiKey",
  "secret",
]);

export function redactSensitive<T>(value: T): T {
  if (value == null) return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitive(item)) as unknown as T;
  }
  if (typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (REDACTED_FIELDS.has(k)) {
      out[k] = "[REDACTED]";
    } else if (v && typeof v === "object") {
      out[k] = redactSensitive(v);
    } else {
      out[k] = v;
    }
  }
  return out as T;
}

export async function recordAudit(input: RecordAuditInput): Promise<void> {
  try {
    // Best-effort IP + UA capture from the request headers when the caller
    // didn't supply them explicitly.
    let ipAddress = input.ipAddress ?? null;
    let userAgent = input.userAgent ?? null;
    if (ipAddress == null || userAgent == null) {
      try {
        const hdrs = await headers();
        ipAddress ??=
          hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ?? hdrs.get("x-real-ip") ?? null;
        userAgent ??= hdrs.get("user-agent") ?? null;
      } catch {
        // headers() is only available inside a request scope; ignore otherwise.
      }
    }

    await prisma.auditLog.create({
      data: {
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        organizationId: input.organizationId ?? null,
        actorUserId: input.actorUserId ?? null,
        impersonatedByUserId: input.impersonatedByUserId ?? null,
        previousValues:
          (redactSensitive(input.previousValues) as Prisma.InputJsonValue) ?? undefined,
        newValues: (redactSensitive(input.newValues) as Prisma.InputJsonValue) ?? undefined,
        metadata: (input.metadata as Prisma.InputJsonValue) ?? undefined,
        ipAddress,
        userAgent,
      },
    });
  } catch (err) {
    // Audit failures must never break the calling operation but must be
    // loudly logged so operators can investigate.
    logger.error("audit.record_failed", {
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? undefined,
      error: (err as Error)?.message,
    });
  }
}
