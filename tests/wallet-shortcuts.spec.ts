import { test, expect } from "@playwright/test";
import { setBackupFile } from "./backup-utils";

test("los saldos registran ingresos y gastos con método fijo y el botón más conserva todas las opciones", async ({
  page,
}) => {
  await page.goto("./");
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await nav.getByRole("button", { name: "Respaldos", exact: true }).click();
  page.once("dialog", (d) => d.accept());
  await setBackupFile(page, {
    name: "saldos.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 2,
        debts: [],
        vouchers: { name: "Despensa", initialBalance: 100 },
        movements: ["Tarjeta de débito", "Efectivo"].map((method, i) => ({
          id: `initial-${i}`,
          type: "income",
          amount: 100,
          date: "2026-12-01",
          merchant: "Saldo inicial",
          category: "Otros",
          method,
          notes: "",
        })),
      }),
    ),
  });
  await expect(page.getByRole("status")).toContainText("Datos guardados");
  await nav.getByRole("button", { name: "Movimientos", exact: true }).click();
  for (const method of ["Tarjeta de débito", "Efectivo", "Vales"]) {
    const shortcut = page
      .locator(".page")
      .getByRole("button", {
        name: `Registrar movimiento con ${method}`,
        exact: true,
      });
    for (const type of ["expense", "income"]) {
      await shortcut.focus();
      await shortcut.press("Enter");
      const dialog = page.getByRole("dialog", {
        name: "Nuevo movimiento",
        exact: true,
      });
      const typeSelect = dialog.getByLabel("Tipo", { exact: true });
      await expect(typeSelect.locator("option")).toHaveCount(2);
      await expect(typeSelect).toHaveValue("expense");
      await typeSelect.selectOption(type);
      const payment = dialog.getByLabel("Método de pago", { exact: true });
      await expect(payment).toHaveValue(method);
      await expect(payment).toHaveAttribute("readonly", "");
      await dialog
        .getByLabel("Importe (MXN)", { exact: true })
        .fill(type === "income" ? "20" : "10");
      await dialog
        .getByLabel("Establecimiento o concepto", { exact: true })
        .fill(`${method} ${type}`);
      await dialog
        .getByRole("button", { name: "Guardar", exact: true })
        .click();
      await expect(dialog).toHaveCount(0);
    }
    await expect(shortcut).toContainText("$110.00");
  }
  await page
    .getByRole("button", { name: "Nuevo movimiento", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Nuevo movimiento",
    exact: true,
  });
  await expect(
    dialog.getByLabel("Tipo", { exact: true }).locator("option"),
  ).toHaveCount(6);
  const method = dialog.getByLabel("Método de pago", { exact: true });
  await expect(method).toHaveValue("Efectivo");
  await method.selectOption("Transferencia");
  await expect(method).toHaveValue("Transferencia");
  await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
  await page.reload();
  await nav.getByRole("button", { name: "Movimientos", exact: true }).click();
  for (const method of ["Tarjeta de débito", "Efectivo", "Vales"]) {
    await expect(
      page
        .locator(".page")
        .getByRole("button", {
          name: `Registrar movimiento con ${method}`,
          exact: true,
        }),
    ).toContainText("$110.00");
  }
});
