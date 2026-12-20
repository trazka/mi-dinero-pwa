import {
  cents,
  saveMovement,
  today,
  validDate,
  validVoucherAccount,
  voucherBalance,
  type Data,
  type VoucherAccount,
} from "./data";
import { nextOccurrence } from "./planning";

export function saveVoucherAccount(data: Data, account: VoucherAccount): Data {
  const clean = { ...account, name: account.name.trim() };
  if (!validVoucherAccount(clean))
    throw Error("Revisa el nombre, saldo inicial y depósito mensual de Vales.");
  if (
    clean.nextDeposit &&
    data.movements.some(
      (m) => m.voucherDepositDate && m.voucherDepositDate >= clean.nextDeposit!,
    )
  )
    throw Error(
      "Elige una fecha posterior al último depósito mensual confirmado.",
    );
  const next = { ...data, vouchers: clean };
  if (Math.round(voucherBalance(next) * 100) < 0)
    throw Error(
      "El saldo inicial no alcanza para las compras de vales registradas.",
    );
  return next;
}
export function voucherDepositDue(data: Data, date = today()) {
  return !!data.vouchers?.nextDeposit && data.vouchers.nextDeposit <= date;
}
export function registerVoucherDeposit(
  data: Data,
  amount: number,
  date = today(),
  expectedDeposit?: string,
): Data {
  const account = data.vouchers;
  if (!account || !cents(amount) || !validDate(date) || date > today())
    throw Error("Revisa el importe y la fecha del depósito de vales.");
  if (
    expectedDeposit &&
    (!voucherDepositDue(data) ||
      account.nextDeposit !== expectedDeposit ||
      date < expectedDeposit ||
      data.movements.some((m) => m.voucherDepositDate === expectedDeposit))
  )
    throw Error(
      "Este depósito mensual ya se confirmó o todavía no corresponde.",
    );
  const next = saveMovement(data, {
    id: crypto.randomUUID(),
    type: "income",
    date,
    amount,
    merchant: `Depósito · ${account.name}`,
    category: "Vales",
    method: "Vales",
    notes: expectedDeposit
      ? "Depósito mensual confirmado"
      : "Depósito de vales",
    ...(expectedDeposit ? { voucherDepositDate: expectedDeposit } : {}),
  });
  return expectedDeposit
    ? {
        ...next,
        vouchers: {
          ...account,
          nextDeposit: nextOccurrence({
            id: "voucher-schedule",
            merchant: account.name,
            category: "Vales",
            method: "Vales",
            amount,
            active: true,
            frequency: "monthly",
            nextDate: expectedDeposit,
            anchorDay: account.depositDay!,
          }),
        },
      }
    : next;
}
