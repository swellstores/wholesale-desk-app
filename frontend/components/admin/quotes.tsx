"use client";

import { useState } from "react";
import { SwellButton, SwellInput, SwellTextarea } from "@swell/swell-ui/react";
import { api, Badge, Dialog, formatDate, Loading, money, Pager, Shell, Tabs, useApi, useNotice, useQueryState } from "./shared";

interface Quote {
  id: string; number: string; status: string; customer: string; company_id?: string; item_count: number;
  total_requested: number; total: number | null; currency: string; po_number?: string; date_created: string; date_expires?: string; order_number?: string;
}
interface List { results: Quote[]; count: number; page: number; pages: number; counts: Record<string, number> }

export const QUOTE_STATUS: Record<string, { label: string; type?: "success" | "warning" | "danger" | "info" }> = {
  requested: { label: "Requested", type: "warning" },
  quoted: { label: "Quoted", type: "info" },
  accepted: { label: "Accepted", type: "success" },
  ordered: { label: "Ordered", type: "success" },
  declined: { label: "Declined" },
  expired: { label: "Expired" },
};

export default function QuotesPage() {
  const [params, setParams] = useQueryState();
  const tab = params.get("tab") || "requested";
  const { data, error } = useApi<List>(`/quotes?${params}`);
  const [creating, setCreating] = useState(false);
  return (
    <Shell title="Quotes" current="/quotes" actions={<SwellButton onClick={() => setCreating(true)}>New quote for a customer</SwellButton>}>
      <Tabs
        label="Quote status"
        value={tab}
        onChange={(v) => setParams({ tab: v })}
        options={["requested", "quoted", "accepted", "ordered", "closed"].map((v) => ({ value: v, label: v === "closed" ? "Closed" : QUOTE_STATUS[v]!.label, count: data?.counts[v] }))}
      />
      {!data ? (
        <Loading error={error} />
      ) : !data.results.length ? (
        <p className="muted">{tab === "requested" ? "No quote requests waiting. Buyers request quotes from their cart." : "Nothing here."}</p>
      ) : (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Quote</th>
                <th>Customer</th>
                <th className="num">Lines</th>
                <th className="num">Asked</th>
                <th className="num">Quoted</th>
                <th>Requested</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {data.results.map((q) => (
                <tr key={q.id}>
                  <td>
                    <a className="rowlink" href={`/quotes/${q.id}`}>
                      {q.number}
                    </a>
                    {q.po_number && <div className="small muted">PO {q.po_number}</div>}
                  </td>
                  <td>{q.customer}</td>
                  <td className="num">{q.item_count}</td>
                  <td className="num">{money(q.total_requested, q.currency)}</td>
                  <td className="num">{q.total === null ? "–" : money(q.total, q.currency)}</td>
                  <td>{formatDate(q.date_created)}</td>
                  <td>
                    <Badge type={QUOTE_STATUS[q.status]?.type}>{QUOTE_STATUS[q.status]?.label ?? q.status}</Badge>
                    {q.order_number && <div className="small muted">Order {q.order_number}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pager page={data.page} pages={data.pages} onPage={(p) => setParams({ page: String(p) })} />}
      <NewQuote open={creating} onClose={() => setCreating(false)} />
    </Shell>
  );
}

// A quote for a company's buyer, by SKU: one "SKU quantity" a line
function NewQuote({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [search, setSearch] = useState("");
  const companies = useApi<{ results: { id: string; name: string }[] }>(open ? `/companies?search=${encodeURIComponent(search)}` : null);
  const [companyId, setCompanyId] = useState("");
  const [lines, setLines] = useState("");
  const [po, setPo] = useState("");
  const notice = useNotice();
  return (
    <Dialog open={open} title="New quote for a customer" onClose={onClose}>
      {notice.el}
      <SwellInput label="Find the company" value={search} onInput={(e) => setSearch((e.currentTarget as unknown as { value: string }).value)} />
      <div className="stack" style={{ gap: 4, maxHeight: 160, overflow: "auto" }}>
        {(companies.data?.results ?? []).map((c) => (
          <label key={c.id} className="row">
            <input type="radio" name="company" checked={companyId === c.id} onChange={() => setCompanyId(c.id)} /> {c.name}
          </label>
        ))}
      </div>
      <SwellTextarea label="Lines" hint="One SKU and quantity a line, for example: ESP-1K 24" value={lines} onInput={(e) => setLines((e.currentTarget as unknown as { value: string }).value)} />
      <SwellInput label="PO number (optional)" value={po} onInput={(e) => setPo((e.currentTarget as unknown as { value: string }).value)} />
      <div className="row">
        <SwellButton
          disabled={!companyId || !lines.trim()}
          onClick={() =>
            notice.run(async () => {
              const parsed = lines.split(/\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
                const [sku, qty] = l.split(/[\s,;\t]+/);
                return { sku, quantity: Number(qty) || 1 };
              });
              const r = await api<{ id: string }>("/quotes", { company_id: companyId, lines: parsed, po_number: po });
              window.location.href = `/quotes/${r.id}`;
              return "Quote started";
            })
          }
        >
          Start quote
        </SwellButton>
        <SwellButton appearance="plain" onClick={onClose}>
          Cancel
        </SwellButton>
      </div>
    </Dialog>
  );
}
