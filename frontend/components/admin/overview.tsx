"use client";

import { SwellText } from "@swell/swell-ui/react";
import { formatDate, Loading, money, Shell, useApi } from "./shared";

interface Overview {
  applications: { waiting: number; oldest: { company: string; date: string } | null };
  quotes: { to_price: number };
  aging: { current: number; d1_30: number; d31_60: number; d60: number; total: number; overdue: number; overdue_count: number };
  revenue: { this_month: number; last_month: number };
  top: { id: string; name: string; credit_used: number; credit_limit: number | null }[];
}

const daysAgo = (iso: string) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86_400_000));

export default function OverviewPage() {
  const { data, error } = useApi<Overview>("/overview");
  return (
    <Shell title="Wholesale" current="/">
      {!data ? (
        <Loading error={error} />
      ) : (
        <>
          <div className="grid4">
            <a className="stat" href="/applications">
              <span className="muted small">Applications waiting</span>
              <span className="value">{data.applications.waiting}</span>
              {data.applications.oldest && (
                <span className="small muted">
                  Oldest: {data.applications.oldest.company}, {daysAgo(data.applications.oldest.date)} days
                </span>
              )}
            </a>
            <a className="stat" href="/quotes">
              <span className="muted small">Quotes to price</span>
              <span className="value">{data.quotes.to_price}</span>
            </a>
            <a className="stat" href="/invoices">
              <span className="muted small">Owed on terms</span>
              <span className="value">{money(data.aging.total)}</span>
            </a>
            <a className="stat" href="/invoices?overdue=1">
              <span className="muted small">Overdue</span>
              <span className={`value ${data.aging.overdue > 0 ? "warn" : ""}`}>{money(data.aging.overdue)}</span>
              <span className="small muted">{data.aging.overdue_count} {data.aging.overdue_count === 1 ? "invoice" : "invoices"}</span>
            </a>
          </div>
          <div className="two">
            <section className="stack">
              <SwellText type="title" level={2}>
                Aging
              </SwellText>
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>Not yet due</th>
                      <th>1–30 days late</th>
                      <th>31–60 days late</th>
                      <th>Over 60 days late</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="num">{money(data.aging.current)}</td>
                      <td className="num">{money(data.aging.d1_30)}</td>
                      <td className="num">{money(data.aging.d31_60)}</td>
                      <td className="num">{money(data.aging.d60)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <SwellText type="title" level={2}>
                Wholesale orders
              </SwellText>
              <p>
                This month <strong>{money(data.revenue.this_month)}</strong> · last month {money(data.revenue.last_month)}
              </p>
            </section>
            <section className="stack">
              <SwellText type="title" level={2}>
                Most credit used
              </SwellText>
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
                          <td className="num">{c.credit_limit === null ? "No terms" : money(c.credit_limit)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted">No companies yet. They appear here when you approve applications.</p>
              )}
              <p className="small muted">Updated {formatDate(new Date().toISOString())}. Credit used refreshes daily.</p>
            </section>
          </div>
        </>
      )}
    </Shell>
  );
}
