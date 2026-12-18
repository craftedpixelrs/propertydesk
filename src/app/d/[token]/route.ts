import { NextResponse } from "next/server";

import {
  contentDisposition,
  openDocumentShare,
} from "@/server/services/documents/document-share.service";
import { isEncryptedDocument, readDocumentBytes } from "@/server/documents/body-io";

export const dynamic = "force-dynamic";

function closedPage(message: string, status: number) {
  const html = `<!doctype html>
<html lang="sr-Latn">
<meta charset="utf-8">
<meta name="robots" content="noindex">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Link nije važeći</title>
<body style="font-family:sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;color:#1c1917">
<h1 style="font-size:1.25rem">Link nije važeći</h1>
<p>${message}</p>
</body>
</html>`;
  return new NextResponse(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const opened = await openDocumentShare(token);
  if (!opened.ok) {
    if (opened.reason === "expired") {
      return closedPage("Ovaj link je važio 24 sata i više ne otvara dokument.", 410);
    }
    if (opened.reason === "revoked") {
      return closedPage("Organizacija je povukla ovaj link.", 410);
    }
    return closedPage("Link nije pronađen.", 404);
  }

  if (opened.url.startsWith("local:") || isEncryptedDocument(opened.document)) {
    const buffer = await readDocumentBytes(opened.document);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "content-type": opened.document.mimeType,
        "content-disposition": contentDisposition(opened.document.originalFileName),
        "cache-control": "private, no-store",
      },
    });
  }

  return NextResponse.redirect(opened.url, {
    status: 302,
    headers: { "cache-control": "no-store" },
  });
}
