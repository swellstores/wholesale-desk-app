import { useEffect, useState } from 'preact/hooks';
import type { ComponentProps } from '@swell/apps-sdk/components';
import { call, money } from './shared';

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

export default function ProductTradePrices({ context, fetch }: ComponentProps<unknown, Context>) {
  const id = context?.record?.id;
  const [data, setData] = useState<Prices | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (id) call<Prices>(fetch, `/products/${id}`).then(setData, (e: Error) => setError(e.message));
  }, [fetch, id]);
  if (!id) return <swell-text>Save the product to see its trade prices.</swell-text>;
  if (error) return <swell-status type="danger">{error}</swell-status>;
  if (!data) return <swell-skeleton />;
  const cell = { textAlign: 'left', padding: '6px 8px', borderBottom: '1px solid var(--swell-color-border, #e5e7eb)' } as const;
  const lists = data.price_lists.filter((l) => l.group);
  return (
    <div style={{ display: 'grid', gap: '12px', fontFamily: 'var(--swell-font-family, system-ui, sans-serif)' }}>
      <swell-text>
        Retail {money(data.product.price)}
        {data.product.quantity_min ? ` · minimum ${data.product.quantity_min}` : ''}
        {data.product.quantity_inc ? ` · sold in multiples of ${data.product.quantity_inc}` : ''}
        {data.product.who_can_buy.length ? ` · only ${data.product.who_can_buy.join(', ')} can buy` : ''}
      </swell-text>
      {data.prices.length ? (
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <th style={cell}>Group</th>
              <th style={cell}>From quantity</th>
              <th style={{ ...cell, textAlign: 'right' }}>Price</th>
            </tr>
          </thead>
          <tbody>
            {data.prices.map((p, i) => (
              <tr key={i}>
                <td style={cell}>{p.group || 'Everyone'}</td>
                <td style={cell}>{p.from_quantity}</td>
                <td style={{ ...cell, textAlign: 'right' }}>{money(p.price)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <swell-text type="caption">No group or tier prices on this product yet.</swell-text>
      )}
      {lists.length > 0 && (
        <swell-text type="caption">
          Price lists: {lists.map((l) => `${l.name} (${l.group}${l.discount_percent ? `, ${l.discount_percent}% off` : ''})`).join('; ')}. Edit them in Products › Group prices,
          then apply.
        </swell-text>
      )}
    </div>
  );
}
