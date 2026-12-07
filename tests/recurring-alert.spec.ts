import { test, expect, type Page } from "@playwright/test";
import { setBackupFile } from "./backup-utils";
import { openRecurrents } from "./recurring-utils";

async function loadRules(
  page: Page,
  rules: { id: string; nextDate: string; active: boolean }[],
) {
  await page.goto("./");
  await page
    .getByRole("navigation", { name: "Navegación principal" })
    .getByRole("button", { name: "Respaldos", exact: true })
    .click();
  page.once("dialog", (dialog) => dialog.accept());
  await setBackupFile(page, {
    name: "recurrentes-de-prueba.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 2,
        movements: [],
        debts: [],
        recurrents: rules.map((r) => ({
          ...r,
          merchant: r.id,
          amount: 100,
          category: "Hogar",
          method: "Efectivo",
          frequency: "monthly",
          anchorDay: Number(r.nextDate.slice(8)),
        })),
      }),
    ),
  });
  await expect(page.getByRole("status")).toContainText("Datos guardados");
}

test("aviso persistente abre el recurrente más antiguo, incluso contraído, y desaparece al registrar todos", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 11, 7, 12));
  await loadRules(page, [
    { id: "Futuro", nextDate: "2026-12-08", active: true },
    { id: "Pausado", nextDate: "2026-12-01", active: false },
    { id: "Servicio del seis", nextDate: "2026-12-06", active: true },
    { id: "Servicio anterior", nextDate: "2026-12-05", active: true },
  ]);
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  const notice = page.locator(".page .recurring-due-notice");
  await nav.getByRole("button", { name: "Inicio", exact: true }).click();
  await expect(notice).toContainText("Tienes 2 recurrentes pendientes.");
  await page.reload();
  await expect(notice).toContainText("Tienes 2 recurrentes pendientes.");
  await expect(page.locator(".page")).not.toContainText("Servicio anterior");
  await expect(page.locator(".page")).not.toContainText("$100.00");
  await notice.getByRole("button", { name: "Revisar recurrentes" }).click();
  await expect(page.locator(".page h1")).toHaveText("Movimientos");
  const register = page.getByRole("button", {
    name: "Registrar Servicio anterior",
    exact: true,
  });
  await expect(register).toBeVisible();
  await expect(register).toBeInViewport();
  await expect(notice).toContainText("Tienes 2 recurrentes pendientes.");
  await page.locator(".page .recurring-toggle").click();
  await expect(register).toBeHidden();
  await notice.getByRole("button", { name: "Revisar recurrentes" }).click();
  await expect(register).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await register.click();
  await expect(notice).toContainText("Tienes 1 recurrente pendiente.");
  await notice.getByRole("button", { name: "Revisar recurrentes" }).click();
  const second = page.getByRole("button", {
    name: "Registrar Servicio del seis",
    exact: true,
  });
  await expect(second).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await second.click();
  await expect(notice).toHaveCount(0);
  await nav.getByRole("button", { name: "Inicio", exact: true }).click();
  await page.reload();
  await expect(page.locator(".page .home-summary")).toBeVisible();
  await expect(notice).toHaveCount(0);
});

test("se actualiza al volver a la app el día seis y responde a pausar y reactivar", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 11, 5, 12));
  await loadRules(page, [
    { id: "Servicio mensual", nextDate: "2026-12-06", active: true },
  ]);
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  const notice = page.locator(".page .recurring-due-notice");
  await nav.getByRole("button", { name: "Movimientos", exact: true }).click();
  await expect(notice).toHaveCount(0);
  await openRecurrents(page);
  await page.locator(".page .recurring-item summary").click();
  await expect(
    page.getByRole("button", {
      name: "Registrar Servicio mensual",
      exact: true,
    }),
  ).toHaveCount(0);
  await page.clock.setFixedTime(new Date(2026, 11, 6, 12));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(notice).toContainText("Tienes 1 recurrente pendiente.");
  await expect(
    page.getByRole("button", {
      name: "Registrar Servicio mensual",
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Pausar Servicio mensual", exact: true })
    .click();
  await expect(notice).toHaveCount(0);
  await page
    .getByRole("button", { name: "Reactivar Servicio mensual", exact: true })
    .click();
  await expect(notice).toContainText("Tienes 1 recurrente pendiente.");
  await page.clock.setFixedTime(new Date(2026, 11, 7, 12));
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(notice).toContainText("Tienes 1 recurrente pendiente.");
});
