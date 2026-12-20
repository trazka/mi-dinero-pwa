import { useEffect, useId, useState, type FormEvent } from "react";
import { Plus, Ticket } from "lucide-react";
import EditIcon from "./EditIcon";
import MoneyInput from "./MoneyInput";
import DatePicker from "./DatePicker";
import { money, today, isVoucherMovement, type Data } from "./data";
import { exportDate } from "./exports";
import {
  registerVoucherDeposit,
  saveVoucherAccount,
  voucherDepositDue,
} from "./vouchers";
import type { Mutate } from "./PlanningPanel";

function Settings({
  data,
  mutate,
  busy,
  onClose,
}: {
  data: Data;
  mutate: Mutate;
  busy: boolean;
  onClose: (saved?: boolean) => void;
}) {
  const account = data.vouchers;
  const [monthly, setMonthly] = useState(account?.monthlyAmount ?? 0);
  const dateId = useId();
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const amount = Number(f.get("monthlyAmount"));
    const nextDeposit = String(f.get("nextDeposit") ?? "");
    if (
      await mutate((d) =>
        saveVoucherAccount(d, {
          name: String(f.get("name") ?? ""),
          initialBalance: Number(f.get("initialBalance")),
          ...(amount > 0
            ? {
                monthlyAmount: amount,
                nextDeposit,
                depositDay:
                  account?.nextDeposit === nextDeposit
                    ? account.depositDay!
                    : Number(nextDeposit.slice(8)),
              }
            : {}),
        }),
      )
    )
      onClose(true);
  }
  return (
    <form className="planning-form voucher-settings" onSubmit={save}>
      <label>
        Nombre de la tarjeta de vales
        <input
          name="name"
          maxLength={120}
          required
          defaultValue={account?.name ?? "Vales de despensa"}
        />
      </label>
      <label>
        Saldo inicial de vales (MXN)
        <MoneyInput
          name="initialBalance"
          type="number"
          min="0"
          max="999999999"
          step="0.01"
          required
          defaultValue={account?.initialBalance ?? 0}
        />
      </label>
      <label>
        Depósito mensual de vales (MXN)
        <MoneyInput
          name="monthlyAmount"
          type="number"
          min="0"
          max="999999999"
          step="0.01"
          defaultValue={account?.monthlyAmount}
          onAmountChange={(v) => setMonthly(v ?? 0)}
          placeholder="Opcional"
        />
      </label>
      {monthly > 0 && (
        <div className="field">
          <label htmlFor={dateId}>Próximo depósito de vales</label>
          <DatePicker
            id={dateId}
            name="nextDeposit"
            required
            defaultValue={account?.nextDeposit ?? today()}
          />
        </div>
      )}
      <p className="helper">
        El depósito mensual se registra al confirmar que lo recibiste. Deja el
        importe vacío para no programarlo.
      </p>
      <div className="planning-actions">
        <button
          type="button"
          className="button secondary"
          onClick={() => onClose()}
        >
          Cancelar
        </button>
        <button className="button" disabled={busy}>
          Guardar tarjeta de vales
        </button>
      </div>
    </form>
  );
}

function Deposit({
  data,
  mutate,
  busy,
  currentDay,
  onClose,
}: {
  data: Data;
  mutate: Mutate;
  busy: boolean;
  currentDay: string;
  onClose: () => void;
}) {
  const due = voucherDepositDue(data, currentDay);
  const [mode, setMode] = useState(due ? "monthly" : "manual");
  const dateId = useId();
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const expected =
      mode === "monthly" ? data.vouchers!.nextDeposit : undefined;
    if (
      await mutate((d) =>
        registerVoucherDeposit(
          d,
          Number(f.get("amount")),
          String(f.get("date")),
          expected,
        ),
      )
    )
      onClose();
  }
  return (
    <form className="planning-form voucher-deposit" onSubmit={save}>
      {due && (
        <label>
          Tipo de depósito de vales
          <select
            aria-label="Tipo de depósito de vales"
            value={mode}
            onChange={(e) => setMode(e.target.value)}
          >
            <option value="monthly">
              Mensual pendiente · {exportDate(data.vouchers!.nextDeposit!)}
            </option>
            <option value="manual">Depósito adicional</option>
          </select>
        </label>
      )}
      <label>
        Importe del depósito de vales (MXN)
        <MoneyInput
          name="amount"
          type="number"
          inputMode="decimal"
          min="0.01"
          max="999999999"
          step="0.01"
          required
          defaultValue={data.vouchers?.monthlyAmount}
        />
      </label>
      <div className="field">
        <label htmlFor={dateId}>Fecha del depósito de vales</label>
        <DatePicker
          id={dateId}
          name="date"
          required
          defaultValue={currentDay}
        />
      </div>
      <div className="planning-actions">
        <button type="button" className="button secondary" onClick={onClose}>
          Cancelar
        </button>
        <button className="button" disabled={busy}>
          Confirmar depósito de vales
        </button>
      </div>
    </form>
  );
}

export default function VoucherPanel({
  data,
  mutate,
  busy,
  currentDay,
  revealRequest,
  createRequest = 0,
  onSettingsClose,
  onEditing,
}: {
  data: Data;
  mutate: Mutate;
  busy: boolean;
  currentDay: string;
  revealRequest: number;
  createRequest?: number;
  onSettingsClose?: () => void;
  onEditing: (editing: boolean) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deposit, setDeposit] = useState(false);
  const account = data.vouchers;
  useEffect(() => {
    if (revealRequest > 0) {
      setExpanded(true);
      setDeposit(true);
      setEditing(false);
    }
  }, [revealRequest]);
  useEffect(() => {
    onEditing(expanded && (!account || editing || deposit));
  }, [expanded, account, editing, deposit, onEditing]);
  useEffect(() => () => onEditing(false), [onEditing]);
  useEffect(() => {
    if (createRequest > 0) {
      setExpanded(true);
      setEditing(true);
      setDeposit(false);
    }
  }, [createRequest]);
  const month = currentDay.slice(0, 7);
  const movements = data.movements.filter(
    (m) => isVoucherMovement(m) && m.date.startsWith(month),
  );
  const sum = (type: "income" | "expense") =>
    movements
      .filter((m) => m.type === type)
      .reduce((n, m) => n + Math.round(m.amount * 100), 0) / 100;
  const closeForm = (saved = false) => {
    setEditing(false);
    setDeposit(false);
    if (!account && !saved) setExpanded(false);
  };
  return (
    <details
      className="panel backup-fold voucher-panel"
      open={expanded}
      onToggle={(e) => {
        if (e.target !== e.currentTarget) return;
        setExpanded(e.currentTarget.open);
        if (!e.currentTarget.open) {
          setEditing(false);
          setDeposit(false);
        }
      }}
    >
      <summary>
        {account ? "Tarjeta de vales" : "Agregar tarjeta de vales"}
      </summary>
      {expanded && (
        <div className="backup-fold-content">
          {!account || editing ? (
            <Settings
              data={data}
              mutate={mutate}
              busy={busy}
              onClose={(saved) => {
                closeForm(saved);
                onSettingsClose?.();
              }}
            />
          ) : (
            <>
              <div className="planning-heading voucher-heading">
                <h3>
                  <Ticket size={20} aria-hidden="true" /> {account.name}
                </h3>
                <button
                  type="button"
                  className="icon-action"
                  aria-label="Editar tarjeta de vales"
                  title="Editar"
                  disabled={busy || deposit}
                  onClick={() => setEditing(true)}
                >
                  <EditIcon />
                </button>
              </div>
              <dl className="voucher-month-totals">
                <div>
                  <dt>Recibido este mes</dt>
                  <dd>{money(sum("income"))}</dd>
                </div>
                <div>
                  <dt>Gastado este mes</dt>
                  <dd>{money(sum("expense"))}</dd>
                </div>
              </dl>
              {account.nextDeposit && (
                <p className="helper">
                  {voucherDepositDue(data, currentDay)
                    ? "Depósito pendiente"
                    : "Próximo depósito"}
                  : {exportDate(account.nextDeposit)}
                </p>
              )}
              {deposit ? (
                <Deposit
                  data={data}
                  mutate={mutate}
                  busy={busy}
                  currentDay={currentDay}
                  onClose={closeForm}
                />
              ) : (
                <button
                  type="button"
                  className="button secondary"
                  disabled={busy}
                  onClick={() => setDeposit(true)}
                >
                  <Plus size={16} aria-hidden="true" />
                  Registrar depósito
                </button>
              )}
            </>
          )}
        </div>
      )}
    </details>
  );
}
