import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import orderGuard from '../../functions/order-guard';
import { buyableBy, checkQuickOrder, onlyGroupsOf, unbuyable } from '../../functions/lib/quick-order';
import { productPrices, saveWhoCanBuy } from '../../frontend/lib/admin';
import { buyerDb, fakeSwell, ids, requestFor, settingsWith, type Rec } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const P1 = 'f00000000000000000000001';
const P2 = 'f00000000000000000000002';
const P3 = 'f00000000000000000000003';
const limited = (groups: string[] | undefined, over: Rec = {}) => ({
  active: true, purchase_options: { standard: { active: true, price: 20, ...(groups ? { account_groups: groups } : {}) } }, ...over,
});
const catalog = () => [
  { id: P1, sku: 'ESP-1K', name: 'House espresso', ...limited(['trade', 'distributor']) },
  { id: P2, sku: 'MUG-1', name: 'Mug', ...limited([]) },
  { id: P3, sku: 'BULK-5K', name: 'Bulk beans', ...limited(['distributor']) },
];

describe('Who can buy: Swell\'s rule', () => {
  it('no groups (missing or empty) is everyone; otherwise only those groups, never a guest', () => {
    expect(onlyGroupsOf({})).toEqual([]);
    expect(onlyGroupsOf(limited(undefined))).toEqual([]);
    expect(onlyGroupsOf(limited(['trade', '', 7 as unknown as string]))).toEqual(['trade']);
    expect(buyableBy(limited([]), null)).toBe(true);
    expect(buyableBy(limited(['trade']), 'trade')).toBe(true);
    expect(buyableBy(limited(['trade']), 'retail')).toBe(false);
    expect(buyableBy(limited(['trade']), null)).toBe(false);
    expect(buyableBy(limited(['trade']), undefined)).toBe(false);
  });

  it('quick order: a product limited to other groups "isn\'t available", before its stock is told', () => {
    expect(unbuyable(limited(['distributor'], { stock_tracking: true, stock_status: 'out_of_stock' }), 'trade')).toBe('qo_unavailable');
    expect(unbuyable(limited(['trade']), 'trade')).toBeNull();
  });

  it('quick order check: the buyer\'s group decides each SKU', async () => {
    const fake = fakeSwell({ db: { products: catalog() } });
    const check = await checkQuickOrder(fake.swell, { lines: 'ESP-1K 2\nBULK-5K 1\nMUG-1 1' }, 'trade');
    expect(check.lines.map((l) => l.product_id)).toEqual([P1, P2]);
    expect(check.problems).toEqual([expect.objectContaining({ code: 'qo_unavailable', values: { sku: 'BULK-5K' } })]);
  });
});

describe('Who can buy: the checkout guard', () => {
  const order = (items: Rec[], over: Rec = {}) => ({
    cart_id: ids.cart, account_id: ids.account, guest: false, currency: 'USD', sub_total: 80, grand_total: 80, billing: { method: 'card' }, metadata: {}, items, ...over,
  });
  const run = (data: Rec, db: Record<string, Rec[]> = {}, fail?: (m: string, u: string) => Error | null) => {
    const fake = fakeSwell({ settings: settingsWith(), db: { ...buyerDb(), products: catalog(), ...db }, fail });
    return orderGuard(requestFor(fake, data));
  };
  async function rejection(promise: Promise<unknown>) {
    try {
      await promise;
    } catch (err) {
      const e = err as { code?: string; status?: number; message?: string };
      return { code: e.code, status: e.status, message: e.message };
    }
    throw new Error('expected a rejection');
  }

  it('lets a buyer in the group, and anyone for products open to everyone, check out', async () => {
    await run(order([{ product_id: P1, quantity: 2 }, { product_id: P2, quantity: 1 }]));
    await run(order([{ product_id: P2, quantity: 1 }], { guest: true, account_id: null }));
  });

  it('refuses a buyer outside the groups, naming the products', async () => {
    expect(await rejection(run(order([{ product_id: P3, quantity: 1 }, { product_id: P1, quantity: 1 }])))).toEqual({
      code: 'wholesale_product_limited', status: 422,
      message: '"Bulk beans" isn\'t available to your account. Remove it from your cart to check out.',
    });
  });

  it('refuses a guest, asking them to sign in', async () => {
    const r = await rejection(run(order([{ product_id: P1, quantity: 1 }, { product_id: P3, quantity: 1 }], { guest: true, account_id: null })));
    expect(r.message).toBe('"House espresso" and "Bulk beans" are for approved customers only. Sign in with your approved account, or remove them from your cart to check out.');
  });

  it('reads the lines from the cart when the order has none yet', async () => {
    const r = await rejection(run(order([], { items: undefined }), { carts: [{ id: ids.cart, items: [{ product_id: P3, quantity: 1 }] }] }));
    expect(r.code).toBe('wholesale_product_limited');
  });

  it('products that can\'t be read: not checked; an account that can\'t be read with a limited product: try again', async () => {
    await run(order([{ product_id: P3, quantity: 1 }]), {}, (m, u) => (u === '/products' ? new Error('down') : null));
    const r = await rejection(run(order([{ product_id: P1, quantity: 1 }]), {}, (m, u) => (u.startsWith('/accounts/') ? new Error('down') : null)));
    expect(r.code).toBe('wholesale_account_unknown');
  });

  it('members only still refuses a guest first', async () => {
    const fake = fakeSwell({ settings: settingsWith({ approval: { members_only: true } }), db: { products: catalog() } });
    const r = await rejection(orderGuard(requestFor(fake, order([{ product_id: P3, quantity: 1 }], { guest: true, account_id: null }))));
    expect(r.code).toBe('wholesale_not_approved');
  });
});

describe('Who can buy: the product tab', () => {
  const groups = { settings: [{ id: 'accounts', groups: [{ id: 'trade', name: 'Trade' }, { id: 'distributor', name: 'Distributor' }] }] };
  const backend = (products: Rec[]) => fakeSwell({ db: { ...groups, products } });
  const context = { appId: 'wholesale_desk' } as never;

  it('shows the product\'s groups, the store\'s groups, and whether it can be limited', async () => {
    const fake = backend([{ id: P1, name: 'Espresso', price: 20, ...limited(['trade']) }, { id: P2, name: 'Plan', price: 9 }]);
    const a = await productPrices(fake.swell as never, context, P1);
    expect(a.product).toMatchObject({ who_can_buy: ['trade'], can_limit: true });
    expect(a.customer_groups).toEqual([{ id: 'trade', name: 'Trade' }, { id: 'distributor', name: 'Distributor' }]);
    expect((await productPrices(fake.swell as never, context, P2)).product.can_limit).toBe(false);
  });

  it('writes only the option\'s groups (a dotted $set), keeping its prices', async () => {
    const fake = backend([{ id: P1, ...limited([], { purchase_options: { standard: { active: true, price: 20, prices: [{ account_group: 'trade', price: 16 }] } } }) }]);
    expect(await saveWhoCanBuy(fake.swell as never, P1, { groups: ['trade', 'trade', 'distributor'] })).toEqual({ who_can_buy: ['trade', 'distributor'] });
    expect(fake.writes('/products')).toEqual([expect.objectContaining({ data: { $set: { 'purchase_options.standard.account_groups': ['trade', 'distributor'] } } })]);
    expect(fake.find('products', P1)?.purchase_options.standard).toEqual({ active: true, price: 20, prices: [{ account_group: 'trade', price: 16 }], account_groups: ['trade', 'distributor'] });
    expect(await saveWhoCanBuy(fake.swell as never, P1, { groups: [] })).toEqual({ who_can_buy: [] });
  });

  it('refuses unknown groups, a bad body, and a product without a one-time option; keeps a group removed from Settings', async () => {
    const fake = backend([{ id: P1, ...limited(['old']) }, { id: P2, name: 'Plan' }]);
    await expect(saveWhoCanBuy(fake.swell as never, P1, { groups: ['vip'] })).rejects.toThrow('vip isn\'t a customer group in Settings › Customers.');
    await expect(saveWhoCanBuy(fake.swell as never, P1, { groups: 'trade' })).rejects.toThrow('Choose the customer groups');
    await expect(saveWhoCanBuy(fake.swell as never, P2, { groups: ['trade'] })).rejects.toThrow('no one-time purchase option');
    expect(await saveWhoCanBuy(fake.swell as never, P1, { groups: ['old', 'trade'] })).toEqual({ who_can_buy: ['old', 'trade'] });
  });
});
