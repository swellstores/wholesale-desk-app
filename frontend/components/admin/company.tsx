"use client";

import { useEffect, useState } from "react";
import { SwellButton, SwellSelect, SwellSelectOption, SwellStatus, SwellSwitch } from "@swell/swell-ui/react";
import { CardShapes, Shell } from "./frame";
import { afterShipping, api, Badge, Card, Dash, DateField, Dialog, Failed, formatDate, lateBy, money, plural, Stat, TextArea, TextField, today, useApi, useNotice, useWork, valueOf, VatStatus } from "./shared";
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

// A payment being typed; without a date it's today's
interface Payment { amounts: Record<string, string>; date?: string; method: string; reference: string }
const NO_PAYMENT: Payment = { amounts: {}, method: "Check", reference: "" };

// Ship-to locations the company's admins keep on the storefront; each buyer's address book has a copy
type Location = { id: string; name: string; address1: string; address2?: string; city: string; state?: string; zip?: string; country: string };

const BACK = { href: "/companies", label: "Companies" };
// Who made a change. The dashboard tells an app a store user's id, not their name.
const who = (user?: string) => (!user || user === "dashboard" ? "the dashboard" : user.startsWith("user:") || user === "admin" ? "store staff" : user);

export default function CompanyPage({ id }: { id?: string }) {
  const detail = useApi<Detail>(id ? `/companies/${id}` : null);
  const { data, reload, replace } = detail;
  const notice = useNotice();
  const [dialog, setDialog] = useState<"terms" | "remove" | "pay" | null>(null);
  const [busy, setBusy] = useState("");
  // kept here, so what's typed is still there when the dialog opens again
  const [payment, setPayment] = useState(NO_PAYMENT);
  const ready = Boolean(data?.invoices.length);
  // "Record payment" on the invoices page lands here with #pay
  useEffect(() => {
    if (ready && window.location.hash === "#pay") {
      window.history.replaceState(null, "", window.location.pathname);
      setDialog("pay");
    }
  }, [ready]);
  if (!data) {
    return (
      <Shell title="Company" back={BACK}>
        {detail.error ? (
          <section className="card">
            <Failed of={detail} />
          </section>
        ) : (
          <CardShapes cards={3} />
        )}
      </Shell>
    );
  }
  const c = data.company;
  const t = data.terms;
  const overdue = data.invoices.filter((i) => i.days_late > 0).reduce((s, i) => s + i.owed, 0);
  const share = t.limit ? Math.min(100, Math.round((t.used / t.limit) * 100)) : null;
  const write = async (body: Record<string, unknown>) => replace(await api<Detail>(`/companies/${c.id}`, body));
  // `key` names the button that waits for it
  const save = async (key: string, body: Record<string, unknown>, done: string) => {
    setBusy(key);
    const saved = await notice.run(async () => {
      await write(body);
      return done;
    });
    setBusy("");
    return saved;
  };
  const close = () => setDialog(null);

  return (
    <Shell
      title={c.name}
      back={BACK}
      badges={
        <>
          {c.terms_hold ? <Badge type="warning">Terms paused</Badge> : t.eligible ? <Badge type="success">Net {t.netDays}</Badge> : <Badge>No terms</Badge>}
          {c.tax_exempt && <Badge>Tax exempt</Badge>}
        </>
      }
      actions={ready && <SwellButton onClick={() => setDialog("pay")}>Record payment</SwellButton>}
    >
      {notice.el}
      <dl className="strip">
        <Stat label="Credit limit" value={t.limit === null ? "–" : money(t.limit)} note={t.netDays ? `Net ${t.netDays}` : "No terms yet"} />
        <Stat label="Used" value={money(t.used)} note={share === null ? "Open orders on terms" : `${share}% of the limit`} />
        <Stat label="Available" value={t.available === null ? "–" : money(t.available)} note={c.terms_hold ? "Paused: checkout refuses terms" : t.netDays ? "For new orders on terms" : "No terms yet"} />
        <Stat label="Overdue" value={money(overdue)} late={overdue > 0} note={overdue > 0 ? `Oldest is ${lateBy(Math.max(...data.invoices.map((i) => i.days_late)))}` : "Nothing late"} />
      </dl>

      <div className="split">
        <div className="stack">
          <Card title="Invoices on terms" flush={ready}>
            {!ready ? (
              <p className="muted">No open invoices.</p>
            ) : (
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
                        <span className="sub">Order {i.number}</span>
                      </td>
                      <td className={i.po_number ? "nowrap" : "none"} data-label="PO">
                        {i.po_number || <Dash />}
                      </td>
                      <td className="nowrap" data-label="Due">
                        {i.date_due || !i.due_after_shipping ? formatDate(i.date_due) : <span className="muted">{afterShipping(i.due_after_shipping)}</span>}
                        {i.days_late > 0 && <span className="sub late">{lateBy(i.days_late)}</span>}
                      </td>
                      <td className="num" data-label="Owed">
                        {money(i.owed, i.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <Card title="Payment terms">
            {!data.defaults.terms_method && <SwellStatus type="warning">Choose the terms payment method in the app's settings before giving terms.</SwellStatus>}
            <p>
              {t.netDays
                ? `Orders on terms are due ${plural(t.netDays, "day")} after they're placed, up to ${t.limit === null ? "no set limit" : money(t.limit)} open at a time.`
                : "This company pays at checkout. Give payment terms to let its buyers order now and pay later, up to a credit limit."}
              {c.terms_granted_at && (
                <span className="muted">
                  {" "}
                  Given {formatDate(c.terms_granted_at)} by {who(c.terms_granted_by)}.
                </span>
              )}
            </p>
            <div className="row">
              <SwellButton variant="secondary" disabled={!t.netDays && !data.defaults.terms_method} onClick={() => setDialog("terms")}>
                {t.netDays ? "Change terms" : "Give payment terms"}
              </SwellButton>
              {t.netDays ? (
                <>
                  <SwellButton
                    variant="secondary"
                    loading={busy === "hold"}
                    onClick={() => save("hold", { terms_hold: !c.terms_hold }, c.terms_hold ? "Terms resumed." : "Terms paused. Checkout refuses terms for this company.")}
                  >
                    {c.terms_hold ? "Resume terms" : "Pause terms"}
                  </SwellButton>
                  <SwellButton variant="destructive" appearance="plain" onClick={() => setDialog("remove")}>
                    Remove terms
                  </SwellButton>
                </>
              ) : null}
            </div>
            {t.netDays ? (
              <SwellSwitch
                label="Pause payment reminders"
                hint="For example, while an invoice is disputed."
                checked={Boolean(c.reminders_paused)}
                onChange={async ({ currentTarget }) => {
                  const saved = await save("reminders", { reminders_paused: !c.reminders_paused }, c.reminders_paused ? "Reminders on." : "Reminders paused for this company.");
                  if (!saved) (currentTarget as unknown as { checked: boolean }).checked = Boolean(c.reminders_paused);
                }}
              />
            ) : null}
          </Card>

          <Card title={data.members.length ? `Buyers (${data.members.length})` : "Buyers"}>
            {data.members.length ? (
              <ul className="rows">
                {data.members.map((m) => (
                  <li key={m.id}>
                    <span>
                      <strong>{[m.first_name, m.last_name].filter(Boolean).join(" ") || m.name || m.email}</strong> {m.role === "admin" && <Badge>Company admin</Badge>}
                    </span>
                    <span className="muted">{m.email}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">No buyers.</p>
            )}
          </Card>

          <Card title="Locations">
            {c.locations?.length ? (
              <ul className="rows">
                {(c.locations as Location[]).map((l) => (
                  <li key={l.id}>
                    <strong>{l.name}</strong>
                    <span className="muted">{[l.address1, l.address2, l.city, l.state, l.zip, l.country].filter(Boolean).join(", ")}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">No locations. The company's admins add them from their account page, with the Your company block.</p>
            )}
          </Card>

          <Card title="Quotes" flush={data.quotes.length > 0}>
            {data.quotes.length ? (
              <table className="data">
                <thead>
                  <tr>
                    <th>Quote</th>
                    <th>Requested</th>
                    <th className="num">Quoted</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.quotes.map((q) => (
                    <tr key={q.id}>
                      <td>
                        <a className="rowlink" href={`/quotes/${q.id}`}>
                          {q.number}
                        </a>
                      </td>
                      <td className="nowrap" data-label="Requested">
                        {formatDate(q.date_created)}
                      </td>
                      <td className="num" data-label="Quoted">
                        {q.total === null ? <span className="muted">Not priced</span> : money(q.total, q.currency)}
                      </td>
                      <td>
                        <Badge type={QUOTE_STATUS[q.status]?.type}>{QUOTE_STATUS[q.status]?.label ?? q.status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="muted">No quotes.</p>
            )}
          </Card>
        </div>

        <div className="stack">
          <Card title="Details">
            <CompanyDetails company={c} reps={data.reps} busy={busy} onSave={save} />
          </Card>
          <Card title="Tax exemption" actions={c.tax_exempt ? <Badge type="success">Exempt</Badge> : undefined}>
            <Exemption company={c} busy={busy} onSave={save} />
          </Card>
          {(data.vat.enabled || c.vat_number) && (
            <Card title="VAT number">
              <VatNumber company={c} busy={busy} onSave={save} />
            </Card>
          )}
          <Card title="Changes">
            {c.log.length ? (
              <ol className="changes">
                {c.log.map((l, i) => (
                  <li key={i}>
                    {l.change}
                    <span className="muted small" title={l.user}>
                      {formatDate(l.date)} · {who(l.user)}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted">No changes yet.</p>
            )}
          </Card>
        </div>
      </div>

      {dialog === "terms" && (
        <TermsDialog
          data={data}
          onClose={close}
          onSave={async (body) => {
            await write(body);
            close();
            notice.say(body.reason ? "Terms saved. The business gets your reasons by email." : "Terms saved. The company's contact gets an email the first time terms are given.");
          }}
        />
      )}
      {dialog === "remove" && (
        <RemoveTermsDialog
          data={data}
          onClose={close}
          onRemove={async (reason) => {
            await write({ net_days: null, ...(data.credit_notices ? { reason } : {}) });
            close();
            notice.say(data.credit_notices ? "Terms removed. The business gets your reasons by email." : "Terms removed.");
          }}
        />
      )}
      {dialog === "pay" && (
        <PaymentDialog
          invoices={data.invoices}
          payment={payment}
          onChange={(changes) => setPayment((p) => ({ ...p, ...changes }))}
          onClose={close}
          onDone={() => {
            close();
            setPayment(NO_PAYMENT);
            reload();
            notice.say("Payment recorded.");
          }}
        />
      )}
    </Shell>
  );
}

// The notice a lower limit or removed terms sends, when credit decision notices are on
const noticeHint = (data: Detail) => `Sent to ${data.company.contact_email || "the company's contact email"} with the Equal Credit Opportunity Act notice. The decision is kept.`;

function TermsDialog({ data, onClose, onSave }: { data: Detail; onClose: () => void; onSave: (body: Record<string, unknown>) => Promise<void> }) {
  const [days, setDays] = useState(String(data.terms.netDays || data.defaults.net_days));
  const [limit, setLimit] = useState(data.terms.limit === null ? "" : String(data.terms.limit));
  const [reason, setReason] = useState("");
  const work = useWork();
  // a lower limit on existing terms is a credit decision: reasons go to the business
  const lowering = Boolean(data.credit_notices && data.terms.netDays && data.terms.limit !== null && limit !== "" && Number(limit) < data.terms.limit);
  return (
    <Dialog
      title={data.terms.netDays ? "Change payment terms" : "Give payment terms"}
      onClose={onClose}
      busy={work.busy}
      problem={work.problem}
      foot={
        <SwellButton
          loading={work.busy}
          disabled={!days || limit === "" || (lowering && !reason.trim())}
          onClick={() => work.run(() => onSave({ net_days: Number(days), credit_limit: Number(limit), ...(lowering ? { reason } : {}) }))}
        >
          {lowering ? "Save and send notice" : "Save terms"}
        </SwellButton>
      }
    >
      <p className="muted">Each order on terms is due this many days after it's placed. Checkout refuses terms orders over the credit limit.</p>
      <div className="fields">
        <TextField type="number" label="Net days" min="1" max="365" inputmode="numeric" value={days} onChange={setDays} />
        <TextField type="number" label="Credit limit" hint="0 means no credit." min="0" step="0.01" inputmode="decimal" value={limit} onChange={setLimit} />
      </div>
      {lowering ? <TextArea label="Reasons for the lower limit" hint={noticeHint(data)} value={reason} onChange={setReason} /> : null}
    </Dialog>
  );
}

function RemoveTermsDialog({ data, onClose, onRemove }: { data: Detail; onClose: () => void; onRemove: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState("");
  const work = useWork();
  return (
    <Dialog
      title="Remove payment terms?"
      onClose={onClose}
      busy={work.busy}
      problem={work.problem}
      foot={
        <SwellButton variant="destructive" loading={work.busy} disabled={Boolean(data.credit_notices) && !reason.trim()} onClick={() => work.run(() => onRemove(reason))}>
          {data.credit_notices ? "Remove terms and send notice" : "Remove terms"}
        </SwellButton>
      }
    >
      <p>New orders from {data.company.name} are paid at checkout. Invoices already open on terms stay due on their due dates.</p>
      {data.credit_notices && <TextArea label="Reasons" hint={noticeHint(data)} value={reason} onChange={setReason} />}
    </Dialog>
  );
}

function PaymentDialog({ invoices, payment, onChange, onClose, onDone }: { invoices: Invoice[]; payment: Payment; onChange: (changes: Partial<Payment>) => void; onClose: () => void; onDone: () => void }) {
  const { amounts, date = today(), method, reference } = payment;
  const pay = (i: Invoice, amount: string) => onChange({ amounts: { ...amounts, [i.id]: amount } });
  const work = useWork();
  const paid = invoices.filter((i) => Number(amounts[i.id]) > 0);
  const total = paid.reduce((s, i) => s + Number(amounts[i.id]), 0);
  return (
    <Dialog
      title="Record payment"
      onClose={onClose}
      busy={work.busy}
      problem={work.problem}
      foot={
        <SwellButton
          loading={work.busy}
          disabled={!paid.length}
          onClick={() =>
            work.run(async () => {
              await api("/invoices/payment", { allocations: paid.map((i) => ({ order_id: i.id, amount: Number(amounts[i.id]) })), date, method, reference });
              onDone();
            })
          }
        >
          {paid.length ? `Record ${money(total, paid[0]!.currency)}` : "Record payment"}
        </SwellButton>
      }
    >
      <p className="muted">Split one payment across invoices. A partial amount leaves the rest open. Select an amount owed to pay it in full.</p>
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
              <td>
                {i.invoice_number}
                {i.days_late > 0 && <span className="sub late">{lateBy(i.days_late)}</span>}
              </td>
              <td className="num" data-label="Owed">
                <button type="button" className="link" onClick={() => pay(i, String(i.owed))} aria-label={`Pay all of ${i.invoice_number}: ${money(i.owed, i.currency)}`}>
                  {money(i.owed, i.currency)}
                </button>
              </td>
              <td className="num">
                <input className="cell-input" type="number" min="0" step="0.01" inputMode="decimal" placeholder="0.00" aria-label={`Amount for ${i.invoice_number}`} value={amounts[i.id] ?? ""} onChange={(e) => pay(i, e.currentTarget.value)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="fields">
        <DateField label="Received" value={date} onChange={(v) => onChange({ date: v })} />
        <TextField label="Method" value={method} onChange={(v) => onChange({ method: v })} />
      </div>
      <TextField label="Reference" optional="Optional" placeholder="Check number, transfer ID" value={reference} onChange={(v) => onChange({ reference: v })} />
    </Dialog>
  );
}

type Part = { company: Record<string, any>; busy: string; onSave: (key: string, body: Record<string, unknown>, done: string) => Promise<boolean> };

function CompanyDetails({ company, reps, busy, onSave }: Part & { reps: Detail["reps"] }) {
  const [group, setGroup] = useState(company.group || "");
  const [notes, setNotes] = useState(company.notes || "");
  const [email, setEmail] = useState(company.contact_email || "");
  const [rep, setRep] = useState(company.rep_id || "");
  const changed = group !== (company.group || "") || notes !== (company.notes || "") || email !== (company.contact_email || "") || rep !== (company.rep_id || "");
  return (
    <>
      <TextField label="Customer group" hint="Its buyers move to this group and get its prices." value={group} onChange={setGroup} />
      <TextField label="Contact email" type="email" hint="Terms and reminder emails go here." value={email} onChange={setEmail} />
      {reps.length > 0 ? (
        <SwellSelect label="Sales rep" hint="The buyers' contact, emailed about this company's quote requests and overdue invoices." value={rep} onChange={(e) => setRep(valueOf(e))}>
          <SwellSelectOption value="">No sales rep</SwellSelectOption>
          {reps.map((r) => (
            <SwellSelectOption key={r.id} value={r.id} hint={r.email}>
              {r.name}
            </SwellSelectOption>
          ))}
        </SwellSelect>
      ) : (
        <p className="muted">
          Sales rep: add your reps under <a href="/reps">Sales reps</a> to choose one here.
        </p>
      )}
      <TextArea label="Internal notes" value={notes} onChange={setNotes} />
      <div>
        <SwellButton
          variant="secondary"
          loading={busy === "details"}
          disabled={!changed}
          onClick={() => onSave("details", { group, notes, contact_email: email, ...(reps.length ? { rep_id: rep || null } : {}) }, "Saved.")}
        >
          Save details
        </SwellButton>
      </div>
    </>
  );
}

// The company's EU or UK VAT number, checked in VIES when saved (VIES can take a few seconds)
function VatNumber({ company, busy, onSave }: Part) {
  const [vat, setVat] = useState(company.vat_number || "");
  const changed = vat.trim().toUpperCase().replace(/[\s.\-/]/g, "") !== (company.vat_number || "");
  return (
    <>
      <TextField label="VAT number" hint="With its country code, like DE123456789. Checked in VIES, the EU's VAT register, when you save it. Its buyers' accounts get it too." value={vat} onChange={setVat} />
      {!changed && <VatStatus record={company} />}
      <div className="row">
        {changed ? (
          <SwellButton variant="secondary" loading={busy === "vat"} onClick={() => onSave("vat", { vat_number: vat }, vat.trim() ? "VAT number saved." : "VAT number removed.")}>
            {vat.trim() ? "Save and check" : "Remove VAT number"}
          </SwellButton>
        ) : company.vat_number && company.vat_status !== "not_checked" ? (
          <SwellButton variant="secondary" loading={busy === "vat"} onClick={() => onSave("vat", { vat_number: company.vat_number }, "Checked in VIES.")}>
            Check again in VIES
          </SwellButton>
        ) : null}
      </div>
    </>
  );
}

function Exemption({ company, busy, onSave }: Part) {
  const cert = company.certificate || {};
  const saved = { permit: cert.permit || "", states: cert.states || "", expires: cert.expires ? String(cert.expires).slice(0, 10) : "" };
  const [permit, setPermit] = useState(saved.permit);
  const [states, setStates] = useState(saved.states);
  const [expires, setExpires] = useState(saved.expires);
  const changed = permit !== saved.permit || states !== saved.states || expires !== saved.expires;
  const expired = cert.expires && Date.parse(cert.expires) < Date.now();
  return (
    <>
      <p className="muted">{company.tax_exempt ? "Orders from this company aren't taxed." : "Orders are taxed as usual. Exemption needs a certificate on file."}</p>
      <TextField label="Certificate or permit number" value={permit} onChange={setPermit} />
      <div className="fields">
        <TextField label="States or regions" placeholder="CA, NV" value={states} onChange={setStates} />
        <DateField label="Expires" value={expires} onChange={setExpires} />
      </div>
      {expired && <p className="late">This certificate has expired.</p>}
      <div className="row">
        <SwellButton variant="secondary" loading={busy === "certificate"} disabled={!changed} onClick={() => onSave("certificate", { certificate: { permit, states, expires } }, "Certificate saved.")}>
          Save certificate
        </SwellButton>
        <SwellButton
          variant="secondary"
          appearance={company.tax_exempt ? "plain" : undefined}
          loading={busy === "exempt"}
          disabled={!company.tax_exempt && !cert.permit}
          onClick={() => onSave("exempt", { tax_exempt: !company.tax_exempt }, company.tax_exempt ? "Tax exemption turned off." : "Tax exempt: orders aren't taxed.")}
        >
          {company.tax_exempt ? "Turn off exemption" : "Mark tax exempt"}
        </SwellButton>
      </div>
      <p className="muted small">Upload the certificate's file on the company's record in the dashboard.</p>
    </>
  );
}
