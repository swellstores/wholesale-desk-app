"use client";

import { SwellButton } from "@swell/swell-ui/react";
import { CardShapes, Shell } from "./frame";
import { Card, Empty, Failed, money, plural, Stat, useApi } from "./shared";

interface Overview {
  applications: { waiting: number; oldest: { company: string; date: string } | null };
  quotes: { to_price: number };
  aging: { current: number; d1_30: number; d31_60: number; d60: number; total: number; overdue: number; overdue_count: number };
  revenue: { this_month: number; last_month: number };
  top: { id: string; name: string; credit_used: number; credit_limit: number | null }[];
}

const daysAgo = (iso: string) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86_400_000));

// The four aging buckets as amounts, and as one bar split by share (the amounts carry the meaning; the bar is extra)
function Aging({ aging }: { aging: Overview["aging"] }) {
  const parts = [
    { label: "Not yet due", amount: aging.current, color: "var(--swell-dashboard-accent)" },
    { label: "1–30 days late", amount: aging.d1_30, color: "var(--swell-dashboard-warning)" },
    { label: "31–60 days late", amount: aging.d31_60, color: "color-mix(in srgb, var(--swell-dashboard-danger) 60%, var(--swell-dashboard-warning))" },
    { label: "61+ days late", amount: aging.d60, color: "var(--swell-dashboard-danger)" },
  ];
  const total = parts.reduce((s, p) => s + Math.max(0, p.amount), 0);
  return (
    <>
      <dl className="strip">
        {parts.map((p) => (
          <Stat
            key={p.label}
            label={
              <>
                <i className="dot" style={{ background: p.color }} aria-hidden="true" />
                {p.label}
              </>
            }
            value={money(p.amount)}
          />
        ))}
      </dl>
      {total > 0 && (
        <div className="bar" aria-hidden="true">
          {parts.map((p) => (p.amount > 0 ? <span key={p.label} style={{ width: `${(p.amount / total) * 100}%`, background: p.color }} /> : null))}
        </div>
      )}
    </>
  );
}

// The day's work: each thing that waits for the store, with the button that starts on it
function Waiting({ data }: { data: Overview }) {
  const { applications, quotes, aging } = data;
  const todo = [
    applications.waiting > 0 && {
      href: "/applications",
      title: `${plural(applications.waiting, "application")} to review`,
      note: applications.oldest && `The oldest, from ${applications.oldest.company}, has waited ${daysAgo(applications.oldest.date) ? plural(daysAgo(applications.oldest.date), "day") : "less than a day"}`,
      action: "Review applications",
    },
    quotes.to_price > 0 && { href: "/quotes", title: `${plural(quotes.to_price, "quote")} to price`, note: "Buyers are waiting for your prices", action: "Price quotes" },
    aging.overdue_count > 0 && {
      href: "/invoices?overdue=1",
      title: `${plural(aging.overdue_count, "overdue invoice")}`,
      note: <span className="late">{money(aging.overdue)} late</span>,
      action: "View invoices",
    },
  ].filter((t) => !!t);
  return (
    <Card title="Needs attention">
      {todo.length ? (
        <ul className="rows todo">
          {todo.map((t) => (
            <li key={t.href}>
              <div>
                <a href={t.href}>{t.title}</a>
                {t.note && <span className="sub">{t.note}</span>}
              </div>
              <SwellButton variant="secondary" href={t.href}>
                {t.action}
              </SwellButton>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">All clear: no applications to review, quotes to price or overdue invoices.</p>
      )}
    </Card>
  );
}

export default function OverviewPage() {
  const overview = useApi<Overview>("/overview");
  const { data } = overview;
  if (!data) {
    return (
      <Shell current="/">
        {overview.error ? (
          <section className="card">
            <Failed of={overview} />
          </section>
        ) : (
          <CardShapes />
        )}
      </Shell>
    );
  }
  const { this_month, last_month } = data.revenue;
  const change = last_month > 0 ? Math.round(((this_month - last_month) / last_month) * 100) : null;
  if (!data.top.length && !data.applications.waiting && !data.quotes.to_price && !data.aging.total && !this_month && !last_month) {
    return (
      <Shell current="/">
        <section className="card">
          <Empty title="No wholesale customers yet" action={<SwellButton href="/applications#invite">Invite a business</SwellButton>}>
            Buyers apply with the wholesale application form on your storefront, and their applications appear here. Invite the businesses you already work with.
          </Empty>
        </section>
      </Shell>
    );
  }
  return (
    <Shell current="/">
      <div className="split even">
        <div className="stack">
          <Waiting data={data} />
          <Card title="Owed on terms" flush actions={<a href="/invoices">{money(data.aging.total)} in open invoices</a>}>
            <Aging aging={data.aging} />
          </Card>
        </div>
        <div className="stack">
          <Card title="Wholesale orders" flush>
            <dl className="strip">
              <Stat label="This month" value={money(this_month)} note={change !== null && `${change >= 0 ? "Up" : "Down"} ${Math.abs(change)}% on last month`} />
              <Stat label="Last month" value={money(last_month)} />
            </dl>
          </Card>
          <Card title="Most credit used" flush>
            {data.top.length ? (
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
                      <td className="num" data-label="Used">
                        {money(c.credit_used)}
                      </td>
                      <td className="num" data-label="Limit">
                        {c.credit_limit === null ? <span className="muted">No terms</span> : money(c.credit_limit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <Empty title="No companies yet">Approving an application makes one.</Empty>
            )}
            <p className="list-foot">Credit used is updated daily.</p>
          </Card>
        </div>
      </div>
    </Shell>
  );
}
