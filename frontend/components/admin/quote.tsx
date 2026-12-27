"use client";

import { useEffect, useState } from "react";
import { SwellButton } from "@swell/swell-ui/react";
import { CardShapes, Shell } from "./frame";
import { api, Badge, Card, DateField, Failed, formatDate, formatDay, money, TextArea, TextField, useApi, useNotice } from "./shared";
import { QUOTE_STATUS } from "./quotes";

interface Item { product_name?: string; variant_name?: string; sku?: string; quantity: number; price: number | null; price_quoted: number | null }
interface Detail {
  quote: { id: string; number: string; status: string; items: Item[]; currency: string; notes?: string; po_number?: string; reply?: string; date_created: string; date_expires?: string; date_quoted?: string; decline_reason?: string; order_id?: string; order_number?: string; total_requested: number; total: number | null; customer: { name?: string; email?: string } | null; company_id?: string };
  company: { id: string; name: string; group?: string } | null;
}

const BACK = { href: "/quotes", label: "Quotes" };

export default function QuotePage({ id }: { id?: string }) {
  const detail = useApi<Detail>(id ? `/quotes/${id}` : null);
  const { data, reload } = detail;
  const [prices, setPrices] = useState<string[]>([]);
  const [percent, setPercent] = useState("");
  const [reply, setReply] = useState("");
  const [expires, setExpires] = useState("");
  const [busy, setBusy] = useState("");
  const notice = useNotice();
  useEffect(() => {
    if (!data) return;
    setPrices(data.quote.items.map((it) => (it.price_quoted === null || it.price_quoted === undefined ? "" : String(it.price_quoted))));
    setReply(data.quote.reply || "");
    setExpires(data.quote.date_expires ? data.quote.date_expires.slice(0, 10) : "");
  }, [data]);

  if (!data) {
    return (
      <Shell title="Quote" back={BACK}>
        {detail.error ? (
          <section className="card">
            <Failed of={detail} />
          </section>
        ) : (
          <CardShapes />
        )}
      </Shell>
    );
  }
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
  const save = async (send: boolean) => {
    setBusy(send ? "send" : "save");
    await notice.run(async () => {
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
    setBusy("");
  };

  return (
    <Shell
      title={`Quote ${q.number}`}
      back={BACK}
      badges={<Badge type={QUOTE_STATUS[q.status]?.type}>{QUOTE_STATUS[q.status]?.label ?? q.status}</Badge>}
      actions={
        editable && (
          <>
            <SwellButton variant="secondary" loading={busy === "save"} disabled={busy === "send"} onClick={() => save(false)}>
              Save draft
            </SwellButton>
            <SwellButton loading={busy === "send"} disabled={busy === "save"} onClick={() => save(true)}>
              {q.status === "quoted" ? "Send again" : "Send quote"}
            </SwellButton>
          </>
        )
      }
    >
      {notice.el}
      <div className="split">
        <div className="stack">
          {(q.notes || q.decline_reason) && (
            <Card title="From the buyer">
              {q.notes && <p className="pre">{q.notes}</p>}
              {q.decline_reason && <p className="pre">Declined: {q.decline_reason}</p>}
            </Card>
          )}
          <Card title="Prices" flush>
            <table className="data">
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
                      {it.product_name}
                      {(it.variant_name || it.sku) && <span className="sub">{[it.variant_name, it.sku].filter(Boolean).join(" · ")}</span>}
                    </td>
                    <td className="num" data-label="Qty">
                      {it.quantity}
                    </td>
                    <td className="num" data-label="Current price">
                      {money(it.price, q.currency)}
                    </td>
                    <td className="num" data-label="Your price">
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
                    <td className="num" data-label="Line total">
                      {money((unit(i) ?? it.price ?? 0) * it.quantity, q.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="totals">
              {editable && <TextField type="number" label="% off lines you haven't priced" hint="Leave empty to price each line yourself." min="0" max="99" step="0.5" inputmode="decimal" value={percent} onChange={setPercent} />}
              <dl>
                <dt>At current prices</dt>
                <dd>{money(q.total_requested, q.currency)}</dd>
                <dt className="sum">Total</dt>
                <dd className="sum">{money(total, q.currency)}</dd>
              </dl>
            </div>
          </Card>
          {editable ? (
            <Card title="Your reply">
              <TextArea label="Note to the buyer" value={reply} onChange={setReply} />
              <div className="short">
                <DateField label="Expires" hint="Empty: the quote validity in settings." value={expires} onChange={setExpires} />
              </div>
            </Card>
          ) : q.reply ? (
            <Card title="Your reply">
              <p className="pre">{q.reply}</p>
            </Card>
          ) : null}
        </div>
        <div className="stack">
          <Card title="Customer">
            <div>
              {data.company && (
                <p>
                  <a href={`/companies/${data.company.id}`}>{data.company.name}</a>
                </p>
              )}
              <p>{q.customer?.name}</p>
              <p className="muted">{q.customer?.email}</p>
            </div>
          </Card>
          <Card title="Request">
            <dl className="facts">
              <dt>Requested</dt>
              <dd>{formatDate(q.date_created)}</dd>
              {q.date_quoted && (
                <>
                  <dt>Quoted</dt>
                  <dd>{formatDate(q.date_quoted)}</dd>
                </>
              )}
              {!editable && q.date_expires && (
                <>
                  <dt>Expires</dt>
                  <dd>{formatDay(q.date_expires)}</dd>
                </>
              )}
              {q.po_number && (
                <>
                  <dt>PO number</dt>
                  <dd>{q.po_number}</dd>
                </>
              )}
              {q.order_number && (
                <>
                  <dt>Order</dt>
                  <dd>{q.order_number}</dd>
                </>
              )}
            </dl>
          </Card>
        </div>
      </div>
    </Shell>
  );
}
