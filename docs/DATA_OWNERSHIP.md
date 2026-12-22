# Vlasništvo podataka — PropertyDesk moduli

Ovaj dokument definiše **ko piše, ko čita** i šta se dešava pri
aktivaciji/deaktivaciji modula. Pravila su normativna — svaki servis
mora da ih poštuje. Konflikte razrešava source-of-truth kolona.

## 1. Terminologija

- **Vlasnički modul (Owner):** jedini modul sa pravom pisanja (CREATE/
  UPDATE/DELETE). Ostali moduli čitaju kroz ugovor.
- **Source of truth:** red u tabeli koji se smatra autoritativnim.
- **Dozvoljene operacije:** READ/CREATE/UPDATE/DELETE po modulu.
- **Referenca:** čuvanje stabilnog ID-ja bez kopiranja podataka.
- **Materijalizacija:** kopiranje snapshot-a (kao denormalizacija)
  sa izvornim ID-jem radi performansi ili istorijske tačnosti.

## 2. Matrica vlasništva (poslovni entiteti)

### Core (dostupan uvek)

| Entitet | Owner | Čitači |
| --- | --- | --- |
| `Organization`, `OrganizationProfile` | Core | svi |
| `Member`, `Invitation` | Core | svi |
| `User`, `Session`, `Account` | Core | svi |
| `Project` (osnovna polja: id, code, name, slug, address, status, dates) | Core | svi |
| `Project.landCost..otherCost`, `budgetNote` | Finance (migracija) | Finance |
| `Project.publicMicrositeEnabled/Slug`, `salesStartDate`, `networkCatalogEnabled` | Sales | Sales |
| `Building`, `Entrance`, `Floor`, `FloorPlanArea` | Sales | Projects (za building reference na koraku) |
| `Document`, `DocumentShare` | Core | svi — kategorija označava modul |
| `Comment` | Core | svi — entityType filter |
| `AuditLog` | Core | Super Admin + Core |
| `Notification` | Core | svi — kategorija modul |
| `ProjectParty` (partneri, kontakti) | Core (promovisano iz Projects) | Projects, Finance |
| `ShareLink` | Sales | Sales |
| `Task` (opšti) | Core | svi |
| `Activity` (buyer CRM) | Sales | Sales |

### Sales

| Entitet | Owner | Čitači |
| --- | --- | --- |
| `Unit`, `UnitRoom`, `UnitPriceHistory`, `UnitStatusHistory` | Sales | Projects (ref za swap), Finance (ref za prihod) |
| `Buyer`, `BuyerKycChecklist`, `BuyerInterest` | Sales | — |
| `Reservation`, `ReservationStatusHistory`, `ReservationRequest` | Sales | — |
| `Sale`, `SaleStatusHistory`, `SaleSettlementLine`, `SaleHandover` | Sales | Finance (ugovor za prihod/potraživanja), Manager (handover) |
| `PaymentPlan`, `PaymentInstallment` | Sales | Finance (ugovor) |
| `PaymentPlanTemplate`, `PaymentPlanTemplateItem` | Sales | — |
| `SaleContractTemplate` | Sales | — |
| `Payment` (kupca) | Sales | Finance (ugovor) |
| `Commission` | Sales | Finance (ugovor za isplate) |
| `AgencyConnection`, `AgencyProjectAccess`, `AgencyUnitAccessOverride`, `AgencyConnectionRequest`, `AgencyBuyerRegistration`, `AgencyCommissionRule` | Sales | — |
| `BuyerNotice`, `OrganizationViber`, `OrgMessageTemplate` | Sales | — |

### Projects

| Entitet | Owner | Čitači |
| --- | --- | --- |
| `ProjectStep`, `ProjectStepItem`, `ProjectPhase` | Projects | Finance (ugovor za phase→expense), Sales (za `credit-docs`/`clauses` korake) |
| `ProcessTemplate`, `ProcessTemplatePhase`, `ProcessTemplateStep`, `ProcessTemplateItem` (novi) | Projects | — |
| `ProjectParcel`, `LandSellerDeal`, `LandDealUnitSwap` | Projects | Finance (ugovor za cash payment linking) |
| `ProjectDefect` (novi, Faza 6) | Projects | Sales (za reklamacije) |

### Finance

| Entitet | Owner | Čitači |
| --- | --- | --- |
| `ProjectExpense` + nove kolone (`plannedAmount`, `approvalStatus`, `costCenterId`) | Finance | Projects (čita sume kroz ugovor) |
| `ProjectExpensePayment` | Finance | — |
| `FinanceBudget`, `FinanceCostCenter`, `FinanceCategory` (novi) | Finance | — |
| `FinanceInvoice` (izlazne fakture tenanta), `FinanceObligation` (novi) | Finance | — |
| `FinanceLoan`, `FinanceLoanInstallment` (novi) | Finance | — |

### Manager

| Entitet | Owner | Čitači |
| --- | --- | --- |
| `ManagedBuilding`, `ManagedUnit`, `BuildingPerson`, `UnitOwnership` ... | Manager | Sales (samo `BuildingHandoverRequest` tok) |
| `DuesCharge`, `DuesPayment`, `DuesTariff`, `DuesAdjustment`, `DuesReminderLog` | Manager | — |
| `MaintenanceTicket`, `MaintenanceWorkEntry`, `MaintenanceTicketHistory` | Manager | — |
| `Supplier` (manager), `BuildingExpense`, `Assembly`, `BuildingNotice`, `ResidentAccess` | Manager | — |

### Platform (Super Admin)

| Entitet | Owner | Čitači |
| --- | --- | --- |
| `SaaSPlan`, `OrganizationSubscription` | Platform | svi |
| `Invoice` (SaaS → tenant) | Platform | tenant samo svoje |
| `PlatformSecuritySettings`, `GlobalBillingSettings` | Platform | svi |

## 3. Pravila zaštite od duplikata

### Pravilo 1: jedan red, jedan vlasnik

Nijedan modul ne sme da upiše u polje čiji vlasnik je drugi modul.
Primer: Finance **ne piše** `Sale.finalPrice` — čita ga kroz ugovor.

### Pravilo 2: stabilan idempotency key

Integracija koja prenosi podatke iz izvora u cilj mora imati
`idempotencyKey = (organizationId, sourceModule, type, externalId)`.
Taj ključ je UNIQUE u `integration_outbox`. Ponovno slanje istog
ključa ne pravi duplikat.

Primer za Sales → Finance payment sync:

```
idempotencyKey = "org_abc:sales:Payment:pay_123"
```

### Pravilo 3: svi iznosi su Decimal

Nikad Float. Core funkcija `moneyToString(Decimal)` + `stringToMoney`
koristi se na granici između modula.

### Pravilo 4: optimistic lock za mutacije preko modula

Svaka tabela koja se može menjati iz više modula (preko ugovora)
mora imati `version Int @default(0)`. Sve `UPDATE` moraju imati
`WHERE version = ?` klauzulu.

### Pravilo 5: idempotentan write kroz ugovor

Kad Finance pozove Sales ugovor za `syncPaymentToFinance(paymentId)`,
funkcija mora biti idempotentna — ponovni poziv ne menja ništa.

## 4. Ponašanje pri deaktivaciji

### Deaktivacija modula ne sme da pokrene:

- Brisanje tabela (čak ni tabela koje samo taj modul koristi).
- Brisanje redova.
- Cascade delete povezanih poslovnih podataka.
- Nepovratne migracije.

### Deaktivacija modula **pokreće**:

- Autorizacioni pipeline vraća 403 za sve rute tog modula.
- Navigacija skriva stavke modula.
- Dashboard kartice modula se ne prikazuju.
- Poslovi modula se preskaču za tu organizaciju (ne za ceo
  sistem).
- Integracije koje zavise od tog modula idu u `INACTIVE` stanje;
  outbox ostaje, ponavljanje posle reaktivacije.
- Pozadinski outbox radnik pauzira stavke za tu organizaciju.
- Share linkovi i javne rute modula vraćaju 404.
- Pretraga ignoriše modul.
- Audit log beleži `organization_module.deactivated`.

### Deaktivacija modula **ne dodiruje**:

- Postojeće Document redove (biblioteka ostaje, ali kategorije
  modula ne vidi iz UI).
- Postojeće Comment redove.
- Postojeće AuditLog redove (nikad se ne briše).
- Postojeće Notifications.
- Materijalizovane reference u drugim modulima (`Sale.projectId`
  i dalje referencira Core projekat).

## 5. Ponašanje pri reaktivaciji

- Modul se vraća u `ACTIVE`. `activatedAt` se upisuje. Prethodni
  `deactivatedAt` ostaje u istoriji event-a.
- Integracije ostaju **isključene** dok ih operater ne uključi
  ručno (nema automatskog uključivanja).
- Outbox radnik pokupi stavke sa `nextAttemptAt < now()`.
- **Nema automatskog duplikata.** Reconciliation posao je
  idempotentan:
  - Za Sales → Finance: za svaki `Payment` bez
    `IntegrationOutbox` reda sa SUCCESS, pokreće se
    `ensureFinanceEcho(paymentId)` — upisuje outbox red sa stabilnim
    ključem; ako Finance red već postoji (isti ključ), skipuje se.
  - Za Projects → Finance: za svaku fazu bez linkovanih expense-a,
    ne pravi se nikakav red automatski (Finance ne izmišlja troškove).

## 6. Scenariji iz specifikacije

### Scenario A: Sales deaktiviran, Projects aktivan

- `Sale`, `Reservation`, `Payment`, `Buyer` redovi ostaju u bazi.
- Rute `/api/v1/sales`, `/api/v1/reservations`, `/api/v1/payments`
  vraćaju 403.
- Stranice `/prodaje`, `/rezervacije`, `/uplate` skrivene iz nav-a;
  direktan URL redirectuje na `/dashboard`.
- Projects modul nastavlja da radi.
- Projects koraci `credit-docs` i `clauses` — koji danas čitaju
  `Sale.creditDocsSentAt` i `Sale.clauseIssuedAt` — rade kroz
  `sales-to-projects` ugovor. Ugovor vraća **cached snapshot** ako
  je Sales INACTIVE, ili prazan status (korak ostaje NOT_STARTED).
  Istorija (ranije unesene datume) ostaje vidljiva kao
  "poslednja poznata vrednost".
- Agencijski portal (ako je org ima) prestaje da radi za Sales
  stvari; sopstveni registracijski red se prikazuje read-only.

### Scenario B: Finance deaktiviran, Sales i Projects aktivni

- `ProjectExpense`, `ProjectExpensePayment`, `FinanceBudget` redovi
  ostaju.
- Rute `/api/v1/finance/**` vraćaju 403.
- Stranica `/finansije` skrivena.
- Projects modul nastavlja da piše **osnovna** plaćanja za zemljište
  i priključke kroz postojeće `ProjectExpense` tabele (jer je
  Projects koristio istu tabelu pre modularizacije). Nova polja
  (`plannedAmount`, `approvalStatus`) imaju defaults; UI u Projects-u
  ih sakriva.
- Sales nastavlja da vodi **osnovnu** evidenciju: cenu, kaparu,
  plan otplate, uplate, dug. Finansijski izveštaji iz Finance-a
  nisu dostupni, ali Sales svoje dashboard-e pokazuje normalno.

### Scenario C: Finance reaktiviran posle 3 meseca

- Reconciliation posao `finance.reconcile-sales-payments`:
  - Učita sve `Payment` redove u organizaciji, ne-reversed, od
    `lastSyncedAt` u `OrganizationIntegration` za `sales-to-finance`.
  - Za svaki, poziva `ensureFinanceEcho(paymentId)` (idempotent).
  - Ako je `IntegrationOutbox` red već SUCCESS za isti
    `idempotencyKey` — skipuje.
  - Beleži rezultat u `IntegrationSyncRun`.
- Ne duplira istorijske transakcije.

## 7. Data boundary pravila za kod

- **Modul `src/modules/finance/**` ne sme da importuje
  `@/server/services/sales/**`.** Mora da ide kroz
  `@/modules/contracts/sales-to-finance`.
- **Čitanje kroz ugovor** vraća `Result<T, ContractError>` umesto
  null. ContractError može biti `MODULE_INACTIVE`, `FEATURE_DISABLED`,
  `INTEGRATION_INACTIVE`.
- UI mora da razlikuje "nema podatka" od "modul nije aktivan" i
  da to prikaže tenant-u.

## 8. Posebno: polja koja su "pogrešno" na Project tabeli

Kolone `landCost`, `constructionCost`, `marketingCost`, `otherCost`,
`budgetNote` fizički su na `project`, ali su **Finance vlasništvo**.
Posle Faze 7:

- Finance servis piše i čita.
- Projects i Sales **ne dodiruju** (UI uklonjen iz Projects edit forme).
- Postojeće vrednosti ostaju; ne migriramo ih automatski u
  `FinanceBudget` — operater to radi kroz UI (sa "Importuj legacy
  budžet" dugmetom, idempotentno).

Ista priča za `publicMicrositeEnabled/Slug`, `salesStartDate`,
`networkCatalogEnabled` — Sales vlasništvo.

## 9. Trajno brisanje podataka

Trajno brisanje je **poseban proces**, van modula:

- Posebna permisija `platform.data_purge` (samo Super Admin).
- Tri koraka: zahtev → cool-off 72h → potvrda kucanjem naziva.
- Audit `platform.data_purged`.
- Pokretan samo ručno iz Super Admin UI-ja; nikad iz deactivate
  toka.
- U ovom projektu samo projektovan i testiran, ne izvršava se.
