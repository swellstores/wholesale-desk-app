import { useEffect, useState } from 'preact/hooks';
import type { ComponentProps } from '@swell/apps-sdk/components';
import { Badge, Btn, call, date, late, Loading, money, Root, Stat } from './shared/wholesale';

// The Wholesale tab on a customer's page: their company, terms and credit, open invoices and quotes, with the main
// actions; or their latest application. Full details are in Customers › Wholesale.
export const config = {
  description: "A customer's company, payment terms, credit and invoices, in their Wholesale tab",
  ui: true,
};

interface Context { record?: { id?: string } }
interface Summary {
  company: null | {
    company: { id: string; name: string; group: string; terms_hold?: boolean; tax_exempt?: boolean; reminders_paused?: boolean };
    terms: { eligible: boolean; netDays: number | null; limit: number | null; used: number; available: number | null };
    invoices: { id: string; invoice_number: string; owed: number; currency: string; date_due: string | null; days_late: number }[];
    quotes: { id: string; number: string; status: string; total: number | null; currency: string }[];
    members: { id: string; email: string; role: string }[];
  };
  application?: { id: string; company: string; status: string; date_created: string; decline_reason?: string } | null;
}

const QUOTE: Record<string, { label: string; type?: 'success' | 'warning' }> = {
  requested: { label: 'Requested', type: 'warning' },
  quoted: { label: 'Quoted' },
  accepted: { label: 'Accepted', type: 'success' },
  ordered: { label: 'Ordered', type: 'success' },
  declined: { label: 'Declined' },
  expired: { label: 'Expired' },
};

export default function CustomerWholesale({ context, fetch }: ComponentProps<unknown, Context>) {
  const id = context?.record?.id;
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => {
    if (!id) return;
    call<Summary>(fetch, `/customers/${id}`).then(setData, (e: Error) => setError(e.message));
  };
  useEffect(load, [fetch, id]);

  if (!id) return <Root><p class="wd-muted">Save the customer to see their wholesale account.</p></Root>;
  if (!data) return error ? <Root><swell-status type="danger">{error}</swell-status></Root> : <Loading />;

  if (!data.company) {
    const a = data.application;
    return (
      <Root>
        {!a ? (
          <p class="wd-muted">Not a wholesale customer. Approving their application in Customers › Wholesale makes them one.</p>
        ) : (
          <>
            <div class="wd-head">
              <span class="wd-name">{a.company}</span>
              <Badge type={a.status === 'new' ? 'warning' : undefined}>{a.status === 'new' ? 'Application waiting' : a.status === 'declined' ? 'Application declined' : 'Application approved'}</Badge>
            </div>
            <p class="wd-muted">
              Applied {date(a.date_created)}.{a.decline_reason ? ` Reason given: ${a.decline_reason}` : ''}
              {a.status === 'new' ? ' Review it in Customers › Wholesale › Applications.' : ''}
            </p>
          </>
        )}
      </Root>
    );
  }

  const { company, terms, invoices, quotes, members } = data.company;
  const pause = async () => {
    setBusy(true);
    setError('');
    try {
      await call(fetch, `/companies/${company.id}`, { terms_hold: !company.terms_hold });
      setMessage(company.terms_hold ? 'Terms resumed.' : 'Terms paused. Checkout refuses terms for this company.');
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const overdue = invoices.filter((i) => i.days_late > 0);
  const share = terms.limit ? Math.min(100, Math.round((terms.used / terms.limit) * 100)) : null;
  return (
    <Root>
      {error && <swell-status type="danger">{error}</swell-status>}
      {message && <swell-status type="success">{message}</swell-status>}
      <div>
        <div class="wd-head">
          <span class="wd-name">{company.name}</span>
          {company.terms_hold ? <Badge type="warning">Terms paused</Badge> : terms.eligible ? <Badge type="success">Net {terms.netDays}</Badge> : <Badge>No terms</Badge>}
          {company.tax_exempt && <Badge>Tax exempt</Badge>}
        </div>
        <p class="wd-muted wd-small">
          Group {company.group} · {members.length} {members.length === 1 ? 'buyer' : 'buyers'}
        </p>
      </div>
      <div class="wd-stats">
        <Stat label="Credit limit" value={terms.limit === null ? '–' : money(terms.limit)} note={terms.netDays ? `Net ${terms.netDays}` : 'No terms yet'} />
        <Stat label="Used" value={money(terms.used)} note={share === null ? undefined : `${share}% of the limit`}>
          {share !== null && (
            <div class={share >= 80 ? 'wd-meter high' : 'wd-meter'} aria-hidden="true">
              <span style={{ width: `${share}%` }} />
            </div>
          )}
        </Stat>
        <Stat label="Available" value={terms.available === null ? '–' : money(terms.available)} note={company.terms_hold ? 'Paused' : terms.netDays ? 'For new orders on terms' : undefined} />
        <Stat
          label="Overdue"
          warn={overdue.length > 0}
          value={money(overdue.reduce((s, i) => s + i.owed, 0))}
          note={overdue.length ? `${overdue.length} ${overdue.length === 1 ? 'invoice' : 'invoices'}` : 'Nothing late'}
        />
      </div>
      {invoices.length > 0 && (
        <section>
          <h3 class="wd-h">Open invoices</h3>
          <ul class="wd-list">
            {invoices.slice(0, 5).map((i) => (
              <li key={i.id}>
                <span>
                  <strong>{i.invoice_number}</strong>
                  <span class="wd-muted"> · Due {date(i.date_due)}</span>
                  {i.days_late > 0 && <span class="wd-warn"> · {late(i.days_late)}</span>}
                </span>
                <span class="wd-num">{money(i.owed, i.currency)}</span>
              </li>
            ))}
          </ul>
          {invoices.length > 5 && <p class="wd-muted wd-small" style={{ marginTop: '6px' }}>And {invoices.length - 5} more in Customers › Wholesale.</p>}
        </section>
      )}
      {quotes.length > 0 && (
        <section>
          <h3 class="wd-h">Quotes</h3>
          <ul class="wd-list">
            {quotes.slice(0, 5).map((q) => (
              <li key={q.id}>
                <span class="wd-row">
                  <strong>{q.number}</strong>
                  <Badge type={QUOTE[q.status]?.type}>{QUOTE[q.status]?.label ?? q.status}</Badge>
                </span>
                <span class="wd-num">{q.total === null ? <span class="wd-muted">Not priced</span> : money(q.total, q.currency)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div class="wd-row">
        {terms.netDays ? (
          <Btn variant="secondary" appearance="outline" loading={busy} onClick={pause}>
            {company.terms_hold ? 'Resume terms' : 'Pause terms'}
          </Btn>
        ) : null}
        <span class="wd-muted wd-small">Change terms, record payments and edit the company in Customers › Wholesale.</span>
      </div>
    </Root>
  );
}
