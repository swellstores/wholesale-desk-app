"use client";

import { useEffect, useState } from "react";
import { SwellButton, SwellSelect, SwellSelectOption, SwellStatus, SwellSwitch } from "@swell/swell-ui/react";
import { afterShipping, api, Badge, DateField, Dialog, Empty, formatDate, Loading, money, Panel, Shell, Stat, TextArea, TextField, useApi, useNotice, VatStatus } from "./shared";
import { QUOTE_STATUS } from "./quotes";

interface Invoice { id: string; number: string; invoice_number: string; owed: number; total: number; currency: string; date_due: string | null; due_after_shipping: number | null; days_late: number; po_number: string | null }
interface Detail {
  company: Record<string, any> & { log: { date: string; user: string; change: string }[] };
  terms: { eligible: boolean; netDays: number | null; limit: number | null; hold: boolean; used: number; available: number | null };
  members: { id: string; name?: string; first_name?: string; last_name?: string; email: string; role: string; group?: string }[];
  invoices: Invoice[];
  quotes: { id: string; number: string; status: string; total: number | null; currency: string; date_created: string }[];
  defaults: { net_days: number; terms_method: string | null };
  reps: { id: string; name: string; email: string }[];
  vat: { enabled: boolean };
  credit_notices?: boolean; // removing terms or lowering the limit needs reasons, sent with the ECOA notice
}

// Ship-to locations the company's admins keep on the storefront; each buyer's address book has a copy
type Location = { id: string; name: string; address1: string; address2?: string; city: string; state?: string; zip?: string; country: string };

const BACK = { href: "/companies", label: "Companies" };
// Who made a change. The dashboard tells an app a store user's id, not their name.
const who = (user?: string) => (!user || user === "dashboard" ? "the dashboard" : user.startsWith("user:") || user === "admin" ? "store staff" : user);
const late = (n: number) => (n === 1 ? "1 day late" : `${n} days late`);

export default function CompanyPage({ id }: { id?: string }) {
  const { data, error, reload, replace } = useApi<Detail>(id ? `/companies/${id}` : null);
  const notice = useNotice();
  const [termsOpen, setTermsOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [paying, setPaying] = useState(false);
  const ready = Boolean(data?.invoices.length);
  // "Record payment" on the invoices page lands here with #pay
  useEffect(() => {
    if (ready && window.location.hash === "#pay") {
      window.history.replaceState(null, "", window.location.pathname);
      setPaying(true);
    }
  }, [ready]);
  if (!data) return <Shell title="Company" current="/companies" back={BACK}><Loading error={error} lines={8} /></Shell>;
  const c = data.company;
  const t = data.terms;
  const overdue = data.invoices.filter((i) => i.days_late > 0).reduce((s, i) => s + i.owed, 0);
  const share = t.limit ? Math.min(100, Math.round((t.used / t.limit) * 100)) : null;
  const save = (body: Record<string, unknown>, done: string) =>
    notice.run(async () => {
      replace(await api<Detail>(`/companies/${c.id}`, body));
      return done;
    });

  return (
    <Shell
      title={c.name}
      current="/companies"
      back={BACK}
      actions={
        <>
          {c.terms_hold ? <Badge type="warning">Terms paused</Badge> : t.eligible ? <Badge type="success">Net {t.netDays}</Badge> : <Badge>No terms</Badge>}
          {c.tax_exempt && <Badge>Tax exempt</Badge>}
        </>
      }
    >
      {notice.el}
      <div className="stats">
        <Stat label="Credit limit" value={t.limit === null ? "–" : money(t.limit)} note={t.netDays ? `Net ${t.netDays}` : "No terms yet"} />
        <Stat label="Used" value={money(t.used)} note={share === null ? "Open orders on terms" : `${share}% of the limit`} />
        <Stat label="Available" value={t.available === null ? "–" : money(t.available)} note={c.terms_hold ? "Paused: checkout refuses terms" : t.netDays ? "For new orders on terms" : "No terms yet"} />
        <Stat label="Overdue" value={money(overdue)} warn={overdue > 0} note={overdue > 0 ? `Oldest is ${late(Math.max(...data.invoices.map((i) => i.days_late)))}` : "Nothing late"} />
      </div>

      <div className="two">
        <div className="stack" style={{ gap: 20 }}>
          <Panel
            title="Invoices on terms"
            flush
            actions={
              data.invoices.length > 0 && (
                <SwellButton size="xsmall" onClick={() => setPaying(true)}>
                  Record payment
                </SwellButton>
              )
            }
          >
            {!data.invoices.length ? (
              <Empty>No open invoices.</Empty>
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
                        <td className="nowrap">
                          <strong>{i.invoice_number}</strong>
                          <span className="sub">Order {i.number}</span>
                        </td>
                        <td className="nowrap">{i.po_number || <span className="muted">–</span>}</td>
                        <td className="nowrap">
                          {i.date_due || !i.due_after_shipping ? formatDate(i.date_due) : <span className="muted">{afterShipping(i.due_after_shipping)}</span>}
                          {i.days_late > 0 && <span className="sub warn">{late(i.days_late)}</span>}
                        </td>
                        <td className="num">{money(i.owed, i.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel title="Payment terms">
            {!data.defaults.terms_method && (
              <SwellStatus type="warning" size="small">
                Choose the terms payment method in the app's settings before giving terms.
              </SwellStatus>
            )}
            <p>
              {t.netDays
                ? `Orders on terms are due ${t.netDays} days after they're placed, up to ${t.limit === null ? "no set limit" : money(t.limit)} open at a time.`
                : "This company pays at checkout. Give payment terms to let its buyers order now and pay later, up to a credit limit."}
              {c.terms_granted_at && (
                <span className="muted">
                  {" "}
                  Given {formatDate(c.terms_granted_at)} by {who(c.terms_granted_by)}.
                </span>
              )}
            </p>
            <div className="row">
              <SwellButton size="small" variant={t.netDays ? "secondary" : undefined} appearance={t.netDays ? "outline" : undefined} disabled={!t.netDays && !data.defaults.terms_method} onClick={() => setTermsOpen(true)}>
                {t.netDays ? "Change terms" : "Give payment terms"}
              </SwellButton>
              {t.netDays ? (
                <SwellButton size="small" variant="secondary" appearance="outline" onClick={() => save({ terms_hold: !c.terms_hold }, c.terms_hold ? "Terms resumed." : "Terms paused. Checkout refuses terms for this company.")}>
                  {c.terms_hold ? "Resume terms" : "Pause terms"}
                </SwellButton>
              ) : null}
              {t.netDays ? (
                <SwellButton size="small" variant="destructive" appearance="plain" onClick={() => (data.credit_notices ? setRemoving(true) : save({ net_days: null }, "Terms removed."))}>
                  Remove terms
                </SwellButton>
              ) : null}
            </div>
            {t.netDays ? (
              <SwellSwitch
                size="small"
                label="Pause payment reminders"
                hint="For example, while an invoice is disputed."
                checked={Boolean(c.reminders_paused)}
                onChange={() => save({ reminders_paused: !c.reminders_paused }, c.reminders_paused ? "Reminders on." : "Reminders paused for this company.")}
              />
            ) : null}
          </Panel>

          <Panel title={`Buyers (${data.members.length})`} flush>
            {data.members.length ? (
              <ul className="rows">
                {data.members.map((m) => (
                  <li key={m.id}>
                    <span>
                      <strong>{[m.first_name, m.last_name].filter(Boolean).join(" ") || m.name || m.email}</strong>
                      {m.role === "admin" && <span className="muted small"> · Company admin</span>}
                    </span>
                    <span className="muted small">{m.email}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No buyers.</Empty>
            )}
          </Panel>

          <Panel title="Locations" flush>
            {c.locations?.length ? (
              <ul className="rows">
                {(c.locations as Location[]).map((l) => (
                  <li key={l.id}>
                    <strong>{l.name}</strong>
                    <span className="muted small">{[l.address1, l.address2, l.city, l.state, l.zip, l.country].filter(Boolean).join(", ")}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No locations. The company's admins add them from their account page, with the Your company block.</Empty>
            )}
          </Panel>

          <Panel title="Quotes" flush>
            {data.quotes.length ? (
              <ul className="rows">
                {data.quotes.map((q) => (
                  <li key={q.id}>
                    <span>
                      <a className="rowlink" href={`/quotes/${q.id}`}>
                        {q.number}
                      </a>
                      <span className="muted small"> · {formatDate(q.date_created)}</span>
                    </span>
                    <span className="row">
                      <span className="num">{q.total === null ? <span className="muted">Not priced</span> : money(q.total, q.currency)}</span>
                      <Badge type={QUOTE_STATUS[q.status]?.type}>{QUOTE_STATUS[q.status]?.label ?? q.status}</Badge>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No quotes.</Empty>
            )}
          </Panel>
        </div>

        <div className="stack" style={{ gap: 20 }}>
          <Panel title="Details">
            <CompanyDetails company={c} reps={data.reps} onSave={(body, done) => save(body, done)} />
          </Panel>
          <Panel title="Tax exemption" actions={c.tax_exempt ? <Badge type="success">Exempt</Badge> : undefined}>
            <Exemption company={c} onSave={(body, done) => save(body, done)} />
          </Panel>
          {(data.vat.enabled || c.vat_number) && (
            <Panel title="VAT number">
              <VatNumber company={c} onSave={save} />
            </Panel>
          )}
          <Panel title="Changes" flush>
            {c.log.length ? (
              <ul className="rows small">
                {c.log.map((l, i) => (
                  <li key={i}>
                    <span>{l.change}</span>
                    <span className="muted" title={l.user}>
                      {formatDate(l.date)} · {who(l.user)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No changes yet.</Empty>
            )}
          </Panel>
        </div>
      </div>

      <TermsDialog
        open={termsOpen}
        onClose={() => setTermsOpen(false)}
        data={data}
        onSave={(body) => save(body, body.reason ? "Terms saved. The business gets your reasons by email." : "Terms saved. The company's contact gets an email the first time terms are given.").then((ok) => ok && setTermsOpen(false))}
      />
      <RemoveTermsDialog open={removing} onClose={() => setRemoving(false)} data={data} onRemove={(reason) => save({ net_days: null, reason }, "Terms removed. The business gets your reasons by email.").then((ok) => ok && setRemoving(false))} />
      <PaymentDialog open={paying} onClose={() => setPaying(false)} invoices={data.invoices} onDone={() => { setPaying(false); reload(); }} />
    </Shell>
  );
}

// The notice a lower limit or removed terms sends, when credit decision notices are on
const noticeHint = (data: Detail) => `Sent to ${data.company.contact_email || "the company's contact email"} with the Equal Credit Opportunity Act notice. The decision is kept.`;

function TermsDialog({ open, onClose, data, onSave }: { open: boolean; onClose: () => void; data: Detail; onSave: (body: Record<string, unknown>) => void }) {
  const [days, setDays] = useState("");
  const [limit, setLimit] = useState("");
  const [reason, setReason] = useState("");
  useEffect(() => {
    if (!open) return;
    setDays(String(data.terms.netDays || data.defaults.net_days));
    setLimit(data.terms.limit === null ? "" : String(data.terms.limit));
    setReason("");
  }, [open, data]);
  // a lower limit on existing terms is a credit decision: reasons go to the business
  const lowering = Boolean(data.credit_notices && data.terms.netDays && data.terms.limit !== null && limit !== "" && Number(limit) < data.terms.limit);
  return (
    <Dialog open={open} title="Payment terms" onClose={onClose}>
      <p>Each order on terms is due this many days after it's placed. Checkout refuses terms orders over the credit limit.</p>
      <div className="fields">
        <TextField type="number" label="Net days" min="1" max="365" inputmode="numeric" value={days} onChange={setDays} />
        <TextField type="number" label="Credit limit" hint="Required. 0 means no credit." min="0" step="0.01" inputmode="decimal" value={limit} onChange={setLimit} />
      </div>
      {lowering ? <TextArea label="Reasons for the lower limit" hint={noticeHint(data)} value={reason} onChange={setReason} /> : null}
      <div className="row">
        <SwellButton size="small" disabled={!days || limit === "" || (lowering && !reason.trim())} onClick={() => onSave({ net_days: Number(days), credit_limit: Number(limit), ...(lowering ? { reason } : {}) })}>
          {lowering ? "Save and send notice" : "Save terms"}
        </SwellButton>
        <SwellButton size="small" variant="secondary" appearance="plain" onClick={onClose}>
          Cancel
        </SwellButton>
      </div>
    </Dialog>
  );
}

function RemoveTermsDialog({ open, onClose, data, onRemove }: { open: boolean; onClose: () => void; data: Detail; onRemove: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  useEffect(() => {
    if (open) setReason("");
  }, [open]);
  return (
    <Dialog open={open} title="Remove payment terms" onClose={onClose}>
      <p>New orders from {data.company.name} are paid at checkout. Invoices already open on terms stay due on their due dates.</p>
      <div className="fields">
        <TextArea label="Reasons" hint={noticeHint(data)} value={reason} onChange={setReason} />
      </div>
      <div className="row">
        <SwellButton size="small" variant="destructive" disabled={!reason.trim()} onClick={() => onRemove(reason)}>
          Remove terms and send notice
        </SwellButton>
        <SwellButton size="small" variant="secondary" appearance="plain" onClick={onClose}>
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
      <p className="muted">Split one payment across invoices. A partial amount leaves the rest open. Select an amount owed to pay it in full.</p>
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
                <td className="nowrap">
                  <strong>{i.invoice_number}</strong>
                  {i.days_late > 0 && <span className="sub warn">{late(i.days_late)}</span>}
                </td>
                <td className="num">
                  <button type="button" className="link" onClick={() => setAmounts({ ...amounts, [i.id]: String(i.owed) })} aria-label={`Pay all of ${i.invoice_number}`}>
                    {money(i.owed, i.currency)}
                  </button>
                </td>
                <td className="num">
                  <input className="cell-input" type="number" min="0" step="0.01" inputMode="decimal" placeholder="0.00" aria-label={`Amount for ${i.invoice_number}`} value={amounts[i.id] ?? ""} onChange={(e) => setAmounts({ ...amounts, [i.id]: e.currentTarget.value })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="fields">
        <DateField label="Received" value={date} onChange={setDate} />
        <TextField label="Method" value={method} onChange={setMethod} />
      </div>
      <TextField label="Reference (optional)" placeholder="Check number, transfer ID" value={reference} onChange={setReference} />
      <div className="row">
        <SwellButton
          size="small"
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
          {total > 0 ? `Record ${money(total)}` : "Record payment"}
        </SwellButton>
        <SwellButton size="small" variant="secondary" appearance="plain" onClick={onClose}>
          Cancel
        </SwellButton>
      </div>
    </Dialog>
  );
}

const valueOf = (e: { currentTarget: unknown }) => (e.currentTarget as { value: string }).value;

function CompanyDetails({ company, reps, onSave }: { company: Record<string, any>; reps: Detail["reps"]; onSave: (body: Record<string, unknown>, done: string) => void }) {
  const [group, setGroup] = useState(company.group || "");
  const [notes, setNotes] = useState(company.notes || "");
  const [email, setEmail] = useState(company.contact_email || "");
  const [rep, setRep] = useState(company.rep_id || "");
  return (
    <>
      <TextField label="Customer group" hint="Its buyers move to this group and get its prices." value={group} onChange={setGroup} />
      <TextField label="Contact email" type="email" hint="Terms and reminder emails go here." value={email} onChange={setEmail} />
      {reps.length > 0 ? (
        <SwellSelect size="small" label="Sales rep" hint="The buyers' contact, emailed about this company's quote requests and overdue invoices." value={rep} onChange={(e) => setRep(valueOf(e))}>
          <SwellSelectOption value="">No sales rep</SwellSelectOption>
          {reps.map((r) => (
            <SwellSelectOption key={r.id} value={r.id} hint={r.email}>
              {r.name}
            </SwellSelectOption>
          ))}
        </SwellSelect>
      ) : (
        <p className="small muted">
          Sales rep: add your reps under <a href="/reps">Sales reps</a> to choose one here.
        </p>
      )}
      <TextArea label="Internal notes" value={notes} onChange={setNotes} />
      <div>
        <SwellButton size="small" variant="secondary" appearance="outline" onClick={() => onSave({ group, notes, contact_email: email, ...(reps.length ? { rep_id: rep || null } : {}) }, "Saved.")}>
          Save details
        </SwellButton>
      </div>
    </>
  );
}

// The company's EU or UK VAT number, checked in VIES when saved (VIES can take a few seconds)
function VatNumber({ company, onSave }: { company: Record<string, any>; onSave: (body: Record<string, unknown>, done: string) => Promise<boolean> }) {
  const [vat, setVat] = useState(company.vat_number || "");
  const [busy, setBusy] = useState(false);
  const changed = vat.trim().toUpperCase().replace(/[\s.\-/]/g, "") !== (company.vat_number || "");
  const send = async (body: Record<string, unknown>, done: string) => {
    setBusy(true);
    await onSave(body, done);
    setBusy(false);
  };
  return (
    <>
      <TextField label="VAT number" hint="With its country code, like DE123456789. Checked in VIES, the EU's VAT register, when you save it. Its buyers' accounts get it too." value={vat} onChange={setVat} />
      {!changed && <VatStatus record={company} />}
      <div className="row">
        {changed ? (
          <SwellButton size="small" variant="secondary" appearance="outline" loading={busy} onClick={() => send({ vat_number: vat }, vat.trim() ? "VAT number saved." : "VAT number removed.")}>
            {vat.trim() ? "Save and check" : "Remove VAT number"}
          </SwellButton>
        ) : company.vat_number && company.vat_status !== "not_checked" ? (
          <SwellButton size="small" variant="secondary" appearance="outline" loading={busy} onClick={() => send({ vat_number: company.vat_number }, "Checked in VIES.")}>
            Check again in VIES
          </SwellButton>
        ) : null}
      </div>
    </>
  );
}

function Exemption({ company, onSave }: { company: Record<string, any>; onSave: (body: Record<string, unknown>, done: string) => void }) {
  const cert = company.certificate || {};
  const [permit, setPermit] = useState(cert.permit || "");
  const [states, setStates] = useState(cert.states || "");
  const [expires, setExpires] = useState(cert.expires ? String(cert.expires).slice(0, 10) : "");
  const expired = cert.expires && Date.parse(cert.expires) < Date.now();
  return (
    <>
      <p className="muted">{company.tax_exempt ? "Orders from this company aren't taxed." : "Orders are taxed as usual. Exemption needs a certificate on file."}</p>
      <TextField label="Certificate or permit number" value={permit} onChange={setPermit} />
      <div className="fields">
        <TextField label="States or regions" placeholder="CA, NV" value={states} onChange={setStates} />
        <DateField label="Expires" value={expires} onChange={setExpires} />
      </div>
      {expired && (
        <SwellStatus type="danger" size="small" appearance="plain">
          This certificate has expired.
        </SwellStatus>
      )}
      <div className="row">
        <SwellButton size="small" variant="secondary" appearance="outline" onClick={() => onSave({ certificate: { permit, states, expires } }, "Certificate saved.")}>
          Save certificate
        </SwellButton>
        <SwellButton
          size="small"
          variant={company.tax_exempt ? "secondary" : undefined}
          appearance={company.tax_exempt ? "plain" : "filled"}
          disabled={!company.tax_exempt && !cert.permit}
          onClick={() => onSave({ tax_exempt: !company.tax_exempt }, company.tax_exempt ? "Tax exemption turned off." : "Tax exempt: orders aren't taxed.")}
        >
          {company.tax_exempt ? "Turn off exemption" : "Mark tax exempt"}
        </SwellButton>
      </div>
      <p className="small muted">Upload the certificate's file on the company's record in the dashboard.</p>
    </>
  );
}
