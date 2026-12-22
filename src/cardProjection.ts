import { cents, validDate, type Data, type Debt } from "./data";
import {
  dateInMonth,
  nextMonth,
  installmentSchedule,
  suggestedCut,
} from "./installments";
export type OpeningMsi = {
  id: string;
  name: string;
  balance: number;
  monthly: number;
  remaining: number;
  firstCut: string;
};
export function validOpeningMsi(p: OpeningMsi) {
  if (
    !p ||
    typeof p.id !== "string" ||
    !p.id ||
    typeof p.name !== "string" ||
    !p.name.trim() ||
    p.name.length > 120 ||
    !cents(p.balance) ||
    !cents(p.monthly) ||
    !Number.isInteger(p.remaining) ||
    p.remaining < 1 ||
    p.remaining > 60 ||
    !validDate(p.firstCut)
  )
    return false;
  const last =
    Math.round(p.balance * 100) -
    Math.round(p.monthly * 100) * (p.remaining - 1);
  return last > 0 && last <= Math.round(p.monthly * 100) + p.remaining;
}
export function openingSchedule(p: OpeningMsi, debt: Debt) {
  return Array.from({ length: p.remaining }, (_, i) => ({
    cut:
      i === 0
        ? p.firstCut
        : dateInMonth(
            nextMonth(p.firstCut.slice(0, 7), i),
            debt.cutDay ?? Number(p.firstCut.slice(8)),
          ),
    amount:
      (i === p.remaining - 1
        ? Math.round(p.balance * 100) - Math.round(p.monthly * 100) * i
        : Math.round(p.monthly * 100)) / 100,
    number: i + 1,
  }));
}
export function openingDeferredAtCut(debt: Debt, cut: string) {
  return (
    (debt.openingMsi ?? [])
      .flatMap((p) => openingSchedule(p, debt))
      .filter((p) => p.cut > cut)
      .reduce((sum, p) => sum + Math.round(p.amount * 100), 0) / 100
  );
}
export function saveOpeningMsi(
  data: Data,
  debtId: string,
  plan: OpeningMsi,
): Data {
  const debt = data.debts.find((d) => d.id === debtId);
  if (
    !debt ||
    debt.kind !== "credit" ||
    !debt.cutDay ||
    !debt.paymentDay ||
    !validOpeningMsi(plan)
  )
    throw Error(
      "Revisa el saldo futuro, la mensualidad, los pagos restantes y el primer corte.",
    );
  const plans = [
    ...(debt.openingMsi ?? []).filter((p) => p.id !== plan.id),
    { ...plan, name: plan.name.trim() },
  ];
  if (
    plans.reduce((sum, p) => sum + Math.round(p.balance * 100), 0) >
    Math.round(debt.initialBalance * 100)
  )
    throw Error(
      "Los MSI ya incluidos no pueden superar el saldo de apertura. Revisa que no estés duplicando compras registradas.",
    );
  return {
    ...data,
    debts: data.debts.map((d) =>
      d.id === debtId ? { ...d, openingMsi: plans } : d,
    ),
  };
}
export function cardProjection(
  data: Data,
  debt: Debt,
  date: string,
  count = 12,
) {
  if (debt.kind !== "credit" || !debt.cutDay || !debt.paymentDay) return [];
  const first = suggestedCut(date, debt);
  const purchases = data.movements.filter(
    (m) => m.type === "expense" && m.creditDebtId === debt.id && m.date <= date,
  );
  return Array.from({ length: count }, (_, i) => {
    const cut =
      i === 0
        ? first
        : dateInMonth(nextMonth(first.slice(0, 7), i), debt.cutDay!);
    let due = dateInMonth(cut.slice(0, 7), debt.paymentDay!);
    if (due <= cut)
      due = dateInMonth(nextMonth(cut.slice(0, 7), 1), debt.paymentDay!);
    const entries: {
      name: string;
      amount: number;
      kind: "purchase" | "msi";
    }[] = [];
    for (const m of purchases) {
      if (!m.msi) {
        if (suggestedCut(m.date, debt) === cut)
          entries.push({
            name: m.merchant,
            amount: m.amount,
            kind: "purchase",
          });
      } else
        for (const p of installmentSchedule(m, debt).filter(
          (p) => suggestedCut(p.cut, debt) === cut,
        ))
          entries.push({
            name: `${m.merchant} · ${p.number}/${m.msi.months}`,
            amount: p.amount,
            kind: "msi",
          });
    }
    for (const plan of debt.openingMsi ?? [])
      for (const p of openingSchedule(plan, debt).filter(
        (p) => suggestedCut(p.cut, debt) === cut,
      ))
        entries.push({
          name: `${plan.name} · ${p.number}/${plan.remaining} restantes`,
          amount: p.amount,
          kind: "msi",
        });
    const sum = (kind: "purchase" | "msi") =>
      entries
        .filter((p) => p.kind === kind)
        .reduce((s, p) => s + Math.round(p.amount * 100), 0) / 100;
    const regular = sum("purchase"),
      msi = sum("msi");
    return {
      cut,
      due,
      regular,
      msi,
      total: (Math.round(regular * 100) + Math.round(msi * 100)) / 100,
      entries,
    };
  });
}
