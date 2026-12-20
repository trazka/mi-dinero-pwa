import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  empty,
  saveMovement,
  removeMovement,
  voucherBalance,
  walletBalances,
  availableWalletBalances,
  validateBackup,
  validPending,
  type Data,
  type Movement,
} from "./data";
import { freeAmount, moveSaving, saveSaving } from "./savings";
import {
  saveVoucherAccount,
  registerVoucherDeposit,
  voucherDepositDue,
} from "./vouchers";
import { groupReport, reportFree, recurringMonthlyReport } from "./reports";
import { movementExport } from "./exports";
import { recordMovement, confirmPending } from "./pending";
import { budgetSpent, registerRecurring } from "./planning";

const movement = (
  id: string,
  type: "income" | "expense",
  amount: number,
  method = "Vales",
): Movement => ({
  id,
  type,
  amount,
  method,
  date: "2026-12-07",
  merchant: id,
  category: "Alimentación",
  notes: "",
});
const base = (initialBalance = 300): Data =>
  saveVoucherAccount(
    {
      ...empty(),
      movements: [
        movement("Banco", "income", 1000, "Transferencia"),
        movement("Efectivo", "income", 200, "Efectivo"),
      ],
    },
    {
      name: "Tarjeta de despensa",
      initialBalance,
      monthlyAmount: 2000,
      depositDay: 6,
      nextDeposit: "2026-12-06",
    },
  );

beforeEach(() =>
  vi.useFakeTimers().setSystemTime(new Date("2026-12-07T12:00:00Z")),
);
afterEach(() => vi.useRealTimers());

describe("cuenta de vales separada del dinero", () => {
  it("compra y depósito solo cambian Vales; Banco, Efectivo y dinero libre permanecen iguales", () => {
    const original = base();
    let data = saveMovement(original, movement("Compra", "expense", 50));
    data = registerVoucherDeposit(data, 100);
    expect(voucherBalance(data)).toBe(350);
    expect(voucherBalance(original)).toBe(300);
    expect(walletBalances(data)).toEqual({
      bank: 1000,
      cash: 200,
      unassigned: 0,
    });
    expect(availableWalletBalances(data)).toEqual(walletBalances(original));
    expect(freeAmount(data)).toBe(1200);
    expect(data.debts).toEqual([]);
    expect(
      budgetSpent(data, {
        month: "2026-12",
        category: "Alimentación",
        limit: 100,
      }),
    ).toBe(50);
  });
  it("no permite gastar más vales ni quitar o reducir el depósito que financia compras", () => {
    expect(() =>
      saveMovement(base(), movement("Compra excesiva", "expense", 300.01)),
    ).toThrow(/saldo de vales negativo/);
    let data = registerVoucherDeposit(base(0), 100);
    const deposit = data.movements.at(-1)!;
    data = saveMovement(data, movement("Compra", "expense", 60));
    expect(() => removeMovement(data, deposit.id)).toThrow(
      /saldo de vales negativo/,
    );
    expect(() => saveMovement(data, { ...deposit, amount: 50 })).toThrow(
      /saldo de vales negativo/,
    );
    expect(() =>
      saveMovement(data, { ...deposit, method: "Efectivo" }),
    ).toThrow(/saldo de vales negativo/);
    expect(voucherBalance(data)).toBe(40);
    expect(voucherBalance(removeMovement(data, "Compra"))).toBe(100);
  });
  it("los vales no financian apartados ni traspasos", () => {
    let data = saveVoucherAccount(empty(), {
      name: "Vales",
      initialBalance: 1000,
    });
    data = saveSaving(data, "Meta", 500, "saving");
    expect(freeAmount(data)).toBe(0);
    expect(() => moveSaving(data, "saving", "deposit", 100)).toThrow(
      /dinero libre/,
    );
    expect(() =>
      saveMovement(base(), {
        ...movement("Traspaso", "expense", 10),
        type: "transfer",
        transferDirection: "bank-to-cash",
      }),
    ).toThrow(/traspaso/);
    expect(
      validPending({
        ...movement("abono", "expense", 10),
        type: "payment",
        targetId: "debt",
      }),
    ).toBe(false);
  });
  it("exige configurar la cuenta antes de registrar compras o ingresos en Vales", () => {
    expect(() =>
      saveMovement(empty(), movement("Compra", "expense", 1)),
    ).toThrow(/Configura primero/);
    expect(() => registerVoucherDeposit(empty(), 100)).toThrow();
    expect(
      saveVoucherAccount(empty(), { name: "Vales", initialBalance: 0 })
        .vouchers!.initialBalance,
    ).toBe(0);
  });
  it("conserva la separación al editar una compra y al confirmar movimientos futuros", () => {
    let data = saveMovement(base(), movement("Compra", "expense", 50));
    data = saveMovement(data, {
      ...movement("Compra", "expense", 100),
      method: "Tarjeta de débito",
    });
    expect(voucherBalance(data)).toBe(300);
    expect(walletBalances(data).bank).toBe(900);
    data = recordMovement(data, {
      ...movement("Futuro", "expense", 500),
      date: "2026-12-08",
    });
    expect(voucherBalance(data)).toBe(300);
    vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));
    expect(() => confirmPending(data, "Futuro")).toThrow(
      /saldo de vales negativo/,
    );
    const confirmed = confirmPending(
      registerVoucherDeposit(data, 500),
      "Futuro",
    );
    expect(voucherBalance(confirmed)).toBe(300);
    expect(walletBalances(confirmed).bank).toBe(900);
    expect(confirmed.pendingMovements).toEqual([]);
  });
});

describe("depósito mensual confirmado", () => {
  it("solo avanza al confirmar, admite el importe recibido y rechaza la confirmación repetida", () => {
    const data = base();
    expect(voucherDepositDue(data)).toBe(true);
    expect(voucherDepositDue(data, "2026-12-05")).toBe(false);
    const next = registerVoucherDeposit(data, 1950, "2026-12-07", "2026-12-06");
    expect(voucherBalance(next)).toBe(2250);
    expect(next.vouchers!.nextDeposit).toBe("2027-01-06");
    expect(next.movements.at(-1)!.voucherDepositDate).toBe("2026-12-06");
    expect(voucherDepositDue(next)).toBe(false);
    expect(() =>
      registerVoucherDeposit(next, 1950, "2026-12-07", "2026-12-06"),
    ).toThrow(/ya se confirmó/);
    expect(next.movements).toHaveLength(data.movements.length + 1);
    expect(voucherDepositDue(registerVoucherDeposit(data, 50))).toBe(true);
  });
  it("ajusta el día 31 a febrero y lo recupera en marzo", () => {
    vi.setSystemTime(new Date("2027-01-31T12:00:00Z"));
    let data = saveVoucherAccount(empty(), {
      name: "Vales",
      initialBalance: 0,
      monthlyAmount: 100,
      depositDay: 31,
      nextDeposit: "2027-01-31",
    });
    data = registerVoucherDeposit(data, 100, "2027-01-31", "2027-01-31");
    expect(data.vouchers!.nextDeposit).toBe("2027-02-28");
    vi.setSystemTime(new Date("2027-02-28T12:00:00Z"));
    data = registerVoucherDeposit(data, 100, "2027-02-28", "2027-02-28");
    expect(data.vouchers!.nextDeposit).toBe("2027-03-31");
  });
  it("protege los depósitos confirmados y permite detener la programación conservando el saldo", () => {
    const data = registerVoucherDeposit(
      base(),
      2000,
      "2026-12-07",
      "2026-12-06",
    );
    expect(() =>
      saveVoucherAccount(data, {
        ...data.vouchers!,
        nextDeposit: "2026-12-06",
      }),
    ).toThrow(/posterior/);
    expect(() =>
      saveMovement(data, { ...data.movements.at(-1)!, type: "expense" }),
    ).toThrow(/depósito mensual/);
    const stopped = saveVoucherAccount(data, {
      name: "Vales",
      initialBalance: 300,
    });
    expect(voucherDepositDue(stopped)).toBe(false);
    expect(voucherBalance(stopped)).toBe(2300);
  });
});

describe("reportes y respaldos de Vales", () => {
  it("reportes y exportaciones no mezclan los flujos de vales con dinero disponible", () => {
    const data = saveMovement(
      registerVoucherDeposit(base(), 2000),
      movement("Compra", "expense", 800),
    );
    const report = groupReport(data.movements, [], "monthly").get("2026-12")!;
    expect(report).toMatchObject({
      income: 1200,
      expense: 0,
      voucherIncome: 2000,
      voucherExpense: 800,
    });
    expect(reportFree(report)).toBe(1200);
    expect(movementExport(data.movements, "Todo", []).totals).toEqual(
      expect.arrayContaining([
        ["Ingresos", 1200],
        ["Vales recibidos", 2000],
        ["Vales gastados", 800],
      ]),
    );
    expect(voucherBalance(data)).toBe(1500);
  });
  it("los recurrentes en Vales conservan su medio y tienen suma mensual separada", () => {
    const rule = {
      id: "rec",
      merchant: "Despensa",
      amount: 50,
      method: "Vales",
      category: "Alimentación",
      frequency: "monthly" as const,
      active: true,
      nextDate: "2026-12-06",
      anchorDay: 6,
    };
    const data = registerRecurring(
      { ...base(), recurrents: [rule] },
      "rec",
      "2026-12-06",
    );
    expect(voucherBalance(data)).toBe(250);
    expect(freeAmount(data)).toBe(1200);
    expect(
      recurringMonthlyReport([
        rule,
        { ...rule, id: "cash", method: "Efectivo", amount: 20 },
      ]),
    ).toMatchObject({ moneyTotal: 20, voucherTotal: 50 });
  });
  it("restaura cuenta, saldos y programación, y sigue aceptando respaldos anteriores", () => {
    const data = registerVoucherDeposit(
      base(),
      2000,
      "2026-12-07",
      "2026-12-06",
    );
    const restored = validateBackup(JSON.parse(JSON.stringify(data)));
    expect(restored).toEqual(data);
    expect(voucherBalance(restored)).toBe(2300);
    expect(validateBackup(empty())).toEqual(empty());
    expect(() =>
      validateBackup({
        ...data,
        vouchers: { ...data.vouchers, initialBalance: -1 },
      }),
    ).toThrow();
    expect(() =>
      validateBackup({
        ...data,
        vouchers: { ...data.vouchers, depositDay: 32 },
      }),
    ).toThrow();
    expect(() =>
      validateBackup({
        ...data,
        vouchers: { ...data.vouchers, nextDeposit: "2026-12-06" },
      }),
    ).toThrow();
    expect(() =>
      validateBackup({
        ...data,
        movements: [
          ...data.movements,
          { ...data.movements.at(-1)!, id: "duplicate" },
        ],
      }),
    ).toThrow();
  });
});
