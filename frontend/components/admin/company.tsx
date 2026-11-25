"use client";

import { useEffect, useState } from "react";
import { SwellButton, SwellInput, SwellSwitch, SwellText, SwellTextarea } from "@swell/swell-ui/react";
import { api, Badge, Dialog, Field, formatDate, Loading, money, Shell, useApi, useNotice } from "./shared";
import { QUOTE_STATUS } from "./quotes";

interface Invoice { id: string; number: string; invoice_number: string; owed: number; total: number; currency: string; date_due: string | null; days_late: number; po_number: string | null }
interface Detail {
  company: Record<string, any> & { log: { date: string; user: string; change: string }[] };
  terms: { eligible: boolean; netDays: number | null; limit: number | null; hold: boolean; used: number; available: number | null };
  members: { id: string; name?: string; first_name?: string; last_name?: string; email: string; role: string; group?: string }[];
  invoices: Invoice[];
  quotes: { id: string; number: string; status: string; total: number | null; currency: string; date_created: string }[];
  defaults: { net_days: number; terms_method: string | null };
}

export default function CompanyPage({ id }: { id?: string }) {
  const { data, error, reload } = useApi<Detail>(id ? `/companies/${id}` : null);
  const notice = useNotice();
  const [termsOpen, setTermsOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  if (!data) return <Shell title="Company" current="/companies"><Loading error={error} /></Shell>;
  const c = data.company;
  const save = (body: Record<string, unknown>, done: string) =>
    notice.run(async () => {
      await api(`/companies/${c.id}`, body);
      reload();
      return done;
    });

  return (
    <Shell title={c.name} current="/companies" actions={c.terms_hold ? <Badge type="warning">Terms paused</Badge> : data.terms.eligible ? <Badge type="success">Net {data.terms.netDays}</Badge> : <Badge>No terms</Badge>}>
      {notice.el}
      <div className="grid4">
        <div className="stat">
          <span className="muted small">Credit limit</span>
          <span className="value">{data.terms.limit === null ? "–" : money(data.terms.limit)}</span>
        </div>
        <div className="stat">
          <span className="muted small">Used</span>
          <span className="value">{money(data.terms.used)}</span>
        </div>
        <div className="stat">
          <span className="muted small">Available</span>
          <span className="value">{data.terms.available === null ? "–" : money(data.terms.available)}</span>
        </div>
        <div className="stat">
          <span className="muted small">Overdue</span>
          <span className="value">{money(data.invoices.filter((i) => i.days_late > 0).reduce((s, i) => s + i.owed, 0))}</span>
        </div>
      </div>

      <section className="stack">
        <SwellText type="title" level={2}>
          Payment terms
        </SwellText>
        {!data.defaults.terms_method && <p className="warn">Set the terms payment method in the app settings before giving terms.</p>}
        <div className="row">
          <SwellButton onClick={() => setTermsOpen(true)}>{data.terms.netDays ? "Change terms" : "Give payment terms"}</SwellButton>
          {data.terms.netDays ? (
            <SwellButton variant="secondary" appearance="outline" onClick={() => save({ terms_hold: !c.terms_hold }, c.terms_hold ? "Terms resumed." : "Terms paused. Checkout refuses terms for this company.")}>
              {c.terms_hold ? "Resume terms" : "Pause terms"}
            </SwellButton>
          ) : null}
          {data.terms.netDays ? (
            <SwellButton variant="secondary" appearance="outline" onClick={() => save({ net_days: null }, "Terms removed.")}>
              Remove terms
            </SwellButton>
          ) : null}
        </div>
        <SwellSwitch checked={Boolean(c.reminders_paused)} onChange={() => save({ reminders_paused: !c.reminders_paused }, c.reminders_paused ? "Reminders on." : "Reminders paused for this company.")}>
          Pause payment reminders (for example, while an invoice is disputed)
        </SwellSwitch>
        {c.terms_granted_at && <p className="small muted">Terms given {formatDate(c.terms_granted_at)} by {c.terms_granted_by}.</p>}
      </section>

      <section className="stack">
        <div className="row spread">
          <SwellText type="title" level={2}>
            Invoices on terms
          </SwellText>
          {data.invoices.length > 0 && <SwellButton onClick={() => setPaying(true)}>Record payment</SwellButton>}
        </div>
        {!data.invoices.length ? (
          <p className="muted">No open invoices.</p>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>PO</th>
                  <th>Due</th>
                  <th className="num">Owed</th>
                </tr>
              </thead>
              <tbody>
                {data.invoices.map((i) => (
                  <tr key={i.id}>
                    <td>
                      {i.invoice_number}
                      <div className="small muted">Order {i.number}</div>
                    </td>
                    <td>{i.po_number}</td>
                    <td>
                      {formatDate(i.date_due)}
                      {i.days_late > 0 && <div className="small warn">{i.days_late} days late</div>}
                    </td>
                    <td className="num">{money(i.owed, i.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="two">
        <section className="stack">
          <SwellText type="title" level={2}>
            Buyers
          </SwellText>
          <ul>
            {data.members.map((m) => (
              <li key={m.id}>
                {m.name || [m.first_name, m.last_name].filter(Boolean).join(" ") || m.email} <span className="muted small">{m.email}{m.role === "admin" ? " · company admin" : ""}</span>
              </li>
            ))}
          </ul>
          <CompanyDetails company={c} onSave={(body, done) => save(body, done)} />
        </section>
        <section className="stack">
          <SwellText type="title" level={2}>
            Tax exemption
          </SwellText>
          <Exemption company={c} onSave={(body, done) => save(body, done)} />
          <SwellText type="title" level={2}>
            Quotes
          </SwellText>
          {data.quotes.length ? (
            <ul>
              {data.quotes.map((q) => (
                <li key={q.id}>
                  <a href={`/quotes/${q.id}`}>{q.number}</a> · {QUOTE_STATUS[q.status]?.label ?? q.status} · {q.total === null ? "not priced" : money(q.total, q.currency)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No quotes.</p>
          )}
          <SwellText type="title" level={2}>
            Changes
          </SwellText>
          {c.log.length ? (
            <ul className="log small">
              {c.log.map((l, i) => (
                <li key={i}>
                  {formatDate(l.date)} · {l.change} <span className="muted">({l.user})</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">No changes logged yet.</p>
          )}
        </section>
      </div>

      <TermsDialog open={termsOpen} onClose={() => setTermsOpen(false)} data={data} onSave={(body) => save(body, "Terms saved. The company's contact gets an email the first time terms are given.").then((ok) => ok && setTermsOpen(false))} />
      <PaymentDialog open={paying} onClose={() => setPaying(false)} invoices={data.invoices} onDone={() => { setPaying(false); reload(); }} />
    </Shell>
  );
}

function TermsDialog({ open, onClose, data, onSave }: { open: boolean; onClose: () => void; data: Detail; onSave: (body: Record<string, unknown>) => void }) {
  const [days, setDays] = useState("");
  const [limit, setLimit] = useState("");
  useEffect(() => {
    if (!open) return;
    setDays(String(data.terms.netDays || data.defaults.net_days));
    setLimit(data.terms.limit === null ? "" : String(data.terms.limit));
  }, [open, data]);
  return (
    <Dialog open={open} title="Payment terms" onClose={onClose}>
      <p>Each order on terms is due this many days after it's placed. Checkout refuses terms orders over the credit limit.</p>
      <div className="field-grid">
        <Field label="Net days">
          <input type="number" min="1" max="365" value={days} onChange={(e) => setDays(e.currentTarget.value)} />
        </Field>
        <Field label="Credit limit" hint="Required. 0 means no credit.">
          <input type="number" min="0" step="0.01" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.currentTarget.value)} />
        </Field>
      </div>
      <div className="row">
        <SwellButton disabled={!days || limit === ""} onClick={() => onSave({ net_days: Number(days), credit_limit: Number(limit) })}>
          Save terms
        </SwellButton>
        <SwellButton appearance="plain" onClick={onClose}>
          Cancel
        </SwellButton>
      </div>
    </Dialog>
  );
}

function PaymentDialog({ open, onClose, invoices, onDone }: { open: boolean; onClose: () => void; invoices: Invoice[]; onDone: () => void }) {
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [method, setMethod] = useState("Check");
  const [reference, setReference] = useState("");
  const notice = useNotice();
  const total = Object.values(amounts).reduce((s, a) => s + (Number(a) || 0), 0);
  return (
    <Dialog open={open} title="Record payment" onClose={onClose}>
      {notice.el}
      <p className="small">Split one payment across invoices. A partial amount leaves the rest open.</p>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Invoice</th>
              <th className="num">Owed</th>
              <th className="num">Paying</th>
            </tr>
          </thead>
          <tbody>
            {invoices.map((i) => (
              <tr key={i.id}>
                <td>{i.invoice_number}</td>
                <td className="num">
                  <button type="button" className="link" onClick={() => setAmounts({ ...amounts, [i.id]: String(i.owed) })} aria-label={`Pay all of ${i.invoice_number}`}>
                    {money(i.owed, i.currency)}
                  </button>
                </td>
                <td className="num">
                  <input type="number" min="0" step="0.01" inputMode="decimal" aria-label={`Amount for ${i.invoice_number}`} value={amounts[i.id] ?? ""} onChange={(e) => setAmounts({ ...amounts, [i.id]: e.currentTarget.value })} style={{ width: 110, textAlign: "right" }} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="field-grid">
        <Field label="Received">
          <input type="date" value={date} onChange={(e) => setDate(e.currentTarget.value)} />
        </Field>
        <SwellInput label="Method" value={method} onInput={(e) => setMethod((e.currentTarget as unknown as { value: string }).value)} />
        <SwellInput label="Reference" placeholder="Check number, transfer ID" value={reference} onInput={(e) => setReference((e.currentTarget as unknown as { value: string }).value)} />
      </div>
      <div className="row">
        <SwellButton
          disabled={total <= 0}
          onClick={() =>
            notice.run(async () => {
              const allocations = Object.entries(amounts).filter(([, a]) => Number(a) > 0).map(([order_id, a]) => ({ order_id, amount: Number(a) }));
              await api("/invoices/payment", { allocations, date, method, reference });
              setAmounts({});
              setReference("");
              onDone();
              return "Payment recorded.";
            })
          }
        >
          Record {money(total)}
        </SwellButton>
        <SwellButton appearance="plain" onClick={onClose}>
          Cancel
        </SwellButton>
      </div>
    </Dialog>
  );
}

function CompanyDetails({ company, onSave }: { company: Record<string, any>; onSave: (body: Record<string, unknown>, done: string) => void }) {
  const [group, setGroup] = useState(company.group || "");
  const [notes, setNotes] = useState(company.notes || "");
  const [email, setEmail] = useState(company.contact_email || "");
  return (
    <div className="stack">
      <SwellInput label="Customer group" hint="Its buyers move to this group and get its prices." value={group} onInput={(e) => setGroup((e.currentTarget as unknown as { value: string }).value)} />
      <SwellInput label="Contact email" type="email" value={email} onInput={(e) => setEmail((e.currentTarget as unknown as { value: string }).value)} />
      <SwellTextarea label="Internal notes" value={notes} onInput={(e) => setNotes((e.currentTarget as unknown as { value: string }).value)} />
      <div>
        <SwellButton variant="secondary" appearance="outline" onClick={() => onSave({ group, notes, contact_email: email }, "Saved.")}>
          Save details
        </SwellButton>
      </div>
    </div>
  );
}

function Exemption({ company, onSave }: { company: Record<string, any>; onSave: (body: Record<string, unknown>, done: string) => void }) {
  const cert = company.certificate || {};
  const [permit, setPermit] = useState(cert.permit || "");
  const [states, setStates] = useState(cert.states || "");
  const [expires, setExpires] = useState(cert.expires ? String(cert.expires).slice(0, 10) : "");
  const expired = cert.expires && Date.parse(cert.expires) < Date.now();
  return (
    <div className="stack">
      <div className="field-grid">
        <SwellInput label="Certificate or permit number" value={permit} onInput={(e) => setPermit((e.currentTarget as unknown as { value: string }).value)} />
        <SwellInput label="States or regions" value={states} onInput={(e) => setStates((e.currentTarget as unknown as { value: string }).value)} />
        <Field label="Expires">
          <input type="date" value={expires} onChange={(e) => setExpires(e.currentTarget.value)} />
        </Field>
      </div>
      {expired && <p className="warn small">This certificate has expired.</p>}
      <div className="row">
        <SwellButton variant="secondary" appearance="outline" onClick={() => onSave({ certificate: { permit, states, expires } }, "Certificate saved.")}>
          Save certificate
        </SwellButton>
        <SwellButton
          variant={company.tax_exempt ? "secondary" : "primary"}
          appearance={company.tax_exempt ? "outline" : "filled"}
          onClick={() => onSave({ tax_exempt: !company.tax_exempt }, company.tax_exempt ? "Tax exemption turned off." : "Tax exempt: orders aren't taxed.")}
        >
          {company.tax_exempt ? "Turn off exemption" : "Mark tax exempt"}
        </SwellButton>
      </div>
      <p className="small muted">Exemption needs a certificate on file. Upload the certificate's file on the company's record in the dashboard.</p>
    </div>
  );
}
