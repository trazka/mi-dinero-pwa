import { openRecurrents } from "./recurring-utils";
import { selectAllMovements } from "./movement-utils";
import { test, expect } from "@playwright/test";
import { setBackupFile } from "./backup-utils";

test("categoría antes del concepto, sugerencias filtradas sin cambiarla y edición conservada", async ({
  page,
}) => {
  await page.goto("./");
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await nav.getByRole("button", { name: "Respaldos", exact: true }).click();
  const base = {
    type: "expense",
    merchant: "Café Luna",
    amount: 10,
    method: "Efectivo",
    notes: "",
  };
  page.once("dialog", (d) => d.accept());
  await setBackupFile(page, {
    name: "categorias.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 2,
        debts: [],
        movements: [
          { ...base, id: "old", date: "2026-11-12", category: "Salud" },
          { ...base, id: "last", date: "2026-11-01", category: "Restaurantes" },
          {
            ...base,
            id: "park",
            merchant: "Café Parque",
            date: "2026-11-10",
            category: "Alimentación",
          },
        ],
        recurrents: [
          {
            id: "rule",
            merchant: "Seguro anual",
            category: "Seguros",
            amount: 50,
            method: "Efectivo",
            nextDate: "2027-01-01",
            frequency: "yearly",
            active: true,
            anchorDay: 1,
          },
        ],
      }),
    ),
  });
  await expect(page.getByRole("status")).toContainText("Datos guardados");
  await nav.getByRole("button", { name: "Inicio", exact: true }).click();
  await page
    .getByRole("button", { name: "Nuevo movimiento", exact: true })
    .click();
  const concept = page.getByLabel("Establecimiento o concepto", {
    exact: true,
  });
  const category = page
    .getByRole("dialog")
    .getByLabel("Categoría", { exact: true });
  expect((await category.boundingBox())!.y).toBeLessThan(
    (await concept.boundingBox())!.y,
  );
  await category.selectOption("Salud");
  await concept.fill("cafe");
  await expect(
    page.getByRole("option", { name: "Café Parque", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("option", { name: "Café Luna", exact: true }).tap();
  // Este concepto también se usó después en Restaurantes; elegirlo no debe
  // reemplazar la categoría Salud que seleccionó la persona.
  await expect(category).toHaveValue("Salud");
  await category.selectOption("Seguros");
  await concept.fill("cafe");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await concept.fill("seguro");
  await page.getByRole("option", { name: "Seguro anual", exact: true }).tap();
  await expect(category).toHaveValue("Seguros");
  await category.selectOption("Restaurantes");
  await concept.fill("cafe");
  await page.getByRole("option", { name: "Café Luna", exact: true }).tap();
  await expect(category).toHaveValue("Restaurantes");
  await expect(concept).toHaveAttribute("aria-expanded", "false");
  await expect(
    page.getByRole("listbox", { name: "Conceptos registrados" }),
  ).toHaveCount(0);
  await category.focus();
  await category.selectOption("Hogar");
  await expect(category).not.toBeFocused();
  await page.getByLabel("Importe (MXN)", { exact: true }).fill("25");
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await nav.getByRole("button", { name: "Movimientos", exact: true }).click();
  await selectAllMovements(page);
  await page
    .getByRole("button", { name: "Editar Café Luna", exact: true })
    .first()
    .click();
  await expect(category).toHaveValue("Hogar");
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await openRecurrents(page);
  await page
    .getByRole("button", { name: "Crear recurrente", exact: true })
    .click();
  await page.getByLabel("Concepto recurrente", { exact: true }).fill("cafe");
  await page.getByRole("option", { name: "Café Luna", exact: true }).tap();
  await expect(
    page.getByLabel("Categoría recurrente", { exact: true }),
  ).toHaveValue("Hogar");
  await page
    .getByLabel("Categoría recurrente", { exact: true })
    .selectOption("Transporte");
  await page
    .getByLabel("Concepto recurrente", { exact: true })
    .fill("Concepto nuevo");
  await expect(
    page.getByLabel("Categoría recurrente", { exact: true }),
  ).toHaveValue("Transporte");
});

test("admite establecimientos nuevos y la captura TDC conserva la categoría elegida", async ({
  page,
}) => {
  await page.goto("./");
  await page
    .getByRole("button", { name: "Nuevo movimiento", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  const category = dialog.getByLabel("Categoría", { exact: true });
  const concept = dialog.getByLabel("Establecimiento o concepto", {
    exact: true,
  });
  await category.selectOption("Transporte");
  await concept.fill("Lugar completamente nuevo");
  await expect(dialog.getByRole("listbox")).toHaveCount(0);
  await dialog.getByLabel("Importe (MXN)", { exact: true }).fill("25");
  await dialog.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await nav.getByRole("button", { name: "Movimientos", exact: true }).click();
  await selectAllMovements(page);
  await expect(
    page.locator(".movement").filter({ hasText: "Lugar completamente nuevo" }),
  ).toContainText("Transporte");
  await page
    .getByRole("button", { name: "Nuevo movimiento", exact: true })
    .click();
  await dialog.getByLabel("Tipo", { exact: true }).selectOption("credit");
  await category.selectOption("Alimentación");
  await concept.fill("Lugar");
  await expect(dialog.getByRole("listbox")).toHaveCount(0);
  await category.selectOption("Transporte");
  await concept.fill("lugar");
  await dialog
    .getByRole("option", { name: "Lugar completamente nuevo", exact: true })
    .click();
  await expect(category).toHaveValue("Transporte");
  await expect(concept).toHaveValue("Lugar completamente nuevo");
});
