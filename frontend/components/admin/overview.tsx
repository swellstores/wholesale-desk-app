"use client";

import { SwellStatus } from "@swell/swell-ui/react";
import { Empty, formatDate, Loading, money, Panel, Shell, Stat, useApi } from "./shared";

interface Overview {
  applications: { waiting: number; oldest: { company: string; date: string } | null };
  quotes: { to_price: number };
  aging: { current: number; d1_30: number; d31_60: number; d60: number; total: number; overdue: number; overdue_count: number };
  revenue: { this_month: number; last_month: number };
  top: { id: string; name: string; credit_used: number; credit_limit: number | null }[];
}

const daysAgo = (iso: string) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86_400_000));
const days = (n: number) => (n === 1 ? "1 day" : `${n} days`);

// The four aging buckets as amounts, and as one bar split by share (the amounts carry the meaning; the bar is extra)
export function Aging({ aging }: { aging: { current: number; d1_30: number; d31_60: number; d60: number } }) {
  const parts = [
    { label: "Not yet due", amount: aging.current, color: "var(--wd-accent)" },
    { label: "1–30 days late", amount: aging.d1_30, color: "var(--swell-color-warning, #c98a00)" },
    { label: "31–60 days late", amount: aging.d31_60, color: "color-mix(in srgb, var(--wd-danger) 65%, var(--swell-color-warning, #c98a00))" },
    { label: "61+ days late", amount: aging.d60, color: "var(--wd-danger)" },
  ];
  const total = parts.reduce((s, p) => s + Math.max(0, p.amount), 0);
  return (
    <>
      <div className="strip">
        {parts.map((p) => (
          <div key={p.label}>
            <span className="small muted">
              <i className="dot" style={{ background: p.color }} aria-hidden="true" />
              {p.label}
            </span>
            <span className="value">{money(p.amount)}</span>
          </div>
        ))}
      </div>
      {total > 0 && (
        <div className="bar" aria-hidden="true">
          {parts.map((p) => (p.amount > 0 ? <span key={p.label} style={{ width: `${(p.amount / total) * 100}%`, background: p.color }} /> : null))}
        </div>
      )}
    </>
  );
}

export default function OverviewPage() {
  const { data, error } = useApi<Overview>("/overview");
  const change = data && data.revenue.last_month > 0 ? Math.round(((data.revenue.this_month - data.revenue.last_month) / data.revenue.last_month) * 100) : null;
  return (
    <Shell title="Wholesale" current="/">
      {!data ? (
        <Loading error={error} lines={6} />
      ) : (
        <>
          {!data.top.length && !data.applications.waiting && (
            <SwellStatus appearance="quiet">
              No wholesale customers yet. Buyers apply with the wholesale application form on your storefront, and their applications appear under Applications.
            </SwellStatus>
          )}
          <div className="stats">
            <Stat
              href="/applications"
              label="Applications waiting"
              value={data.applications.waiting}
              note={data.applications.oldest ? `Oldest: ${data.applications.oldest.company}, ${days(daysAgo(data.applications.oldest.date))}` : "None waiting"}
            />
            <Stat href="/quotes" label="Quotes to price" value={data.quotes.to_price} note={data.quotes.to_price ? "Buyers are waiting for prices" : "None waiting"} />
            <Stat href="/invoices" label="Owed on terms" value={money(data.aging.total)} note="Open invoices" />
            <Stat
              href="/invoices?overdue=1"
              label="Overdue"
              value={money(data.aging.overdue)}
              warn={data.aging.overdue > 0}
              note={data.aging.overdue_count ? `${data.aging.overdue_count} ${data.aging.overdue_count === 1 ? "invoice" : "invoices"}` : "Nothing late"}
            />
          </div>
          <div className="two">
            <div className="stack" style={{ gap: 20 }}>
              <Panel title="Owed on terms, by age" flush>
                <Aging aging={data.aging} />
              </Panel>
              <Panel title="Wholesale orders">
                <div className="facts">
                  <div>
                    <dt>This month</dt>
                    <dd className="num" style={{ fontSize: 17, fontWeight: 600 }}>
                      {money(data.revenue.this_month)}
                    </dd>
                    {change !== null && (
                      <dd className="small muted">
                        {change >= 0 ? "Up" : "Down"} {Math.abs(change)}% on last month
                      </dd>
                    )}
                  </div>
                  <div>
                    <dt>Last month</dt>
                    <dd className="num" style={{ fontSize: 17, fontWeight: 600 }}>
                      {money(data.revenue.last_month)}
                    </dd>
                  </div>
                </div>
              </Panel>
            </div>
            <Panel title="Most credit used" flush>
              {data.top.length ? (
                <div className="table-wrap">
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Company</th>
                        <th className="num">Used</th>
                        <th className="num">Limit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.top.map((c) => (
                        <tr key={c.id}>
                          <td>
                            <a className="rowlink" href={`/companies/${c.id}`}>
                              {c.name}
                            </a>
                          </td>
                          <td className="num">{money(c.credit_used)}</td>
                          <td className="num">{c.credit_limit === null ? <span className="muted">No terms</span> : money(c.credit_limit)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Empty>No companies yet. They appear here when you approve applications.</Empty>
              )}
            </Panel>
          </div>
          <p className="small muted">Updated {formatDate(new Date().toISOString())}. Credit used refreshes daily.</p>
        </>
      )}
    </Shell>
  );
}
