import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { money, today, type Data, type Debt } from "./data";
import { exportDate } from "./exports";
import {
  cardProjection,
  saveOpeningMsi,
  type OpeningMsi,
} from "./cardProjection";
import type { Mutate } from "./PlanningPanel";
import MoneyInput from "./MoneyInput";
import DatePicker from "./DatePicker";
import EditIcon from "./EditIcon";
export default function CardPrecut({
  data,
  debt,
  mutate,
  busy,
  onEditing,
}: {
  data: Data;
  debt: Debt;
  mutate: Mutate;
  busy: boolean;
  onEditing: (value: boolean) => void;
}) {
  const [draft, setDraft] = useState<OpeningMsi | null | undefined>();
  const ref = useRef<HTMLDetailsElement>(null);
  const dateId = useId();
  useEffect(() => {
    onEditing(draft !== undefined);
  }, [draft, onEditing]);
  useEffect(() => () => onEditing(false), [onEditing]);
  useEffect(() => {
    const parent = ref.current?.parentElement?.closest("details");
    const close = () => {
      if (parent && !parent.open) setDraft(undefined);
    };
    parent?.addEventListener("toggle", close);
    return () => parent?.removeEventListener("toggle", close);
  }, []);
  if (debt.kind !== "credit") return null;
  const rows = cardProjection(data, debt, today());
  if (!rows.length)
    return (
      <p className="helper">
        Configura corte y día límite para consultar el precorte.
      </p>
    );
  const next = rows[0];
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    if (
      await mutate((d) =>
        saveOpeningMsi(d, debt.id, {
          id: draft?.id ?? crypto.randomUUID(),
          name: String(f.get("name") ?? ""),
          balance: Number(f.get("balance")),
          monthly: Number(f.get("monthly")),
          remaining: Number(f.get("remaining")),
          firstCut: String(f.get("cut") ?? ""),
        }),
      )
    )
      setDraft(undefined);
  }
  return (
    <details
      className="precut"
      ref={ref}
      onToggle={(e) => {
        if (e.target === e.currentTarget && !e.currentTarget.open)
          setDraft(undefined);
      }}
    >
      <summary>
        <span className="precut-heading">
          <span>Próximo corte estimado</span>
          <strong>{money(next.total)}</strong>
        </span>
        <span className="precut-date">
          Corte: {exportDate(next.cut)} · Pago: {exportDate(next.due)}
        </span>
      </summary>
      <dl className="voucher-month-totals">
        <div>
          <dt>Compras del ciclo</dt>
          <dd>{money(next.regular)}</dd>
        </div>
        <div>
          <dt>Mensualidades MSI</dt>
          <dd>{money(next.msi)}</dd>
        </div>
        <div>
          <dt>Total estimado</dt>
          <dd>
            <strong>{money(next.total)}</strong>
          </dd>
        </div>
      </dl>
      <p className="helper">
        Solo compras registradas y mensualidades programadas. No descuenta
        abonos del corte anterior ni incluye saldo de apertura sin desglosar,
        intereses o comisiones. La fecha de pago puede ajustarse por días
        inhábiles del banco.
      </p>
      <details>
        <summary>Detalle y próximos 12 cortes</summary>
        {rows.map((row) => (
          <details key={row.cut}>
            <summary>
              {exportDate(row.due)} · {money(row.total)}
            </summary>
            <p className="helper">Corte: {exportDate(row.cut)}</p>
            <ul className="precut-items">
              {row.entries.map((p, i) => (
                <li key={i}>
                  <span>{p.name}</span>
                  <strong>{money(p.amount)}</strong>
                </li>
              ))}
            </ul>
            {!row.entries.length && (
              <p className="helper">Sin cargos programados.</p>
            )}
          </details>
        ))}
      </details>
      <details
        onToggle={(e) => {
          if (e.target === e.currentTarget && !e.currentTarget.open)
            setDraft(undefined);
        }}
      >
        <summary>MSI incluidos en el saldo de apertura</summary>
        <p className="helper">
          Desglosa planes anteriores que ya forman parte de tu deuda. No crea
          una compra ni aumenta el saldo. No agregues aquí una compra que ya
          registraste con MSI.
        </p>
        {(debt.openingMsi ?? []).map((p) => (
          <div className="planning-item" key={p.id}>
            <strong>{p.name}</strong>
            <p>
              {money(p.balance)} por programar · {p.remaining} pagos ·
              Mensualidad {money(p.monthly)}
            </p>
            <div className="planning-actions">
              <button
                type="button"
                className="icon-action"
                aria-label={`Editar MSI previo ${p.name}`}
                disabled={busy || draft !== undefined}
                onClick={() => setDraft(p)}
              >
                <EditIcon />
              </button>
              <button
                type="button"
                className="icon-action"
                aria-label={`Quitar desglose MSI ${p.name}`}
                disabled={busy || draft !== undefined}
                onClick={() => {
                  if (
                    confirm(
                      "¿Quitar este desglose? El saldo total de la deuda no cambia.",
                    )
                  )
                    void mutate((d) => ({
                      ...d,
                      debts: d.debts.map((item) =>
                        item.id === debt.id
                          ? {
                              ...item,
                              openingMsi: item.openingMsi?.filter(
                                (plan) => plan.id !== p.id,
                              ),
                            }
                          : item,
                      ),
                    }));
                }}
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        ))}
        {draft === undefined ? (
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={() => setDraft(null)}
          >
            <Plus size={16} /> Desglosar MSI existente
          </button>
        ) : (
          <form
            className="planning-form"
            key={draft?.id ?? "new"}
            onSubmit={save}
          >
            <label>
              Nombre del plan
              <input
                name="name"
                maxLength={120}
                required
                defaultValue={draft?.name}
              />
            </label>
            <label>
              Saldo futuro del plan (MXN)
              <MoneyInput
                name="balance"
                type="number"
                min="0.01"
                max="999999999"
                step="0.01"
                required
                defaultValue={draft?.balance}
              />
            </label>
            <label>
              Mensualidad habitual (MXN)
              <MoneyInput
                name="monthly"
                type="number"
                min="0.01"
                max="999999999"
                step="0.01"
                required
                defaultValue={draft?.monthly}
              />
            </label>
            <label>
              Mensualidades futuras pendientes
              <input
                name="remaining"
                type="number"
                min="1"
                max="60"
                step="1"
                required
                defaultValue={draft?.remaining}
              />
            </label>
            <div className="field">
              <label htmlFor={dateId}>Primer corte pendiente del plan</label>
              <DatePicker
                id={dateId}
                name="cut"
                required
                defaultValue={draft?.firstCut ?? next.cut}
              />
            </div>
            <p className="helper">
              Usa el saldo que se cobrará desde ese corte. Excluye una
              mensualidad ya incluida en el pago del corte anterior. La última
              mensualidad se ajusta al saldo restante.
            </p>
            <label>
              <input type="checkbox" required /> Este saldo ya está incluido en
              el saldo de apertura de la tarjeta.
            </label>
            <div className="planning-actions">
              <button
                className="button secondary"
                type="button"
                disabled={busy}
                onClick={() => setDraft(undefined)}
              >
                Cancelar desglose
              </button>
              <button className="button" disabled={busy}>
                Guardar desglose MSI
              </button>
            </div>
          </form>
        )}
      </details>
    </details>
  );
}
