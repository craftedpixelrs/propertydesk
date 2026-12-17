# PropertyDesk — Demo tok i uputstvo za korišćenje

Ovaj dokument opisuje **kompletan operativni tok** kroz PropertyDesk platformu — od unosa prvog projekta do finalne isplate provizije agenciji — i sve dodatne akcije koje bi svaki operator (investor ili agencija) trebao da poznaje.

Sadržaj:

- [1. Pre nego što počneš](#1-pre-nego-što-počneš)
- [2. Unos projekta](#2-unos-projekta)
- [3. Unos jedinica](#3-unos-jedinica-stanovi--garaže--ostave)
- [4. Kupci](#4-kupci)
- [5. Rezervacije](#5-rezervacije)
- [6. Prodaja i plan otplate](#6-prodaja-i-plan-otplate)
- [7. Uplate](#7-uplate)
- [8. Agencijski portal i provizije](#8-agencijski-portal-i-provizije)
- [9. Zadaci i notifikacije](#9-zadaci-i-notifikacije)
- [10. Dokumenti](#10-dokumenti)
- [11. Izveštaji](#11-izveštaji)
- [12. Podešavanja tenant-a](#12-podešavanja-tenant-a)
- [13. Super-admin operativa](#13-super-admin-operativa)
- [14. Automatizacija (cron jobs)](#14-automatizacija-cron-jobs)
- [15. SaaS naplata (billing modul)](#15-saas-naplata-billing-modul)
- [16. Mobilna upotreba](#16-mobilna-upotreba)
- [17. Uloge i dozvole — brzi vodič](#17-uloge-i-dozvole--brzi-vodič)
- [18. Rešavanje čestih problema](#18-rešavanje-čestih-problema)
- [19. Faza 8 — sales cycle closure](#19-faza-8--sales-cycle-closure)
  - [19.1 Online rezervacija sa IPS QR kaparom](#191-online-rezervacija-sa-ips-qr-kaparom)
  - [19.2 Generator ugovora u PDF-u](#192-generator-ugovora-u-pdf-u)
  - [19.3 KYC modul za kupce](#193-kyc-modul-za-kupce)
  - [19.4 VAT/RPI mod na prodaji](#194-vatrpi-mod-na-prodaji)
  - [19.5 Cash-flow i time-to-sale](#195-cash-flow-i-time-to-sale)
  - [19.6 Project P&L (marža po projektu)](#196-project-pl-marža-po-projektu)
  - [19.7 Duplikat projekta](#197-duplikat-projekta)
  - [19.8 Javni sajt projekta (microsite)](#198-javni-sajt-projekta-microsite)
  - [19.9 Referral kod za agencije](#199-referral-kod-za-agencije)
  - [19.10 Monitoring i backup verifier](#1910-monitoring-i-backup-verifier)

---

## 1. Pre nego što počneš

### 1.1. Preduslovi

- Node.js 22+, pnpm 10+
- PostgreSQL 15+ (lokalno ili preko Supabase-a)
- `.env` fajl podešen: `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BILLING_SECRET_KEY`, `CRON_SECRET`
- Lokalno ostavi `EMAIL_PROVIDER=console` — mail ide u terminal, ne na prave adrese. `my.` šalje preko Resend-a (`noreply@`, Reply-To `hello@`); `demo.` je `console`. Vidi [`email.md`](./email.md) i [`environments.md`](./environments.md).
- Javni app hostovi: `https://my.propertydesk.app` (prazna produkcija), `https://demo.propertydesk.app` (ovaj seed). Lokal ostaje `http://localhost:3000`.

### 1.2. Pokretanje aplikacije

```bash
pnpm install
pnpm prisma migrate deploy
pnpm prisma db seed        # kreira demo tenant + admin nalog
pnpm dev                   # startuje na http://localhost:3000
```

### 1.3. Demo nalozi (posle `prisma db seed`)

| Uloga | Email | Lozinka |
| --- | --- | --- |
| Platformski super-admin | `admin@propertydesk.test` (ili `SEED_SUPER_ADMIN_EMAIL`) | `PropertyDesk!2026` |
| Investor — vlasnik | `vlasnik@gradnjaplus.test` | `PropertyDesk!2026` |
| Investor — prodaja | `prodaja@gradnjaplus.test` | `PropertyDesk!2026` |
| Investor — agent | `agent@gradnjaplus.test` | `PropertyDesk!2026` |
| Investor — finansije | `finansije@gradnjaplus.test` | `PropertyDesk!2026` |
| Investor — rukovodilac projekta | `rukovodilac@gradnjaplus.test` | `PropertyDesk!2026` |
| Investor — saradnik na projektu | `saradnik@gradnjaplus.test` | `PropertyDesk!2026` |
| Agencija — vlasnik | `vlasnik@topnekretnine.test` | `PropertyDesk!2026` |
| Agencija — agent | `agent@topnekretnine.test` | `PropertyDesk!2026` |
| Upravnik — vlasnik | `vlasnik@upravnikplus.test` | `PropertyDesk!2026` |
| Upravnik — računovođa | `racuni@upravnikplus.test` | `PropertyDesk!2026` |
| Upravnik — tehničar | `majstor@upravnikplus.test` | `PropertyDesk!2026` |

Detalji nalozima su vidljivi kao super-admin u `/administracija/organizacije`.

Na `demo.propertydesk.app/sign-in` ista lozinka stoji na samoj stranici.
To je za vođeni demo. Ne šalji taj link unapred: posetilac može da
izmeni Gradnja Plus pre sledećeg sastanka. Na demou ostani na srpskom —
engleski prekidač i dalje meša tvrdo srpski tekst. Ne otvaraj
super-admin niti SEF provajder.

### 1.4. Prvi kontakt

Nakon prijave si na **Kontrolnoj tabli** (`/dashboard`). Levi sidebar sadrži sve module dostupne tvojoj ulozi. Gornja traka:

- **Zvono** — nepročitane notifikacije
- **Prekidač organizacije** — ako imaš pristup u više tenant-a (super-admin ili invited user)
- **Moj nalog** (dno sidebar-a ili `/podesavanja/profil`) — ime, email, lozinka, jezik, tema
- **Odjava**

---

## 2. Unos projekta

**Sidebar → Projekti** (`/projekti`) → dugme **"Novi projekat"** ili direktno `/projekti/novi`.

### 2.1. Obavezna polja

| Polje | Napomena |
| --- | --- |
| **Šifra projekta** | Kratka, jedinstvena po organizaciji (npr. `P-BEO-001`). Ne može se menjati kasnije. |
| **Naziv projekta** | Naziv koji vidi kupac. |

### 2.2. Preporučena polja

- **Grad, Adresa, Opština, Poštanski broj** — predlog iz baze mesta Srbije (`SuggestInput`). Izbor popunjava PTT i koordinate. Za IPS QR i ugovore.
- **Naslovna slika (cover)** — otprema na S3; vidi se na javnom sajtu projekta
- **Status** — `DRAFT` (rad u toku), `PRE_SALES` (priprema), `ACTIVE_SALES` (aktivna prodaja), `CONSTRUCTION` (izgradnja), `COMPLETED` (završen)
- **Datum početka prodaje** — koristi se u izveštajima o dužini prodajnog ciklusa
- **Datum početka izgradnje**, **Očekivani završetak** — prikazuju se kupcu
- **Podrazumevana valuta** (`EUR` / `RSD`) — nasleđuju sve jedinice i sve prodaje
- **PDV stopa** — automatski se dodaje u ugovorenu cenu

### 2.3. Šta se dešava kada snimiš

- Projekat se kreira u tvom tenant-u sa audit tragom (`project.created`)
- Otvara se `/projekti/{id}` — stranica sa svim tabovima:
  - **Pregled** — osnovne info + KPI (broj jedinica, prodato, dostupno)
  - **Objekti / Ulazi / Spratovi** — hijerarhijska struktura (opciono)
  - **Jedinice** — tabela svih jedinica
  - **Dokumenti** — ugovori, planovi, dozvole
  - **Timeline** — hronologija promena statusa i unosa

### 2.4. Kasnije izmene

Na detalju projekta u gornjem desnom uglu klikni **"Izmeni projekat"** (desni off-canvas; stari `/projekti/{id}/izmena` vraća na detalj):

- Sva polja iz kreiranja se mogu menjati **osim šifre** (šifra je jedinstveni identifikator i koristi se u izveštajima).
- Prazno polje **briše vrednost** (npr. ako obrišeš "Grad" postaje `null`).
- Svaka izmena se audit-uje (`project.updated` sa dijem starih/novih vrednosti).

**"Arhiviraj"** — postavlja `ARCHIVED` status, isključuje iz svih izveštaja. Ne briše se; može se vratiti.

### 2.5. Struktura projekta: Objekat → Ulaz → Sprat

Ovo je **trostruka hijerarhija** koja se koristi za tačno lociranje svake jedinice u projektu. Sve tri razine su **opcione** — možeš ih preskočiti ako imaš prostu strukturu (npr. samo jedna zgrada bez izraženih ulaza).

**Kada koje polje popuniti:**

| Polje | Značenje | Kada koristiti |
| --- | --- | --- |
| **Objekat** (`Building`) | Zgrada / lamela / faza projekta | Kada projekat ima više odvojenih zgrada (npr. `Lamela A`, `Lamela B`, `Zgrada 1`, `Faza II`). Svaki objekat ima **šifru** (kratka, npr. `A`, `L1`) i **naziv**. |
| **Ulaz** (`Entrance`) | Ulaz u okviru objekta | Kada zgrada ima više odvojenih ulaza. Uobičajeno `Ulaz 1`, `Ulaz 2` ili `Ulaz A`, `Ulaz B`. Vezuje se za konkretan objekat. |
| **Sprat** (`Floor`) | Etaža unutar ulaza | `PR` (prizemlje), `1`, `2`, `PK` (potkrovlje), `S` (suteren). Vezuje se za konkretan ulaz. Broj sprata (`number`) služi za pravilno sortiranje (npr. −1 za suteren, 0 za prizemlje). |
| **Struktura** (na jedinici) | Klasifikacija jedinice | Slobodni tekst kao `2.5` (dvoiposoban), `3.0` (trosoban), `4.5` itd. Ovo je **karakteristika jedinice**, ne deo hijerarhije. |

**Pravila i ograničenja:**

- Svaki objekat mora imati **jedinstvenu šifru** u okviru projekta.
- Svaki ulaz mora imati **jedinstvenu šifru** u okviru objekta.
- Svaki sprat mora imati **jedinstvenu oznaku (`label`)** u okviru ulaza.
- **Redosled je bitan** — ne možeš da napraviš ulaz pre nego što napraviš objekat, ni sprat pre ulaza.
- Ne mogu se obrisati čvorovi koji sadrže jedinice — prvo premesti ili obriši jedinice.

**Kako se dodaje iz UI-ja:**

Iz detalja projekta (`/projekti/{id}`), u sekciji **"Struktura projekta"**:

1. **"+ Dodaj objekat"** — otvara modal, popuniš šifru + naziv → snimiš.
2. Klikni na objekat da se **proširi** i vidiš ulaze.
3. Pored objekta imaš **"+ Ulaz"** — kreiraš ulaz u tom objektu.
4. Pored ulaza imaš **"+ Sprat"** — kreiraš sprat u tom ulazu.

Sve tri operacije se audit-uju (`building.created`, `entrance.created`, `floor.created`).

**Kada popunjavaš jedinicu**, dropdown-i "Objekat", "Ulaz", "Sprat" na formi:

- Prazni su ako nema strukture — jedinica se snima bez lokacije u hijerarhiji.
- Kada odabereš objekat, **ulazi se filtriraju** samo na taj objekat.
- Kada odabereš ulaz, **spratovi se filtriraju** samo na taj ulaz.
- Sva tri polja su i dalje opciona — možeš snimiti jedinicu i sa samo objektom, ili sa objektom + ulazom, ili sa sva tri.

**Alternativa: CSV/XLSX uvoz** — sistem prilikom uvoza jedinica automatski kreira Objekat/Ulaz/Sprat ako naiđe na `buildingCode`, `entranceCode`, `floor` vrednosti koje ne postoje.

### 2.6. Tok projekta — 19 koraka u 5 faza

Na detalju projekta, uz strukturu, postoje tri dodatne kartice za proces:

- **Tok projekta** — spisak od 19 koraka organizovan u pet faza (Lokacija, Projekti i dozvole, Gradnja i prodaja, Završetak i predaja, Upotrebna dozvola i klauzule). Koraci: `land` (kupovina lokacije, 5 podkoraka), `location-conditions`, `pgd`, `building-permit`, `pzi`, `permit-report` (5 podkoraka), `works`, `sales` (4 podkoraka), `address-parcels`, `utilities` (4 podkoraka), `etaziranje`, `credit-docs`, `energy-certificate`, `final-contracts`, `technical-acceptance`, `manager-contract`, `handover-minutes`, `use-permit`, `clauses`. Svaki korak ima spisak dokumenata, polja za broj rešenja / izdavaoca / datum izdavanja / rok važenja, odgovornu osobu iz tima, rok, komentare i okačena dokumenta. Status koraka je Nije započet / U toku / Završeno / Ne primenjuje se. Koraci sa podkoracima nemaju ručni status — računa se iz dece. Dva koraka (`credit-docs`, `clauses`) čitaju status iz polja na prodaji (`Sale.creditDocsSentAt`, `Sale.clauseIssuedAt`) — kada se za sve aktivne prodaje popuni datum, korak je automatski Završeno.

  **Faze i potvrda**: Sledeća faza se otvara tek kada vlasnik potvrdi trenutnu. **Rukovodilac projekta** (ili vlasnik / administrator) kliknom na „Pošalji na potvrdu“ zamrzava fazu — koraci se tad ne menjaju. **Vlasnik** ili **administrator** potvrđuju fazu ili je vraćaju uz obavezan razlog, a mogu i naknadno da ponovo otvore potvrđenu fazu (kasnije SUBMITTED faze se tada automatski spuštaju u OPEN). Pun ekran „Tok projekta“ (dugme na kartici ili ruta `/projekti/{id}/tok`) prikazuje traku pet faza, akciju za svaku i spisak koraka filtriran po izabranoj fazi. Novi demo nalozi `rukovodilac@gradnjaplus.test` i `saradnik@gradnjaplus.test` koriste role **Rukovodilac projekta** (unosi korake, kači dokumenta, šalje fazu, vidi troškove) i **Saradnik na projektu** (samo unosi korake i dokumenta u otvorenoj fazi). Na demou je Faza 1 „Lokacija“ već potvrđena, pa je Faza 2 otvorena za unos.
- **Troškovi** (dozvola `project.costs`) — knjiga troškova sa 8 kategorija, više uplata po računu, EUR i RSD odvojeno. Druge strane (prodavac, izvođač, konsultant, dobavljač, država, banka) se evidentiraju jednom, koriste po projektima. Izveštaj marže (`/izvestaji/prodaje`) prvo čita stavke iz knjige po projektu i kategoriji, pa staro zbirno polje na projektu (npr. `landCost`) samo kao fallback dok neka kategorija nema stavke.
- **Zemljište** (dozvola `project.costs`) — katastarske parcele sa statusom hipoteke, dogovori sa prodavcima (keš / zamena / kombinovano), vezane jedinice iz projekta uz dogovorenu vrednost i oznaku "predato". Na jedinici se pojavljuje narandžasta oznaka _Obećano prodavcu_ pa tokom prodaje odmah vidite da ta jedinica nije za tržište. Stanje isplate dogovora se automatski izvlači iz kategorije `LAND` iz knjige troškova (isti prodavac, ista valuta).

Napredak projekta (procenat završenosti, trenutni korak, broj koraka u kašnjenju) prikazuje se u listi projekata i na dashboardu. Rokovi i istek dozvola idu u kalendar i u dnevni cron koji pravi HIGH-priority zadatke 7 dana pre roka koraka i 30 dana pre isteka svake dozvole.

---

## 3. Unos jedinica (stanovi + garaže + ostave)

Dve opcije: ručno i CSV/XLSX uvoz.

### 3.1. Ručni unos

`/projekti/{id}/jedinice/nova` — forma za pojedinačnu jedinicu.

**Ključna polja:**

| Polje | Vrednosti / napomena |
| --- | --- |
| **Šifra** | Jedinstvena po projektu (npr. `A-3-04`) |
| **Vrsta** | Stan, Garaža, Parking mesto, Ostava, Poslovni prostor, Kuća, Ostalo |
| **Objekat / Ulaz / Sprat** | Ako imaš hijerarhiju |
| **Struktura** | Slobodan tekst, npr. `2.5` ili `3.0`. Nije deo hijerarhije |
| **Prostorije** | Samo stan i kuća. Spisak, svaka stavka jednom. Druga spavaća soba postaje „Spavaća soba 2“. **Drugo** je naziv van spiska, npr. sauna. Zbir je konačna kvadratura i zaključan je |
| **Spavaće sobe** | Ručno, dok na spisku nema spavaće sobe. Onda se zaključava na taj broj. Dečija soba se ne broji |
| **Terasa, bašta, kupatila** | Nisu posebna polja. Terasa, lođa, balkon i krovna terasa sabiraju terasu. Bašta je bašta. Kupatilo broji kupatila; toalet ne. Čuvaju se kad se prostorije sačuvaju. Brisanje svih prostorija ih ne nulira |
| **Površina (m²)** | Ručno za garažu, parking, ostavu, lokal i ostalo. Za stan i kuću je zbir prostorija čim postoji bar jedna |
| **Orijentacija** | Slobodan tekst (`Jug`, `SI`, …) |
| **Cena po m²** | Konačna cena je zaključana: površina × cena po m². Ručni unos nije moguć |
| **Status** | Slobodna, Privremeno zadržana, Rezervisana, Kaparisana, Ugovorena, Prodata, Blokirana, Nije u prodaji |
| **Napomene** | Za internu upotrebu (nije vidljivo kupcu) |

### 3.2. CSV / XLSX uvoz (preporučeno za >10 jedinica)

`/projekti/{id}/uvoz` — wizard u 3 koraka:

1. **Preuzmi šablon** — CSV/XLSX sa kolonama na **jeziku aplikacije** (sr/en). Kanonska polja ostaju ista; mapiranje radi i sa lokalizovanim headerima.
2. **Popuni i uploaduj** — sistem parsuje fajl (podržava `,`, `;`, `\t`, kao i XLSX preko `exceljs`).
3. **Preview + potvrda** — pokazuje šta će biti kreirano / ažurirano / preskočeno + eventualne greške po redu.

**Kolone** su u [`import-format.md`](./import-format.md). Uvoz ne pravi spisak prostorija. Terasa, bašta, spavaće sobe i kupatila ulaze kao brojevi. Na stanu i kući prvo čuvanje prostorija zameni te brojeve zbirom iz spiska.

Postojeće jedinice sa istim `code` se **update-uju** (nikad ne dupliraju).

### 3.3. Detalj jedinice (`/jedinice/{id}`)

Iz njega dostupno:

- **"Izmeni jedinicu"** — desni off-canvas preko detalja jedinice, puna forma. Stari `/jedinice/{id}/izmena` vraća na detalj. Šifra je zaključana. Stan i kuća ovde dobijaju prostorije. Spisak, kvadratura i udeo stoje na stranici jedinice, u ponudi agencije i na javnom linku jedinice kad prostorije postoje. Terasa, bašta i kupatila se ne unose posebno. **Konačna cena** je površina × cena po m². Promena površine ili cene po m² traži razlog i ostaje u istoriji cena.
- **"Rezerviši"** — pokreće flow rezervacije (v. tačku 5)
- **"Promeni status"** — ručna promena (uz razlog, audituje se)
- **"Prodaj direktno"** — preskače rezervaciju, kreira odmah prodaju
- **"Arhiviraj"** — soft delete
- **Dokumenti** — planovi, slike, sertifikati vezani za tu jedinicu

Postoji i **optimističko zaključavanje** — ako dva korisnika istovremeno menjaju istu jedinicu, drugi će dobiti grešku "Neko je već izmenio ovu jedinicu, osveži stranicu" i tako se sprečava tiho gaženje izmena.

### 3.4. Pregled zaliha

**Sidebar → Jedinice** (`/jedinice`) — sve jedinice preko svih projekata sa filterima:

- Pretraga, projekat, objekat, status, tip, spavaće sobe (1, 2, 3, 4+), kupatila (1, 2, 3), terasa i bašta

Filter se čuva u URL-u — možeš da podeliš link sa konkretnim filterom.

---

## 4. Kupci

### 4.1. Unos novog kupca

**Sidebar → Kupci** (`/kupci`) → **"Novi kupac"** ili `/kupci/novi`.

**Tipovi:**

- **FIZIČKO_LICE** — ime, prezime, JMBG, telefon, email
- **PRAVNO_LICE** — naziv firme, PIB, matični broj, adresa, kontakt osoba
- **STRANAC** — bez JMBG-a, sa brojem pasoša

**Automatska detekcija duplikata:**

Sistem normalizuje telefon i email (uklanja razmake, +/-, normalizuje kapitalizaciju) i **traži postojećeg kupca** pre nego što ti dozvoli snimanje. Ako pronađe, prikazuje panel:

> "Marko Marković postoji sa istim telefonom (+381 63 111 2222). Otvori postojećeg / Nastavi ipak / Otkaži."

Ovo sprečava dvostruko unošenje istog kupca preko različitih agenata.

### 4.2. Izvor kupca

Bitno je postaviti tačan izvor (koristi se u izveštajima):

`WEB`, `PREPORUKA`, `SAJAM`, `OFFLINE`, `AGENCIJA`, `MARKETING`, `DRUGO`

### 4.3. Detalj kupca (`/kupci/{id}`)

Tabovi:

- **Pregled** — kontakt info + KPI (broj rezervacija, ugovorena vrednost)
- **Aktivnosti** — timeline: pozivi, mail-ovi, obilazak, sastanci. Klik "Nova aktivnost" beleži novi entry sa datumom + tipom + tekstom.
- **Rezervacije** — sve rezervacije ovog kupca (aktivne + istorijske)
- **Prodaje** — svi ugovori
- **Zadaci** — TODO liste vezane za ovog kupca
- **Dokumenti** — kopije lične karte, ugovori, itd.

### 4.4. Akcije

- **"Izmeni kupca"** — desni off-canvas preko detalja kupca, ista animacija kao novi kupac. Stari URL `/kupci/{id}/izmena` vraća na detalj. Sva polja iz kreiranja se mogu menjati (ime, prezime, telefon, email, budžet, izvor, napomena, preferirani kontakt). Detekcija duplikata se **ne** okida na edit-u.
- **"Nova rezervacija"** — otvara rezervaciju vezanu za ovog kupca (bira jedinicu)
- **"Zakaži zadatak"** — kreira zadatak sa rokom (opciono "podseti me email-om")
- **"Objedini sa drugim kupcem"** — merge dva zapisa u jedan (koristi kad greškom uneseš duplikat)
- **"Anonimizuj"** — GDPR opcija: uklanja lične podatke, zadržava statistiku

---

## 5. Rezervacije

### 5.1. Kreiranje rezervacije

Dva puta:

**A) Iz detalja jedinice** (`/jedinice/{id}` → "Rezerviši"):
- Bira postojećeg kupca ili kreira novog on-the-fly
- Traje **7 dana** podrazumevano (može override)

**B) Iz detalja kupca** (`/kupci/{id}` → "Nova rezervacija"):
- Isti wizard, ali kupac je već izabran

**Polja:**

| Polje | Napomena |
| --- | --- |
| Kupac | Već izabran ili iz liste |
| Jedinica | Već izabrana ili iz liste (samo Slobodna) |
| Datum rezervacije | Default: danas |
| Trajanje (dana) | Podrazumevano iz podešavanja projekta |
| Depozit | Iznos + valuta; može biti 0 |
| Napomena | Slobodan tekst |

### 5.2. Šta se dešava kada rezervišeš

1. Jedinica: Slobodna → Rezervisana
2. Rezervacija: status `AKTIVNA`
3. Ako je unesen depozit — kreira se `Payment` sa `type=DEPOZIT` (kada se konvertuje u prodaju, automatski se pripiše na prvu ratu)
4. Kupac dobija automatski email potvrde
5. Interni tim dobija notifikaciju (bell) i eventualno zadatak "Prati potpisivanje ugovora"

### 5.3. Isteklost i podsetnici

**Cron `expire-reservations`** (na svakih 15 minuta, `POST /api/v1/jobs/expire-reservations`):

- Samo odobrene rezervacije (`APPROVED`) kojima je `expiresAt` prošao:
  - Rezervacija → `EXPIRED`
  - Jedinica → `AVAILABLE`
  - In-app i email idu dodeljenom članu (ili kreatoru). Kupac ne dobija mail.
- Dva dana ranije `due-soon-notifications` šalje pismo kupcu i pravi zadatak. Nema automatskog zadatka za povraćaj depozita.

### 5.4. Ručne akcije na rezervaciji (`/rezervacije/{id}`)

- **Produži** — dodaje X dana rezervaciji (uz razlog, audit)
- **Otkaži** — status rezervacije postaje Otkazana i vraća jedinicu na Slobodna (uz razlog)
- **Konvertuj u prodaju** — glavni sledeći korak (v. tačku 6)
- Povraćaj depozita se ne radi sam — nema dugmeta koje automatski stornira depozit

### 5.5. Race-condition sigurnost

Partial unique index u bazi (`reservation_unit_active_unique`) **fizički ne dozvoljava** dve aktivne rezervacije nad istom jedinicom. Ako dva agenta istovremeno kliknu "Rezerviši" na isti stan, drugi dobija:

> "Konflikt: jedinica je već rezervisana."

---

## 6. Prodaja i plan otplate

### 6.1. Konverzija rezervacije

Iz `/rezervacije/{id}` → **"Konvertuj u prodaju"** — otvara wizard:

**Korak 1 — Osnovni podaci:**

| Polje | Primer |
| --- | --- |
| Datum ugovora | Default: danas |
| Broj ugovora | Slobodan tekst; može se generisati automatski |
| Ugovorena cena | Pre-popunjeno iz jedinice, može override |
| Popust | Iznos (fiksan ili %) |
| Konačna cena | Autopopunjeno |
| Način plaćanja | `GOTOVINA`, `KREDIT`, `PLAN_OTPLATE` |
| Datum ulaska u posed | Očekivani datum primopredaje |

**Korak 2 — Plan otplate** (ako si izabrao `PLAN_OTPLATE`):

Tabela rata koje popunjavaš:

| # | Iznos | Datum dospeća | Opis |
| --- | --- | --- | --- |
| 1 | 20.000 EUR | 15.09.2026 | Kapara pri potpisu |
| 2 | 40.000 EUR | 15.10.2026 | Rata 1 |
| 3 | 40.000 EUR | 15.12.2026 | Rata 2 (etaža 3) |
| 4 | 40.000 EUR | 15.03.2027 | Rata 3 (fasada) |
| 5 | 35.000 EUR | 15.10.2027 | Primopredaja ključa |

Sistem proverava da zbir rata = konačna cena (upozorava ako nije).

**Postoji i "Predefinisani planovi"** — ako u podešavanjima projekta imaš standardnu šemu (npr. 10-40-40-10), možeš izabrati "Primeni šablon" i sistem popuni sve rate.

### 6.2. Šta se dešava kada potvrdiš

Sve u jednoj transakciji:

1. `Sale` se kreira sa svim `PaymentPlan` rate stavkama
2. Jedinica: `REZERVISANA` → `PRODATA`
3. Rezervacija: `AKTIVNA` → `KONVERTOVANA`
4. Depozit iz rezervacije (ako postoji) → automatski se alocira na prvu ratu
5. Ako je kupac agencijski → kreira se `Commission` zapis (v. tačku 8)
6. Emituje se notifikacija svima koji trebaju znati (prodavac, finansije)
7. Šalje se email potvrde kupcu sa PDF ugovorom (ako postoji šablon)
8. Audit: `sale.created`, `unit.status_changed`, `reservation.converted`, `commission.created`

### 6.3. Detalj prodaje (`/prodaje/{id}`)

Tabovi:

- **Pregled** — cena, popust, status, procenat naplate
- **Plan otplate** (`/prodaje/{id}/plan-placanja`) — tabela rata + akcije
- **Uplate** — sve zabeležene uplate + FIFO alokacija
- **Dokumenti** — ugovor, aneksi, PDF-ovi
- **Timeline** — hronologija svih promena statusa

### 6.4. Akcije nad prodajom

- **Izmeni prodaju** — ograničeno na non-financial polja (napomena, broj ugovora)
- **Izmeni plan otplate** — može se izmeniti iznos i datum rate, uz obavezan razlog (audit); zaključana ako su rate već delimično uplaćene bez `sale.plan_edit_paid` dozvole
- **Otkaži prodaju** — samo ako nije uplaćeno ništa; vraća jedinicu na Slobodna, rezervaciju možeš ponovo otvoriti
- **Storniraj prodaju** — ako je bilo uplata: storno svih uplata, vraća stanje pre prodaje, obavezan razlog

### 6.5. Direktna prodaja bez rezervacije

Iz detalja jedinice: **"Prodaj direktno"** (dostupno samo dok je jedinica Slobodna). Wizard je isti kao 6.1 samo bez koraka rezervacije.

Koristi se kad kupac uplaćuje u kešu i preskače proces rezervacije.

---

## 7. Uplate

### 7.1. Evidentiranje uplateimage.png

Dve rute:

**A) Iz detalja prodaje** (`/prodaje/{id}`) → "Evidentiraj uplatu" — najčešće.

**B) Sidebar → Uplate** (`/uplate`) → "Nova uplata" — kad ne znaš za koju prodaju vezuješ.

**Polja:**

| Polje | Primer |
| --- | --- |
| Prodaja | (autopopunjeno ako si došao iz detalja) |
| Iznos | `20.000,00` |
| Valuta | Nasleđuje se od prodaje |
| Datum uplate | Default: danas |
| Način | `BANKARSKI_TRANSFER`, `GOTOVINA`, `KARTICA`, `KOMPENZACIJA`, `DRUGO` |
| Referenca / broj naloga | Broj izvoda ili plaćanja |
| Napomena | Slobodan tekst |

### 7.2. FIFO alokacija — automatska

Kada snimiš uplatu:

1. Sistem uzima **najstariju otvorenu ratu** i alocira uplatu prvo na nju
2. Ako uplata pređe iznos rate → ostatak se alocira na sledeću najstariju ratu
3. Ako pređe **sve otvorene rate** → ostatak ostaje kao `unappliedAmount` (neraspoređeni saldo)
4. Ažurira `sale.amountPaid`, `sale.amountRemaining`, `sale.paidPercent`, `sale.paidStatus`
5. Ako je prodaja u potpunosti plaćena → status ide u `ZAVRŠENA`, kupac dobija zahvalnicu

### 7.3. Ručna alokacija (napredna)

U detalju uplate (`/uplate/{id}` ili preko modala iz `/prodaje/{id}`): dugme **"Realociraj"** — otvara panel gde ručno biraš koliko ide na koju ratu (koristi se npr. kad kupac napiše "ovaj iznos je za ratu 3, ne za 2").

### 7.4. Više prodaja — jedan uplatilac

Ako kupac uplati jednom sumom za više svojih prodaja (npr. stan + garaža):

- Klikni **"Nova uplata"** → izaberi kupca → panel "Rasporedi po prodajama" → unesi iznose po prodaji.

### 7.5. Storniranje uplate

Detalj uplate → **"Storniraj"**:

- Kreira **negativnu alokaciju** (audit-trail očuvan, ništa se ne briše)
- Rate se vraćaju u prethodno stanje
- Ako je prodaja bila `ZAVRŠENA` — vraća se u `AKTIVNA`
- Obavezan razlog

### 7.6. Podsetnici i kašnjenja

**Cron `overdue-installments`** (dnevno u 09:00):

- Detektuje rate čiji `dueDate < now` i status je `OTVORENA`
- Postavlja rate u `KAŠNJENJE`
- Šalje kupcu email + notifikaciju iz šablona (3 nivoa: 3 dana pre, na dan, 7 dana posle)
- Kreira zadatak finansijama "Kontaktiraj kupca zbog kašnjenja"

Šablone email-ova možeš izmeniti u `/administracija/naplata/sabloni` (super-admin).

---

## 8. Agencijski portal i provizije

### 8.1. Poziv agencije (od strane investora)

**`/agencije`** — investitor šalje poziv **emailom** (naziv opciono).
Ne mora da zna da li agencija već ima nalog. Agencija takođe može
sama da se registruje na `/registracija/agencija` (besplatan
`partner` nalog); katalog mreže vidi odmah, a zahtev za saradnju
tek posle verifikacije. Pun inventar i dalje ide preko konekcije.

- **Novi email:** sistem pravi partner org i šalje link za
  registraciju. Vlasnik unosi ime + lozinku **i** profil agencije
  (sva polja sem sajta). Tek tada se pending
  konekcija aktivira.
- **Postojeća agencija:** email „Investitor X vas poziva“ →
  `/agencija/konekcije` → **Prihvati poziv**. Kasniji pozivi ostaju
  `INVITED` dok se ne prihvate.
- Posle Prihvati, investitor deli projekte (`AgencyProjectAccess`) i
  bira provizijska pravila (v. 8.4).
- Super-admin može da napravi agenciju iz Administracija →
  Organizacije (uvek plan `partner`, ACTIVE, bez trial-a) ili da je
  stavi u `SUSPENDED` / `CLOSED`.

### 8.2. Agencija registruje interesenta

Agent se uloguje → **Sidebar → Moji kupci** → **"Registruj interesenta"** (`/moji-kupci`):

- Bira **projekat** (samo one za koje ima pristup)
- Unosi kupca. Konflikt se gleda po telefonu i emailu, ne po JMBG-u
- Sistem proverava:
  - Da li već postoji zaštita nad istim kupcem od drugog agenta ⇒ `CONFLICT_REVIEW`
  - Da li ima prethodni ugovor sa investorom ⇒ `CONFLICT_REVIEW`
  - Inače ⇒ status `PENDING`

### 8.3. Investor odobrava/odbija

**`/agencije/registracije`** — svi zahtevi:

- Klik na zahtev → detalj → **"Odobri"** ili **"Odbij"** (uz razlog)
- Odobreni prelazi u odobreno. Rok je broj dana na toj saradnji. Ako nije unet, traje **30 dana**
- Prodaja tom kupcu u tom roku vezuje se za agenciju i ulazi u proviziju

### 8.4. Provizijska pravila

**`/administracija/provizije/pravila`** (super-admin ili investor-owner):

| Polje | Napomena |
| --- | --- |
| Agencija | Konkretno ili "Sve agencije" |
| Projekat | Konkretno ili "Svi projekti" |
| Tip jedinice | Opciono filter |
| Formula | `Fiksno` (X EUR po prodaji) ili `Procentualno` (% od cene) |
| Iznos / procenat | Vrednost |
| Uslov | Opciono: "Samo ako je prodaja ≥ 100k" |
| Aktivno od / do | Vremenski okvir |

Pravila se evaluiraju po **najspecifičnijem match-u** (agencija + projekat + tip > agencija + projekat > agencija > default).

### 8.5. Automatska provizija

Kada se kreira `Sale` sa kupcem koji ima aktivnu zaštitu:

1. Sistem nađe agenciju + primenjivo pravilo
2. Kreira `Commission` zapis (status `NA_ČEKANJU`)
3. **Snapshot** iznosa i pravila se čuva na komisiji (immutable) — kasnija promena pravila ne menja postojeće provizije
4. Notifikacija agenciji: "Nova prodaja preko vaše agencije, provizija: X EUR"

### 8.6. Lifecycle provizije

| Status | Ko postavlja | Kada |
| --- | --- | --- |
| `NA_ČEKANJU` | Sistem | Odmah po kreiranju prodaje |
| `ODOBRENA` | Investor | Ručno u `/provizije/{id}` (ili automatski nakon 1. rate ako je globalno uključeno) |
| `SPREMNA_ZA_ISPLATU` | Sistem | Kad je kupac uplatio dovoljno za pokrivanje provizije |
| `ISPLAĆENA` | Investor | Kad zabelezi isplatu (`CommissionPayout`) |
| `OTKAZANA` | Investor | Ako je prodaja stornirana |

Agencija svoje provizije vidi u **Moje provizije** (`/moje-provizije`).

### 8.7. Ponuda za agenciju

**Sidebar → Ponuda** (`/ponuda`) — samo `AGENCY` role.

- Gore: referral kartica po investitoru (kod, QR, **Kopiraj link**).
  Link je `https://<host>/p/r/<kod>` — kupac vidi katalog, **ne**
  prijavu. Vidi [`referral.md`](./referral.md).
- Dole: projekti za koje agencija ima aktivan pristup.
- Klik na projekat (`/ponuda/{id}`) → detalj + jedinice
  (`/ponuda/{id}/jedinice`). Kod ili **Detalji** otvara stan
  (`/ponuda/{id}/jedinice/{unitId}`) — karakteristike, lokacija,
  javni opis, osnova i fotografije koje je investitor podelio.
- Ako investor sakrije cene — agent vidi šifru + osnovne info.

Iz liste jedinica agent može **"Rezerviši"** za svog kupca (ako je
investitor dozvolio rezervacije na tom projektu).

---

## 9. Zadaci i notifikacije

### 9.1. Zadaci

**Sidebar → Zadaci** (`/zadaci`) — investitor i agencija. Tabovi:

- **Moji zadaci** — otvoreni zadaci dodeljeni tebi
- **Danas** — tvoj rok je danas
- **Prekoračeni** — tvoj rok je prošao, nije završeno
- **Nadolazeći** — tvoj rok u narednih 7 dana
- **Završeni** — tvoji završeni zadaci
- **Tim** — samo vlasnik i admin: svi otvoreni zadaci organizacije, ko je zadužen, šta kasni

**Kako se zadatak dodaje (danas u kodu):**

1. `/zadaci` → **Novi zadatak** (naslov + rok obavezni; kupac opcion; vlasnik/admin bira kolegu)
2. Kartica kupca (`/kupci/{id}` ili brze akcije) → **Zadatak** — uvek vezan za tog kupca, dodeljen tebi

Kupac **nije** obavezan. Dodeljena osoba dobija in-app notifikaciju i email (osim ako dodeliš sebi).

Svaki zadatak ima naslov, opcion opis, opcionog kupca, rok, prioritet i `assignedUser`. `due-soon-notifications` sam pravi jedan zadatak visokog prioriteta kad rata dospeva u narednih 7 dana ili odobrena rezervacija ističe u naredna 2 dana. Ključ `sourceKey` sprečava duplikat. Veza zadatka na rezervaciju ili prodaju i dalje nije posebno polje — zadatak nosi kupca, projekat i jedinicu.

### 9.2. Notifikacije

Zvono gore desno pokazuje broj nepročitanih. Otvara dropdown; klik na notifikaciju vodi na relevantnu stranicu.

**Pun pregled:** `/obavestenja` — sve notifikacije po kategorijama (`REZERVACIJA`, `PRODAJA`, `UPLATA`, `AGENCIJA`, `PROVIZIJA`, `NAPLATA`, `SISTEM`).

Notifikacije se šalju istovremeno kao **email + in-app** (kanal se određuje po tipu događaja i podešavanjima korisnika).

**Podešavanja notifikacija** — `/podesavanja/notifikacije` (u profilu). Svaki korisnik može isključiti:
- Konkretne kategorije za email
- "Ne šalji notifikacije van radnog vremena"

---

## 10. Dokumenti

**Sidebar → Dokumenti** (`/dokumenti`) — centralizovani repozitorijum.

### 10.1. Gde fajl živi

Fajl je uvek vezan za jedan zapis preko `entityType` + `entityId`:

- `Project`, `Unit`, `Buyer`
- `Sale`, `Reservation`
- kod upravnika: `ManagedBuilding`, `ManagedUnit`, `MaintenanceTicket`, `Assembly`
- opšti fajl sa stranice `/dokumenti`: `General` / `general`

Kategorija je posebno polje (`PROJECT`, `UNIT`, `BUYER`, `RESERVATION`,
`SALE`, `PAYMENT`, `AGENCY`, `COMMISSION`, `INVOICE`, `KYC`, `BUILDING`,
`TICKET`, `ASSEMBLY`, `DUES`, `OTHER`). Nema tipova UGOVOR / PLAN / SLIKA.

Ugovor se otprema na prodaji, fotografija na jedinici ili projektu, KYC
na kupcu. Stranica `/dokumenti` ne traži ručni unos tog broja.

### 10.2. Biblioteka `/dokumenti`

`document.read` vidi listu. Bez filtera su poslednjih **50**. Naziv ili
bilo koji filter traži kroz celu firmu, do **100** stavki.

Parametri u adresi:

| Parametar | Značenje |
| --- | --- |
| `q` | deo `originalFileName`, bez obzira na velika i mala slova |
| `projekat` | id projekta |
| `jedinica` | id jedinice |
| `kupac` | id kupca |
| `kategorija` | jedna vrednost iz liste iznad |
| `dokument` | tačno jedan fajl, prečica sa druge stranice |

Svi popunjeni uslovi važe zajedno, i fajl mora pripadati aktivnoj firmi
(`deletedAt` prazan). Nepoznat `dokument` ostavlja praznu listu.

Šta filter zaista vuče:

- **Projekat** — fajlovi projekta, jedinica tog projekta, i prodaja ili
  rezervacija tih jedinica. Lista jedinica se sužava.
- **Jedinica** — fajlovi jedinice i njene prodaje ili rezervacije.
  Izbor jedinice upisuje i njen projekat.
- **Kupac** — fajlovi kupca i prodaje ili rezervacije na njegovo ime.
  Pravno lice se bira po `legalName`.
- **Jedinica + kupac** — samo fajl koji zadovoljava oba, najčešće
  dokument te prodaje. Fotografija stana i KYC tada ispadaju.

Kolona **Vezano za** otvara `/projekti`, `/jedinice`, `/kupci`,
`/prodaje` ili `/rezervacije`.

Link **U dokumentima** stoji na listi fajlova (kupac, obe liste na
prodaji), na fotografijama jedinice i projekta, na dokumentima zgrade,
skupštini, stanu, kvaru (fotografije i fajlovi) i na fotografiji u
ponudi agencije. Nema ga na `/p/kupac`, u portalu stanara, niti na
izvodu banke.

### 10.3. Upload

- Na `/dokumenti`, uz `document.manage`: kategorija, vidljivost, fajl.
  Veza ostaje `General` / `general`.
- Na kartonu, prodaji, jedinici i zgradi: isti `POST /documents`, ali
  sa `entityType` i `entityId` te stranice.
- Formati prolaze kroz MIME allowlist (PDF, slike, Word, Excel, CSV,
  običan tekst). Maksimum 20 MB.
- KYC sa kartona kupca ide kao kategorija `KYC` i vidljivost `INTERNAL`.

### 10.4. Sigurnost

- Fajlovi su u S3 ili lokalno (`STORAGE_PROVIDER`).
- `GET /api/v1/documents/:id/download` traži `document.read`. Lokalno
  strimuje fajl. Na S3 radi 302 na signed URL od oko **5 minuta**.
- Investitor i upravnik preuzimaju fajl svoje firme. Agencija preuzima
  samo `AGENCY_SHARED` ili `BUYER_SHARED`, i samo dok je konekcija
  aktivna.
- Brisanje u app-u je soft-delete: fajl ostaje u bucketu **45 dana**,
  zatim ga cron `purge-deleted-documents` (04:00) obriše.
- Izuzetak je mejl kolegi iz 10.6: taj link ne traži prijavu.

### 10.5. Foto-galerije

- Na detalju jedinice i projekta panel *"Fotografije"* prikazuje sve
  dokumente `mimeType` = `image/*` u mreži sa lightbox pregledačem.
- Redosled se čuva u `Document.sortOrder`, a jedna fotografija po
  entitetu može biti označena kao **naslovna** (`Document.isCover`) —
  koristi se u javnoj ponudi i Open Graph pregledu link-a.
- Manipulacije (upload, promena naslovne, brisanje) zahtevaju
  `document.manage`.

### 10.6. Link članu tima

Na `/dokumenti`, uz `document.manage`, **Podeli** šalje mejl aktivnom
članu iste firme. Adresa se ne kuca. Deaktiviran ili banovan član nije
u listi.

- Podrazumevano link važi **tačno 24 sata** od slanja. Mejl pokazuje
  rok u vremenskoj zoni `Europe/Belgrade`. Posle toga stranica kaže da
  link više ne otvara fajl. Poruka u sandučetu ostaje.
- **Trajni link** nema `expiresAt`. Važi dok ga neko sa
  `document.manage` ne povuče u istom dijalogu. Povlačenje gasi i
  link od 24 sata.
- Mejl nosi `APP_URL/d/{token}`. Token ima 192 bita (`base64url`) i
  ne vraća se u listi poslatih linkova.
- `GET /d/{token}` nema sesiju. Dok je red aktivan, a fajl nije obrisan
  ni očišćen sa skladišta, pregledač dobija signed URL od 5 minuta
  (originalno ime fajla) ili, lokalno, sam fajl.
- Ako mejl ne ode, red se briše. Ne ostaje link koji niko nije dobio.
- Ovo nije `/p/[token]` ni `/p/kupac/[token]`.

Tabela `document_share`. Migracija
`20261203200000_document_share`. Audit: `document.shared`,
`document.share_revoked`. Šablon: `documentShareEmail`.

---

## 11. Izveštaji

**Sidebar → Izveštaji** (`/izvestaji`) — sekcije:

| Izveštaj | Ruta | Šta prikazuje |
| --- | --- | --- |
| Prodaje | `/izvestaji/prodaje` | Broj i vrednost prodaja po mesecu, projektu, prodavcu, statusu |
| Zalihe | `/izvestaji/zalihe` | Ukupno / dostupno / rezervisano / prodato po projektu i tipu |
| Uplate | `/izvestaji/uplate` | Ukupno naplaćeno, dospelo, otvoreno, prosečno kašnjenje, top kupci |
| Rezervacije | `/izvestaji/rezervacije` | Konverzija (koliko % → prodaja), prosečno trajanje, top prodavci |
| Kupci | `/izvestaji/kupci` | Izvor kupaca, demografija, ROI po kanalu marketinga |
| Agencije | `/izvestaji/agencije` | Prodaje po agenciji, provizije, top agenti |

**Za sve:**
- Filter: datumski opseg, projekat, valuta
- **Eksport** u CSV / XLSX
- **Deljenje** — link koji zadržava filter za tim (zahteva `report.read` dozvolu)

Svaka stranica izveštaja sada dodatno prikazuje **grafikone iz
postojećih agregata** (donut po statusu, stubovi po kanalu, mesečni
trend prodaja) — bez novih upita, samo render podataka koje servisi
već vraćaju. Grafikoni su ugrađeni preko `src/components/charts/`
omotača (`chart-card`, `status-donut`, `trend-line`, `funnel-bars`).

---

## 11.1. Kanban za rezervacije i prodaje

- `/rezervacije?view=board` i `/prodaje?view=board` prekidač na vrhu
  stranice otvara Kanban tablu umesto liste.
- Karta jedne rezervacije/prodaje se prevlači između kolona; server je
  autoritet, tabla samo *vizuelno gasi* kolone koje FSM ne dozvoljava
  (npr. iz `REJECTED` se ne može nigde, `PAYMENT_IN_PROGRESS` na prodaji
  je samo za čitanje jer se izvodi iz uplata).
- Ispuštanje na `CONVERTED` (rezervacije) ne šalje zahtev direktno —
  otvara postojeći dijalog za konverziju u prodaju, jer je cena
  obavezna.
- Za sve promene se šalje `expectedVersion` iz karte (optimističko
  zaključavanje). Ako je neko drugi izmenio, klijent dobija poruku i
  refresh-uje stranicu.

## 11.2. Kalendar

- **Sidebar → Kalendar** (`/kalendar`) — mesečna mreža sa šest
  izvora: rokovi rezervacija (`Reservation.expiresAt`), dospele rate
  (`PaymentInstallment.dueDate`), zadaci (`Task.dueAt`), planirane
  primopredaje (`Sale.plannedHandoverDate`), rokovi iz toka projekta
  (`ProjectStep.dueDate`) i istek dozvola
  (`ProjectStep.decisionValidUntil`).
- Filter dugmad na vrhu isključuju pojedinačne tipove događaja. Klik
  na traku vodi na povezan entitet.
- Dnevni cron `project-deadline-reminders` (07:15) pravi HIGH-priority
  zadatak za svaki rok koraka u narednih 7 dana i za svaki istek
  dozvole u narednih 30 dana — idempotentno (jedan zadatak po
  `stepId`). Vlasnik zadatka je zadužena osoba na koraku ili, ako je
  prazno, onaj ko je napravio projekat.

## 11.3. Cmd+K globalna pretraga

- Prečica `Ctrl/⌘ + K` (ili dugme u sidebar-u / mobilnom header-u)
  otvara paletu sa globalnom pretragom projekata, jedinica i kupaca.
- Backend (`GET /api/v1/search?q=`) poziva postojeće `listProjects`,
  `listUnits` i `listBuyers` samo za entitete za koje korisnik ima
  odgovarajuće `read` dozvole — agencijski korisnik nikad neće videti
  kupce investitora.
- Debounce 200 ms i race-guard: ako brzo kucate, prikazuje se samo
  najnoviji rezultat.

## 11.4. Javna ponuda jedinice (`/p/[token]`)

- Sa detalja jedinice, panel *"Podeli sa kupcem"* kreira token preko
  `POST /api/v1/units/[id]/share`. Token je
  `crypto.randomBytes(24).toString("base64url")` (~192 bita entropije).
- Kupac otvara link bez logina; server whitelist-uje polja pre
  renderovanja (nikad `internalNotes`, nikad podatke drugih kupaca).
- Cene se sakrivaju server-side kada je `showPrice=false`, Open Graph
  slika se generiše iz naslovne fotografije, a stranica je označena
  `noindex`.
- Opoziv linka je trenutan (`revokedAt`), a slike se serviraju preko
  odvojene rate-limitovane `GET /api/public/share/[token]/image/[docId]`
  rute koja re-verifikuje da dokument pripada baš toj jedinici.

## 11.5. Komentari i @mentions

- Na detalju kupca i detalju prodaje postoji panel *"Komentari"*.
- Autocomplete predlaže članove organizacije kad ukucate `@`; server
  parsira spomene i šalje im in-app notifikaciju (`BUYER` / `SALE`
  kategorija) sa direktnim linkom.
- Autor može obrisati svoj komentar; brisanje je soft-delete
  (`deletedAt`).

## 11.6. Interaktivni floor-plan

- Na svakoj kartici sprata u strukturi projekta ime je link ka
  `/spratovi/[id]`.
- Ako je za sprat učitana osnova (`Floor.floorPlanUrl`), SVG preklop
  oboji poligone jedinica po statusu (`FloorPlanArea`), klik na poligon
  vodi na jedinicu. Editor za crtanje poligona je planiran posle
  15.10.2026 — do tada se poligoni unose kao JSON.

---

## 12. Podešavanja tenant-a

**Sidebar → Podešavanja** (`/podesavanja`) — dostupno svim ulogama sa različitim prikazima.

### 12.0. Moj nalog (`/podesavanja/profil`)

Svaki ulogovani korisnik (uključujući agenta i super-admina bez aktivne org):

- Ime
- Email — potvrda stiže na **staru** adresu; nova važi posle klika
- Lozinka — trenutna + nova (min. 10). Ostale sesije se odjavljuju
- Jezik aplikacije

Nije profil firme. Impersonacija blokira promenu emaila i lozinke.

### 12.1. Organizacija (`/podesavanja/organizacija`)

- Naziv, PIB, adresa, kontakt (koristi se na fakturama)
- Logo — PNG/JPEG/WebP ili **sanitizovani SVG** (S3, javni stream sa CSP)
- Bankarski računi
- Agencija: isti ekran je **obavezan** na registraciji i posle svake prijave dok se ne popune sva polja sem sajta. Bez toga portal ostaje zaključan.

### 12.2. Korisnici (`/podesavanja/korisnici`)

- Lista svih članova tenant-a
- **"Pozovi člana"** — email pozivnica sa izborom uloge
- **"Promeni ulogu"** — samo vlasnik
- **"Ukloni člana"** — uklanja pristup (audit-trail očuvan)

### 12.3. Pretplata (`/podesavanja/pretplata`)

- Samo **investitor**. Agencija (partner) **nema** ovaj meni — nema pretplate, trial-a ni SaaS fakture.
- Trenutni plan (Starter / Growth / Scale)
- Datum sledeće naplate
- Cikl (mesečno / kvartalno / godišnje)
- **Skoro fakture** (tabela zadnjih 5)
- Promena plana ide preko platform admina (Naplata organizacije)

### 12.4. Fakture (`/podesavanja/fakture`)

- Owner, admin i finansije. Ostali sa Pretplate ne idu na ovaj URL.
- Sve tvoje fakture (za tvoj SaaS plan)
- Klik za PDF download
- Detalj (`/podesavanja/fakture/{id}`) — stavke + IPS QR + status uplate

---

## 13. Super-admin operativa

Vidljivo samo `SUPER_ADMIN` ulozi. Sidebar → **Administracija** (`/administracija`).

### 13.1. Organizacije (`/administracija/organizacije`)

- Lista svih tenant-a
- Klik na org → detalj sa tabovima:
  - **Pregled** — osnovne info, plan, članovi
  - **Naplata** (`/administracija/organizacije/{id}/naplata`) — sve fakture, uplate, provizije, akcije nad pretplatom (aktiviraj/promeni plan/pauziraj/otkaži)
  - **Timeline** — sve promene statusa

**"Nova organizacija"** (`/administracija/organizacije/nova`) — ručno kreiranje tenant-a bez čekanja na signup.

Pored **trajanja probnog perioda** forma traži **datum početka aktivacije** (isto na izmeni organizacije i pri kreiranju iz lead-a). Datum je kalendarski dan u Beogradu: nalog se uključuje u ponoć tog dana. Broj dana trial-a kreće od te ponoći, ne od trenutka snimanja. Pre tog trenutka članovi nemaju pristup — nema ekrana, pretplate ni izvoza (`ORGANIZATION_NOT_ACTIVE`). Super-admin i dalje može da uđe u tenant i da pripremi podatke. Agencija nema ovo polje. Ako je status **Aktivan**, datum i dalje drži članove napolju do ponoći, a trial sat se ne vodi.

### 13.2. Korisnici platforme (`/administracija/korisnici`)

- Svi korisnici svih tenant-a
- Filter po ulozi, tenant-u, statusu

**Impersonate:**

- Klik na korisnika → **"Uloguj se kao ovaj korisnik"** — otvara novu sesiju u tenant-u tog korisnika
- Trakica gore ("Impersonating: Marko Marković — Odjavi se") — jasno je vidljivo
- Sve akcije se audituju sa `impersonatedBy` metapodatkom
- **"Stop Impersonating"** vraća te u super-admin sesiju

Koristi se za support, debugging, i verifikaciju bug-ova.

### 13.3. Planovi (`/administracija/planovi`)

- Pun CRUD SaaS planova sa iz UI-ja: lista → **Novi plan**, klik **Izmeni** za detalj, **Opasna zona** na kraju forme (arhiviraj / vrati u upotrebu / trajno obriši).
- Šifra plana je zaključana posle kreiranja (istorijske reference).
- Cena po ciklusu (mesečno / kvartalno / polugodišnje / godišnje) — prazne vrednosti se autopopunjavaju kao `N × mesečna`.
- Jednokratna naknada za onboarding, valuta, kvote (projekti/jedinice/članovi/agencije), probni period, `active`/`publiclyAvailable`/`recommended` flag-ovi.
- Skriveni plan `partner` (0 €, nije na cenovniku) je **obavezan** za svaku `AGENCY` org. Ne arhivirajte ga. Ne dodeljujte ga investitoru.
- Trajno brisanje je moguće samo dok plan nema referencu (pretplata / faktura). U suprotnom se koristi **Arhiviraj**.
- Detaljno u [`docs/roles-and-plans.md`](./roles-and-plans.md#2-uređivanje-saas-planova).

### 13.3a. Role i dozvole (`/administracija/role`)

- Padajući meni sa svim rolama (`INVESTOR_*`, `SALES_*`, `FINANCE`, `AGENCY_*`, `SUPER_ADMIN`).
- Matrix tabela: red = dozvola `resurs.akcija`, kolone = Podrazumevano / Trenutno / Akcija.
- Super-admin može da uključi/isključi bilo koju dozvolu za bilo koju rolu bez izmene koda.
- Sve izmene se pamte u `role_permission_override` i mogu se u svakom trenutku vratiti klikom **Podrazumevano** (po redu) ili **Vrati rolu na podrazumevano** (za celu rolu).
- SUPER_ADMIN uvek zadržava `platform.*` dozvole — ne mogu se ukloniti (bezbednosna garancija).
- Sve promene ostavljaju audit trag (`role_override.set` / `role_override.reset`).
- Detaljno u [`docs/roles-and-plans.md`](./roles-and-plans.md#1-uređivanje-rola-i-dozvola).

### 13.4. Naplata (`/administracija/naplata`)

Ceo billing modul — pogledaj sekciju [15](#15-saas-naplata-billing-modul).

### 13.5. Revizija (`/administracija/revizija`)

Audit-log preko svih tenant-a:

- Filter po datumu, tenant-u, akciji, korisniku, entitetu
- Prikazuje `previousValues` → `newValues` diff
- Immutable — nema brisanja

---

## 14. Automatizacija (cron jobs)

Cron-ovi se pokreću preko `POST /api/v1/jobs/{name}` sa headerom `x-cron-secret`. Pun spisak je u [`cron-jobs.md`](./cron-jobs.md).

### 14.1. Registrovani cron-ovi

Imena, raspored i ponašanje su u [`cron-jobs.md`](./cron-jobs.md).
Stara imena (`reservation-reminders`, `overdue-installments`,
`billing.sync-sef`) nisu rute. `billing-sync-sef` samo ponavlja
`FAILED` i, dok SEF transport nije uključen, ne beleži prihvat.

### 14.2. Ručno pokretanje

Super-admin: **`/administracija/naplata/automatizacija`** — svaki cron ima dugme **"Pokreni odmah"**. Rezultat + audit trag su vidljivi u sekciji "Skoro pokretanja".

### 14.3. Concurrency (bez dvostrukog izvršavanja)

Svaki cron akvire lock na `BillingJobRun` tabeli (partial unique index na `type WHERE status='RUNNING'`). Ako pokušaš da pokreneš isti cron dvaput istovremeno, drugi dobija `alreadyRunning: true` i tiho izlazi.

---

## 15. SaaS naplata (billing modul)

Ceo modul za naplatu tvojih klijenata za korišćenje PropertyDesk-a. Detaljna dokumentacija u [`docs/billing/`](./billing/).

### 15.1. Glavne stranice (super-admin)

`/administracija/naplata`:

| Sekcija | Ruta | Šta radi |
| --- | --- | --- |
| Dashboard | `/administracija/naplata` | KPI, otvorene fakture, red za pregled |
| Podešavanja | `/administracija/naplata/podesavanja` | Master prekidač, auto-generisanje, cikli, format broja fakture |
| Automatizacija | `/administracija/naplata/automatizacija` | 7 cron-ova sa "Pokreni odmah" |
| Profil izdavaoca | `/administracija/naplata/profil-firme` | Podaci firme na fakturama, SEF API ključ |
| Poslovni računi | `/administracija/naplata/racuni` | IBAN + model plaćanja |
| Planovi | `/administracija/naplata/planovi` | Cene po cikli (mesečno/kvartalno/…) |
| Fakture | `/administracija/naplata/fakture` | Sve fakture svih tenant-a |
| Uplate | `/administracija/naplata/uplate` | Sve SaaS uplate |
| Bankarski izvodi | `/administracija/naplata/izvodi` | CSV/XLSX upload + red za pregled |
| SEF | `/administracija/naplata/sef` | Elektronsko fakturisanje (Sistem Elektronskih Faktura Srbije) |
| Šabloni email-ova | `/administracija/naplata/sabloni` | 14 gotovih šablona (izdavanje, podsetnik, prekid) |
| Podsetnici | `/administracija/naplata/podsjetnici` | Raspored slanja podsetnika |

### 15.2. Ključne funkcionalnosti

- **Automatska generacija faktura** — na osnovu ciklusa pretplate
- **Automatsko slanje** — email + PDF sa IPS QR kodom
- **FIFO alokacija** — uplate se raspoređuju po najstarijim fakturama
- **Postpaid transitions** — automatsko degradiranje pretplate ako se ne plati (podesivo)
- **SEF integracija** — automatsko slanje u državni sistem (stub trenutno, produkcijski gateway u sledećem release-u)
- **Bankarski izvodi** — CSV/XLSX upload, 5-signal matcher automatski povezuje uplate sa fakturama

Više detalja u [`docs/billing/README.md`](./billing/README.md).

---

## 16. Mobilna upotreba

App je PWA (Progressive Web App) — može se instalirati na telefon:

- Android/Chrome: "Add to Home Screen"
- iOS/Safari: "Add to Home Screen"

Nakon instalacije radi kao native app (fullscreen, ikonica).

### 16.1. Mobilna navigacija

Na uređajima < 768px sidebar postaje **bottom nav bar** sa 5 ključnih ikonica + "More" dugme koje otvara punu listu (`/more`).

### 16.2. Brze akcije

Iz mobilnog UX-a najčešće akcije su optimizovane za dodir:

- Klik "+" na dugme (fixed bottom-right) → "Nova rezervacija" / "Nova uplata" / "Novi kupac"
- Swipe-left na jedinici u listi → "Rezerviši"
- Swipe-left na zadatku → "Označi kao završen"

### 16.3. Offline behavior

Osnovne stranice su cached preko service worker-a. Bez interneta:
- Možeš čitati zadnje viđene liste
- Kreiranje entiteta je blokirano (zahteva sinhronizaciju)
- Snap-toast obaveštava korisnika o stanju konekcije

---

## 17. Uloge i dozvole — brzi vodič

### 17.1. Investor uloge

| Uloga | Šta vidi | Šta može |
| --- | --- | --- |
| `INVESTOR_OWNER` | Sve | Sve, uključujući brisanje projekta, potvrdu faza i naplatu |
| `INVESTOR_ADMIN` | Sve | Sve osim brisanja tenant-a i finansijskih akcija; potvrđuje faze |
| `PROJECT_MANAGER` | Projekti, tok, troškovi | Vodi korake, kači dokumenta, **šalje fazu na potvrdu**, vidi troškove; ne potvrđuje fazu |
| `PROJECT_ASSOCIATE` | Projekti, tok | Unosi podatke i dokumenta u otvorenoj fazi; ne šalje, ne potvrđuje, ne vidi troškove |
| `SALES_MANAGER` | Sve prodaje + zalihe | Kreira rezervacije, prodaje, upravlja timom |
| `SALES_AGENT` | Sopstvene prodaje | Kreira rezervacije, unosi kupce, prati svoje ugovore |
| `FINANCE` | Sve uplate, plan otplate | Zabeležava uplate, generiše fakture, izveštaji |
| `INVESTOR_VIEWER` | Sve read-only | Čita sve, ne menja ništa |

### 17.2. Agencijske uloge

| Uloga | Šta vidi | Šta može |
| --- | --- | --- |
| `AGENCY_OWNER` | Sve u tenant-u agencije | Sve, uključujući upravljanje agentima i konekcijama |
| `AGENCY_ADMIN` | Sve | Kao owner osim brisanja tenant-a |
| `AGENCY_AGENT` | Svoje kupce + ponuda | Registruje kupce, rezerviše, kreira ugovore |
| `AGENCY_VIEWER` | Sve read-only | Samo čitanje |

### 17.3. Platformske uloge

| Uloga | Ko je | Dozvole |
| --- | --- | --- |
| `SUPER_ADMIN` | Ti (vlasnik platforme) | Sve, plus impersonate, plus billing, plus admin panel |

### 17.4. Kako se dodjeljuje uloga

- Novi član — pri pozivanju biraš ulogu
- Postojeći član — vlasnik može promeniti ulogu iz `/podesavanja/korisnici`

RBAC matrica se testira sa 16 Vitest scenarija (`src/components/app/navigation.test.ts`) da nijedna uloga nikad ne vidi ništa što nije predviđeno.

### 17.5. Evidencija u uređivaču (sloj Aplikacija)

Super-admin menja ćelije na
`/administracija/role`, naslov **Uređivač uloga i dozvola (platforma ·
aplikacija · Property Desk)**. Nove dozvole su sloj B (aplikacija), ne
platforma i ne Property Desk.

| Dozvola | Podrazumevano |
| --- | --- |
| `sale.dossier` | svi koji vide prodaju, uključujući agenta, finansije i posmatrača |
| `sale.handover` | vlasnik, admin, menadžer prodaje |
| `sale.buyer_link` | vlasnik, admin, menadžer prodaje |
| `sale.settlement` | vlasnik, admin, menadžer prodaje, finansije |
| `commission.statement` | sve uloge koje vide provizije, i agencija |
| `organization.templates` | vlasnik i admin investitora, vlasnik agencije |
| `organization.viber` | vlasnik investitora. Uključuje Viber potvrde uplate |
| `buyer.anonymize` | vlasnik i admin investitora |

Agencija nema `sale.*`. Demo i staging dele demo bazu, pa sačuvana ćelija
važi na oba hosta. Produkcija (`my.`) ima svoju bazu. Detalj:
[`permissions.md`](./permissions.md) i [`roles-and-plans.md`](./roles-and-plans.md).

---

## 18. Rešavanje čestih problema

### 18.1. "Greška u komunikaciji sa serverom"

- Otvori DevTools → Console — potraži `[apiClient] fetch failed`
- Ako vidiš `TypeError: Illegal invocation` → restart dev servera i osveži tab (Ctrl+F5)
- Ako vidiš CORS error → proveri da otvaraš aplikaciju na `http://localhost:3000` (ne 192.168.x.x)

### 18.2. "Cannot read properties of undefined (reading 'findFirst')"

Prisma Client je stariji od schema-e:

```bash
pnpm prisma generate
```

Zatim restart dev servera (Ctrl+C + `pnpm dev`).

### 18.3. Login ne radi / stalno preusmerava

- Proveri `BETTER_AUTH_URL` u `.env` — mora tačno da odgovara URL-u na kome je otvorena aplikacija
- Ako si menjao `BETTER_AUTH_SECRET`, obriši `session` kolačiće u browser-u

### 18.4. Migracija ne prolazi

```bash
pnpm prisma migrate status    # vidiš koje su primenjene
pnpm prisma migrate resolve --applied <migration-name>   # markiraj kao primenjenu
```

### 18.5. Seed ne radi

- Proveri da li `.env` ima `SEED_SUPER_ADMIN_EMAIL` i `SEED_SUPER_ADMIN_PASSWORD`
- Seed odbija da radi u `NODE_ENV=production` — postavi na `development`

### 18.6. Impersonate ne radi

- Proveri da super-admin ima grant `user.impersonate` u `src/server/permissions/access-control.ts`
- Ako je stariji session cookie — odjavi se i uloguj ponovo

---

## 19. Faza 8 — sales cycle closure

Sekcije 19.x pokrivaju sve funkcionalnosti dodate u finalnom talasu
pred lansiranje (Faza 8, avgust 2026). Ako ideš kroz aplikaciju
prvi put, ove sekcije čitaj tek kad savladaš sekcije 1–11 — Faza 8
gradi nad postojećim tokom, ne zamenjuje ga.

### 19.1 Online rezervacija sa IPS QR kaparom

**Ukratko:** javna forma na `/p/[token]` na kojoj kupac popuni
podatke, sistem generiše IPS QR za kaparu, kupac plati skeniranjem,
investitor u `/rezervacije/zahtevi` klikne *Potvrdi*.

**Investitor:**

1. Iz `/jedinice/{id}` klikni **Podeli sa kupcem** → sistem kreira
   token (`crypto.randomBytes(24).toString("base64url")`).
2. Kopiraj link i pošalji ga kupcu (email, WhatsApp, Instagram).
3. Kad kupac popuni formu, u sidebar → **Rezervacije → Zahtevi**
   se pojavljuje red sa statusom `PENDING`. Ostaje 48h.
4. Klik na red → drawer sa detaljima + IPS QR PNG + `poziv na broj`.
   Kad vidiš da je uplata stigla, klik **Potvrdi**:
   - Kreira se `Reservation` sa `sourceType = PUBLIC_REQUEST` i
     upsert-uje `Buyer` iz podataka forme.
   - Jedinica: `ON_HOLD → RESERVED`.
   - Status zahteva: `PENDING → CONFIRMED`.
5. Ako je zahtev fake ili neplativ → **Odbaci** (uz razlog). Jedinica
   se vraća u `AVAILABLE`.

**Kupac (public flow):**

1. Otvara `/p/[token]` — vidi jedinicu, foto galeriju, floor plan.
2. Klik **Rezerviši online** → forma (ime, prezime, email, telefon,
   iznos kapare u EUR ili RSD, napomena).
3. Nakon submit-a: prikazuje se **IPS QR PNG** + `poziv na broj` +
   uputstvo "Skeniraj u mobilnoj banci".
4. Isti sadržaj stiže i emailom (inline QR slika).

**Rate limit i sigurnost:**

- 5 pokušaja / 10 min po IP i tokenu, plus 20 / sat po tokenu, na `POST /public/share/:token/reserve`.
- Više od jednog `PENDING` zahteva za istu jedinicu blokira drugi
  (409 CONFLICT sa Serbian porukom).
- Token je 192-bit — praktično nemoguć za pogađanje. Opoziv trenutan.

**Automatika:**

- Istek javnog zahteva nije cron. Otvaranje `/rezervacije/zahtevi`
  prebacuje PENDING stariji od 48h u `EXPIRED` i oslobađa jedinicu
  ako nema drugog živog zahteva. Kupac ne dobija mail o isteku.

Detalji u [`reservation-requests.md`](./reservation-requests.md).

### 19.2 Generator ugovora u PDF-u

**Ukratko:** za svaku prodaju možeš da generišeš predugovor ili pun
kupoprodajni ugovor iz HTML šablona sa placeholder-ima, izlaz je PDF,
audit trag prati status *Generisan → Poslat → Potpisan*.

**Šabloni** (`/podesavanja/ugovori-sabloni`):

- Kartice `SaleContractTemplate` — kind `PRE_CONTRACT` ili
  `CONTRACT`, active/inactive toggle.
- Editor sa rich-text panelom + legendom svih dostupnih placeholder-a
  grupisanih po domenu: `buyer.*`, `seller.*`, `unit.*`, `sale.*`,
  `tax.*`, `plan.*`, `meta.*`.
- Live preview na desnoj strani — renderuje protiv demo prodaje.
- Seed inserta 3 default šablona (predugovor novogradnja, ugovor
  novogradnja, ugovor sekundarno tržište). Fork-uj ih po potrebi.

**Generisanje** (`/prodaje/{id}` → kartica *Ugovor*):

1. **Generiši ugovor** → dijalog, izaberi kind + template.
2. Sistem u jednoj transakciji:
   - Provera: KYC checklist mora biti kompletan kada je
     `kind = CONTRACT` (predugovor prolazi bez KYC-a).
   - Zamena placeholder-a preko `safeSubstitute` (whitelist-based).
   - Render PDF preko `@react-pdf/renderer`.
   - Upload kao `Document` (kategorija `SALE`, visibility `INTERNAL`).
   - `sale.contractStatus = GENERATED`, `contractTemplateId` postavljen.
3. **Označi kao poslato** → `SENT`, stamp `contractSentAt`.
4. **Označi kao potpisano** → `SIGNED`, stamp `contractSignedAt`.

Regeneracija je dozvoljena — stari PDF ostaje u Documents (audit
trag), nov PDF postaje "trenutni". Kancelacija se radi ručno
(promena statusa nazad na `GENERATED` ili brisanje `Document` reda
iz Sale detalja).

Detalji u [`sale-contracts.md`](./sale-contracts.md).

### 19.3 KYC modul za kupce

**Ukratko:** operator ručno unosi JMBG/PIB i toggle-uje 4 flag-a
za dokumente. Sistem blokira generisanje pravog ugovora dok KYC
nije kompletan.

**`/kupci/{id}` → tab *KYC*:**

- **Entity type toggle** — `Fizičko lice` (JMBG + LK) ili
  `Pravno lice` (PIB + naziv firme).
- Address inputs (feed contract placeholders).
- Checklist:
  1. LK prednja (`idFrontOk`)
  2. LK zadnja (`idBackOk`)
  3. Dokaz adrese (`addressProofOk`) — račun za struju, izvod banke
  4. Poreska potvrda (`taxCertOk`) — obavezno za `LEGAL`
- Notes textarea + reviewer + timestamp (auto).
- Uploader za KYC dokumente — kategorija `KYC`, uvek `visibility =
  INTERNAL` (nikad ne izlazi ka agencijama).

**Definicija kompletnosti:**

- `NATURAL`: `idFrontOk && idBackOk && addressProofOk`
- `LEGAL`: `taxCertOk && addressProofOk`

**Kada blokira:** `POST /sales/:id/contract/generate` sa `kind =
CONTRACT` vraća 409 `KYC_INCOMPLETE`. UI toast: "KYC nije kompletan
— dopuni pre generisanja ugovora."

`kind = PRE_CONTRACT` intentionalno prolazi bez KYC-a — predugovor
je često trigger za kupca da donese dokumente.

**GDPR / retencija:** KYC dokumenti se čuvaju 5 godina posle
poslednje prodaje kupca. Automatsko purganje nije implementirano;
za sad se radi ručno preko super-admin panela.

Detalji u [`kyc.md`](./kyc.md).

### 19.4 VAT/RPI mod na prodaji

**Ukratko:** svaka prodaja ima tri "poreske" kolone koje se koriste
u obračunu i u PDF ugovoru.

**`/prodaje/{id}` → kartica *Porez*:**

- **VAT mod** dropdown:
  - `NEW_BUILD_10` — 10% PDV, novogradnja (prva prodaja).
  - `SECONDARY_MARKET_2_5` — 2.5% porez na prenos apsolutnih prava,
    sekundarno tržište.
  - `NONE` — bez poreza (specijalni slučaj, npr. porodični prenos).
- **Ko plaća** — `BUYER` (default) ili `SELLER`.
- **Iznos** — automatski računat `finalPrice × stopa` čim se
  izabere mod. Može se ručno override-ovati (npr. dogovoreni fiksni
  iznos).

**Propagacija u ugovor:** kad se generiše PDF, placeholder-i
`{{tax.mode}}`, `{{tax.amount}}`, `{{tax.payer}}`, `{{tax.rateLabel}}`
se popunjavaju iz ove kartice. Šablon sam ima if-blok tipa
"ako je NEW_BUILD_10, tekst A; ako je SECONDARY_MARKET_2_5, tekst B".

### 19.5 Cash-flow i time-to-sale

**Cash-flow projekcija** (`/dashboard` kartica + `/izvestaji/uplate`):

- Grafikon: stubovi po mesecu za sledećih 12 meseci.
- Formula po mesecu: `SUM(PaymentInstallment.amount WHERE
  dueDate ∈ mesec) − SUM(Payment.amount WHERE paidAt ∈ mesec)`.
- Hover na stub → tool tip sa razlaganjem po projektu.
- Klik na stub → lista rata koje čine iznos.
- Filter: valuta, projekat.

**Time-to-sale** (`/izvestaji/zalihe`):

- Kolona **Prosečan broj dana do prodaje** — po projektu i tipu
  jedinice.
- Dani od nastanka jedinice do datuma ugovora (ako datuma nema, do datuma prodaje).
  Broj, prosek, medijana i p90. Statusi: Ugovorena, Plaćanje u toku, Plaćena, Primopredato.
- Sortira se automatski od najsporije do najbrže — pomaže da vidiš
  koji tip jedinice "seče" iz zaliha.

### 19.6 Project P&L (marža po projektu)

**Ukratko:** unosiš troškove projekta u 4 kategorije, sistem računa
maržu iz zbira prihoda minus troškovi.

**`/projekti/{id}/izmena` — sekcija *Troškovi projekta*:**

- **Zemljište** (`landCost`) — cena parcele, taksa za konverziju.
- **Gradnja** (`constructionCost`) — kompletna izvođačka procena.
- **Marketing** (`marketingCost`) — oglasi, sajam, brand agencije.
- **Ostalo** (`otherCost`) — advokati, notari, projektna dokumentacija.
- **Beleška o budžetu** (`budgetNote`) — slobodan tekst.

Sva 4 polja su nullable — dok su prazna, računaju se kao 0 ali UI
vidljivo označava P&L kao "nepotpun".

**`/izvestaji/prodaje` — sekcija *Marža po projektu*:**

- Tabela sa kolonama: Projekat, Prihod, Troškovi, Marža (€), Marža (%).
- Prihod: zbir ugovorenih cena prodaja u statusima Ugovorena, Plaćanje u toku, Plaćena i Primopredato.
- Trošak: zemljište + gradnja + marketing + ostalo + provizija.
- Marža: prihod minus trošak. Dok troškovi nisu uneti, panel kaže da ih nema. Nema pragova boja.

Ovo je jedini live P&L u aplikaciji — namerno pojednostavljen jer
je namenjen investitoru koji sam vodi projekat, ne CFO-u velikog
developera.

### 19.7 Duplikat projekta

**Ukratko:** jednim klikom kopiraš celu strukturu projekta na drugi.

**`/projekti/{id}` → dropdown → **Duplikat**:**

- Dijalog sa poljima:
  - **Nova šifra projekta** (obavezno, unique).
  - **Novi naziv projekta** (obavezno).
  - **Kopiraj cene** (checkbox — kopira `basePrice` i `finalPrice`).
  - **Kopiraj floor plans** (checkbox — kopira `Floor.floorPlanUrl`
    i sve `FloorPlanArea` poligone).

**Šta se kopira:**

- Sam projekat (bez `id`, sa novom šifrom i imenom).
- Sve `Building`, `Entrance`, `Floor` (celi hijerarhijski skelet).
- Sve jedinice sa **statusom Slobodna** i praznom
  istorijom (`UnitPriceHistory`, `UnitStatusHistory` nisu kopirani).
  Prostorije stana i kuće se kopiraju.

**Šta se NE kopira:** rezervacije, prodaje, uplate, provizije,
kupci, dokumenti, share linkovi, komentari.

Sve u jednoj transakciji — ako bilo šta pukne, cela kopija se
rollback-uje.

### 19.8 Javni sajt projekta (microsite)

**Ukratko:** opt-in javna stranica projekta na `/p/projekat/[slug]`
sa listom dostupnih jedinica.

**`/projekti/{id}/izmena` — sekcija *Javni sajt*:**

- **Uključi javni sajt** (`publicMicrositeEnabled`).
- **Slug** — opciono, default je unutrašnji `project.slug`.
- Snimi → stranica je odmah dostupna.

**Šta se renderuje na `/p/projekat/[slug]`:**

1. Hero: naziv, grad, cover slika, sales-start datum, expected
   completion, status badge.
2. Grid dostupnih jedinica: status `AVAILABLE`, `ON_HOLD`,
   `RESERVED` ili `DEPOSIT_PAID`, i `archivedAt IS NULL`. Kartica
   pokazuje foto, tip, šifru, strukturu, kvadraturu, spavaće sobe,
   kupatila, orijentaciju i cenu. Posetilac filtrira pretragu, tip,
   spavaće sobe, kupatila, terasu, baštu, orijentaciju, raspon
   kvadrature i raspon cene. Link otvara `/p/[token]`.
3. Mapa (Leaflet) pinovana na `latitude/longitude` projekta ako
   postoje.
4. Kontakt sekcija: naziv firme + email iz `OrganizationProfile`.
5. Footer: pravni disclaimer-i (ZOO, GDPR).

**Referral kod:** `/p/r/<kod>` ili `?ref=` postavlja cookie `pd_ref`
(30 dana). Kupac koji rezerviše preko forme automatski se atribuira
agenciji.

Detalji u [`microsite.md`](./microsite.md).

### 19.9 Referral kod za agencije

**Ukratko:** svaka agencijska konekcija dobija 8-znak kod. Agencija
sa **Ponude** kopira `/p/r/<kod>`. Kupac otvara javni katalog, bez
prijave. Rezervacija se atribuira agenciji u izveštajima.

**Agencija (`/ponuda` → kartica investitora):**

- Kod + QR PNG + **Kopiraj link** →
  `https://demo.propertydesk.app/p/r/<kod>` (isti path na
  `staging.` / `my.`).
- **Generiši novi kod** invalidira stari. Max 6 rotacija / sat /
  konekcija.

**Investitor (`/izvestaji/agencije`):**

- Kolona **Preko referral-a**: broj zahteva + konverzije + revenue.

**Kako se atribuira:**

1. Kupac otvori `/p/r/<kod>` → cookie `pd_ref` 30 dana.
2. Izabere projekat / jedinicu, pošalje rezervaciju →
   `ReservationRequest.referralCode`.
3. Investitor potvrdi → `Reservation.referralCode`.
4. `Sale` nasleđuje kod preko reservation FK.

**Sigurnost:** kod je unique globalno; server dodatno match-uje
`investorOrganizationId`.

Detalji u [`referral.md`](./referral.md).

### 19.10 Monitoring i backup verifier

**Ukratko:** dva nezavisna sistema — Sentry za greške i backup
verifier za integritet dumpa.

**Sentry** (produkcija):

- Automatska instrumentacija svih runtime-ova (client, server, edge).
- Auth headers, cookies i cron secret se scrub-uju pre slanja.
- Source map upload na svaki produkcijski build.
- Dev environment ostavlja `SENTRY_DSN` prazno — SDK je no-op.
- Feature code koristi facade `src/server/monitoring/index.ts`, nikad
  direktno `@sentry/nextjs`.

**Backup verifier** (`/administracija/monitoring` — SUPER_ADMIN):

- Timeline poslednjih 12 zdravstvenih provera.
- Boja svake vrste: zelena OK, crvena FAIL, siva N/A.
- Dugme **Pokreni proveru sada** — pokreće ceo verifier flow synchronously.
- Automatski cron `backup-verify` (nedeljno pon 03:00):
  1. Uzima najnoviji `pg_dump` iz `BACKUP_STORAGE_KIND` (`local` /
     `s3`).
  2. Izvršava `pg_restore --list` — non-zero exit ili prazna lista
     = FAIL.
  3. Provera veličine — < `BACKUP_MIN_SIZE_BYTES` (default 1 MB)
     = FAIL.
  4. Upisuje `SystemHealthCheck` red.
  5. Ako su **dve** poslednje uzastopne provere FAIL — šalje email
     na sve adrese iz `BACKUP_ALERT_EMAILS`.

**Runbook alerta:**

1. Otvori email — sadrži `message` i poslednje dve provere.
2. `/administracija/monitoring` → timeline.
3. Najčešći uzroci:
   - Backup skripta stala — proveri cron na DB hostu.
   - Dump truncated — `pg_restore --list` non-zero. Forsiraj nov
     `pg_dump`.
   - S3 kredencijali istekli — Sentry log pokazuje
     `NoSuchBucket` / `InvalidAccessKeyId`.
4. Nakon fiks-a klikni **Pokreni proveru sada** — sledeći OK red
   zaustavlja dalje alerte.

Detalji u [`monitoring.md`](./monitoring.md).

---

## Rezime toka podataka

```
Projekat → Jedinice → Kupac → Rezervacija ─► (konverzija) ─► Prodaja
                                              ↓                 ↓
                                              └► Zaštita        ├─ Plan otplate
                                                 agencije       │      ↓
                                                    ↓           │  Uplate (FIFO alokacija)
                                                 Provizija ◄────┘      ↓
                                                    ↓            Prodaja ZAVRŠENA
                                                 Isplata
```

Svaki prelaz:
- **Transakcionalan** — sve promene u jednoj DB transakciji
- **Auditovan** — `AuditLog` beleži staru → novu vrednost
- **Notificiran** — email + in-app zainteresovanim stranama
- **Idempotent** — retry uvek pokazuje isti rezultat

---

## Dodatne reference

- [`docs/business-rules.md`](./business-rules.md) — poslovna pravila (rezervacije, prodaje, provizije)
- [`docs/permissions.md`](./permissions.md) — kompletna RBAC matrica
- [`docs/cron-jobs.md`](./cron-jobs.md) — cron scheduling
- [`docs/api.md`](./api.md) — REST API endpoints
- [`docs/database.md`](./database.md) — schema konvencije
- [`docs/billing/README.md`](./billing/README.md) — billing modul (12 pod-dokumenata)
- [`docs/import-format.md`](./import-format.md) — CSV/XLSX šablon za jedinice
- [`docs/security.md`](./security.md) — sigurnosni posmatrač
- [`docs/backup.md`](./backup.md) — backup strategija
- [`docs/incident-response.md`](./incident-response.md) — kako reagovati na incidente

### Upravnici zgrada (MANAGER tenant, Faza 11)

Ovaj demo tok vodi investitorski + agencijski scenario. Scenario za
upravnike ima sopstveni runbook — [`docs/upravnici.md`](./upravnici.md).
Tu su, redom, zgrade i posebni delovi, stanari (upis na deo i link za
portal), zaduženja i uplatnice, kvarovi (bočni panel i dosije),
izvođači, obaveštenja, skupštine, dokumenti zgrade i prenos od
investitora. Za razvoj su uz to [`api.md`](./api.md),
[`database.md`](./database.md) i [`business-rules.md`](./business-rules.md).
Seed nalozi za MANAGER demo:

- `vlasnik@upravnikplus.test` — upravnik (lozinka `PropertyDesk!2026`),
  2 zgrade, otvoreni kvar, zakazana skupština sa 2 tačke dnevnog reda.
- Pokreni `POST /api/v1/jobs/manager-generate-dues` sa `CRON_SECRET`
  da napuniš mesečna zaduženja (idempotentno).
