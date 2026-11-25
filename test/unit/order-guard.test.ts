import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import orderGuard, { config } from '../../functions/order-guard';
import { fakeSwell, ids, requestFor, settingsWith, type FakeOptions, type Rec } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const QUOTES = 'apps/wholesale/quotes';
const member = (app: Rec = {}) => ({ id: ids.account, group: 'trade', email: 'b@harbor.com', $app: { wholesale: { net_days: 30, credit_limit: 5000, ...app } } });
const order = (over: Rec = {}) => ({
  cart_id: ids.cart, account_id: ids.account, guest: false, currency: 'USD', sub_total: 800, grand_total: 820,
  billing: { method: 'card' }, metadata: {}, ...over,
});
const openOrder = (id: string, owed: number) => ({ id, account_id: ids.account, grand_total: owed, payment_balance: -owed, paid: false, canceled: false, $app: { wholesale: { terms: true } } });

function guard(data: Rec, options: FakeOptions & { account?: Rec | null } = {}) {
  const { account = member(), ...rest } = options;
  const fake = fakeSwell({ settings: settingsWith(), ...rest, db: { accounts: account ? [account] : [], ...rest.db } });
  return { fake, run: () => orderGuard(requestFor(fake, data)) };
}
async function rejection(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (err) {
    const e = err as { code?: string; status?: number; message?: string };
    return { code: e.code, status: e.status, message: e.message };
  }
  throw new Error('expected a rejection');
}

describe('order-guard (before:order.created)', () => {
  it('runs on storefront checkouts only: not drafts, with a cart ($ne: null)', () => {
    expect(config.model).toEqual({ events: ['before:order.created'], conditions: { draft: { $ne: true }, cart_id: { $ne: null } } });
  });

  it('skips drafts and orders without a cart in code too, without a read', async () => {
    for (const data of [order({ draft: true }), order({ cart_id: null }), order({ cart_id: undefined })]) {
      const { fake, run } = guard(data);
      expect(await run()).toBeUndefined();
      expect(fake.calls).toEqual([]);
    }
  });

  it('the gate: refuses a non-member, a guest checkout under a member\'s email, and an account that can\'t be read', async () => {
    const nonMember = guard(order(), { account: { id: ids.account, group: 'retail' } });
    expect(await rejection(nonMember.run())).toEqual({ code: 'wholesale_not_approved', status: 403, message: expect.stringMatching(/approved business customers only/) });
    const guestCheckout = guard(order({ guest: true }));
    expect((await rejection(guestCheckout.run())).code).toBe('wholesale_not_approved');
    const unreadable = guard(order(), { fail: (m, url) => (url.startsWith('/accounts/') ? new Error('timeout') : null) });
    expect((await rejection(unreadable.run())).code).toBe('wholesale_not_approved'); // fails closed while the gate is on
    const noAccount = guard(order(), { account: null });
    expect((await rejection(noAccount.run())).code).toBe('wholesale_not_approved');
  });

  it('gate off: any customer may order; an unreadable account only means no terms', async () => {
    const settings = settingsWith({ access: { gate_mode: 'off' } });
    expect(await guard(order(), { settings, account: { id: ids.account, group: 'retail' } }).run()).toBeUndefined();
    const unreadable = guard(order({ billing: { method: 'net_terms' } }), { settings, fail: (m, url) => (url.startsWith('/accounts/') ? new Error('timeout') : null) });
    expect(await unreadable.run()).toBeUndefined(); // the order goes through as an ordinary unpaid order, without terms
  });

  it('the group\'s minimum order: a 422 that names it; from the cart when the order has no totals yet', async () => {
    const settings = settingsWith({ terms: { minimums: [{ group: 'trade', amount: 150 }] } });
    expect(await rejection(guard(order({ sub_total: 120, grand_total: 130 }), { settings }).run())).toEqual({
      code: 'wholesale_minimum_order', status: 422,
      message: 'Orders for your account start at $150.00 before shipping and tax. Add $30.00 more to check out.',
    });
    expect(await guard(order({ sub_total: 150 }), { settings }).run()).toBeUndefined();
    const fromCart = guard(order({ sub_total: undefined, grand_total: undefined }), { settings, db: { carts: [{ id: ids.cart, sub_total: 99, grand_total: 110 }] } });
    expect((await rejection(fromCart.run())).message).toMatch(/start at \$150\.00/);
    // no readable totals: the minimum is skipped
    const unknown = guard(order({ sub_total: undefined, grand_total: undefined }), { settings, fail: (m, url) => (url.startsWith('/carts/') ? new Error('down') : null) });
    expect(await unknown.run()).toBeUndefined();
  });

  it('terms: refuses an account without terms, on hold, or a guest', async () => {
    const terms = { billing: { method: 'net_terms' } };
    expect(await rejection(guard(order(terms), { account: member({ net_days: null }) }).run())).toEqual({
      code: 'wholesale_terms_unavailable', status: 422, message: 'Your account doesn\'t have payment terms. Please choose another payment method.',
    });
    expect((await rejection(guard(order(terms), { account: member({ terms_hold: true }) }).run())).message).toMatch(/paused for your account/);
    const gateOff = settingsWith({ access: { gate_mode: 'off' } });
    expect(await rejection(guard(order({ ...terms, guest: true }), { settings: gateOff }).run())).toEqual({
      code: 'wholesale_terms_unavailable', status: 422, message: 'Sign in to your account to pay on terms.',
    });
  });

  it('terms: refuses an order over the credit limit (credit used from open orders on terms), and no credit at all', async () => {
    const terms = { billing: { method: 'net_terms' }, grand_total: 820 };
    const db = { orders: [openOrder('o1', 3000), openOrder('o2', 1500), { ...openOrder('o3', 999), paid: true }] };
    expect(await rejection(guard(order(terms), { db }).run())).toEqual({
      code: 'wholesale_credit_limit', status: 422,
      message: 'This order is over your credit limit: $500.00 of $5,000.00 is available. Please choose another payment method, or pay open invoices first.',
    });
    expect((await rejection(guard(order(terms), { account: member({ credit_limit: 0 }) }).run())).message).toMatch(/no credit for payment terms/);
    // unreadable open orders: refused, try again (credit is only extended against a known balance)
    const down = guard(order(terms), { fail: (m, url) => (url === '/orders' ? new Error('down') : null) });
    expect((await rejection(down.run())).code).toBe('wholesale_credit_unknown');
  });

  it('terms granted: terms, net days and the due date in the order\'s app fields', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-13T15:00:00.000Z'));
    const { fake, run } = guard(order({ billing: { method: 'net_terms' }, grand_total: 820 }), { db: { orders: [openOrder('o1', 1240)] } });
    expect(await run()).toEqual({ $app: { wholesale: { terms: true, net_days: 30, date_due: '2026-12-13T15:00:00.000Z' } } });
    // no limit: no open orders read
    const unlimited = guard(order({ billing: { method: 'net_terms' } }), { account: member({ credit_limit: null }) });
    expect(await unlimited.run()).toMatchObject({ $app: { wholesale: { terms: true, net_days: 30 } } });
    expect(unlimited.fake.reads('/orders')).toEqual([]);
    expect(fake.reads('/orders')).toHaveLength(1);
  });

  it('copies the PO number (cleaned, at most 60) and the quote only when it\'s this account\'s and this cart its checkout', async () => {
    const po = ` PO-7781\u0007 ${'x'.repeat(80)}`;
    const { run } = guard(order({ metadata: { po_number: po } }));
    expect(await run()).toEqual({ $app: { wholesale: { po_number: `PO-7781 ${'x'.repeat(52)}` } } });

    const quote = { id: ids.quote, number: 'Q-1004', account_id: ids.account, cart_id: ids.cart, status: 'accepted' };
    const own = guard(order({ metadata: { quote_id: ids.quote, quote_number: 'forged' } }), { db: { [QUOTES]: [quote] } });
    expect(await own.run()).toEqual({ $app: { wholesale: { quote_id: ids.quote, quote_number: 'Q-1004' } } });
    const otherCart = guard(order({ metadata: { quote_id: ids.quote } }), { db: { [QUOTES]: [{ ...quote, cart_id: 'c0000000000000000000000f' }] } });
    expect(await otherCart.run()).toBeUndefined();
    const notAnId = guard(order({ metadata: { quote_id: '../orders' } }));
    expect(await notAnId.run()).toBeUndefined();
  });

  it('settings that can\'t be read: no checks, nothing granted, the PO still copied', async () => {
    const { run } = guard(order({ billing: { method: 'net_terms' }, metadata: { po_number: 'PO-1' } }), {
      account: { id: ids.account, group: 'retail' },
      fail: (m, url) => (url === '/settings/wholesale' ? new Error('down') : null),
    });
    expect(await run()).toEqual({ $app: { wholesale: { po_number: 'PO-1' } } });
  });

  it('converts an order in another currency to the store\'s for the limit', async () => {
    // 820 EUR at a rate of 0.5 EUR per USD is 1,640 USD: over the 1,000 left
    const terms = { billing: { method: 'net_terms' }, currency: 'EUR', currency_base: 'USD', currency_rate: 0.5, grand_total: 820 };
    const { run } = guard(order(terms), { account: member({ credit_limit: 1000 }) });
    expect((await rejection(run())).code).toBe('wholesale_credit_limit');
    const small = guard(order({ ...terms, grand_total: 400 }), { account: member({ credit_limit: 1000 }) });
    expect(await small.run()).toMatchObject({ $app: { wholesale: { terms: true } } });
  });
});
