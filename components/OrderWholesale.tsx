import { useEffect, useState } from 'preact/hooks';
import type { ComponentProps } from '@swell/apps-sdk/components';
import { Btn, call, date, Input, Line, money, stack } from './shared';

// The Wholesale card in an order's sidebar: its company, PO, quote, invoice and terms, what's owed and when it's
// due, with Record payment and Send reminder.
export const config = {
  description: "An order's company, PO, quote, invoice and payment terms, in its sidebar",
  ui: true,
};

interface Context { record?: { id?: string } }
interface Summary {
  wholesale: boolean;
  order?: { id: string; number: string; currency: string; paid: boolean };
  company?: { id: string; name: string } | null;
  po_number?: string | null;
  quote?: { id: string; number: string | null } | null;
  terms?: boolean;
  net_days?: number | null;
  date_due?: string | null;
  days_late?: number;
  owed?: number;
  invoice_number?: string | null;
}

export default function OrderWholesale({ context, fetch }: ComponentProps<unknown, Context>) {
  const id = context?.record?.id;
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [paying, setPaying] = useState(false);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('Check');
  const [reference, setReference] = useState('');
  const load = () => {
    if (id) call<Summary>(fetch, `/orders/${id}`).then(setData, (e: Error) => setError(e.message));
  };
  useEffect(load, [fetch, id]);

  if (!id) return null;
  if (error) return <swell-status type="danger">{error}</swell-status>;
  if (!data) return <swell-skeleton />;
  if (!data.wholesale) return <swell-text type="caption">Not a wholesale order.</swell-text>;
  const currency = data.order?.currency || 'USD';
  const run = async (work: () => Promise<string>) => {
    setError('');
    try {
      setMessage(await work());
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div style={stack}>
      {message && <swell-status type="success">{message}</swell-status>}
      {data.company && <Line label="Company">{data.company.name}</Line>}
      {data.po_number && <Line label="PO number">{data.po_number}</Line>}
      {data.quote && <Line label="Quote">{data.quote.number}</Line>}
      {data.terms && (
        <>
          <Line label="Invoice">{data.invoice_number}</Line>
          <Line label="Terms">Net {data.net_days}</Line>
          <Line label="Due">
            {date(data.date_due)}
            {data.days_late ? ` · ${data.days_late} days late` : ''}
          </Line>
          <Line label="Owed">{money(data.owed, currency)}</Line>
          {(data.owed ?? 0) > 0 && !paying && (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <Btn size="small" onClick={() => { setAmount(String(data.owed)); setPaying(true); }}>
                Record payment
              </Btn>
              <Btn
                size="small"
                variant="secondary"
                appearance="outline"
                onClick={() => run(async () => `Reminder sent to ${(await call<{ to: string }>(fetch, '/invoices/remind', { order_id: id })).to}.`)}
              >
                Send reminder
              </Btn>
            </div>
          )}
          {paying && (
            <div style={{ display: 'grid', gap: '8px' }}>
              <Input label="Amount" type="number" value={amount} onValue={setAmount} />
              <Input label="Method" value={method} onValue={setMethod} />
              <Input label="Reference" value={reference} onValue={setReference} />
              <div style={{ display: 'flex', gap: '8px' }}>
                <Btn
                  size="small"
                  onClick={() =>
                    run(async () => {
                      await call(fetch, '/invoices/payment', { allocations: [{ order_id: id, amount: Number(amount) }], date: new Date().toISOString().slice(0, 10), method, reference });
                      setPaying(false);
                      return 'Payment recorded.';
                    })
                  }
                >
                  Record {money(Number(amount) || 0, currency)}
                </Btn>
                <Btn size="small" appearance="plain" onClick={() => setPaying(false)}>
                  Cancel
                </Btn>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
