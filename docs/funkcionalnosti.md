# PropertyDesk — Kompletan katalog funkcionalnosti (v1)

Kompaktna lista svih funkcionalnosti aplikacije po modulu. Namenjena
prodajnim razgovorima, landing page-u i uvodu za nove korisnike.
Detaljan operativni tok je u [`demo-tok.md`](./demo-tok.md).

**Slide prezentacija:** otvori
[`prezentacija-funkcionalnosti.html`](./prezentacija-funkcionalnosti.html)
u browseru (`F` = fullscreen, `←`/`→` / Space = navigacija).

Verzija: **v1** · Datum lansiranja: **15.10.2026.**

---

## 1. Projekti i zalihe

- Hijerarhija: **Projekat → Objekat → Ulaz → Sprat → Jedinica**
  (sve razine osim projekta i jedinice su opcione).
- Vrste jedinica: Stan, Garaža, Parking mesto, Ostava, Poslovni prostor,
  Kuća, Ostalo.
- Statusi jedinice: Slobodna, Privremeno zadržana, Rezervisana,
  Kaparisana, Ugovorena, Prodata, Blokirana, Nije u prodaji. Svaki
  prelaz ide kroz servisni sloj i ostavlja istoriju statusa.
- Cene: cena po m² i površina. Konačna cena je zaključana i jednaka
  površini × ceni po m² (dve decimale). Ručni unos konačne cene nije
  moguć. Promena površine ili cene po m² traži razlog i ostavlja
  istoriju cena sa aktorem.
- **Prostorije stana i kuće.** Svaka stavka bira se jednom sa spiska.
  Druga ista postaje „Spavaća soba 2“ i ta oznaka se ne nudi ponovo
  dok se red ne obriše. **Drugo** je kratak naziv van spiska, na
  primer sauna. Konačna kvadratura je zbir i zaključana je. Terasa,
  lođa, balkon i krovna terasa sabiraju terasu. Bašta je bašta. Broj
  kupatila je broj redova „Kupatilo“; toalet se ne broji. Dečija soba
  se ne broji kao spavaća. Ta tri podatka nisu posebna polja na formi.
  Brisanje svih prostorija ne nulira kvadraturu, terasu, baštu ni broj
  kupatila. Garaža, parking, ostava, lokal i ostalo ostaju jedna
  površina. Duplikat projekta kopira i prostorije.
- Lista `/jedinice` filtrira pretragu, projekat, objekat, status, tip,
  spavaće sobe (1, 2, 3, 4+), kupatila (1, 2, 3), terasu i baštu.
  Javni sajt projekta ima iste filtere za sobe, kupatila, terasu i
  baštu, plus orijentaciju, raspon kvadrature i raspon cene.
- **CSV/XLSX uvoz** — 3-korak wizard (šablon → upload → preview).
- **Duplikat projekta** (Faza 8) — kopira strukturu (Objekat/Ulaz/
  Sprat/Jedinica) sa statusom Slobodna; ne kopira prodaje.
- **Optimističko zaključavanje** (`version` kolona) — sprečava tiho
  gaženje istovremenih izmena.
- **Interaktivni floor-plan** — SVG poligoni preko rastera osnove
  sprata, klik na poligon vodi na jedinicu, boja po statusu.
- **Foto-galerije** — više fotografija po jedinici i projektu,
  redosled, naslovna slika za javnu ponudu i Open Graph.
- **Public microsite** (Faza 8) — javni sajt projekta na
  `/p/projekat/[slug]` sa listom dostupnih jedinica i mapom.
- **Tok projekta** — 19 fiksnih koraka organizovanih u **5 faza**
  (Lokacija, Projekti i dozvole, Gradnja i prodaja, Završetak i predaja,
  Upotrebna dozvola i klauzule). Svaki korak ima spisak dokumenata,
  papirni trag (broj rešenja, izdavalac, rok važenja), zaduženu osobu,
  rok, status, komentare i okačena dokumenta. **Sledeća faza se otvara
  tek kada vlasnik potvrdi trenutnu**: rukovodilac klikom „Pošalji na
  potvrdu“ zamrzava fazu, vlasnik (ili administrator) potvrđuje ili
  vraća uz obavezan razlog, a može i naknadno da ponovo otvori već
  potvrđenu fazu (kasnije SUBMITTED faze se tada vraćaju u OPEN). Dva
  koraka (predata kreditna dokumentacija, izdata klauzula kupcu) se
  automatski računaju iz prodaja. Napredak i trenutna faza vide se u
  listi projekata i na dashboardu; pun ekran je na
  `/projekti/{id}/tok`.
- **Role za vođenje toka** — **Rukovodilac projekta**
  (`PROJECT_MANAGER`) vodi korake, kači dokumenta, šalje fazu na potvrdu
  i vidi troškove, ali ne potvrđuje fazu. **Saradnik na projektu**
  (`PROJECT_ASSOCIATE`) unosi podatke i dokumenta u otvorenoj fazi;
  ne šalje, ne potvrđuje, ne vidi troškove.
- **Troškovi projekta** — knjiga troškova sa 8 kategorija (zemljište,
  izvođenje, dozvole, komunalije, marketing, stručne usluge, porezi,
  ostalo), druge strane (prodavac, izvođač, konsultant, dobavljač,
  država, banka), više uplata po računu, EUR i RSD odvojeno. Izveštaj
  marže prvo čita stavke iz knjige, pa staro zbirno polje na projektu
  samo kao fallback dok neka kategorija nema stavke.
- **Zemljište** — katastarske parcele sa statusom hipoteke (nema /
  aktivna / brisana), nosiocem i iznosom hipoteke; dogovori sa
  prodavcima (keš / zamena za stanove / kombinovano) uz vezane jedinice
  iz projekta; narandžasta oznaka na jedinici kada je obećana
  prodavcu; stanje isplate dogovora se izvlači iz kategorije LAND iz
  knjige troškova (isti prodavac, ista valuta).
- **Rokovi i istek dozvola u kalendaru** — `ProjectStep.dueDate` i
  `ProjectStep.decisionValidUntil` idu u mesečni kalendar kao dva
  posebna tipa događaja; dnevni cron pravi HIGH-priority zadatke 7 dana
  pre roka koraka i 30 dana pre isteka svake dozvole (idempotentno).

## 2. CRM (kupci)

- Fizička i pravna lica; stranci (bez JMBG-a, sa pasošem).
- KYC polja: JMBG, broj LK, PIB, entityType (`NATURAL`/`LEGAL`),
  legalName, kompletna adresa (address/city/postal/country).
- **KYC checklist** (Faza 8) — 4 flag-a (LK front, LK back, dokaz
  adrese, poreska potvrda) + notes + reviewer/timestamp. **Blokira
  generisanje ugovora dok nije kompletan.**
- Automatska **detekcija duplikata** (po normalizovanom telefonu i
  emailu) — non-blocking upozorenje, operator potvrđuje.
- Novi kupac ima ista polja kao izmena, uključujući identitet, odmah.
- Na kartonu: rezervacije, kupljeni stanovi (zaključana i ugovorena
  cena) i uplate po stanu. Sa liste jedinica ime kupca otvara bočni
  panel.
- Timeline aktivnosti (pozivi, mailovi, sastanci) + zadaci sa
  rokovima i prioritetima.
- Nema spajanja dva kartona. Duplikat je upozorenje, ne merge.
- Zaštita kupca (agencijska): broj dana je na saradnji. Ako nije
  unet, rok je 30 dana. Drugoj agenciji se ne otkriva ko drži kupca;
  vidi se samo konflikt.
- @mentions u komentarima na kupca i prodaju — in-app notifikacija.
- Anonimizacija (GDPR) — `POST /buyers/:id/anonymize` (vlasnik/admin)
  skida ime, kontakt, JMBG, komentare i KYC fajlove. Iznosi prodaje i
  ugovori ostaju. JSON izvoz organizacije je u Podešavanja → Organizacija
  i radi i kad je nalog ograničen.

## 3. Rezervacije

- **Interna rezervacija** — iz detalja jedinice ili kupca. Rok (podrazumevano
  14 dana) kreće od odobrenja, ne od kreiranja.
- **Online rezervacija sa kaparom** — javna forma na `/p/[token]`, IPS QR
  na stranici (email je tekst), TTL 48h, 5 pokušaja / 10 min po IP i
  20 / sat po tokenu.
- Statusi u aplikaciji: Na čekanju, Odobrena, Odbijena, Konvertovana, Istekla, Otkazana.
- Cron `expire-reservations` (15 min) gleda samo odobrene. Mail o isteku ide članu
  tima. Dva dana pre isteka `due-soon-notifications` šalje pismo kupcu i pravi zadatak.
- Javni zahtev ističe i preko cron-a `expire-reservation-requests` (15 min). Email
  kupcu sadrži link ka IPS QR slici.
- Kanban tabla (`/rezervacije?view=board`) — drag&drop između
  kolona sa FSM validacijom na serveru.
- Race-condition sigurnost: partial unique index u bazi ne dozvoljava
  dve aktivne rezervacije nad istom jedinicom.

## 4. Prodaje

- Wizard: konverzija rezervacije **ili** direktna prodaja.
- Popust (fiksan / %) i konačna cena decimal-safe računat.
- Statusi: Nacrt, Predugovor, Ugovorena, Plaćanje u toku, Plaćena,
  Primopredato, Otkazana. Plaćanje u toku dolazi iz uplata.
- Lista i tabla na `/prodaje` imaju filtere: pretraga, projekat,
  status, valuta, izvor, zaduženi, datum od–do (kreiranje) i iznos
  od–do (ugovorena cena).
- **VAT/RPI mod** (Faza 8): `NEW_BUILD_10` (10% PDV, novogradnja) /
  `SECONDARY_MARKET_2_5` (2.5% porez na prenos apsolutnih prava) /
  `NONE`. Automatski obračun `taxAmount` i propagacija u ugovor.
- **Generator ugovora u PDF-u** (Faza 8) — reusable HTML šabloni sa
  `{{var}}` placeholder-ima, kind `PRE_CONTRACT` / `CONTRACT`,
  status flow `NONE → GENERATED → SENT → SIGNED`. Potpis traži priložen
  dokument te prodaje (`documentId`).
- **Dosije** — PDF rezime prodaje (uplate, primopredaja, konačni obračun)
  i ZIP svih dokumenata prodaje.
- **Primopredaja** — lista: ključevi, brojila, nedostaci, prisutni.
  Fotografije ostaju dokumenti prodaje.
- **Stranica kupca** `/p/kupac/[token]` — bez naloga: rate, uputstvo za
  uplatu, IPS QR kad je valuta RSD, dokumenti vidljivi kupcu, dokaz uplate.
- Istorija statusa prodaje prikazuje ko je promenio status.
- Promena cene jedinice na serveru traži razlog.
- Kanban tabla za prodaje.
- **Konačan obračun** — na prodaji `PAID` ili `HANDED_OVER`, kad je ugovorena cena uplaćena. Odbitak (npr. keramika koju kupac ne uzima) i doplata (npr. parking) ne menjaju `finalPrice`, plan otplate ni evidentirane uplate. Razlika je dug kupca ili povraćaj. Dozvola `sale.settlement` (vlasnik, admin, menadžer prodaje, finansije). Dosije i ZIP su `sale.dossier`. Primopredaja je `sale.handover`, link kupca `sale.buyer_link`. PDF provizije je `commission.statement`. Pasusi u pismima su `organization.templates`. Anonimizacija kupca je `buyer.anonymize`. Sve je u sloju Aplikacija uređivača uloga (`/administracija/role`). Vidi [`permissions.md`](./permissions.md) i [`roles-and-plans.md`](./roles-and-plans.md).
- Optimističko zaključavanje na Sale, Unit, Reservation.

## 5. Plan otplate i uplate

- **Šabloni planova otplate** — org-level default + project-level
  override; procenti moraju da daju 100% (tolerancija 0.001%).
- **Manualni unos rata** — operator dodaje ratu u postojeći plan;
  upozorenje ako totalni iznos pređe finalnu cenu prodaje.
- Due-date anchors: `CONTRACT` (od datuma ugovora), `HANDOVER` (od
  primopredaje), `CUSTOM_OFFSET` (od kreiranja prodaje).
- **FIFO alokacija uplata** — automatsko raspoređivanje po
  najstarijoj otvorenoj rati; višak ostaje kao `unappliedAmount`.
- Ručna realokacija po rati (kad kupac napiše "ovo za ratu 3").
- Storniranje uplate — kreira paired negativnu alokaciju, ništa se
  ne briše, obavezan razlog.
- Cron `mark-installments-overdue` menja status. `due-soon-notifications`
  šalje jedan podsetnik prodavcu na prodaji za rate u narednih 7 dana
  i, u istom poslu, pismo kupcu (rata, istek rezervacije) plus zadatak
  visokog prioriteta. Potvrda uplate kupcu ide odmah pri evidentiranju
  ili stornu. Pismo sadrži datum, način, poziv na broj, ratu, ugovorenu
  cenu, uplaćeno i ostatak, i link ka stranici kupca ako prodaja već ima
  link. Svaki kanal ima svoj red u `BuyerNotice` (poslato, šalje se,
  nije uspelo). Pad jednog ne gasi drugi. Ponovno slanje je samo za
  kanal koji nije uspeo. Viber je isključen dok vlasnik investitora ne
  uključi Podešavanja → Organizacija. Dugme Viber na kartici i dalje
  samo otvara klijent operatera. Detalj je u
  [`potvrda-knjizenja-uplate.md`](./potvrda-knjizenja-uplate.md).

## 6. Agencijski portal

- Agencija je **besplatan partner nalog** (`saas_plan.code = partner`):
  nema Starter/Growth/Scale, nema trial lock, nema SaaS fakturu, nema
  istek paketa. Pristup inventaru ide isključivo preko poziva
  investitora **ili** posle prihvata zahteva iz mreže. Admin može
  `SUSPENDED` / `CLOSED`.
- **Javna self-registracija** (`/registracija/agencija`) — besplatan
  partner nalog, `verificationStatus=PENDING`. Katalog mreže je
  vidljiv odmah; zahtev za saradnju tek posle verifikacije.
- **Katalog mreže** (`/katalog`) — teaser projekata sa
  `networkCatalogEnabled` (lokacija, raspon cena, broj slobodnih).
  Nije puna lista stanova. Investitor uključuje flag na projektu.
- **Zahtev za konekciju** — agencija šalje, investitor prihvata/
  odbija na `/agencije`. Prihvat pravi `ACTIVE` konekciju i, ako je
  naveden projekat, grant pristupa. Kvota `maxAgencyConnections`
  važi na prihvatu.
- **Poziv po emailu** (`/agencije`) — investitor unosi email (naziv
  opciono). Ne mora da zna da li agencija već ima nalog.
  - Novi email: partner org + `agencyPartnerInvitationEmail` →
    registracija (ime + lozinka) **i** popunjavanje profila agencije
    (sva polja sem sajta: naziv, PIB, MB, adresa, kontakt). Prvi setup
    aktivira pending konekcije.
  - Postojeća agencija: `agencyConnectionInvitationEmail` →
    `/agencija/konekcije` → **Prihvati poziv**. Kasniji pozivi ostaju
    `INVITED` dok se ne prihvate.
- **Access control po projektu i jedinici**: agencija vidi samo
  projekte za koje ima `AgencyProjectAccess`; per-unit override može
  sakriti dodatne.
- **Zaštita kupca**: broj dana po saradnji. Ako nije unet, 30 dana.
- **Provizijska pravila** — precedencija unit+agency → project+agency
  → connection default → project default; snapshot na momentu
  ugovora (immutable).
- **Referral kod** (Faza 8) — 8-char unique kod po konekciji, QR PNG
  + copy. Link je `/p/r/<kod>` (javni katalog, bez prijave). Cookie
  `pd_ref` 30 dana. Atribucija u `/izvestaji/agencije`.
- Lifecycle provizije: `PENDING → APPROVED → READY_FOR_PAYOUT →
  PAID` (ili `CANCELED`).
- **Agency portal** — sopstveni sidebar: **Ponuda**, **Moji kupci**,
  **Zadaci**, **Moje rezervacije**, **Moje provizije**, **Agenti**
  (owner/admin), **Konekcije**. Investitorski CRM (`/projekti`,
  `/jedinice`, `/kupci`, `/rezervacije`, `/kalendar`) agencija ne vidi.

## 7. Dokumenti

- Kategorije: `PROJECT`, `UNIT`, `BUYER`, `RESERVATION`, `SALE`,
  `PAYMENT`, `AGENCY`, `COMMISSION`, `INVOICE`, `KYC`, i za upravnika
  `BUILDING`, `TICKET`, `ASSEMBLY`, `DUES`, plus `OTHER`.
- Vidljivost: `INTERNAL`, `INVESTOR_TEAM`, `AGENCY_SHARED`,
  `BUYER_SHARED`, `RESIDENT_SHARED`. Agencija preuzima fajl samo ako
  je `AGENCY_SHARED` ili `BUYER_SHARED` i konekcija je aktivna. KYC sa
  kartona kupca ide kao `INTERNAL`.
- **Biblioteka** (`/dokumenti`) — poslednjih 50, ili do 100 čim ima
  naziv ili filter. Filteri: naziv, projekat, jedinica, kupac,
  kategorija. Projekat i jedinica uključuju i fajlove njihovih prodaja
  i rezervacija. Kupac uključuje svoje fajlove i svoje prodaje.
  Jedinica i kupac zajedno seku presekom. Kolona „Vezano za“ otvara
  taj zapis. Prečica „U dokumentima“ je
  `/dokumenti?dokument={id}`.
- Otpremanje na biblioteci je opšti fajl (kategorija, vidljivost,
  datoteka). Ugovor, stan i kupac dobijaju fajl na svojoj stranici.
- **Podeli** (`document.manage`) šalje članu iste firme mejl sa
  `/d/{token}`. Podrazumevano važi 24 sata. Trajni važi dok se ne
  povuče. Otvaranje ne traži prijavu. Svako otvaranje i dalje dobija
  signed URL od oko 5 minuta, sa originalnim imenom fajla.
- MIME allowlist dokumenata: PDF, JPEG, PNG, DOCX, XLSX i ostalo iz
  `ALLOWED_DOCUMENT_MIME_TYPES`. Max 20 MB.
- Logo organizacije: PNG/JPEG/WebP **i sanitizovani SVG**
  (`src/lib/images/svg.ts`). Javni stream ima CSP. SVG nije dozvoljen
  kao običan dokument u galeriji.
- Signed URL download (5 min lifetime). S3 download ruta radi
  302 na signed URL (galerija / `<a href>`).
- Brisanje u UI-ju je soft-delete: red nestaje iz app-a, fajl ostaje
  u bucketu 45 dana, pa ga `purge-deleted-documents` obriše.
- **Sale document upload** — dve liste na prodaji (prodaja i jedinica).
- **Floor plan upload** — direktno iz forme za sprat, PNG/JPG.

## 8. Dashboard i izveštaji

- **Kontrolna tabla** — KPI kartice: ukupna vrednost jedinica,
  ugovoreno, naplaćeno, preostalo, aktivne rezervacije, zadaci
  danas, top prodavci.
- **Grafikoni na dashboardu i u izveštajima**:
  - Donut po statusu (zalihe, rezervacije, prodaje).
  - Funnel: rezervacija → ugovor → naplaćeno.
  - Trend linija: mesečne prodaje i uplate.
- Šest izveštaja investitora: Zalihe, Prodaje, Kupci, Rezervacije,
  Uplate, Učinak agencija.
  - **Zalihe** — stanje i vreme do prodaje: dani od nastanka jedinice
    do datuma ugovora (inače do datuma prodaje). Broj, prosek,
    medijana i p90. Ulaze Ugovorena, Plaćanje u toku, Plaćena i
    Primopredato.
  - **Prodaje** i **marža po projektu**: prihod je zbir ugovorenih
    cena tih istih statusa. Trošak su zemljište, gradnja, marketing,
    ostalo i provizija. Kupac i agencija te troškove ne vide.
  - **Uplate** i cash-flow projekcija 12 meseci.
  - **Rezervacije** i **Kupci**.
  - **Agencije** — prodaje, provizije, referral atribucija.
- Upravnik ima posebne izveštaje: finansije, dužnici, troškovi,
  održavanje, godišnji.

## 9. Kalendar i pretraga

- **Kalendar** (`/kalendar`) — mesečna mreža sa 6 tipova događaja:
  rokovi rezervacija, dospele rate, zadaci, planirane primopredaje,
  rokovi iz toka projekta (`ProjectStep.dueDate`) i istek dozvola
  (`ProjectStep.decisionValidUntil`). Filter dugmad na vrhu, klik na
  traku vodi na entitet.
- **Global search (Cmd+K / Ctrl+K)** — pretraga projekata, jedinica,
  kupaca; poštuje RBAC (agent nikad ne vidi kupce drugog investitora).
- **Sortiranje i filtri** u URL-u — link se može podeliti sa timom.

## 10. Onboarding i deljenje

- **Onboarding wizard** — pri prvom logovanju vlasnika investitor
  organizacije, kroz 5 koraka (org profil, prvi projekat, pozivanje
  člana, prva jedinica, prvi kupac).
- **Vodič stranice** — na svakoj stavci sidebara (i karticama
  podešavanja) kratak wizard: čemu služi, kako se koristi,
  Previous/Next. Prva poseta otvara jednom; dugme „Kako se koristi“
  vraća vodič. sr / en.
- **Agencija, prvi nalog** — posle pozivnice vlasnik mora da popuni
  profil agencije pre portala. Kasniji pozivi drugih investitora su
  samo Prihvati na `/agencija/konekcije`.
- **Lokacija projekta** — predlog grada/adrese/opštine (Srbija) +
  automatski PTT i koordinate. Naslovna slika ide na S3.
- **Datumi u formama** — `DateInput` prati jezik UI-ja (`dd.mm.yyyy`
  / `mm/dd/yyyy`). Headeri šablona uvoza jedinica isto prate jezik.
- **Public share linkovi** (`/p/[token]`) — 192-bit token, opciono
  sakrivanje cena, opciono expiry, opozivanje trenutno. Isti mehanizam
  za prodaju daje `/p/kupac/[token]`.
- **Javna ponuda jedinice** — brand, foto galerija, floor plan,
  spisak prostorija kad postoji, opciono kapara sa IPS QR-om.
- **Public microsite** projekta (Faza 8).

## 11. Notifikacije i saradnja

- Zvono u header-u + `/obavestenja` sa filterima po kategoriji.
- Email + in-app — kategorija se određuje po događaju.
- Per-user opt-out po kategoriji + "ne šalji van radnog vremena".
- **Komentari sa @mentions** na kupca i prodaju; soft-delete.
- **Zadaci** — Moji / Danas / Prekoračeni / Nadolazeći / Završeni;
  vlasnik i admin vide **Tim**. Prioritet, dodela kolegi, kupac opcion.
  Kreiranje: `/zadaci` → Novi zadatak, ili brza akcija na kartici kupca.
  `due-soon-notifications` sam pravi zadatak za ratu u narednih 7 dana
  i za odobrenu rezervaciju koja ističe u naredna 2 dana (`sourceKey`,
  jednom).

## 12. SaaS naplata (za investitorske plate)

- Plans: Starter, Growth, Scale + custom Enterprise.
- Cikli: mesečno / kvartalno / polugodišnje / godišnje.
- Trial: broj dana od **datuma početka aktivacije** (ponoć, Beograd). Pre tog datuma nalog članovima nije dostupan uopšte. Posle isteka trial-a ide u ograničen režim + trial-expiration email.
- Automatska generacija faktura + slanje sa **IPS QR** kodom.
- FIFO alokacija SaaS uplata; postpaid transitions
  (`PAYMENT_DUE → PAST_DUE → RESTRICTED → SUSPENDED`).
- **Bankarski izvodi** — CSV/XLSX upload, 5-signal matcher
  automatski povezuje uplate sa fakturama.
- **SEF** — `SERBIAN_SEF` vraća `FAILED` i ne beleži prihvat. Produkcijski transport nije uključen; ostavite `MANUAL` i portal.
- 14 gotovih email šablona (izdavanje, podsetnik, prekid, reactivate).

## 13. Multi-tenant + platforma

- Better Auth za sesije + organizations plugin (multi-tenant).
- Impersonate od super-admina — trakica na vrhu, sve akcije
  auditovane sa `impersonatedBy` metapodatkom.
- **Audit log** cross-tenant (`/administracija/revizija`) — filter po
  datumu, tenant-u, akciji, korisniku, entitetu; immutable.
- **Role editor** (`/administracija/role`) — super-admin može
  toggle-ovati bilo koju dozvolu za bilo koju rolu bez izmene koda.
- **Plan editor** (`/administracija/planovi`) — pun CRUD SaaS
  planova sa iz UI-ja.
- 15 rola (investitor + agencija + upravnik):
  INVESTOR_OWNER/ADMIN, SALES_MANAGER/AGENT, FINANCE,
  INVESTOR_VIEWER; AGENCY_OWNER/ADMIN/AGENT/VIEWER;
  MANAGER_OWNER/ADMIN/ACCOUNTANT/TECHNICIAN/VIEWER; plus
  SUPER_ADMIN. `OrganizationType` je `INVESTOR | AGENCY | MANAGER`;
  `SaaSPlan.audience` određuje gde se plan nudi.

## 13a. Upravljanje stambenim zajednicama (Faza 11, MANAGER tenant)

Novi tip tenanta za profesionalne upravnike zgrada. Pun runbook:
[`upravnici.md`](./upravnici.md).

- **Registar zgrada** — `/zgrade`, ulazi (`BuildingEntranceSection`),
  posebni delovi (`ManagedUnit`), vlasnici (`UnitOwnership` sa
  `participationShare`). XLSX uvoz na `/zgrade/[id]/uvoz`.
- **Zajedničke takse** — tarife po zgradi / ulazu / tipu jedinice;
  cron `manager-generate-dues` (1. u mesecu, 02:00 UTC) idempotentno
  pravi `DuesCharge` redove.
- **Uplatnica (slip) PDF sa IPS QR i model-97 pozivom na broj** —
  isti red uvek vraća isti referentni broj (deterministic).
- **Uplate** — ručno + CSV/XLSX uvoz izvoda; reversal flag; dužnici
  rang-lista + opomene.
- **Kvarovi i troškovi** — ticket workflow
  (`OPEN → TRIAGED → IN_PROGRESS → AWAITING_PARTS → COMPLETED/CANCELED`),
  dobavljači, `BuildingExpense` po fondu
  (`CURRENT_MAINTENANCE / INVESTMENT_FUND / OTHER`).
- **Obaveštenja i dokumenti** — portal + email broadcast,
  dokumenti zgrade, stana, kvara i zapisnik skupštine u `Document`, sa izborom da li stanar vidi fajl; brisanje ide kroz dnevni purge job.
- **Skupštine** — zakazivanje, pozivi, dnevni red; glasanje sa
  težinama (`SIMPLE / ABSOLUTE / TWO_THIRDS` majorities), PDF
  zapisnik.
- **Portal za stanare** (`/stanar/*`) — magic-link invite preko
  `ResidentAccess`, HMAC-potpisan cookie `pd_resident`; stanari NE
  troše seats i NISU `User`. Stanar vidi svoje jedinice, dug,
  uplatnice, prijavljuje kvar, glasa.
- **Prenos zgrade od investitora** — `BuildingHandoverRequest`,
  jedna transakcija, kopira strukturu + vlasnike **bez JMBG,
  identityNumber, taxId** (ZZPL minimizacija —
  [`obrada-podataka.md`](./obrada-podataka.md)).
- **Dashboard upravnika** + 4 izveštaja
  (`/izvestaji/upravljanje/{finansije,duznici,troskovi,godisnji}`),
  CSV/XLSX export + godišnji PDF „Izveštaj o radu".

## 14. Automatizacija (cron jobs)

- `expire-reservations` (15 min) — samo odobrene; mail dodeljenom članu
- `expire-reservation-requests` (15 min) — javni PENDING zahtevi kojima je prošao rok
- `expire-buyer-protection` (hourly)
- `mark-installments-overdue` (dnevno 01:15)
- `due-soon-notifications` (dnevno 07:00) — podsetnik prodavcu, pismo kupcu, zadatak iz roka
- `trial-expiration-notifications` (dnevno 06:30)
- `backup-verify` (nedeljno pon 03:00, Faza 8)
- `purge-deleted-documents` (dnevno 04:00) — objekat sa S3/local se
  briše 45 dana nakon soft-delete-a u aplikaciji
- `manager-generate-dues` (1. u mesecu 02:00 UTC, Faza 11) —
  idempotentno pravi mesečna `DuesCharge` zaduženja za svaki aktivan
  MANAGER tenant
- `project-deadline-reminders` (dnevno 07:15) — pravi HIGH-priority
  zadatak za svaki rok iz toka projekta u narednih 7 dana i za svaki
  istek dozvole u narednih 30 dana; idempotentno vezan za `stepId`,
  vlasnik je zadužena osoba na koraku ili onaj ko je napravio projekat
- 7 billing cron-ova (invoice generation, sending, reminders,
  overdue transitions, subscription extension, SEF sync, payment
  matching).

## 15. Monitoring i backup

- **Sentry** (Faza 8) — client + server + edge runtime,
  PII scrubbing (auth headers, cookies, cron secret), source-map
  upload, environment tagging.
- **Backup verifier** (Faza 8) — nedeljno preuzima najnoviji
  `pg_dump`, izvršava `pg_restore --list`, upisuje
  `SystemHealthCheck` red, email alert nakon 2 uzastopna FAIL-a.
- **`/administracija/monitoring`** — timeline zdravstvenih provera,
  ručno pokretanje "Pokreni proveru sada".
- Health endpoints: `/api/v1/health`, `/api/v1/health/ready` (sa DB ping).

## 16. Sigurnost

- Rate limiting na sve `/public/*` rute + login + sensitive actions.
- **Lock prijave** — 3 pogrešne lozinke: 30 min → 1h → 6h → 12h →
  24h → suspenzija dok SUPER_ADMIN ne odblokira
  (`/administracija/korisnici` ili SQL na `user.login*`).
- CSRF preko Better Auth + `SameSite=Lax` cookies.
- Passwordless magic link (dozvoljeno je i lozinkama).
- **Enkripcija podataka** (Nivo 1, dec 2026):
  - *Column-level AES-256-GCM* za osetljiva polja: JMBG, broj lične
    karte, PIB, broj računa, IBAN, SWIFT/BIC. Baza drži ciphertext;
    master ključ živi u GitHub Actions secrets + VPS `.env`, ne u DB.
  - *Envelope enkripcija osetljivih dokumenata* (KYC, kupoprodajni
    ugovori, uplate, fakture, ticket priloge): svaki fajl u S3-u ima
    svoj 32B DEK ključ, wrap-ovan master ključem. Direct pristup S3
    bucket-u daje binarni šum.
  - *HMAC-SHA256 fingerprint* kolone (`*Hash`) omogućavaju equality
    lookup bez dekripcije celog zapisa.
  - Detalji: [`docs/security/data-encryption.md`](./security/data-encryption.md).
- Encrypted at rest (Postgres AES, dodatno na column-level) + TLS in transit.
- `.env` validacija sa Zod na startu — mismatch krešuje proces
  odmah da ne rade sa polovinom secreta.
- Audit trail immutable — kritične akcije uvek zapisane.
- Signed URLs za dokumente (5 min) za non-osetljive kategorije;
  envelope-enkriptovani dokumenti idu kroz authenticated Node stream.
- KYC dokumenti nikad ne izlaze u agencijske DTO.

## 17. UX i mobilna upotreba

- **PWA** — instalabilna na mobilni telefon (Add to Home Screen).
- Bottom nav bar na < 768px, hamburger za dodatne stavke.
- Vodič stranice (floating „Kako se koristi“) iznad bottom nav-a.
- Swipe akcije na listama (Rezerviši / Označi kao završen).
- Fixed "+" dugme za najčešće akcije (Nova rezervacija / Nova
  uplata / Novi kupac).
- Offline read-only za već cache-ovane stranice.
- Sve poruke i UI na srpskom (Latinica), formatovanje datuma,
  brojeva i valuta prema `sr-Latn` locale. Jezik i **svetla/tamna
  tema** biraju se na loginu i u nalogu (`pd_locale` / `pd_theme`,
  za ulogovanog `User.locale` / `User.theme`).

## 18. Integracije

- **IPS QR** — NBS specifikacija, na SaaS fakturama i na online
  rezervacijama sa kaparom (Faza 8).
- **SEF** — slanje iz aplikacije nije uključeno. `SERBIAN_SEF` ne sme da vrati lažni prihvat.
- **S3-kompatibilan storage** — StorageProvider abstraction
  (Local disk / AWS S3 / Cloudflare R2 / MinIO / Wasabi).
  Brisanje u app-u je soft-delete; objekat ostaje u bucketu 45 dana,
  zatim ga cron `purge-deleted-documents` ukloni.
- **Email provideri** — konzola (dev), SMTP, Resend.
- **Sentry** — error + performance monitoring.

## 19. API i integracija

- REST `/api/v1/*` — svi endpointi enveloped sa
  `{ data, error, requestId, meta }`.
- OpenAPI dokumentacija u [`docs/api.md`](./api.md).
- 8 novih Faza 8 grupa endpointa: reservation-requests,
  sale-contract-templates, sales/contract, sales/tax, buyers/kyc,
  projects/clone, agency/referral, platform/monitoring.
- Public API (bez auth): `/public/share/:token/reserve`,
  `/public/reservation-requests/:id/qr`.

---

## Faza 8 delta (šta je novo u v1)

Ako trebaš da nekome brzo objasniš šta je stiglo u v1 iznad "obične
CRM aplikacije":

1. **Online rezervacija sa IPS QR kaparom** — kupac plati skeniranjem,
   bez prekucavanja.
2. **Generator ugovora u PDF-u** — reusable šabloni sa placeholder-ima,
   audit trag statusa (Generisan → Poslat → Potpisan).
3. **KYC modul za kupce** — JMBG/PIB/LK checklist, obavezno pre
   ugovora.
4. **Cash-flow projekcija 12 meseci** — po mesecu, priliv/odliv.
5. **Time-to-sale metrika** — prosečan broj dana do prodaje po
   projektu i tipu jedinice.
6. **Project P&L** — marža po projektu (prihod − landCost −
   constructionCost − marketingCost − otherCost).
7. **CSV/XLSX importer za jedinice** — 3-korak wizard.
8. **Duplikat projekta** — jednoklik kopija strukture.
9. **VAT/RPI mod na Sale** — 10% PDV za novogradnju / 2.5% PPAP za
   sekundarno tržište, propagacija u PDF ugovor.
10. **Public microsite projekta** — brendirani javni sajt na
    `/p/projekat/[slug]`.
11. **Referral kod za agencije** — `/p/r/<kod>` (katalog, ne login),
    QR, cookie `pd_ref` 30 dana, atribucija u izveštaju.
12. **@sentry/nextjs integracija** — client/server/edge sa PII
    scrubbing i source-map upload-om.
13. **Automatski backup verifier** — nedeljno + email alerti nakon 2
    uzastopna FAIL-a.

Detalji svakog Faza 8 modula u odvojenim dokumentima:
- [`reservation-requests.md`](./reservation-requests.md)
- [`sale-contracts.md`](./sale-contracts.md)
- [`kyc.md`](./kyc.md)
- [`microsite.md`](./microsite.md)
- [`referral.md`](./referral.md)
- [`monitoring.md`](./monitoring.md)

## Faza 11 delta (upravnici zgrada)

Ako nekom treba brzi pregled šta donosi MANAGER modul:

1. **Novi tip tenanta `OrganizationType.MANAGER`** sa 5 rola
   (`MANAGER_OWNER/ADMIN/ACCOUNTANT/TECHNICIAN/VIEWER`) i svojim
   `SaaSPlan.audience = MANAGER` planovima.
2. **Registar zgrada, ulaza, posebnih delova i vlasnika** sa XLSX
   uvozom.
3. **Mesečna zajednička taksa** — tarife + idempotentan cron +
   uplatnica PDF sa IPS QR i modelom 97.
4. **Uplate** — ručni upis + uvoz izvoda; dužnici + opomene.
5. **Kvarovi** — lista i tabla, bočni panel sa tokom statusa, dosije
   sa evidencijom i fotografijama, trošak na fond pri zatvaranju.
6. **Izvođači** — katalog firmi bez naloga; biraju se na prijavi.
7. **Obaveštenja** — portal, email ili oba, vezana i za skupštinu i
   za kvar. **Dokumenti** — arhiva zgrade, stana, kvara i zapisnika,
   sa izborom da li stanar vidi fajl.
8. **Skupština** — jedan glas po delu, kvorum, PDF zapisnik kao
   evidencija. **Stanari** — upis na deo i link za portal; nisu nalog
   firme.
9. **Prenos zgrade investitor → upravnik** (`BuildingHandoverRequest`),
   kopira strukturu i vlasnike **bez JMBG, LK i PIB** (ZZPL).
10. **Dashboard upravnika** + izveštaji
    (`/izvestaji/upravljanje/{finansije,duznici,troskovi,odrzavanje,godisnji}`)
    sa CSV/XLSX exportima i godišnjim PDF-om.

Pun runbook: [`upravnici.md`](./upravnici.md).
