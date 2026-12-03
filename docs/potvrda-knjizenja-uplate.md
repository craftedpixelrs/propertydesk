# Potvrda o knjiženju uplate

Kupac dobija potvrdu čim se uplata proknjiži, i posebnu poruku kad se
ta uplata stornira. Email ide uvek. Viber ide samo ako je vlasnik
investitora uključio kanal u Podešavanja → Organizacija.

Dugme Viber na kartici kupca i dalje samo otvara Viber na računaru
operatera. To nije ova potvrda.

## Šta poruka sadrži

Isto za email i za Viber, na srpskom:

- ime kupca, šifra jedinice, projekat;
- iznos i valuta, datum uplate (kalendar Beograda), način;
- poziv na broj, ako je unet;
- rata, ili „Nije vezana za ratu“;
- ugovorena cena, do sada uplaćeno bez storniranih, ostatak;
- za storno: razlog;
- link `/p/kupac/[token]` ako ta prodaja već ima neopozvan link.
  Knjiženje ne pravi novi link.

Dodatni pasus je šablon `payment_receipt`, a za storno
`payment_reversal`, u Podešavanja → Organizacija. Email ide sa
`noreply@propertydesk.app`. Viber tekst je isti sadržaj, skraćen na
1000 znakova.

## Evidencija

`buyer_notice` ima jedan red po kanalu: ključ je
`(kind, entityId, channel)`. `kind` je `payment_receipt` ili
`payment_reversal`. `entityId` je id uplate.

| status | značenje |
|---|---|
| `SENDING` | slanje je u toku. Posle pet minuta sme ponovo |
| `SENT` | provajder je prihvatio. Drugi poziv ništa ne šalje |
| `FAILED` | greška slanja, ili izveštaj da poruka nije isporučena |

`deliveryStatus` puni webhook (delivered, seen, expired, …). Na kartonu
kupca piše stanje oba kanala. `POST /payments/:id/notify` sa
`{ channel: "EMAIL" | "VIBER" }` ponovo šalje samo kanal koji nije
`SENT`. Dozvola je `payment.manage`.

Ako kupac nema email, email red se ne pravi. Ako je Viber isključen ili
broj nije upotrebljiv, Viber red se ne pravi. Pad jednog kanala ne
briše drugi i ne poništava uplatu.

## Viber, samo vlasnik investitora

Dozvola `organization.viber` je na ulozi vlasnika investitora i na
super-adminu. Admin, finansije i agencija je nemaju. Kartica se ne
prikazuje agenciji ni upravniku.

Podrazumevano je isključeno. Dok je isključeno, kupac i dalje dobija
email.

Polja:

- prekidač „Šalji potvrde na Viber“;
- ime pošiljaoca (obavezno kad je uključeno);
- broj Viber naloga firme, za prikaz, u obliku `+381…`;
- token. Upisuje se jednom, čuva se AES-256-GCM
  (`encryptSecret`), i više se ne vraća u formu. Prazno polje na
  snimanju zadržava stari token;
- adresa za izveštaj o isporuci, sa tajnom te organizacije u upitu.
  Tu adresu vlasnik unosi kod provajdera.

Proba (`POST /organization/viber/test`) šalje jednu rečenicu na broj
koji vlasnik upiše. Ne pravi red na kupcu.

## Koji poziv se šalje

Poziv je objavljeni Viber Business single-text Route Mobile (RML
Connect), jer taj ugovor šalje poruku na broj telefona:

`POST https://apis.rmlconnect.net/vbs/api/v2/send`

`Authorization: Bearer {token naloga}`

Telo: `phone`, `text`, `message_type: "text"`, `method: "one_way"`.

`one_way` je servisna poruka. Kupac je ne pretvara u ćaskanje.
Pošiljalac koji kupac vidi je biznis nalog iza tokena, ne broj
PropertyDesk-a i ne lični Viber zaposlenog. Host je fiksiran da se
token ne pošalje na adresu koju polje u formi može da pogreši.

Odgovor `202` i `request_id` znače da je nalog prihvatio poruku.
`request_id` se čuva kao `providerMessageId`.

Webhook `POST /api/webhooks/viber?token=` nema sesiju. Traži
`request_id` i `message_status`. Token mora da se poklopi sa tajnom
organizacije koja je poslala tu poruku. Status koji liči na
fail, expire, reject ili undelivered prebacuje red u `FAILED`, pa
dugme „Pošalji ponovo“ radi. Nepoznat `request_id` vraća 200 i ništa
ne menja. Pogrešan token vraća 401.

Token za ovaj poziv izdaje Route Mobile za Viber Business nalog te
firme. Drugi provajder ne prolazi kroz ovaj klijent. Ugovor, cena i
to da li broj uopšte ima Viber ostaju na tom nalogu. Ako broj nema
Viber, email i dalje odlazi.

## Migracija

`20261203170000_payment_notice_channels` dodaje kolone na
`buyer_notice` i tabelu `organization_viber`. Postojeći redovi
postaju `channel = EMAIL`, `status = SENT`. Ne menja uplate, kupce
ni iznose.
