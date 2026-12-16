import { test, expect, type Page } from "@playwright/test";

const field = (page: Page, label: string) => page.locator(`label:has(span:text-is("${label}"))`).locator("input, select, textarea").first();

/** Phase 4 : ingrédient, perte tracée, alerte de seuil, rapport. */
test("stock : créer un ingrédient, enregistrer une perte, voir l'alerte", async ({ page }) => {
  await page.goto("/login");
  await page.getByPlaceholder("vous@restaurant.pf").fill("demo@manaresto.pf");
  await page.getByLabel("Mot de passe").fill("demo1234");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL(/\/(pos|admin)/);
  const name = `Citron vert E2E ${Date.now().toString().slice(-5)}`;
  await page.goto("/admin/stock");
  await page.getByRole("button", { name: "Nouvel ingrédient" }).click();
  await field(page, "Nom").fill(name);
  await field(page, "Seuil d'alerte (pce)").fill("5");
  await field(page, "Coût moyen par unité (F)").fill("50");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText(/Ingrédient enregistré/)).toBeVisible();
  const row = page.locator("tr", { hasText: name });
  await expect(row).toBeVisible();
  // Achat direct (+10) puis perte (−7) → sous le seuil
  await row.getByRole("button", { name: "Perte / ajust." }).click();
  await page.getByRole("button", { name: "Achat" }).click();
  await field(page, "Quantité (pce)").fill("10");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText(/Mouvement enregistré/)).toBeVisible();
  await row.getByRole("button", { name: "Perte / ajust." }).click();
  await field(page, "Quantité (pce)").fill("7");
  await field(page, "Motif (obligatoire)").fill("Périmé");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText(/Mouvement enregistré/).last()).toBeVisible();
  await expect(row).toContainText("3");
  const alerts = await (await page.request.get("/api/stock/alerts")).json();
  expect(alerts.data.ingredients.some((a: { name: string }) => a.name === name)).toBe(true);
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Tahiti" }).format(new Date()); // jour local de l'établissement
  const report = await (await page.request.get(`/api/stock/report?from=${day}&to=${day}`)).json();
  expect(report.data.losses).toBeGreaterThanOrEqual(350); // 7 × 50 F
  expect(report.data.topLosses.some((l: { name: string; value: number }) => l.name === name && l.value === 350)).toBe(true);
  const moves = await (await page.request.get(`/api/stock/movements?kind=LOSS&take=50`)).json();
  expect(JSON.stringify(moves.data)).toContain("Périmé");
});

/** Fret dans le prix de revient : saisie sur le bon, répartition valeur / poids, coût de l'ingrédient à la réception. */
test("stock : le fret d'un bon de commande entre dans le prix de revient", async ({ page }) => {
  await page.goto("/login");
  await page.getByPlaceholder("vous@restaurant.pf").fill("demo@manaresto.pf");
  await page.getByLabel("Mot de passe").fill("demo1234");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL(/\/(pos|admin)/);
  const tag = Date.now().toString().slice(-5);
  const post = async (url: string, data: unknown) => { const r = await page.request.post(url, { data }); expect(r.ok()).toBe(true); return (await r.json()).data; };
  const riz = await post("/api/stock/ingredients", { name: `Riz fret ${tag}`, unit: "kg" });
  const huile = await post("/api/stock/ingredients", { name: `Huile fret ${tag}`, unit: "l" });
  const sup = await post("/api/suppliers", { name: `Import fret ${tag}` });
  await post(`/api/suppliers/${sup.id}/products`, { name: `Sac riz ${tag}`, ingredientId: riz.id, packSize: 20, lastPrice: 6000, packWeightKg: 20 });
  await post(`/api/suppliers/${sup.id}/products`, { name: `Bidon huile ${tag}`, ingredientId: huile.id, packSize: 10, lastPrice: 10000 });

  // Poids du colis saisi sur l'article fournisseur
  await page.goto("/admin/stock/suppliers");
  await page.getByRole("button", { name: `Import fret ${tag}` }).click();
  const bidon = page.locator("tr", { hasText: `Bidon huile ${tag}` });
  await expect(bidon).toBeVisible();

  // Bon de commande : 60 000 F + 40 000 F de marchandise, 20 000 F de fret
  await page.goto("/admin/stock/orders");
  await page.getByRole("button", { name: "Nouveau bon" }).click();
  await field(page, "Fournisseur").selectOption({ label: `Import fret ${tag}` });
  const dialog = page.getByRole("dialog");
  await dialog.locator("select").nth(1).selectOption({ label: `Sac riz ${tag} → Riz fret ${tag}` });
  await dialog.getByPlaceholder("Qté").first().fill("10");
  await dialog.getByRole("button", { name: "+ Ligne" }).click();
  await dialog.locator("select").nth(2).selectOption({ label: `Bidon huile ${tag} → Huile fret ${tag}` });
  await dialog.getByPlaceholder("Qté").nth(1).fill("4");
  await field(page, "Fret et frais d'approche (F)").fill("20000");
  const modes = page.getByRole("group", { name: "Répartition du fret" });
  await expect(modes.getByRole("button", { name: "Valeur" })).toHaveAttribute("aria-pressed", "true");
  await expect(modes.getByRole("button", { name: "Poids" })).toBeDisabled(); // le bidon n'a pas de poids
  await expect(dialog.getByText(/Total rendu/)).toContainText(/120.000/);
  await expect(dialog.getByText(/prix de revient/).first()).toContainText(/7.200/);
  await dialog.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  await expect(page.getByText(/Bon enregistré/)).toBeVisible();

  // Le poids du bidon renseigné, la répartition au poids devient possible : 200 kg et 600 kg → 5 000 F et 15 000 F
  await bidonWeight(page, sup.id, `Bidon huile ${tag}`, 150);
  await page.reload();
  await page.locator("tr", { hasText: `Import fret ${tag}` }).click();
  await page.getByRole("button", { name: "Modifier", exact: true }).click();
  await page.getByRole("group", { name: "Répartition du fret" }).getByRole("button", { name: "Poids" }).click();
  await page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  await expect(page.getByText(/Bon enregistré/).last()).toBeVisible();
  await page.locator("tr", { hasText: `Import fret ${tag}` }).click();
  const sac = page.locator("tr", { hasText: `Sac riz ${tag}` });
  await expect(sac).toContainText(/5.000/); // part de fret
  await expect(sac).toContainText(/6.500/); // prix de revient du sac : 6 000 + 500
  await expect(page.getByText(/Total rendu/)).toContainText(/120.000/);

  // Réception : le riz entre à 325 F/kg (6 500 / 20) au lieu de 300
  await page.getByRole("button", { name: "Réceptionner" }).click();
  await page.getByRole("button", { name: "Valider la réception" }).click();
  await expect(page.getByText(/Réception enregistrée/)).toBeVisible();
  const ings = (await (await page.request.get("/api/stock/ingredients")).json()).data as { id: string; avgCost: number; stockQty: number }[];
  expect(ings.find((i) => i.id === riz.id)).toMatchObject({ avgCost: 325, stockQty: 200 });
  expect(ings.find((i) => i.id === huile.id)).toMatchObject({ avgCost: 1375, stockQty: 40 }); // (10 000 + 3 750) / 10
});

async function bidonWeight(page: Page, supplierId: string, name: string, kg: number) {
  const list = (await (await page.request.get(`/api/suppliers/${supplierId}/products`)).json()).data as { id: string; name: string; ingredientId: string; packSize: number; lastPrice: number }[];
  const p = list.find((x) => x.name === name)!;
  const r = await page.request.patch(`/api/supplier-products/${p.id}`, { data: { supplierId, name, ingredientId: p.ingredientId, packSize: p.packSize, lastPrice: p.lastPrice, packWeightKg: kg } });
  expect(r.ok()).toBe(true);
}
