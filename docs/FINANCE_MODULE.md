# Finance modul (Faza 7)

Finance modul prati interni novčani tok investitora: budžete, kategorije,
troškovne centre, izlazne dokumente, obaveze, potraživanja, kredite,
hipoteke i cash flow (plan vs realizacija).

> **NAPOMENA:** Finance modul **nije zakonski usklađen računovodstveni
> sistem**. Ne zamenjuje knjigovodstveni softver. Ne izdaje fiskalne
> fakture, ne priprema PDV prijavu i ne generiše bilans uspeha u skladu
> sa računovodstvenim standardima. Služi isključivo za internu
> finansijsku sliku investitora.

## Nove tabele

| Tabela | Namena |
|---|---|
| `finance_category` | Per-org kategorije (EXPENSE/REVENUE/TRANSFER). Default se seeduje iz postojećeg `ProjectExpenseCategory` enum-a kroz `legacyEnum` kolonu — stari redovi `project_expense`-a ostaju pročitljivi. |
| `cost_center` | Troškovni centar (projekat, zgrada, faza, departman). |
| `project_budget` | Budžet projekta. Jedan projekat može imati više (rebalansi); samo jedan je `isActive = true`. |
| `project_budget_line` | Stavke budžeta po kategoriji, fazi, zgradi i troškovnom centru. |
| `outgoing_invoice` | Izlazni dokument (profaktura/interni dokument) sa stavkama. Različito od `invoice` (SaaS pretplata). |
| `outgoing_invoice_line` | Stavke izlaznog dokumenta sa izračunatim `lineTotal`. |
| `payable_obligation` | Obaveze plaćanja koje nisu `ProjectExpense` (porezi, kamate, operativa). |
| `receivable` | Očekivani prilivi van kupovine stana (subvencije, prodaja materijala). |
| `loan` | Krediti i hipoteke sa glavnicom, kamatnom stopom i rokom. |
| `loan_payment` | Uplate po kreditu: glavnica, kamata, naknade (odvojeno). |
| `cashflow_entry` | Jedinstvena tabela plana i realizacije; agregati nikad ne mešaju valute. |

## Pravilo valuta (važno)

**Različite valute se NIKAD ne sabiraju u zbirnim prikazima.**

- `summarizeCashflow()` grupiše po valuti i vraća po jedan sažetak po
  valuti.
- `remainingPrincipal()` radi samo za uplate u istoj valuti kao kredit.
- `OutgoingInvoice` i sve stavke dele istu valutu (`currency` kolona);
  stavka ne može imati drugu valutu od dokumenta.

Ako investitor vodi projekat u EUR i deo troškova u RSD, UI prikazuje dva
odvojena sažetka (jedan za EUR, jedan za RSD). Konverzija u izveštajnu
valutu je **mimo** Finance modula — izvoze se bruto brojevi po valuti i
konvertuju spolja po računovodstvenim pravilima.

> **Odluka koja čeka potvrdu korisnika (plan file):** Export formata za
> eksterne alate (npr. CSV za računovodstvo). Spec kaže _"pravilo valuta
> uz potvrdu"_. Trenutno implementacija samo grupiše po valuti i ne vrši
> konverziju; eksportovi se mogu dodati kada odluka bude doneta.

## Servisi

Svi servisi žive u `src/server/services/finance/`:

- `categories.service.ts` — `seedDefaultCategories()` (idempotentno),
  `listCategories()`, `archiveCategory()`.
- `budgets.service.ts` — `createBudget()`, `activateBudget()` (deaktivira
  druge aktivne u istom projektu u istoj transakciji), `addBudgetLine()`,
  `listProjectBudgets()`, `getBudgetWithLines()`.
- `invoices.service.ts` — `createOutgoingInvoice()` (izračunava
  `lineTotal`/`subtotal`/`vatAmount` iz stavki, odbija prazan dokument),
  `updateInvoiceStatus()`, `listOutgoingInvoices()`.
- `obligations.service.ts` — `createObligation()`, `settleObligation()`,
  `listObligations()`, `createReceivable()`, `markReceivableReceived()`,
  `listReceivables()`.
- `loans.service.ts` — `createLoan()`, `recordLoanPayment()`,
  `listLoans()`, `remainingPrincipal()`.
- `cashflow.service.ts` — `recordCashflow()`, `summarizeCashflow()`,
  `planVsActual()`.

## Granice odgovornosti (dependsOn)

Finance zavisi od **Sales + Projects**:

- Bez Sales nema `payment` tabele iz koje se puni `cashflow_entry` za
  INFLOW iz prodaje jedinica.
- Bez Projects nema `project_expense_payment` iz kojeg se puni
  `cashflow_entry` za OUTFLOW ka izvođačima.

Ako Sales ili Projects nije aktivan, Finance UI prikazuje warning
banner i cash flow sažetak sadrži samo one zapise koji su direktno
uneti (ručna evidencija).

## Mapiranje postojećih podataka

`FinanceCategory.legacyEnum` čuva vrednost iz `ProjectExpenseCategory`
enum-a (LAND, CONSTRUCTION, ...). Postojeći `project_expense` redovi
nastavljaju da se čuvaju u enum koloni `category`, ali Finance
izveštaji ih povlače kroz `legacyEnum` → `FinanceCategory.id`
mapiranje. Operator može:
1. Da zadrži sistemske default kategorije (najčešće slučaj).
2. Da ih arhivira i uvede nove — tada stare stavke i dalje su vezane za
   enum, ali u izveštaju ulaze u "bez kategorije" dok se ručno ne
   mapiraju.

## Jobovi (Faza 8 outbox)

Puni se u Fazi 8:
- `finance.sync-payments` — konvertuje `payment` rows u `cashflow_entry`
  (idempotentno po (`sourceType`, `sourceId`)).
- `finance.sync-expenses` — isto za `project_expense_payment`.
- `finance.mark-overdue` — pomera `payable_obligation` i `receivable`
  sa prošlim `dueDate`/`expectedDate` u `OVERDUE`.

## Testovi

- Unit: `cashflow.service.test.ts` pokriva grupisanje po valuti i filter
  po projektu/opsegu.
- Integracioni (Phase 11) — budget activate transakcija, invoice line
  agregat, loan remaining principal.

## UI stranice

- `/finansije/budzeti` — pregled projekata sa brojem budžeta.
- `/finansije/cash-flow` — sažetak po valuti.
- `/finansije/krediti` — lista kredita i hipoteka.
- Ostala funkcionalnost (kreiranje budžeta, izlaznih dokumenata,
  obaveza) ima servis ali čeka UI materijalizaciju u Fazi 10.
