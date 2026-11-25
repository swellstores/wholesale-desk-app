import { useEffect, useState } from 'preact/hooks';
import type { ComponentProps } from '@swell/apps-sdk/components';
import { Btn, call, date, grid, Line, money, stack } from './shared';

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

export default function CustomerWholesale({ context, fetch }: ComponentProps<unknown, Context>) {
  const id = context?.record?.id;
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const load = () => {
    if (!id) return;
    call<Summary>(fetch, `/customers/${id}`).then(setData, (e: Error) => setError(e.message));
  };
  useEffect(load, [fetch, id]);

  if (!id) return <swell-text>Save the customer to see their wholesale account.</swell-text>;
  if (error) return <swell-status type="danger">{error}</swell-status>;
  if (!data) return <swell-skeleton />;

  if (!data.company) {
    const a = data.application;
    return (
      <div style={stack}>
        {a ? (
          <swell-text>
            Applied for {a.company} on {date(a.date_created)}: {a.status === 'new' ? 'waiting for review' : a.status}
            {a.decline_reason ? ` (${a.decline_reason})` : ''}.
          </swell-text>
        ) : (
          <swell-text>Not a wholesale customer. Approve an application in Customers › Wholesale to make one.</swell-text>
        )}
      </div>
    );
  }

  const { company, terms, invoices, quotes, members } = data.company;
  const pause = async () => {
    try {
      await call(fetch, `/companies/${company.id}`, { terms_hold: !company.terms_hold });
      setMessage(company.terms_hold ? 'Terms resumed.' : 'Terms paused.');
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const overdue = invoices.filter((i) => i.days_late > 0);
  return (
    <div style={stack}>
      {message && <swell-status type="success">{message}</swell-status>}
      <div style={grid}>
        <Line label="Company">{company.name}</Line>
        <Line label="Group">{company.group}</Line>
        <Line label="Terms">{company.terms_hold ? 'Paused' : terms.eligible ? `Net ${terms.netDays}` : 'None'}</Line>
        <Line label="Credit used / limit">
          {money(terms.used)} / {terms.limit === null ? '–' : money(terms.limit)}
        </Line>
        <Line label="Overdue">{overdue.length ? `${money(overdue.reduce((s, i) => s + i.owed, 0))} (${overdue.length})` : 'None'}</Line>
        <Line label="Tax exempt">{company.tax_exempt ? 'Yes' : 'No'}</Line>
      </div>
      {invoices.length > 0 && (
        <div style={{ display: 'grid', gap: '4px' }}>
          <swell-text type="caption">Open invoices</swell-text>
          {invoices.slice(0, 5).map((i) => (
            <div key={i.id}>
              {i.invoice_number} · {money(i.owed, i.currency)} · due {date(i.date_due)}
              {i.days_late > 0 ? ` · ${i.days_late} days late` : ''}
            </div>
          ))}
        </div>
      )}
      {quotes.length > 0 && (
        <swell-text type="caption">
          Quotes: {quotes.slice(0, 5).map((q) => `${q.number} (${q.status})`).join(', ')}
        </swell-text>
      )}
      <swell-text type="caption">{members.length} {members.length === 1 ? 'buyer' : 'buyers'} in this company</swell-text>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        {terms.netDays ? (
          <Btn size="small" variant="secondary" appearance="outline" onClick={pause}>
            {company.terms_hold ? 'Resume terms' : 'Pause terms'}
          </Btn>
        ) : null}
      </div>
    </div>
  );
}
