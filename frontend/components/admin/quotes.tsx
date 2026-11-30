"use client";

import { useState } from "react";
import { SwellButton, SwellLookup, SwellLookupList, SwellLookupOption } from "@swell/swell-ui/react";
import { api, Badge, Dialog, Empty, formatDate, Loading, money, Pager, Shell, Tabs, TextArea, TextField, useApi, useNotice, useQueryState } from "./shared";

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
    <Shell title="Quotes" current="/quotes" actions={
        <SwellButton size="small" onClick={() => setCreating(true)}>
          New quote
        </SwellButton>
      }>
      <Tabs
        label="Quote status"
        value={tab}
        onChange={(v) => setParams({ tab: v })}
        options={["requested", "quoted", "accepted", "ordered", "closed"].map((v) => ({ value: v, label: v === "closed" ? "Closed" : QUOTE_STATUS[v]!.label, count: data?.counts[v] }))}
      />
      {!data ? (
        <Loading error={error} />
      ) : !data.results.length ? (
        <div className="table-wrap">
          <Empty>{tab === "requested" ? "No quote requests waiting. Buyers request quotes from their cart." : "Nothing here."}</Empty>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data wide">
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
                    {q.po_number && <span className="sub">PO {q.po_number}</span>}
                  </td>
                  <td>{q.customer}</td>
                  <td className="num">{q.item_count}</td>
                  <td className="num">{money(q.total_requested, q.currency)}</td>
                  <td className="num">{q.total === null ? <span className="muted">–</span> : money(q.total, q.currency)}</td>
                  <td className="nowrap">{formatDate(q.date_created)}</td>
                  <td>
                    <Badge type={QUOTE_STATUS[q.status]?.type}>{QUOTE_STATUS[q.status]?.label ?? q.status}</Badge>
                    {q.order_number && <span className="sub">Order {q.order_number}</span>}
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
  const companies = useApi<{ results: { id: string; name: string; group?: string }[] }>(open ? `/companies?search=${encodeURIComponent(search)}` : null);
  const [companyId, setCompanyId] = useState("");
  const [lines, setLines] = useState("");
  const [po, setPo] = useState("");
  const [busy, setBusy] = useState(false);
  const notice = useNotice();
  return (
    <Dialog open={open} title="New quote for a customer" onClose={onClose}>
      {notice.el}
      <p className="muted">Start a quote for a company's buyer, then set your prices and send it.</p>
      <SwellLookup
        size="small"
        label="Company"
        placeholder="Start typing a company's name"
        hint={companyId ? undefined : "Choose a company from the list."}
        autocomplete="off"
        value={search}
        onInput={(e) => {
          setSearch((e.currentTarget as unknown as { value: string }).value);
          // typing clears the choice; the kit's own write of a chosen name keeps it
          if ((e as unknown as InputEvent).inputType !== "insertReplacementText") setCompanyId("");
        }}
      >
        <SwellLookupList>
          {(companies.data?.results ?? []).slice(0, 8).map((c) => (
            <SwellLookupOption key={c.id} value={c.id} hint={c.group ? `Group: ${c.group}` : undefined} onClick={() => setCompanyId(c.id)}>
              {c.name}
            </SwellLookupOption>
          ))}
        </SwellLookupList>
      </SwellLookup>
      <TextArea label="Lines" rows={5} placeholder={"ESP-1K 24\nCUP-12-1000 4"} hint="One SKU and quantity a line. Paste from a spreadsheet if you like." value={lines} onChange={setLines} />
      <TextField label="PO number (optional)" value={po} onChange={setPo} />
      <div className="row">
        <SwellButton
          size="small"
          loading={busy}
          disabled={!companyId || !lines.trim()}
          onClick={async () => {
            setBusy(true);
            const ok = await notice.run(async () => {
              const parsed = lines.split(/\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
                const [sku, qty] = l.split(/[\s,;\t]+/);
                return { sku, quantity: Number(qty) || 1 };
              });
              const r = await api<{ id: string }>("/quotes", { company_id: companyId, lines: parsed, po_number: po });
              window.location.href = `/quotes/${r.id}`;
              return "Quote started.";
            });
            if (!ok) setBusy(false);
          }}
        >
          Start quote
        </SwellButton>
        <SwellButton size="small" variant="secondary" appearance="plain" onClick={onClose}>
          Cancel
        </SwellButton>
      </div>
    </Dialog>
  );
}
