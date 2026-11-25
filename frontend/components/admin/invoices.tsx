"use client";

import { SwellButton } from "@swell/swell-ui/react";
import { api, formatDate, Loading, money, Shell, Tabs, useApi, useNotice, useQueryState } from "./shared";

interface Row {
  id: string; number: string; invoice_number: string; company_id: string | null; company: string; owed: number; currency: string;
  date_created: string; date_due: string | null; days_late: number; po_number: string | null; reminder_sent: string | null;
}
interface List { results: Row[]; aging: { current: number; d1_30: number; d31_60: number; d60: number; total: number; overdue: number } }

const REMINDED: Record<string, string> = { due_soon: "Due soon", due_today: "Due today", overdue: "Overdue", hold: "Hold notice" };

export default function InvoicesPage() {
  const [params, setParams] = useQueryState();
  const { data, error, reload } = useApi<List>(`/invoices?${params}`);
  const notice = useNotice();
  const overdue = params.get("overdue") === "1";
  return (
    <Shell
      title="Invoices on terms"
      current="/invoices"
      actions={
        <SwellButton variant="secondary" appearance="outline" onClick={() => (window.location.href = `/app-api/admin/invoices/export?${params}`)}>
          Export CSV
        </SwellButton>
      }
    >
      {notice.el}
      <Tabs label="Invoices" value={overdue ? "overdue" : "open"} onChange={(v) => setParams({ overdue: v === "overdue" ? "1" : null })} options={[{ value: "open", label: "All open" }, { value: "overdue", label: "Overdue" }]} />
      {!data ? (
        <Loading error={error} />
      ) : (
        <>
          <p className="small">
            Open {money(data.aging.total)} · not yet due {money(data.aging.current)} · 1–30 days late {money(data.aging.d1_30)} · 31–60 {money(data.aging.d31_60)} · over 60{" "}
            {money(data.aging.d60)}
          </p>
          {!data.results.length ? (
            <p className="muted">{overdue ? "Nothing overdue." : "No open invoices on terms."}</p>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Company</th>
                    <th>PO</th>
                    <th>Due</th>
                    <th className="num">Owed</th>
                    <th>Reminded</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.results.map((r) => (
                    <tr key={r.id}>
                      <td>
                        {r.invoice_number}
                        <div className="small muted">Order {r.number} · {formatDate(r.date_created)}</div>
                      </td>
                      <td>{r.company_id ? <a href={`/companies/${r.company_id}`}>{r.company}</a> : r.company}</td>
                      <td>{r.po_number}</td>
                      <td>
                        {formatDate(r.date_due)}
                        {r.days_late > 0 && <div className="small warn">{r.days_late} days late</div>}
                      </td>
                      <td className="num">{money(r.owed, r.currency)}</td>
                      <td className="small">{r.reminder_sent ? REMINDED[r.reminder_sent] ?? r.reminder_sent : "–"}</td>
                      <td>
                        <div className="row">
                          {r.company_id && (
                            <SwellButton size="small" variant="secondary" appearance="outline" onClick={() => (window.location.href = `/companies/${r.company_id}`)}>
                              Record payment
                            </SwellButton>
                          )}
                          <SwellButton
                            size="small"
                            appearance="plain"
                            onClick={() =>
                              notice.run(async () => {
                                const res = await api<{ to: string }>("/invoices/remind", { order_id: r.id });
                                reload();
                                return `Reminder sent to ${res.to}.`;
                              })
                            }
                          >
                            Send reminder
                          </SwellButton>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Shell>
  );
}
