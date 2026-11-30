import { useEffect, useState } from 'preact/hooks';
import type { ComponentProps } from '@swell/apps-sdk/components';
import { Badge, Btn, call, date, Input, late, Loading, money, Root } from './shared/wholesale';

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
  const [busy, setBusy] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('Check');
  const [reference, setReference] = useState('');
  const load = () => {
    if (id) call<Summary>(fetch, `/orders/${id}`).then(setData, (e: Error) => setError(e.message));
  };
  useEffect(load, [fetch, id]);

  if (!id) return null;
  if (!data) return error ? <Root><swell-status type="danger">{error}</swell-status></Root> : <Loading />;
  if (!data.wholesale) return <Root><p class="wd-muted wd-small">Not a wholesale order.</p></Root>;
  const currency = data.order?.currency || 'USD';
  const owed = data.owed ?? 0;
  const run = async (name: string, work: () => Promise<string>) => {
    setError('');
    setMessage('');
    setBusy(name);
    try {
      setMessage(await work());
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  };
  return (
    <Root>
      {error && <swell-status type="danger" size="small">{error}</swell-status>}
      {message && <swell-status type="success" size="small">{message}</swell-status>}
      {data.company && (
        <div class="wd-head">
          <span class="wd-name">{data.company.name}</span>
          {data.terms && (owed <= 0 ? <Badge type="success">Paid</Badge> : data.days_late ? <Badge type="danger">Overdue</Badge> : <Badge>Net {data.net_days}</Badge>)}
        </div>
      )}
      <dl class="wd-dl">
        {data.po_number && (
          <>
            <dt>PO number</dt>
            <dd>{data.po_number}</dd>
          </>
        )}
        {data.quote?.number && (
          <>
            <dt>Quote</dt>
            <dd>{data.quote.number}</dd>
          </>
        )}
        {data.terms && (
          <>
            <dt>Invoice</dt>
            <dd>{data.invoice_number}</dd>
            <dt>Terms</dt>
            <dd>Net {data.net_days}</dd>
            <dt>Due</dt>
            <dd>
              {date(data.date_due)}
              {data.days_late && owed > 0 ? <div class="wd-warn wd-small">{late(data.days_late)}</div> : null}
            </dd>
            <dt class="wd-total">Owed</dt>
            <dd class="wd-total wd-num">{money(owed, currency)}</dd>
          </>
        )}
      </dl>
      {data.terms && owed > 0 && !paying && (
        <div class="wd-row">
          <Btn
            onClick={() => {
              setAmount(String(owed));
              setPaying(true);
            }}
          >
            Record payment
          </Btn>
          <Btn
            variant="secondary"
            appearance="outline"
            loading={busy === 'remind'}
            onClick={() => run('remind', async () => `Reminder sent to ${(await call<{ to: string }>(fetch, '/invoices/remind', { order_id: id })).to}.`)}
          >
            Send reminder
          </Btn>
        </div>
      )}
      {paying && (
        <div class="wd-form">
          <Input label="Amount" type="number" min="0" step="0.01" inputmode="decimal" value={amount} onValue={setAmount} />
          <Input label="Method" value={method} onValue={setMethod} />
          <Input label="Reference" optional="(optional)" value={reference} onValue={setReference} />
          <div class="wd-row">
            <Btn
              loading={busy === 'pay'}
              disabled={!(Number(amount) > 0)}
              onClick={() =>
                run('pay', async () => {
                  await call(fetch, '/invoices/payment', { allocations: [{ order_id: id, amount: Number(amount) }], date: new Date().toISOString().slice(0, 10), method, reference });
                  setPaying(false);
                  return 'Payment recorded.';
                })
              }
            >
              {Number(amount) > 0 ? `Record ${money(Number(amount), currency)}` : 'Record payment'}
            </Btn>
            <Btn variant="secondary" appearance="plain" onClick={() => setPaying(false)}>
              Cancel
            </Btn>
          </div>
        </div>
      )}
    </Root>
  );
}
