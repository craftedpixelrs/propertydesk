# UI Reorganization Plan (Faza 10)

Faza 10 postavlja temelje modulom-svesne navigacije bez prepisivanja
postojećih stranica. Glavni cilj je da korisnik jasno vidi koji
moduli su aktivni, da se greške i učitavanja prikažu uniformno, i da
poziv `toast(...)` zaista nešto napravi.

## Šta je urađeno u Fazi 10

### 1. Toaster montiran

`Toaster` iz `sonner` je sada u `Providers`. Pre toga je ~8 fajlova
pozivalo `toast(...)` koji je nestao u vazduh. Konfiguracija:

```tsx
<Toaster
  position="top-right"
  richColors
  closeButton
  toastOptions={{ duration: 5_000 }}
/>
```

### 2. Module Switcher

Nova komponenta `components/app/module-switcher.tsx` u Sidebar-u.
Prikazuje sve module organizacije sa status badge-om i pokazuje koji
je trenutno aktivan. Klik → prvi `navigation[]` iz manifesta tog
modula. Neaktivni moduli su vidljivi ali disabled.

Izvor podataka: `server/services/modules/nav.service.ts` →
`loadNavModules({ organizationId, permissions, isSuperAdmin })` koji
spaja manifest-e sa efektivnim stanjem (`getOrganizationModules`) i
filtrira stavke po permisijama korisnika.

### 3. Breadcrumbs

`components/app/breadcrumbs.tsx` izvodi breadcrumbs iz pathname-a uz
statički rečnik srpskih labela. Za ID segmente prikazuje "…". Pozivaoci
mogu da proslede `overrides` za zamenu zadnjeg segmenta nazivom
dokumenta.

Integracija je per-page po potrebi (ne forsira se globalno da ne bi
remetila postojeći layout dashboard stranice).

### 4. Project tabs

`features/projects/project-tabs.tsx` i `/projekti/[id]/layout.tsx`
daju zajednički tab bar: **Pregled / Tok / Jedinice / Timeline /
Nedostaci**. Tabovi su obične rute, bez client state-a.

### 5. Loading / Error boundaries

- `/app/(dashboard)/loading.tsx` — globalni fallback sa spinner-om
- `/app/(dashboard)/error.tsx` — globalni error boundary sa "Probaj
  ponovo" dugmetom i `error.digest` za admin debug.

Pojedine rute i dalje mogu da dodaju svoj `loading.tsx` za kostur-UI.

## Šta ostaje za kasnije iteracije (post-Faza 10)

Ovaj rad je **namerno aditivan** — ne menja ponašanje postojećih
stranica. Punopravna reorganizacija (Overview po modulima, globalna
pretraga po modulima, Module-aware command palette, naslovi stranica
koji dolaze iz manifesta) nije u ovoj iteraciji jer bi tražila
reorganizaciju 40+ postojećih stranica — Faza 12 završne dokumentacije
može da ih mapira kao TODO.

Preporučeni redosled nastavka:

1. **Global Overview** — dashboard-landing koji za svaki aktivan modul
   prikaže 2-3 KPI kartice iz manifest `dashboardCards[]` propusne tačke
   (novo polje na manifestu). Do tada `/dashboard` ostaje org-type-specific.
2. **Navigacija strogo iz manifesta** — `src/components/app/navigation.ts`
   bi trebalo da se prestane ručno održavati i generiše iz manifesta +
   per-org konfiguracije. Trenutna implementacija je hibrid: legacy
   `navigation.ts` + Module Switcher iz manifesta.
3. **Mobile Module Switcher** — Sidebar switcher je samo desktop.
   Mobilni verziju treba dodati u `MobileHeader` ili kao poseban
   bottom sheet.
4. **Module-aware search** — Command palette već postoji
   (`CommandPaletteProvider`). Treba da filtrira po aktivnim modulima
   i rezultate grupiše po modulu.
5. **Toast u existing server actions** — promena stanja modula,
   sačuvane izmene plana, aktivacija integracija — svaka treba da
   emituje toast nakon uspeha/greške.

## Konvencije komponenti

- Status badge-ovi koriste `tone` prop iz `components/ui/badge.tsx`
  (`neutral | info | success | warning | danger | brand | violet`).
  Ne koristi `variant` — to je drugi komponenat.
- Loading state-ovi koriste `role="status"` + `aria-live="polite"`.
  Error state-ovi koriste `role="alert"`.
- Serbian labels po default-u (sr-Latn primary), eventualne engleske
  kopije u `src/lib/i18n/namespaces/*.ts`. Direktne hardkodovane engleske
  reči u JSX-u treba izbegavati.
- Tabs koriste `role="tablist"` i `aria-current="page"` na aktivnom tab-u.

## Testiranje

Vizualne promene nisu pokrivene unit testovima — Playwright matrica
dolazi u Fazi 11. Za Fazu 10 je dovoljno:

- `pnpm typecheck` prolazi.
- `pnpm test` prolazi (tj. ništa nije slomljeno).
- `pnpm lint` prolazi.
- Smoke test: otvori /projekti/\<id\>, proveri tab bar; otvori
  Sidebar, proveri Module Switcher; triggeruj namernu grešku u nekoj
  stranici, proveri error boundary.
