import { describe, it, expect } from "vitest";
import {
  cardProjection,
  saveOpeningMsi,
  openingSchedule,
  validOpeningMsi,
  type OpeningMsi,
} from "./cardProjection";
import {
  balance,
  saveMovement,
  payDebt,
  validateBackup,
  type Data,
  type Debt,
} from "./data";
import { cardCycle } from "./planning";
const card: Debt = {
  id: "card",
  creditor: "Tarjeta de prueba",
  kind: "credit",
  original: 1000,
  initialBalance: 1000,
  due: "2027-01-11",
  cutDay: 21,
  paymentDay: 11,
  payments: [],
  charges: [],
};
const plan: OpeningMsi = {
  id: "plan",
  name: "Plan anterior",
  balance: 300,
  monthly: 100,
  remaining: 3,
  firstCut: "2027-01-21",
};
function fixture(): Data {
  return { version: 2, debts: [structuredClone(card)], movements: [] };
}
function purchase(
  data: Data,
  id: string,
  date: string,
  amount: number,
  msi?: { months: number; firstCut: string },
) {
  return saveMovement(data, {
    id,
    type: "expense",
    date,
    amount,
    merchant: id,
    category: "Compras",
    method: "Tarjeta de crédito",
    creditDebtId: "card",
    notes: "",
    ...(msi ? { msi } : {}),
  });
}
describe("precorte y MSI anteriores", () => {
  it("desglosa MSI de apertura sin crear compras, gastos ni duplicar deuda", () => {
    const before = fixture(),
      next = saveOpeningMsi(before, "card", plan);
    expect(balance(next.debts[0])).toBe(balance(before.debts[0]));
    expect(next.movements).toEqual([]);
    expect(next.debts[0].charges).toEqual([]);
    expect(cardCycle(next.debts[0], next, "2026-12-22")!.amount).toBe(700);
    expect(cardProjection(next, next.debts[0], "2026-12-22")[0]).toMatchObject({
      cut: "2027-01-21",
      due: "2027-02-11",
      msi: 100,
      total: 100,
    });
  });
  it("suma compras del ciclo, MSI nuevos y planes anteriores sin cobrar el principal completo", () => {
    let d = saveOpeningMsi(fixture(), "card", plan);
    d = purchase(d, "compra regular", "2027-01-03", 200);
    d = purchase(d, "compra MSI", "2027-01-04", 600, {
      months: 3,
      firstCut: "2027-01-21",
    });
    const rows = cardProjection(d, d.debts[0], "2027-01-05");
    expect(rows[0]).toMatchObject({ regular: 200, msi: 300, total: 500 });
    expect(rows[1]).toMatchObject({ regular: 0, msi: 300, total: 300 });
    expect(rows[3].total).toBe(0);
  });
  it("pagar el corte anterior reduce deuda pero no reduce el precorte siguiente", () => {
    let d = saveOpeningMsi(fixture(), "card", plan);
    d = saveMovement(d, {
      id: "funding",
      type: "income",
      date: "2027-01-01",
      amount: 1000,
      merchant: "Ingreso",
      category: "Sueldo",
      method: "Transferencia",
      notes: "",
    });
    d = purchase(d, "compra", "2027-01-02", 200);
    const before = cardProjection(d, d.debts[0], "2027-01-12");
    const paid = payDebt(d, "card", 700, "2027-01-11");
    expect(balance(paid.debts[0])).toBe(balance(d.debts[0]) - 700);
    expect(cardProjection(paid, paid.debts[0], "2027-01-12")).toEqual(before);
  });
  it("respeta límites del ciclo y excluye compras de otros ciclos y tarjetas", () => {
    let d = purchase(fixture(), "anterior", "2026-12-21", 10);
    d = purchase(d, "inicio", "2026-12-22", 20);
    d = purchase(d, "corte", "2027-01-21", 30);
    d = purchase(d, "siguiente", "2027-01-22", 40);
    expect(cardProjection(d, d.debts[0], "2027-01-21")[0].regular).toBe(50);
    expect(cardProjection(d, d.debts[0], "2027-01-22")[0].regular).toBe(40);
  });
  it("conserva centavos, última mensualidad y ancla de fin de mes", () => {
    const p = {
      ...plan,
      balance: 299.99,
      monthly: 100,
      firstCut: "2027-01-31",
    };
    expect(validOpeningMsi(p)).toBe(true);
    const rows = openingSchedule(p, { ...card, cutDay: 31 });
    expect(rows.map((p) => p.cut)).toEqual([
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
    ]);
    expect(rows.map((p) => p.amount)).toEqual([100, 100, 99.99]);
    expect(validOpeningMsi({ ...plan, balance: 100, monthly: 33.33 })).toBe(
      true,
    );
  });
  it("rechaza planes inconsistentes, saldos excesivos y tarjetas sin corte", () => {
    expect(() =>
      saveOpeningMsi(fixture(), "card", { ...plan, balance: 150 }),
    ).toThrow();
    expect(() =>
      saveOpeningMsi(fixture(), "card", {
        ...plan,
        balance: 1100,
        monthly: 400,
      }),
    ).toThrow();
    const d = fixture();
    d.debts[0].cutDay = undefined;
    expect(cardProjection(d, d.debts[0], "2027-01-01")).toEqual([]);
    expect(() => saveOpeningMsi(d, "card", plan)).toThrow();
  });
  it("editar o quitar un desglose conserva deuda y el respaldo conserva los planes", () => {
    let d = saveOpeningMsi(fixture(), "card", plan);
    d = saveOpeningMsi(d, "card", { ...plan, name: "Renombrado" });
    expect(d.debts[0].openingMsi).toHaveLength(1);
    expect(validateBackup(JSON.parse(JSON.stringify(d)))).toEqual(d);
    expect(validateBackup(fixture())).toEqual(fixture());
    const duplicate = structuredClone(d);
    duplicate.debts[0].openingMsi!.push(plan);
    expect(() => validateBackup(duplicate)).toThrow();
    const bad = structuredClone(d);
    bad.debts[0].openingMsi![0].balance = 5000;
    expect(() => validateBackup(bad)).toThrow();
    expect(balance({ ...d.debts[0], openingMsi: [] })).toBe(
      balance(d.debts[0]),
    );
  });
});
