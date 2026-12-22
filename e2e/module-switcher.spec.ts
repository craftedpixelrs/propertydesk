import { expect, test } from "@playwright/test";

/**
 * Faza 11 — smoke test za Faza 10 UI elemente.
 *
 * Ne pretpostavlja signed-in korisnika: proverava samo da ruta
 * /sign-in renderuje bez JS crash-a i da globalni Toaster root postoji
 * u document-u (potreban za `toast(...)` pozive sa flash poruka posle
 * login-a / logout-a). Pravi matrica aktivacije modula ide kao
 * integration test (`src/tests/modules/module-matrix.test.ts`).
 */

test.describe("Faza 11 smoke", () => {
  test("sign-in strana se renderuje na desktop-u bez console grešaka", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    await page.goto("/sign-in");
    await expect(page.getByRole("heading", { name: "Prijava" })).toBeVisible();
    // Filtriraj poznate Next/dev warnings koji se ne odnose na nas.
    const noisy = errors.filter(
      (e) =>
        !/Download the React DevTools/.test(e) &&
        !/Fast Refresh/.test(e) &&
        !/\[Fast Refresh\]/.test(e) &&
        !/Hydration/.test(e),
    );
    expect(noisy).toEqual([]);
  });

  test("Toaster root je prisutan u DOM-u (Faza 10)", async ({ page }) => {
    await page.goto("/sign-in");
    // sonner render-uje `<section data-sonner-toaster ...>` pri mount-u.
    // Kad je tihi (nema aktivne poruke), i dalje je u DOM-u, samo bez child-ova.
    const toaster = page.locator("[data-sonner-toaster]");
    await expect(toaster).toHaveCount(1);
  });

  test("Health endpoint vraća OK envelope (desktop)", async ({ request }) => {
    const res = await request.get("/api/v1/health");
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.data.status).toBe("ok");
  });
});
