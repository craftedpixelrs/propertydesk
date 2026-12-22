# Projects modul (Faza 6)

Projects modul proširuje postojeći "Tok projekta" iz jedne tvrdo kodirane
strukture u konfigurabilan sistem šablona, zavisnosti, učesnika, custom
polja, nedostataka, automatizacija i verzija dokumenata.

Svi novi entiteti su **opcioni** i dodani su kroz expand-contract
migraciju `20270215000000_projects_module`. Postojeći projekti rade
bez promene.

## Nove tabele

| Tabela | Namena |
|---|---|
| `project_template` | Reusable šablon. `kind=SYSTEM` je globalni (bez `organizationId`); `kind=ORG` je per-tenant. |
| `project_template_phase` | Faze šablona (`phase-1`..`phase-5` za sistemski). |
| `project_template_step` | Koraci šablona sa stabilnom šifrom. |
| `project_template_item` | Checklist stavke po koraku. |
| `project_step_dependency` | Zavisnost između dva koraka istog projekta (sa detekcijom ciklusa i kinda FINISH_TO_START/SS/FF/SF). |
| `project_participant` | Učesnik projekta — interni `User` ili eksterni `ProjectParty`. Role: `OWNER/MANAGER/CONTRACTOR/...`. |
| `project_custom_field_definition` | Per-org definicija prilagođenog polja (TEXT/NUMBER/DATE/BOOLEAN/SELECT/URL). |
| `project_custom_field_value` | Vrednost polja po projektu. |
| `project_defect` | Nedostatak / punch list stavka. Vezuje se za projekat (obavezno) i opciono korak/zgradu/jedinicu. |
| `project_automation_rule` | Pravilo automatizacije (trigger + action). Procesira se u Fazi 8 outbox-om; ovde se samo evidentira. |
| `document_version` | Append-only istorija verzija dokumenta. Prva verzija je originalni `document` red; svaka sledeća ide ovde. |
| `project_status_definition` | Prilagođeni statusi projekta (ime + boja), nezavisni od `ProjectStatus` enum-a. |

## Servisi

Svi servisi žive u `src/server/services/projects/`:

- `templates.service.ts` — `seedSystemProjectTemplate()`, `listTemplatesForOrganization()`, `cloneSystemTemplateToOrganization()`.
- `dependencies.service.ts` — `addStepDependency()` (sa detekcijom ciklusa), `removeStepDependency()`, `listProjectDependencies()`.
- `participants.service.ts` — `addParticipant()`, `removeParticipant()`, `listProjectParticipants()`.
- `defects.service.ts` — `createDefect()`, `updateDefectStatus()` (sa `version` optimistic lock-om), `listProjectDefects()`.
- `custom-fields.service.ts` — `upsertFieldDefinition()`, `archiveFieldDefinition()`, `setFieldValue()`, `listFieldDefinitions()`, `listProjectFieldValues()`.
- `automations.service.ts` — `createAutomationRule()`, `toggleAutomationRule()`, `evaluateTrigger()` (trenutno samo log; stvarno izvršavanje u Fazi 8).
- `document-versions.service.ts` — `addDocumentVersion()`, `listDocumentVersions()`.

## Sistemski šablon

Seed skripta `prisma/scripts/seed-system-project-template.ts` upisuje
sistemski šablon iz postojećih konstanti u
`src/lib/projects/process-template.ts`. Idempotentno. Stabilna šifra:
`system-residential`.

Pokretanje:

```powershell
$env:DATABASE_URL="postgresql://pd:pd@localhost:55432/propertydesk?schema=public"
$env:DIRECT_URL=$env:DATABASE_URL
pnpm db:seed:project-template
```

Napomena: šablon postaje globalno dostupan svim organizacijama (ne
briše se i ne menja korisničke klone). Operator može klonirati ga u
svoj (`kind=ORG`) i menjati nezavisno.

## UI stranice

- `/projekti/sabloni` — pregled dostupnih šablona (sistemski + per-org).
- `/projekti/[id]/timeline` — kronološki prikaz koraka sa zavisnostima (Gantt vizualizacija dolazi u Fazi 10).
- `/projekti/[id]/nedostaci` — punch list grupisan po statusu.

Postojeće stranice ostaju netaknute: `/projekti/[id]/tok` i dalje radi
sa postojećim `project_step` / `project_phase` tabelama.

## Detekcija ciklusa u zavisnostima

`addStepDependency()` izvršava BFS/DFS kroz postojeće zavisnosti pre
nego što umetne novu granu. Ako već postoji put `successor → ... →
predecessor`, nova grana bi stvorila ciklus i odbija se sa
`INVALID_INPUT`.

## Optimistic locking

`ProjectDefect.version` se inkrementira pri svakom update-u. Pozivalac
sme da pošalje `expectedVersion`; pri neskladu servis baca `CONFLICT`.

## Granice odgovornosti modula

- `project_defect.unit_id` referencira `unit` tabelu, koja pripada
  Sales modulu. Projects ne modifikuje sales podatke — samo referencira.
  Ako neko ima aktivan samo Projects modul (ne i Sales), unit lista za
  dodeljivanje nedostataka može biti prazna (ponašanje u pipeline-u).

- `project_automation_rule.action = SEND_WEBHOOK` će se izvršavati tek
  u Fazi 8 kada postoji outbox sa idempotentnošću i retry-jem. Pre
  toga `evaluateTrigger()` samo evidentira (dry-run log).

## Testovi

- Unit: `dependencies.service.test.ts` pokriva cycle detection, cross-project
  i cross-org odbijanja.
- Integracioni testovi (Phase 11) će verifikovati seed, clone, i upsert
  custom polja na realnom Postgres-u.
