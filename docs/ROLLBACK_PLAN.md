# Rollback Plan — PropertyDesk modularizacija

## 1. Osnovni principi

- Svaka migracija je aditivna → aplikacija pre migracije radi i
  posle migracije (new kolone nullable, defaults postoje).
- Rollback **koda** se vrši vraćanjem Docker image-a na prethodni
  SHA; baza ostaje sa dodatim kolonama i tabelama.
- Rollback **baze** (brisanje dodatih kolona/tabela) je
  destruktivna operacija — vraća se samo iz backup-a, i samo uz
  eksplicitnu potvrdu.

## 2. Nivoi rollback-a

### Nivo 1 — isključi novo ponašanje (sekundi)

Ako se pojavi bug u novom modularnom pipelinu, ali baza i kod su
dobri, prebaci `PlatformSecuritySettings.moduleAuthzMode` na
`shadow` (ili `off` u izuzetnim slučajevima).

- Ne traži redeploy.
- Ne traži migraciju.
- Aktivira se iz Super Admin UI-ja ili direktnim UPDATE-om
  `platform_security_settings`.

### Nivo 2 — rollback aplikacije (minut)

Vrati prethodnu verziju aplikacije iz GHCR-a:

```bash
# Na VPS-u
cd /opt/propertydesk
echo "IMAGE=ghcr.io/craftedpixelrs/propertydesk:sha-<prev>" > .env.deploy
docker compose pull app && docker compose up -d --force-recreate app
```

- Nove tabele u bazi ostaju, ali ih stara aplikacija ne dira
  (Prisma Client iz starog image-a ne zna za njih, pa ih
  ignoriše — što je bezbedno jer su te tabele prazne ili
  grandfathered ACTIVE, što stara aplikacija svakako ignoriše).
- Nove kolone na postojećim tabelama (`project_step.processTemplateStepId`,
  `project_expense.plannedAmount`, itd.) ostaju NULL — stara
  aplikacija ignoriše.

### Nivo 3 — rollback modula za jednu organizaciju (minut)

Operater može da postavi `OrganizationModule.state = "SUSPENDED"`
za problematični modul ili `OrganizationFeatureOverride.state =
"DISABLED"` za problematičan feature.

- Ne traži redeploy, ne traži migraciju.
- Trenutno dostupno kroz Super Admin → Organization → Modules /
  Features tab (Faza 5).

### Nivo 4 — rollback produkcione migracije (sat)

Samo ako je migracija prouzrokovala corrupciju ili je neopoziva:

1. **Backup verify:** potvrdi da postoji restore-testiran Supabase
   backup iz vremena pre migracije.
2. **Freeze app:** stavi aplikaciju u maintenance mode (Caddy
   serve-uje `src/app/(system)/odrzavanje/page.tsx`).
3. **Restore baze iz backup-a:** kroz Supabase UI ili dump/restore
   skripte.
4. **Resolve Prisma state:**
   ```bash
   # Ako je migracija ušla u _prisma_migrations ali je sada obrisana:
   npx prisma migrate resolve --rolled-back <migration_name>
   ```
5. **Verify:** smoke test, health check.
6. **Unfreeze:** uklanjaj maintenance mode.

Ovaj proces traži backup < 24h star i tested restore. U produkciji
to danas nije automatizovano (audit: backup verify postoji za
listing, ne za restore); to je stavka za proširenje van ovog
projekta.

## 3. Per-faza rollback

### Faza 2 — Module registry

- **Pre:** aplikacija ne zna za `OrganizationModule`.
- **Posle:** tabela postoji, grandfathered redovi upisani.
- **Rollback kod:** redeploy prethodnog image-a → aplikacija
  ignoriše tabelu. Nema problema.
- **Rollback baze:** `DROP TABLE organization_module,
  organization_module_event;` (ali ovo se ne radi automatski —
  samo ručno, uz backup).

### Faza 3 — Authorization pipeline

- **Pre:** `requirePermission` radi staru proveru.
- **Posle:** `requirePermission` ima dodatne korake (modul +
  feature + limit), ali su u `shadow` režimu.
- **Rollback:** prebaci `moduleAuthzMode = "off"` (Nivo 1).
- **Bezbedno:** `shadow` ne vraća 403 — samo beleži. Prebacivanje
  u `enforce` je kontrolisana odluka, po isteku shadow perioda.

### Faza 4 — Sales module layout

- **Pre:** stranice pod `src/app/(dashboard)/prodaje/**`.
- **Posle:** stranice pod istom putanjom, sa dodatim layout guard-om
  koji proverava `sales` modul ACTIVE.
- **Rollback:** redeploy prethodnog image-a.

### Faza 5 — Super Admin tabs

- **Pre:** `administracija/organizacije/[id]` je flat forma.
- **Posle:** 8 tabova.
- **Rollback:** redeploy prethodnog image-a. Nove tabele
  nedirnute.

### Faza 6 — Projects tempates

- **Pre:** `ProjectStep.templateKey` jedini izvor šablona.
- **Posle:** `ProjectStep.processTemplateStepId` referencira novu
  tabelu, ali `templateKey` ostaje popunjen (idempotent, ne menja
  se).
- **Rollback:** redeploy prethodnog image-a → aplikacija koristi
  samo `templateKey`. FK ka template tabeli ostaje nepopunjen za
  nove korake dok se opet ne redeploy-uje.

### Faza 7 — Finance expansions

- **Pre:** `ProjectExpense` ima osnovna polja.
- **Posle:** dodata `plannedAmount`, `approvalStatus`, itd.
- **Rollback:** redeploy prethodnog image-a → nova polja
  ignorisana. `approvalStatus = "DRAFT"` ostaje po default-u, što
  nijedan workflow ne pokreće.

### Faza 8 — Integracije

- **Pre:** direktna čitanja u servisima.
- **Posle:** čitanja idu kroz ugovore, outbox beleži sync akcije.
- **Rollback:** redeploy prethodnog image-a → stari servisi rade.
  Outbox redovi ostaju u bazi kao istorija.

### Faza 9 — Paketi

- **Pre:** limiti u kolonama `saas_plan`.
- **Posle:** limiti u `plan_limit`, ali legacy kolone ostaju
  popunjene i aplikacija ih čita kao fallback.
- **Rollback:** redeploy prethodnog image-a → čita legacy kolone.

### Faza 10 — UI

- **Pre:** stara navigacija.
- **Posle:** manifest-driven navigacija.
- **Rollback:** redeploy prethodnog image-a. Nema uticaja na bazu.

## 4. Rollback triggeri

Pokreni rollback ako:

- Error rate u Sentry prelazi 1% u 15 minuta posle deploy-a.
- Health check `/api/v1/health` 5xx više od 3 minuta.
- Više od 10 tenant-a izveštava gubitak pristupa.
- Audit log pokazuje neočekivane 403 na ključnim tokovima.

## 5. Decision tree

```
Bug prijavljen
  |
  +-- Da li je UI samo? --> Nivo 2 (redeploy)
  |
  +-- Da li je authz pipeline? --> Nivo 1 (prebaci mode)
  |
  +-- Da li utiče na 1 tenant? --> Nivo 3 (suspend modul/feature)
  |
  +-- Da li je data corruption? --> Nivo 4 (backup restore, sa odobrenjem)
  |
  +-- Da li je performance? --> Monitor + rollback ako eskalira
```

## 6. Komunikacija pri rollback-u

- Status page: uvek ažurirati (čak i za Nivo 1).
- Email liste operacionih kontakata tenant-a: samo za Nivo 3 i 4.
- Interni log: audit log `platform.rollback_triggered` sa razlogom.

## 7. Rollback testiranje

Pre produkcije, u Fazi 11:

- Sa docker Postgres kopijom:
  1. Deploy nova verzija, migriraj.
  2. Insert sample data (10 tenanta sa raznim module setovima).
  3. Vrati Docker image, verifikuj da nema krša.
  4. Vrati samo bazu (`DROP TABLE` nove tabele), verifikuj da
     stara verzija radi.
  5. Pokreni migraciju ponovo, verifikuj idempotentnost.

## 8. Ograničenja

- Trenutna baza (Supabase) nema PITR u našem planu. Oslanjamo se
  na dnevne backup-e.
- `prisma migrate resolve --rolled-back` ne briše kolone — samo
  briše red iz `_prisma_migrations`. Za kompletan rollback potreban
  je backup restore.
- Rollback image-a ne vraća CI history. Ako je `[skip-prod-app]`
  tag uklonjen, sledeći push na main će ponovo pokrenuti
  migraciju — to je koordinacija operacije.
