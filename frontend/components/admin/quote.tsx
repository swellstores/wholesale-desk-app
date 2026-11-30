"use client";

import { useEffect, useState } from "react";
import { SwellButton } from "@swell/swell-ui/react";
import { api, Badge, DateField, formatDate, Loading, money, Panel, Shell, TextArea, TextField, useApi, useNotice } from "./shared";
import { QUOTE_STATUS } from "./quotes";

interface Item { product_name?: string; variant_name?: string; sku?: string; quantity: number; price: number | null; price_quoted: number | null }
interface Detail {
  quote: { id: string; number: string; status: string; items: Item[]; currency: string; notes?: string; po_number?: string; reply?: string; date_created: string; date_expires?: string; date_quoted?: string; decline_reason?: string; order_id?: string; order_number?: string; total_requested: number; total: number | null; customer: { name?: string; email?: string } | null; company_id?: string };
  company: { id: string; name: string; group?: string } | null;
}

const BACK = { href: "/quotes", label: "Quotes" };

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

  if (!data) return <Shell title="Quote" current="/quotes" back={BACK}><Loading error={error} lines={8} /></Shell>;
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
      back={BACK}
      actions={<Badge type={QUOTE_STATUS[q.status]?.type}>{QUOTE_STATUS[q.status]?.label ?? q.status}</Badge>}
    >
      {notice.el}
      <Panel title="Request">
        <dl className="facts">
          <div>
            <dt>Customer</dt>
            <dd>
              {data.company ? (
                <a className="rowlink" href={`/companies/${data.company.id}`} style={{ fontWeight: 600 }}>
                  {data.company.name}
                </a>
              ) : null}
            </dd>
            <dd>{q.customer?.name}</dd>
            <dd className="small muted">{q.customer?.email}</dd>
          </div>
          <div>
            <dt>Requested</dt>
            <dd>{formatDate(q.date_created)}</dd>
            {q.date_quoted && <dd className="small muted">Quoted {formatDate(q.date_quoted)}</dd>}
          </div>
          {q.po_number && (
            <div>
              <dt>PO number</dt>
              <dd>{q.po_number}</dd>
            </div>
          )}
          {q.order_number && (
            <div>
              <dt>Order</dt>
              <dd>{q.order_number}</dd>
            </div>
          )}
        </dl>
        {q.notes && (
          <div className="stack" style={{ gap: 6 }}>
            <span className="small muted">Buyer's notes</span>
            <blockquote className="quote pre">{q.notes}</blockquote>
          </div>
        )}
        {q.decline_reason && <p>Declined: {q.decline_reason}</p>}
      </Panel>
      <div className="table-wrap">
        <table className="data wide">
          <thead>
            <tr>
              <th>Product</th>
              <th className="num">Qty</th>
              <th className="num">Current price</th>
              <th className="num">Your price</th>
              <th className="num">Line total</th>
            </tr>
          </thead>
          <tbody>
            {q.items.map((it, i) => (
              <tr key={i}>
                <td>
                  <strong>{it.product_name}</strong>
                  {(it.variant_name || it.sku) && <span className="sub">{[it.variant_name, it.sku].filter(Boolean).join(" · ")}</span>}
                </td>
                <td className="num">{it.quantity}</td>
                <td className="num">{money(it.price, q.currency)}</td>
                <td className="num">
                  {editable ? (
                    <input
                      className="cell-input"
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      aria-label={`Your price for ${it.product_name || it.sku}`}
                      placeholder={(unit(i) ?? it.price ?? 0).toFixed(2)}
                      value={prices[i] ?? ""}
                      onChange={(e) => setPrices(prices.map((p, j) => (j === i ? e.currentTarget.value : p)))}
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
                <strong>Total</strong> <span className="muted">(at current prices {money(q.total_requested, q.currency)})</span>
              </td>
              <td className="num">
                <strong>{money(total, q.currency)}</strong>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      {editable ? (
        <Panel title="Your reply">
          <div className="fields">
            <TextField type="number" label="% off lines you haven't priced" hint="Leave empty to price each line yourself." min="0" max="99" step="0.5" inputmode="decimal" value={percent} onChange={setPercent} />
            <DateField label="Expires" hint="Empty: the quote validity in settings." value={expires} onChange={setExpires} />
          </div>
          <TextArea label="Note to the buyer" value={reply} onChange={setReply} />
          <div className="row">
            <SwellButton size="small" onClick={() => save(true)}>
              {q.status === "quoted" ? "Send again" : "Send quote"}
            </SwellButton>
            <SwellButton size="small" variant="secondary" appearance="outline" onClick={() => save(false)}>
              Save draft
            </SwellButton>
          </div>
        </Panel>
      ) : q.reply || q.date_expires ? (
        <Panel title="Your reply">
          {q.reply && <blockquote className="quote pre">{q.reply}</blockquote>}
          {q.date_expires && <p className="muted">Expires {formatDate(q.date_expires)}.</p>}
        </Panel>
      ) : null}
    </Shell>
  );
}
