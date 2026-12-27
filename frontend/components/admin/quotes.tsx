"use client";

import { useState } from "react";
import { SwellButton, SwellLookup, SwellLookupList, SwellLookupOption } from "@swell/swell-ui/react";
import { Shell } from "./frame";
import { api, Badge, Dash, Dialog, Empty, formatDate, leaveTo, List, money, TextArea, TextField, useApi, useQueryState, useWork, valueOf, Views } from "./shared";

interface Quote {
  id: string; number: string; status: string; customer: string; company_id?: string; item_count: number;
  total_requested: number; total: number | null; currency: string; po_number?: string; date_created: string; date_expires?: string; order_number?: string;
}
interface Draft { search: string; companyId: string; lines: string; po: string }
interface QuoteList { results: Quote[]; count: number; page: number; pages: number; counts: Record<string, number> }

export const QUOTE_STATUS: Record<string, { label: string; type?: "success" | "warning" | "danger" }> = {
  requested: { label: "Requested", type: "warning" },
  quoted: { label: "Quoted" },
  accepted: { label: "Accepted", type: "success" },
  ordered: { label: "Ordered", type: "success" },
  declined: { label: "Declined" },
  expired: { label: "Expired" },
};

export default function QuotesPage() {
  const [params, setParams] = useQueryState();
  const tab = params.get("tab") || "requested";
  const quotes = useApi<QuoteList>(`/quotes?${params}`);
  const [creating, setCreating] = useState(false);
  // kept here, so what's typed is still there when the dialog opens again
  const [draft, setDraft] = useState({ search: "", companyId: "", lines: "", po: "" });
  return (
    <Shell current="/quotes" actions={<SwellButton onClick={() => setCreating(true)}>New quote</SwellButton>}>
      <List
        of={quotes}
        noun="quote"
        onPage={(p) => setParams({ page: String(p) })}
        bar={
          <Views
            label="Quotes"
            value={tab}
            onChange={(v) => setParams({ tab: v })}
            options={["requested", "quoted", "accepted", "ordered", "closed"].map((v) => ({ value: v, label: v === "closed" ? "Closed" : QUOTE_STATUS[v]!.label, count: quotes.data?.counts[v] }))}
          />
        }
        empty={(d) =>
          d.results.length ? null : tab === "requested" ? (
            <Empty
              title="No quote requests waiting"
              action={
                <SwellButton variant="secondary" onClick={() => setCreating(true)}>
                  New quote
                </SwellButton>
              }
            >
              Buyers request quotes from their cart. You can also start one for a customer.
            </Empty>
          ) : (
            <Empty title="No quotes here" />
          )
        }
      >
        {(d) => (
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
              {d.results.map((q) => (
                <tr key={q.id}>
                  <td>
                    <a className="rowlink nowrap" href={`/quotes/${q.id}`}>
                      {q.number}
                    </a>
                    {q.po_number && <span className="sub">PO {q.po_number}</span>}
                  </td>
                  <td>{q.customer}</td>
                  <td className="num" data-label="Lines">
                    {q.item_count}
                  </td>
                  <td className="num" data-label="Asked">
                    {money(q.total_requested, q.currency)}
                  </td>
                  <td className={q.total === null ? "num none" : "num"} data-label="Quoted">
                    {q.total === null ? <Dash /> : money(q.total, q.currency)}
                  </td>
                  <td className="nowrap" data-label="Requested">
                    {formatDate(q.date_created)}
                  </td>
                  <td>
                    <Badge type={QUOTE_STATUS[q.status]?.type}>{QUOTE_STATUS[q.status]?.label ?? q.status}</Badge>
                    {q.order_number && <span className="sub">Order {q.order_number}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </List>
      {creating && <NewQuote draft={draft} onChange={(changes) => setDraft((d) => ({ ...d, ...changes }))} onClose={() => setCreating(false)} />}
    </Shell>
  );
}

// A quote for a company's buyer, by SKU: one "SKU quantity" a line
function NewQuote({ draft, onChange, onClose }: { draft: Draft; onChange: (changes: Partial<Draft>) => void; onClose: () => void }) {
  const { search, companyId, lines, po } = draft;
  const companies = useApi<{ results: { id: string; name: string; group?: string }[] }>(`/companies?search=${encodeURIComponent(search)}`);
  const work = useWork();
  return (
    <Dialog
      title="New quote for a customer"
      onClose={onClose}
      busy={work.busy}
      problem={work.problem || companies.error}
      foot={
        <SwellButton
          loading={work.busy}
          disabled={!companyId || !lines.trim()}
          onClick={() =>
            work.run(async () => {
              const parsed = lines.split(/\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
                const [sku, qty] = l.split(/[\s,;\t]+/);
                return { sku, quantity: Number(qty) || 1 };
              });
              const r = await api<{ id: string }>("/quotes", { company_id: companyId, lines: parsed, po_number: po });
              await leaveTo(`/quotes/${r.id}`);
            })
          }
        >
          Start quote
        </SwellButton>
      }
    >
      <p className="muted">You set your prices and send it on the next page.</p>
      <SwellLookup
        label="Company"
        placeholder="Start typing a company's name"
        hint={companyId ? undefined : "Choose a company from the list."}
        autocomplete="off"
        value={search}
        onInput={(e) => {
          // typing clears the choice; the kit's own write of a chosen name keeps it
          onChange({ search: valueOf(e), ...((e as unknown as InputEvent).inputType !== "insertReplacementText" ? { companyId: "" } : {}) });
        }}
      >
        <SwellLookupList>
          {(companies.data?.results ?? []).slice(0, 8).map((c) => (
            <SwellLookupOption key={c.id} value={c.id} hint={c.group ? `Group: ${c.group}` : undefined} onClick={() => onChange({ companyId: c.id })}>
              {c.name}
            </SwellLookupOption>
          ))}
        </SwellLookupList>
      </SwellLookup>
      <TextArea label="Lines" rows={5} placeholder={"ESP-1K 24\nCUP-12-1000 4"} hint="One SKU and quantity a line. Paste from a spreadsheet if you like." value={lines} onChange={(v) => onChange({ lines: v })} />
      <TextField label="PO number" optional="Optional" value={po} onChange={(v) => onChange({ po: v })} />
    </Dialog>
  );
}
