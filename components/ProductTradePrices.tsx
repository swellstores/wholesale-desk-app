import { useEffect, useState } from 'preact/hooks';
import type { ComponentProps } from '@swell/apps-sdk/components';
import { Badge, Btn, call, Loading, money, Root, Stat, type Fetch } from './shared/wholesale';

// The Trade prices tab on a product's page: its price for each customer group and quantity tier (from its own price
// rules, as checkout prices it), its minimum and case size, and who can buy it.
export const config = {
  description: "A product's prices by customer group and quantity, in its Trade prices tab",
  ui: true,
};

interface Context { record?: { id?: string } }
interface Prices {
  product: { id: string; name: string; sku?: string; price: number; quantity_min: number | null; quantity_inc: number | null; who_can_buy: string[]; can_limit: boolean };
  prices: { group: string | null; from_quantity: number; price: number }[];
  price_lists: { id: string; name: string; group: string; discount_percent?: number; status?: string }[];
  customer_groups: { id: string; name: string }[];
}

// The model's statuses (models/price-lists.json)
const LIST: Record<string, { label: string; type?: 'success' | 'warning' | 'danger' }> = {
  idle: { label: 'Not applied' },
  queued: { label: 'Queued', type: 'warning' },
  running: { label: 'Applying', type: 'warning' },
  done: { label: 'Applied', type: 'success' },
  failed: { label: 'Failed', type: 'danger' },
};

export default function ProductTradePrices({ context, fetch }: ComponentProps<unknown, Context>) {
  const id = context?.record?.id;
  const [data, setData] = useState<Prices | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (id) call<Prices>(fetch, `/products/${id}`).then(setData, (e: Error) => setError(e.message));
  }, [fetch, id]);
  if (!id) return <Root><p class="wd-muted">Save the product to see its trade prices.</p></Root>;
  if (!data) return error ? <Root><swell-status type="danger">{error}</swell-status></Root> : <Loading />;
  const p = data.product;
  const lists = data.price_lists.filter((l) => l.group);
  const off = (price: number) => (p.price > 0 && price < p.price ? `${Math.round((1 - price / p.price) * 100)}% off` : '');
  return (
    <Root>
      <div class="wd-stats">
        <Stat label="Retail price" value={money(p.price)} />
        <Stat label="Minimum quantity" value={p.quantity_min || 1} />
        <Stat label="Sold in multiples of" value={p.quantity_inc || 1} />
      </div>
      {data.prices.length ? (
        <div class="wd-scroll">
          <table class="wd-table">
            <thead>
              <tr>
                <th scope="col">Customer group</th>
                <th scope="col" class="wd-num">From quantity</th>
                <th scope="col" class="wd-num">Price each</th>
                <th scope="col" class="wd-num">Off retail</th>
              </tr>
            </thead>
            <tbody>
              {data.prices.map((r, i) => (
                <tr key={i}>
                  <td>{r.group || 'Everyone'}</td>
                  <td class="wd-num">{r.from_quantity}</td>
                  <td class="wd-num">
                    <strong>{money(r.price)}</strong>
                  </td>
                  <td class="wd-num wd-muted">{off(r.price) || '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p class="wd-muted">No group or quantity prices on this product yet. Everyone pays the retail price.</p>
      )}
      <WhoCanBuy fetch={fetch} data={data} />
      {lists.length > 0 && (
        <section>
          <h3 class="wd-h">Price lists</h3>
          <ul class="wd-list">
            {lists.map((l) => (
              <li key={l.id}>
                <span>
                  <strong>{l.name}</strong>
                  <span class="wd-muted">
                    {' '}
                    · Group {l.group}
                    {l.discount_percent ? ` · ${l.discount_percent}% off retail` : ''}
                  </span>
                </span>
                <Badge type={LIST[l.status || 'idle']?.type}>{LIST[l.status || 'idle']?.label ?? l.status}</Badge>
              </li>
            ))}
          </ul>
          <p class="wd-muted wd-small" style={{ marginTop: '6px' }}>Edit price lists in Apps › Wholesale › Group prices, then apply them to write these prices.</p>
        </section>
      )}
    </Root>
  );
}

// Who can buy the product: everyone, or only customers in chosen groups (its one-time purchase option's groups)
function WhoCanBuy({ fetch, data }: { fetch: Fetch; data: Prices }) {
  const p = data.product;
  const [saved, setSaved] = useState<string[]>(p.who_can_buy);
  const [only, setOnly] = useState(p.who_can_buy.length > 0);
  const [chosen, setChosen] = useState<string[]>(p.who_can_buy);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  // the store's groups, and any the product is still limited to that were since removed from Settings
  const groups = [...data.customer_groups, ...saved.filter((g) => !data.customer_groups.some((c) => c.id === g)).map((id) => ({ id, name: id }))];
  const nameOf = (id: string) => groups.find((g) => g.id === id)?.name ?? id;
  const next = only ? chosen : [];
  // "Only these groups" with none ticked yet can be saved, to say why it isn't
  const changed = only && !saved.length ? true : next.length !== saved.length || next.some((g) => !saved.includes(g));

  if (!p.can_limit) {
    return (
      <section>
        <h3 class="wd-h">Who can buy</h3>
        <p class="wd-muted">Everyone. This product has no one-time purchase option, so it can't be limited to customer groups.</p>
      </section>
    );
  }
  const save = async () => {
    setError('');
    setMessage('');
    if (only && !chosen.length) return setError('Choose at least one customer group, or Everyone.');
    setBusy(true);
    try {
      const res = await call<{ who_can_buy: string[] }>(fetch, `/products/${p.id}`, { groups: next });
      setSaved(res.who_can_buy);
      setMessage(res.who_can_buy.length ? `Saved. Only customers in ${res.who_can_buy.map(nameOf).join(', ')} can buy it.` : 'Saved. Everyone can buy it.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const toggle = (id: string, on: boolean) => setChosen((c) => (on ? [...c.filter((g) => g !== id), id] : c.filter((g) => g !== id)));
  return (
    <section class="wd-form">
      <swell-radio label="Who can buy" value={only ? 'only' : 'everyone'} onchange={(e: Event) => { setOnly((e.currentTarget as HTMLInputElement).value === 'only'); setMessage(''); }}>
        <swell-radio-option value="everyone">Everyone</swell-radio-option>
        <swell-radio-option value="only" disabled={!groups.length} hint={groups.length ? 'Guests and other customers don\'t see it in your storefront and can\'t check out with it.' : 'Add customer groups in Settings › Customers first.'}>
          Only customers in these groups
        </swell-radio-option>
      </swell-radio>
      {only && (
        <div class="wd-groups" role="group" aria-label="Customer groups that can buy it">
          {groups.map((g) => (
            <swell-checkbox key={g.id} label={g.name.toLowerCase() === g.id.toLowerCase() ? g.name : `${g.name} (${g.id})`} checked={chosen.includes(g.id)} onchange={(e: Event) => { toggle(g.id, (e.currentTarget as HTMLInputElement).checked); setMessage(''); }} />
          ))}
        </div>
      )}
      {error && <swell-status type="danger">{error}</swell-status>}
      {message && <swell-status type="success">{message}</swell-status>}
      <div class="wd-row">
        <Btn variant="primary" loading={busy} disabled={!changed || busy} onClick={save}>Save</Btn>
      </div>
    </section>
  );
}
