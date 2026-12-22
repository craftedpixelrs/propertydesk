# Permission Matrix

Mapiranje svih permisija (`resource.action`) na modul i feature koji ih
"čuvaju". Permisije su definisane u
`src/server/permissions/access-control.ts`; uloge koje ih dobijaju su u
`src/server/permissions/roles.ts`. Modul/feature mapiranje je u
manifestu svakog modula.

Normativni izvor je kod. Ovaj dokument prati stanje posle Faze 3.

## 1. Legenda

- **Core** permisija pripada `core` modulu i uvek prolazi modularnu
  proveru (core modul je uvek ACTIVE).
- **Deljena** permisija pripada dvama ili više modula. Pipeline
  prolazi ako je BAR JEDAN modul ACTIVE i feature ENABLED.
- "Organization-type-restricted" u koloni *Napomena* znači da je
  pristup dodatno gatovan kroz `applicableTypes` manifesta (npr.
  `manager.*` je samo za MANAGER tip organizacije — ne i kroz pipeline,
  nego kroz uloge koje te permisije uopšte dobijaju).

## 2. Core permisije

| Permisija | Feature | Napomena |
|---|---|---|
| `organization.manage` | `core.organization` | |
| `organization.read` | `core.organization` | |
| `organization.members:manage` | `core.organization` | |
| `organization.suspend` | `core.organization` | SUPER_ADMIN / vlasnik |
| `organization.export` | `core.organization` | dozvoljeno i u RESTRICTED |
| `organization.templates` | `core.organization` | |
| `organization.viber` | `core.viber-notifications` | opt-in po tenantu |
| `audit.read` | `core.audit` | |
| `document.read` | `core.documents-library` | tenant library |
| `document.manage` | `core.documents-library` | tenant library |
| `report.read` | `core.reports` | |
| `billing.read` | `core.tenant-billing-viewer` | tenant read-only |
| `billing.subscription.read` | `core.tenant-billing-viewer` | |
| `billing.invoice.read` | `core.tenant-billing-viewer` | |
| `billing.payment.read` | `core.tenant-billing-viewer` | |
| `billing.settings.manage` | `core.platform-billing` | SUPER_ADMIN |
| `billing.plan.manage` | `core.platform-billing` | SUPER_ADMIN |
| `billing.subscription.manage` | `core.platform-billing` | SUPER_ADMIN |
| `billing.invoice.manage` | `core.platform-billing` | SUPER_ADMIN |
| `billing.invoice.cancel` | `core.platform-billing` | SUPER_ADMIN |
| `billing.payment.record` | `core.platform-billing` | SUPER_ADMIN |
| `billing.payment.reverse` | `core.platform-billing` | SUPER_ADMIN |
| `billing.bankstatement.import` | `core.platform-billing` | SUPER_ADMIN |
| `billing.bankstatement.review` | `core.platform-billing` | SUPER_ADMIN |
| `billing.sef.manage` | `core.platform-billing` | SUPER_ADMIN |
| `billing.jobs.run` | `core.platform-billing` | SUPER_ADMIN |
| `billing.template.manage` | `core.platform-billing` | SUPER_ADMIN |
| `billing.profile.manage` | `core.platform-billing` | SUPER_ADMIN |
| `billing.bankaccount.manage` | `core.platform-billing` | SUPER_ADMIN |
| `platform.organization:manage` | `core.platform-admin` | SUPER_ADMIN |
| `platform.impersonate` | `core.platform-admin` | SUPER_ADMIN |
| `platform.user:manage` | `core.platform-admin` | SUPER_ADMIN |
| `user.*` | `core.user-admin-tools` | Better Auth admin plugin |
| `session.*` | `core.user-admin-tools` | Better Auth admin plugin |
| `invitation.create` | `core.organization` | |
| `invitation.cancel` | `core.organization` | |
| `member.create` | `core.organization` | |
| `member.update` | `core.organization` | |
| `member.delete` | `core.organization` | |

## 3. Sales permisije

| Permisija | Feature | Napomena |
|---|---|---|
| `project.create` | `sales.projects` | |
| `project.read` | `sales.projects` | |
| `project.update` | `sales.projects` | |
| `project.delete` | `sales.projects` | |
| `project.archive` | `sales.projects` | |
| `project.handover_manager` | `sales.handover-to-manager` | cross-module |
| `inventory.read` | `sales.inventory` | |
| `inventory.manage` | `sales.inventory` | |
| `inventory.price` | `sales.inventory` | |
| `inventory.status` | `sales.inventory` | |
| `inventory.reopen_sold` | `sales.inventory` | |
| `inventory.import` | `sales.inventory` | |
| `inventory.export` | `sales.inventory` | |
| `inventory.bulk` | `sales.inventory` | |
| `lead.read` | `sales.leads` | |
| `lead.manage` | `sales.leads` | |
| `buyer.anonymize` | `sales.leads` | GDPR |
| `reservation.read` | `sales.reservations` | |
| `reservation.create` | `sales.reservations` | |
| `reservation.approve` | `sales.reservations` | |
| `reservation.cancel` | `sales.reservations` | |
| `sale.read` | `sales.deals` | |
| `sale.manage` | `sales.deals` | |
| `sale.dossier` | `sales.deals` | |
| `sale.handover` | `sales.deals` | |
| `sale.buyer_link` | `sales.deals` | |
| `sale.settlement` | `sales.deals` | |
| `payment.read` | `sales.payments` | |
| `payment.manage` | `sales.payments` | |
| `agency.read` | `sales.agencies` | |
| `agency.manage` | `sales.agencies` | |
| `agency.customer:register` | `sales.agencies` | |
| `commission.read` | `sales.commissions` | |
| `commission.manage` | `sales.commissions` | |
| `commission.statement` | `sales.commissions` | |

## 4. Projects permisije

| Permisija | Feature | Napomena |
|---|---|---|
| `project.process` | `projects.process` | |
| `project.phase_submit` | `projects.phase-approval` | |
| `project.phase_approve` | `projects.phase-approval` | |
| `project.costs` | `projects.costs` **i** `finance.cost-book-viewer` | **DELJENO** |

## 5. Finance permisije

| Permisija | Feature | Napomena |
|---|---|---|
| `project.costs` | `finance.cost-book-viewer` **i** `projects.costs` | **DELJENO** |

(Nove permisije se dodaju u Fazi 7: `finance.budget.*`,
`finance.invoice.*`, `finance.loan.*`, itd.)

## 6. Manager permisije

Svaka organizacija tipa MANAGER dobija ove permisije kroz MANAGER
uloge (`MANAGER_OWNER`, `MANAGER_ADMIN`, `MANAGER_ACCOUNTANT`, itd.).
Investitorske/agencijske uloge NE smeju da ih dobiju.

| Permisija | Feature | Napomena |
|---|---|---|
| `building.read` | `manager.buildings` | MANAGER |
| `building.manage` | `manager.buildings` | MANAGER |
| `building.import` | `manager.buildings` | MANAGER |
| `building.handover` | `manager.buildings` | MANAGER |
| `dues.read` | `manager.dues` | MANAGER |
| `dues.tariff.manage` | `manager.dues` | MANAGER |
| `dues.generate` | `manager.dues` | MANAGER |
| `dues.payment.record` | `manager.dues` | MANAGER |
| `dues.payment.reverse` | `manager.dues` | MANAGER |
| `dues.bankstatement.import` | `manager.dues` | MANAGER |
| `dues.invoice.send` | `manager.dues` | MANAGER |
| `dues.reminder.send` | `manager.dues` | MANAGER |
| `dues.writeoff` | `manager.dues` | MANAGER |
| `ticket.read` | `manager.tickets` | MANAGER |
| `ticket.manage` | `manager.tickets` | MANAGER |
| `ticket.close` | `manager.tickets` | MANAGER |
| `assembly.read` | `manager.assemblies` | MANAGER |
| `assembly.manage` | `manager.assemblies` | MANAGER |
| `assembly.vote.cast` | `manager.assemblies` | MANAGER |
| `assembly.minutes.generate` | `manager.assemblies` | MANAGER |
| `notice.read` | `manager.notices` | MANAGER |
| `notice.manage` | `manager.notices` | MANAGER |
| `resident.read` | `manager.residents` | MANAGER |
| `resident.manage` | `manager.residents` | MANAGER |

## 7. Permisije koje pipeline NE proverava kroz module

Nekoliko permisija je definisano u sistemu ali ih pipeline ne mapira na
modul:

- `pd_*` (Property Desk CRM internal) — Property Desk tim radi u
  `/platforma/pd-*` rutama koje su pod `isSuperAdmin + teamRole`
  kontrolom, ne kroz manifest.
- `audit.read` je u Core i radi za svaku organizaciju.

Ovakve permisije ne gube pristup kad je bilo koji komercijalni modul
INACTIVE (jer pipeline ne pronađe mapping i log-uje warning).

## 8. Shadow mode izveštaj

Kad je `moduleAuthzMode = "shadow"`, `audit_log` tabela beleži svaku
odluku koja bi bila odbijena u `enforce` modu. Operater može da
proveri "koliko bih tenant-a slomio ako prebacim na enforce":

```sql
SELECT metadata->>'wouldThrow' AS reason,
       metadata->>'moduleId' AS module_id,
       COUNT(*) AS shadow_denies
  FROM audit_log
 WHERE action = 'module.shadow_deny'
   AND "createdAt" > NOW() - INTERVAL '7 days'
 GROUP BY 1, 2
 ORDER BY 3 DESC;
```

Prazna lista posle 7 dana = bezbedno za prebacivanje na `enforce`.

## 9. Testovi koji čuvaju matricu

- `src/modules/registry/registry.test.ts` — svaka permisija u manifestu
  rezolvuje se u modul.
- `src/tests/modules/route-coverage.test.ts` — svaka `route.ts` ima
  authz marker ili je u `PUBLIC_ROUTE_PATHS`.
- (Faza 3) `src/tests/integration/modules/*.test.ts` — pravi Postgres,
  activation / deactivation / reactivation efektivno menja odluku.

## 10. Dodavanje nove permisije

1. Dodati u `permissionStatement` (`src/server/permissions/access-control.ts`).
2. Dodati u role-mapu (`roles.ts`) za sve uloge koje dobijaju.
3. Dodati u relevantan feature u manifestu modula.
4. Ako je permisija deljena, navesti je u oba manifesta.
5. Ažurirati ovaj dokument.
6. Pokrenuti testove — `registry.test.ts` i `route-coverage.test.ts`
   će validirati celu matricu.
