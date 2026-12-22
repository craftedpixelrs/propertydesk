/**
 * Faza 10 — fallback za sve stranice pod /dashboard-om dok se
 * Server Component data fetch ne završi.
 *
 * Namerno jednostavan — ne prikazuje skeletone za konkretan layout
 * (jer se ne zna koja je stranica aktivna), već kratku poruku i
 * spinner. Pojedine rute mogu da dodaju svoj loading.tsx za
 * stranice-specifično kostur-prikazivanje.
 */
export default function DashboardLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[300px] flex-col items-center justify-center gap-3 text-[var(--color-foreground-muted)]"
    >
      <div
        className="size-6 animate-spin rounded-full border-2 border-[var(--color-border)] border-t-[var(--color-brand-600)]"
        aria-hidden
      />
      <span className="text-sm">Učitavanje…</span>
    </div>
  );
}
