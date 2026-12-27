"use client";

import { useState } from "react";
import { SwellButton } from "@swell/swell-ui/react";
import { Shell } from "./frame";
import { afterShipping, api, Card, Dash, Empty, formatDate, lateBy, List, money, Stat, useApi, useNotice, useQueryState, Views } from "./shared";

interface Row {
  id: string; number: string; invoice_number: string; company_id: string | null; company: string; owed: number; currency: string;
  date_created: string; date_due: string | null; due_after_shipping: number | null; days_late: number; po_number: string | null; reminder_sent: string | null;
}
interface Accounting { installed: string[] | null; method: string | null }
interface InvoiceList { results: Row[]; aging: { current: number; d1_30: number; d31_60: number; d60: number; total: number; overdue: number }; accounting?: Accounting }

// Swell's accounting apps, by app id (as frontend/lib/admin.ts ACCOUNTING_APPS)
const ACCOUNTING: Record<string, string> = { xero: "Xero", lexware: "Lexware Office", sevdesk: "sevdesk", moneybird: "Moneybird" };
const appStore = (id: string) => `https://www.swell.is/apps/${id}`;

// Which accounting app invoices these orders, and how to set it up; or the apps that can. Hidden when the store's
// apps couldn't be read
function AccountingCard({ accounting }: { accounting?: Accounting }) {
  if (!accounting?.installed) return null;
  const names = accounting.installed.map((id) => ACCOUNTING[id]).filter(Boolean);
  if (!names.length) {
    return (
      <Card title="Accounting">
        <p>
          Connect an accounting app and your orders on terms are invoiced there, with their due date and PO number. The payments you record here go
          there too. Legal invoices and e-invoices come from your accounting app.
        </p>
        <div className="row">
          {Object.entries(ACCOUNTING).map(([id, name]) => (
            <SwellButton key={id} variant="secondary" href={appStore(id)} target="_blank" rel="noreferrer">
              {name}
            </SwellButton>
          ))}
        </div>
      </Card>
    );
  }
  const who = names.join(" and ");
  return (
    <Card title="Accounting">
      <p>
        {who} {names.length > 1 ? "invoice" : "invoices"} your orders on terms with their due date and PO number, and {names.length > 1 ? "get" : "gets"} the payments
        you record here.
      </p>
      <p className="muted">
        In {names.length > 1 ? "each app's" : `${who}'s`} settings, add {accounting.method ? <code>{accounting.method}</code> : "your payment terms method's ID"} under{" "}
        <strong>Also invoice unpaid orders paid with these payment methods</strong>. Orders on terms are then invoiced when they're placed, or when they ship
        if their terms count from the ship date, instead of when they're paid.
      </p>
    </Card>
  );
}

const REMINDED: Record<string, string> = { due_soon: "Due soon", due_today: "Due today", overdue: "Overdue", hold: "Hold notice" };

export default function InvoicesPage() {
  const [params, setParams] = useQueryState();
  const invoices = useApi<InvoiceList>(`/invoices?${params}`);
  const { data, reload } = invoices;
  const notice = useNotice();
  const [reminding, setReminding] = useState("");
  const overdue = params.get("overdue") === "1";
  const remind = async (r: Row) => {
    setReminding(r.id);
    await notice.run(async () => {
      const res = await api<{ to: string }>("/invoices/remind", { order_id: r.id });
      reload();
      return `Reminder sent to ${res.to}.`;
    });
    setReminding("");
  };
  return (
    <Shell
      current="/invoices"
      actions={
        <SwellButton variant="secondary" href={`/app-api/admin/invoices/export?${params}`}>
          Export CSV
        </SwellButton>
      }
    >
      {notice.el}
      {data && (
        <dl className="strip">
          <Stat label="Open" value={money(data.aging.total)} />
          <Stat label="Not yet due" value={money(data.aging.current)} />
          <Stat label="1–30 days late" value={money(data.aging.d1_30)} late={data.aging.d1_30 > 0} />
          <Stat label="31–60 days late" value={money(data.aging.d31_60)} late={data.aging.d31_60 > 0} />
          <Stat label="61+ days late" value={money(data.aging.d60)} late={data.aging.d60 > 0} />
        </dl>
      )}
      <List
        of={invoices}
        noun="invoice"
        bar={<Views label="Invoices" value={overdue ? "overdue" : "open"} onChange={(v) => setParams({ overdue: v === "overdue" ? "1" : null })} options={[{ value: "open", label: "All open" }, { value: "overdue", label: "Overdue" }]} />}
        empty={(d) => (d.results.length ? null : overdue ? <Empty title="Nothing overdue" /> : <Empty title="No open invoices on terms">Orders paid on terms appear here until they're paid.</Empty>)}
      >
        {(d) => (
          <table className="data wide">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Company</th>
                <th>PO</th>
                <th>Due</th>
                <th className="num">Owed</th>
                <th>Last reminder</th>
                <th>
                  <span className="sr">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {d.results.map((r) => (
                <tr key={r.id}>
                  <td>
                    <span className="nowrap">{r.invoice_number}</span>
                    <span className="sub">
                      Order {r.number} · {formatDate(r.date_created)}
                    </span>
                  </td>
                  <td>{r.company_id ? <a href={`/companies/${r.company_id}`}>{r.company}</a> : r.company}</td>
                  <td className={r.po_number ? "nowrap" : "none"} data-label="PO">
                    {r.po_number || <Dash />}
                  </td>
                  <td className="nowrap" data-label="Due">
                    {r.date_due || !r.due_after_shipping ? formatDate(r.date_due) : <span className="muted">{afterShipping(r.due_after_shipping)}</span>}
                    {r.days_late > 0 && <span className="sub late">{lateBy(r.days_late)}</span>}
                  </td>
                  <td className="num" data-label="Owed">
                    {money(r.owed, r.currency)}
                  </td>
                  <td className={r.reminder_sent ? "nowrap" : "none"} data-label="Last reminder">
                    {r.reminder_sent ? REMINDED[r.reminder_sent] ?? r.reminder_sent : <Dash />}
                  </td>
                  <td className="actions">
                    <div className="row">
                      <SwellButton size="small" variant="secondary" appearance="plain" loading={reminding === r.id} onClick={() => remind(r)}>
                        Send reminder
                      </SwellButton>
                      {r.company_id && (
                        <SwellButton size="small" variant="secondary" href={`/companies/${r.company_id}#pay`}>
                          Record payment
                        </SwellButton>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </List>
      <AccountingCard accounting={data?.accounting} />
    </Shell>
  );
}
