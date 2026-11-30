import { useEffect, useState } from 'preact/hooks';
import type { ComponentProps } from '@swell/apps-sdk/components';
import { Badge, call, Loading, money, Root, Stat } from './shared/wholesale';

// The Trade prices tab on a product's page: its price for each customer group and quantity tier (from its own price
// rules, as checkout prices it), its minimum and case size, and who can buy it.
export const config = {
  description: "A product's prices by customer group and quantity, in its Trade prices tab",
  ui: true,
};

interface Context { record?: { id?: string } }
interface Prices {
  product: { id: string; name: string; sku?: string; price: number; quantity_min: number | null; quantity_inc: number | null; who_can_buy: string[] };
  prices: { group: string | null; from_quantity: number; price: number }[];
  price_lists: { id: string; name: string; group: string; discount_percent?: number; status?: string }[];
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
        <Stat label="Who can buy" value={p.who_can_buy.length ? p.who_can_buy.join(', ') : 'Everyone'} />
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
