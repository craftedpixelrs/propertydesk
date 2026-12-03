# documents

Uploaded files linked to projects, units, reservations, sales, buyers,
and agencies. Storage is abstracted behind `StorageProvider`
(`src/server/storage/`) so we can swap between local disk and any
S3-compatible bucket.

Route: `/dokumenti` - central repository. Without a filter the page
shows the latest 50 files in the organization. `q`, `projekat`,
`jedinica`, `kupac`, or `kategorija` searches the whole organization,
up to 100. A project or unit filter also includes `Sale` and
`Reservation` files for that place. A buyer filter includes that
buyer's sales and reservations. Several filters apply together.
`?dokument={id}` pins one row. The service is
`document-library.ts`.

`document.manage` sends a teammate email from the same page
(`document-share.service.ts`, table `document_share`). The default
link works for 24 hours. A permanent link works until it is withdrawn.
`GET /d/:token` does not require a session. Each open still uses a
5-minute signed URL and keeps the original file name. The token is
not returned to the library UI.

`OpenInDocuments` links here from buyer KYC, both sale lists, unit and
project photos, building files, assemblies, managed units, tickets,
and agency offer photos. It is not on the public buyer page, the
resident portal, or bank-statement rows.

Upload on `/dokumenti` (`document-uploader.tsx`) asks for category,
visibility, and a file. It stores `entityType=General` and
`entityId=general`. Entity pages upload with their own type and id.

Documents also surface in-line on entity detail pages:

- `photo-gallery.tsx` - grid + lightbox for `image/*` documents on
  unit and project detail pages. Reads use the `imagesOnly` filter and
  respect `Document.sortOrder` / `isCover` for ordering.
- `document-list.tsx` - file list used by buyer KYC and the sale.

Public share tokens (`ShareLink`) reuse the same rows: the
unauthenticated `/api/public/share/[token]/image/[documentId]` route
resolves the token, verifies the document belongs to the shared unit,
and either streams it (local storage) or 302-redirects to a signed URL
(S3). Rate limits apply per token+doc pair.

Authoritative service: `src/server/services/documents.service.ts`. All
mutations are tenant-scoped, RBAC-gated, and audited.

Delete is soft (`deletedAt`). The file stays in S3/local for 45 days;
`POST /api/v1/jobs/purge-deleted-documents` then calls
`StorageProvider.delete` and sets `storagePurgedAt`. See
`src/server/services/documents-purge.service.ts`.

Ops upiti (ko je uploadovao, korpa 45 dana, S3 ključ):
[`docs/documents-ops.html`](../../../docs/documents-ops.html) i
[`docs/documents-ops.md`](../../../docs/documents-ops.md).
