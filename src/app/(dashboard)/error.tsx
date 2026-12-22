"use client";

import { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * Faza 10 — error boundary za dashboard rute.
 *
 * Ovo je client component. Next.js pozove ovaj komponentu kad bilo koja
 * Server ili Client Component u child-u baci. Korisnik dobija jasnu
 * poruku i dugme da ponovo pokuša.
 *
 * Napomena: ne sadrži detalje greške u produkciji — poruka iz `error`
 * objekta može biti osetljiva. Debug info (digest) je tu samo da
 * administrator može da pronađe događaj u log-ovima.
 */
export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // eslint-disable-next-line no-console
    console.error("[dashboard] error boundary:", error);
  }, [error]);

  return (
    <div
      role="alert"
      className="mx-auto max-w-lg space-y-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-6 text-sm"
    >
      <div className="flex items-start gap-3">
        <div
          aria-hidden
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--color-danger-50)] text-[var(--color-danger-700)]"
        >
          <AlertTriangle className="size-5" />
        </div>
        <div className="flex-1 space-y-1">
          <h2 className="text-base font-semibold text-[var(--color-foreground)]">
            Dogodila se greška
          </h2>
          <p className="text-[var(--color-foreground-muted)]">
            Osvežite stranicu. Ako se greška ponovi, obavestite administratora
            uz vreme i radnju koju ste probali.
          </p>
          {error.digest ? (
            <p className="pt-1 font-mono text-xs text-[var(--color-foreground-subtle)]">
              ID: {error.digest}
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex justify-end">
        <Button type="button" onClick={() => reset()} size="sm">
          <RefreshCw aria-hidden className="mr-1.5 size-4" />
          Probaj ponovo
        </Button>
      </div>
    </div>
  );
}
