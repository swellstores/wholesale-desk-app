"use client";

import { useEffect, useState } from "react";
import { SwellButton, SwellText, SwellTextarea } from "@swell/swell-ui/react";
import { api, Badge, Field, formatDate, Loading, money, Shell, useApi, useNotice } from "./shared";
import { QUOTE_STATUS } from "./quotes";

interface Item { product_name?: string; variant_name?: string; sku?: string; quantity: number; price: number | null; price_quoted: number | null }
interface Detail {
  quote: { id: string; number: string; status: string; items: Item[]; currency: string; notes?: string; po_number?: string; reply?: string; date_created: string; date_expires?: string; date_quoted?: string; decline_reason?: string; order_id?: string; order_number?: string; total_requested: number; total: number | null; customer: { name?: string; email?: string } | null; company_id?: string };
  company: { id: string; name: string; group?: string } | null;
}

export default function QuotePage({ id }: { id?: string }) {
  const { data, error, reload } = useApi<Detail>(id ? `/quotes/${id}` : null);
  const [prices, setPrices] = useState<string[]>([]);
  const [percent, setPercent] = useState("");
  const [reply, setReply] = useState("");
  const [expires, setExpires] = useState("");
  const notice = useNotice();
  useEffect(() => {
    if (!data) return;
    setPrices(data.quote.items.map((it) => (it.price_quoted === null || it.price_quoted === undefined ? "" : String(it.price_quoted))));
    setReply(data.quote.reply || "");
    setExpires(data.quote.date_expires ? data.quote.date_expires.slice(0, 10) : "");
  }, [data]);

  if (!data) return <Shell title="Quote" current="/quotes"><Loading error={error} /></Shell>;
  const q = data.quote;
  const editable = q.status === "requested" || q.status === "quoted";
  const pct = Number(percent);
  const unit = (i: number) => {
    const typed = prices[i];
    if (typed !== undefined && typed !== "" && Number.isFinite(Number(typed))) return Number(typed);
    if (pct > 0 && pct < 100) return Math.round((q.items[i]!.price ?? 0) * (100 - pct)) / 100;
    return null;
  };
  const total = q.items.reduce((s, it, i) => s + (unit(i) ?? it.price ?? 0) * it.quantity, 0);
  const save = (send: boolean) =>
    notice.run(async () => {
      await api(`/quotes/${q.id}`, {
        prices: prices.map((p) => (p === "" ? null : Number(p))),
        ...(pct > 0 && pct < 100 ? { percent_off: pct } : {}),
        reply,
        ...(expires ? { date_expires: expires } : {}),
        send,
      });
      reload();
      return send ? `Quote ${q.number} sent. The buyer gets an email with your prices.` : "Saved.";
    });

  return (
    <Shell
      title={`Quote ${q.number}`}
      current="/quotes"
      actions={<Badge type={QUOTE_STATUS[q.status]?.type}>{QUOTE_STATUS[q.status]?.label ?? q.status}</Badge>}
    >
      {notice.el}
      <div className="field-grid">
        <div>
          <div className="small muted">Customer</div>
          {data.company ? <a href={`/companies/${data.company.id}`}>{data.company.name}</a> : null}
          <div>{q.customer?.name}</div>
          <div className="small muted">{q.customer?.email}</div>
        </div>
        <div>
          <div className="small muted">Requested</div>
          <div>{formatDate(q.date_created)}</div>
          {q.po_number && <div className="small">PO {q.po_number}</div>}
        </div>
        {q.order_number && (
          <div>
            <div className="small muted">Order</div>
            <div>{q.order_number}</div>
          </div>
        )}
      </div>
      {q.notes && (
        <div>
          <div className="small muted">Buyer's notes</div>
          <p className="pre">{q.notes}</p>
        </div>
      )}
      {q.decline_reason && <p>Declined: {q.decline_reason}</p>}
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Product</th>
              <th className="num">Qty</th>
              <th className="num">Asked (each)</th>
              <th className="num">Your price (each)</th>
              <th className="num">Line</th>
            </tr>
          </thead>
          <tbody>
            {q.items.map((it, i) => (
              <tr key={i}>
                <td>
                  {it.product_name}
                  {it.variant_name ? ` – ${it.variant_name}` : ""}
                  {it.sku && <div className="small muted">{it.sku}</div>}
                </td>
                <td className="num">{it.quantity}</td>
                <td className="num">{money(it.price, q.currency)}</td>
                <td className="num">
                  {editable ? (
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      aria-label={`Your price for ${it.product_name || it.sku}`}
                      placeholder={unit(i) === null ? "" : String(unit(i))}
                      value={prices[i] ?? ""}
                      onChange={(e) => setPrices(prices.map((p, j) => (j === i ? e.currentTarget.value : p)))}
                      style={{ width: 110, textAlign: "right" }}
                    />
                  ) : (
                    money(it.price_quoted, q.currency)
                  )}
                </td>
                <td className="num">{money((unit(i) ?? it.price ?? 0) * it.quantity, q.currency)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4} className="num">
                <strong>Total</strong> (asked {money(q.total_requested, q.currency)})
              </td>
              <td className="num">
                <strong>{money(total, q.currency)}</strong>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      {editable ? (
        <div className="stack">
          <div className="field-grid">
            <Field label="% off all unpriced lines" hint="Fills lines you haven't priced.">
              <input type="number" min="0" max="99" step="0.5" value={percent} onChange={(e) => setPercent(e.currentTarget.value)} />
            </Field>
            <Field label="Expires" hint="Empty: the quote validity in settings.">
              <input type="date" value={expires} onChange={(e) => setExpires(e.currentTarget.value)} />
            </Field>
          </div>
          <SwellTextarea label="Note to the buyer" value={reply} onInput={(e) => setReply((e.currentTarget as unknown as { value: string }).value)} />
          <div className="row">
            <SwellButton onClick={() => save(true)}>{q.status === "quoted" ? "Send again" : "Send quote"}</SwellButton>
            <SwellButton variant="secondary" appearance="outline" onClick={() => save(false)}>
              Save draft
            </SwellButton>
          </div>
        </div>
      ) : (
        <SwellText>
          {q.reply ? `Your note: ${q.reply}` : ""} {q.date_expires ? `Expires ${formatDate(q.date_expires)}.` : ""}
        </SwellText>
      )}
    </Shell>
  );
}
