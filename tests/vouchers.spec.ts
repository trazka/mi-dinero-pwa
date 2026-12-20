import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";
import { setBackupFile, openSaveBackup } from "./backup-utils";
import { selectAllMovements } from "./movement-utils";
import { openReportFilters } from "./report-utils";
import { revealHomeSummary } from "./home-utils";

async function createVoucher(page: Page) {
  await expect(page.locator(".page .voucher-panel")).toHaveCount(0);
  await expect(page.locator(".page .wallet-vouchers")).toHaveCount(0);
  await page.getByRole("button", { name: "Recurrentes", exact: true }).click();
  await expect(page.locator(".page .voucher-panel")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Crear recurrente", exact: true })
    .click();
  await page
    .getByLabel("Tipo de recurrente", { exact: true })
    .selectOption("voucher");
}

async function seed(page: Page) {
  await page.goto("./");
  await page
    .getByRole("navigation", { name: "Navegación principal" })
    .getByRole("button", { name: "Respaldos", exact: true })
    .click();
  page.once("dialog", (d) => d.accept());
  await setBackupFile(page, {
    name: "dinero-de-prueba.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 2,
        debts: [],
        movements: [
          { id: "bank", type: "income", amount: 5000, method: "Transferencia" },
          { id: "cash", type: "income", amount: 500, method: "Efectivo" },
        ].map((m) => ({
          ...m,
          merchant: "Saldo de prueba",
          category: "Sueldo",
          date: "2026-12-01",
          notes: "",
        })),
      }),
    ),
  });
  await expect(page.getByRole("status")).toContainText("Datos guardados");
}

test("configura Vales, confirma el depósito mensual, registra compras y conserva dinero, reportes y respaldo", async ({
  page,
  context,
}) => {
  test.setTimeout(60000);
  await page.clock.setFixedTime(new Date(2026, 11, 7, 12));
  await seed(page);
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await nav.getByRole("button", { name: "Movimientos", exact: true }).click();
  await createVoucher(page);
  const panel = page.locator(".page .voucher-panel");
  await page
    .getByLabel("Nombre de la tarjeta de vales", { exact: true })
    .fill("Mi tarjeta de despensa");
  await page
    .getByLabel("Saldo inicial de vales (MXN)", { exact: true })
    .fill("0");
  await page
    .getByLabel("Depósito mensual de vales (MXN)", { exact: true })
    .fill("2000");
  await page.getByLabel("Próximo depósito de vales", { exact: true }).click();
  await page.locator('.date-days [data-date="2026-12-06"]').click();
  await page
    .getByRole("button", { name: "Guardar tarjeta de vales", exact: true })
    .click();
  await expect(panel.locator(".voucher-heading")).toContainText(
    "Mi tarjeta de despensa",
  );
  await nav.getByRole("button", { name: "Inicio", exact: true }).click();
  await expect(page.locator(".page")).toContainText(
    "Tu depósito mensual de vales está pendiente",
  );
  await expect(page.locator(".page")).not.toContainText("$2,000.00");
  await page
    .getByRole("button", { name: "Revisar depósito de vales", exact: true })
    .click();
  await expect(page.locator(".page h1")).toHaveText("Movimientos");
  const confirm = page.getByRole("button", {
    name: "Confirmar depósito de vales",
    exact: true,
  });
  await expect(confirm).toBeVisible();
  await expect(
    page.getByLabel("Tipo de depósito de vales", { exact: true }),
  ).toHaveValue("monthly");
  await confirm.click();
  const balances = page.locator(".page .wallet-balances");
  const bank = balances.locator("> div").nth(0);
  const cash = balances.locator("> div").nth(1);
  const vouchers = balances.locator(".wallet-vouchers");
  await expect(vouchers).toContainText("$2,000.00");
  await expect(bank).toContainText("$5,000.00");
  await expect(cash).toContainText("$500.00");
  await expect(
    page.getByRole("button", {
      name: "Revisar depósito de vales",
      exact: true,
    }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Nuevo movimiento", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Nuevo movimiento",
    exact: true,
  });
  await dialog
    .getByLabel("Categoría", { exact: true })
    .selectOption("Alimentación");
  await dialog
    .getByLabel("Establecimiento o concepto", { exact: true })
    .fill("Supermercado de prueba");
  await dialog.getByLabel("Importe (MXN)", { exact: true }).fill("800");
  await dialog
    .getByLabel("Método de pago", { exact: true })
    .selectOption("Vales");
  await dialog.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(vouchers).toContainText("$1,200.00");
  await expect(bank).toContainText("$5,000.00");
  await expect(cash).toContainText("$500.00");
  await expect(panel).toContainText("Gastado este mes");
  await expect(panel).toContainText("$800.00");
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await balances.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
  }
  await nav.getByRole("button", { name: "Inicio", exact: true }).click();
  await revealHomeSummary(page);
  await expect(page.locator(".page .balance-number")).toContainText(
    "$5,500.00",
  );
  await expect(
    page.getByRole("button", { name: "Ver movimientos de vales" }),
  ).toContainText("$1,200.00");
  await page.getByRole("button", { name: "Ver movimientos de vales" }).click();
  await expect(page.locator(".page .movement")).toHaveCount(2);
  await nav.getByRole("button", { name: "Reportes", exact: true }).click();
  const totals = page.locator(".page .report-totals");
  await expect(
    page.getByLabel("Saldo actual de vales", { exact: true }),
  ).toContainText("$1,200.00");
  await expect(totals).toContainText("Vales recibidos");
  await expect(totals).toContainText("$2,000.00");
  await expect(totals).toContainText("Vales gastados");
  await expect(totals).toContainText("$800.00");
  await expect(totals).not.toContainText("$5,500.00");
  await openReportFilters(page);
  await page
    .getByRole("button", { name: "Limpiar filtros", exact: true })
    .click();
  await expect(totals).toContainText("$5,500.00");
  await nav.getByRole("button", { name: "Respaldos", exact: true }).click();
  await openSaveBackup(page);
  const downloadPromise = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Exportar respaldo JSON", exact: true })
    .click();
  const backupText = await readFile(
    (await (await downloadPromise).path())!,
    "utf8",
  );
  const backup = JSON.parse(backupText);
  expect(backup.vouchers).toMatchObject({
    name: "Mi tarjeta de despensa",
    initialBalance: 0,
    nextDeposit: "2027-01-06",
  });
  expect(
    backup.movements.filter((m: { method: string }) => m.method === "Vales"),
  ).toHaveLength(2);
  page.once("dialog", (d) => d.accept());
  await setBackupFile(page, {
    name: "vales-restaurados.json",
    mimeType: "application/json",
    buffer: Buffer.from(backupText),
  });
  await expect(page.getByRole("status")).toContainText("Datos guardados");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await nav.getByRole("button", { name: "Movimientos", exact: true }).click();
  await expect(vouchers).toContainText("$1,200.00");
  await expect(bank).toContainText("$5,000.00");
  await expect(cash).toContainText("$500.00");
  await expect(
    page.getByRole("button", {
      name: "Revisar depósito de vales",
      exact: true,
    }),
  ).toHaveCount(0);
});

test("el saldo inicial se acumula, el gasto excesivo se bloquea y Vales no se ofrece para apartados", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 11, 7, 12));
  await page.goto("./");
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await nav.getByRole("button", { name: "Movimientos", exact: true }).click();
  await createVoucher(page);
  await page
    .getByLabel("Saldo inicial de vales (MXN)", { exact: true })
    .fill("1000");
  await page
    .getByRole("button", { name: "Guardar tarjeta de vales", exact: true })
    .click();
  const vouchers = page.locator(".page .wallet-vouchers");
  await expect(vouchers).toContainText("$1,000.00");
  await page
    .getByRole("button", { name: "Registrar depósito", exact: true })
    .click();
  await page
    .getByLabel("Importe del depósito de vales (MXN)", { exact: true })
    .fill("200");
  await page
    .getByRole("button", { name: "Confirmar depósito de vales", exact: true })
    .click();
  await expect(vouchers).toContainText("$1,200.00");
  await page
    .getByRole("button", { name: "Nuevo movimiento", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Nuevo movimiento",
    exact: true,
  });
  await dialog
    .getByLabel("Establecimiento o concepto", { exact: true })
    .fill("Compra excesiva");
  await dialog.getByLabel("Importe (MXN)", { exact: true }).fill("1200.01");
  await dialog
    .getByLabel("Método de pago", { exact: true })
    .selectOption("Vales");
  await dialog.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText(
    "saldo de vales negativo",
  );
  await expect(vouchers).toContainText("$1,200.00");
  await dialog.getByLabel("Tipo", { exact: true }).selectOption("saving");
  await expect(
    dialog.getByLabel("Reservar de", { exact: true }).locator("option"),
  ).not.toContainText(["Vales"]);
  await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
  await page.clock.setFixedTime(new Date(2027, 0, 7, 12));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(vouchers).toContainText("$1,200.00");
  await expect(page.locator(".page .voucher-month-totals")).not.toContainText(
    "$200.00",
  );
});
