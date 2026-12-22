import { test, expect } from "@playwright/test";
import { setBackupFile } from "./backup-utils";
import { openDebts } from "./debt-utils";
test("precorte separa mensualidades, permite desglosar saldo anterior y conserva deuda y proyección al abonar", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 11, 22, 12));
  await page.goto("./");
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await nav.getByRole("button", { name: "Respaldos", exact: true }).click();
  page.once("dialog", (d) => d.accept());
  await setBackupFile(page, {
    name: "prueba.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 2,
        debts: [
          {
            id: "card",
            creditor: "Tarjeta de prueba",
            kind: "credit",
            original: 1000,
            initialBalance: 1000,
            due: "2027-01-11",
            cutDay: 21,
            paymentDay: 11,
            payments: [],
            charges: [
              { movementId: "regular", amount: 50 },
              { movementId: "msi", amount: 300 },
            ],
          },
        ],
        movements: [
          {
            id: "funding",
            type: "income",
            date: "2026-12-01",
            amount: 2000,
            merchant: "Ingreso",
            category: "Sueldo",
            method: "Transferencia",
            notes: "",
          },
          {
            id: "regular",
            type: "expense",
            date: "2026-12-22",
            amount: 50,
            merchant: "Compra regular",
            category: "Compras",
            method: "Tarjeta de crédito",
            creditDebtId: "card",
            notes: "",
          },
          {
            id: "msi",
            type: "expense",
            date: "2026-12-22",
            amount: 300,
            merchant: "Compra nueva MSI",
            category: "Compras",
            method: "Tarjeta de crédito",
            creditDebtId: "card",
            msi: { months: 3, firstCut: "2027-01-21" },
            notes: "",
          },
        ],
      }),
    ),
  });
  await expect(page.getByRole("status")).toContainText("Datos guardados");
  await nav.getByRole("button", { name: "Deudas", exact: true }).click();
  await openDebts(page);
  const card = page.locator(".page .debt-detail").first();
  const precut = card.locator(".precut");
  await expect(precut.locator(":scope > summary")).toContainText("$150.00");
  await precut.locator(":scope > summary").click();
  await expect(precut).toContainText("21-ene-2027");
  await expect(precut).toContainText("11-feb-2027");
  await precut
    .locator("summary")
    .filter({ hasText: "MSI incluidos en el saldo de apertura" })
    .click();
  await precut.getByRole("button", { name: "Desglosar MSI existente" }).click();
  await precut.getByLabel("Nombre del plan").fill("Plan anterior de prueba");
  await precut.getByLabel("Saldo futuro del plan (MXN)").fill("200");
  await precut.getByLabel("Mensualidad habitual (MXN)").fill("100");
  await precut.getByLabel("Mensualidades futuras pendientes").fill("2");
  await precut.getByRole("checkbox").check();
  await precut.getByRole("button", { name: "Guardar desglose MSI" }).click();
  await expect(card.locator(":scope > .debt-number")).toHaveText("$1,350.00");
  await expect(precut.locator(":scope > summary")).toContainText("$250.00");
  await expect(card.locator(".cycle-info")).toContainText("$800.00");
  await card
    .getByRole("button", { name: "Registrar abono", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Importe del abono (MXN)").fill("800");
  await dialog.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card.locator(":scope > .debt-number")).toHaveText("$550.00");
  await expect(precut.locator(":scope > summary")).toContainText("$250.00");
  await page.reload();
  await nav.getByRole("button", { name: "Deudas", exact: true }).click();
  await openDebts(page);
  await expect(page.locator(".page .precut > summary")).toContainText(
    "$250.00",
  );
});
