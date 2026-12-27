import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import orderGuard, { config } from '../../functions/order-guard';
import { buyerDb, COMPANIES, fakeSwell, ids, requestFor, settingsWith, type FakeOptions, type Rec } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const QUOTES = 'apps/wholesale_desk/quotes';
const P1 = 'f00000000000000000000001';
const P2 = 'f00000000000000000000002';
const order = (over: Rec = {}) => ({
  cart_id: ids.cart, account_id: ids.account, guest: false, currency: 'USD', sub_total: 800, grand_total: 820,
  billing: { method: 'card' }, metadata: {}, ...over,
});
const openOrder = (id: string, owed: number, due?: string) => ({
  id, account_id: ids.account, grand_total: owed, payment_balance: -owed, paid: false, canceled: false,
  $app: { wholesale_desk: { terms: true, company_id: ids.company, ...(due ? { date_due: due } : {}) } },
});
const onTerms = { billing: { method: 'net_terms' } };

// guard(data, { company: {...} | null }): an approved buyer by default (Net 30, $5,000)
function guard(data: Rec, options: FakeOptions & { company?: Rec | null; account?: Rec } = {}) {
  const { company, account, ...rest } = options;
  const base = company === null ? { accounts: [{ id: ids.account, group: 'retail', ...account }] } : buyerDb({ company: company ?? {}, account });
  const fake = fakeSwell({ settings: settingsWith(), ...rest, db: { ...base, ...rest.db } });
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
const membersOnly = settingsWith({ approval: { members_only: true } });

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

  it('an approved buyer\'s order carries the company', async () => {
    expect(await guard(order()).run()).toEqual({ $app: { wholesale_desk: { company_id: ids.company } } });
  });

  it('members only: refuses a customer without a company, a guest checkout, and a buyer that can\'t be read', async () => {
    const retail = guard(order(), { settings: membersOnly, company: null });
    expect(await rejection(retail.run())).toEqual({ code: 'wholesale_not_approved', status: 403, message: expect.stringMatching(/approved business customers only/) });
    expect((await rejection(guard(order({ guest: true }), { settings: membersOnly }).run())).code).toBe('wholesale_not_approved');
    const unreadable = guard(order(), { settings: membersOnly, fail: (m, url) => (url.startsWith('/accounts/') ? new Error('timeout') : null) });
    expect((await rejection(unreadable.run())).code).toBe('wholesale_not_approved'); // fails closed
    expect(await guard(order(), { settings: membersOnly }).run()).toMatchObject({ $app: { wholesale_desk: { company_id: ids.company } } });
  });

  // What Swell sends for every checkout: the order says guest, only its cart says who signed in
  describe('an order Swell marks as a guest\'s', () => {
    const cart = (over: Rec = {}) => ({ carts: [{ id: ids.cart, account_id: ids.account, account_logged_in: true, ...over }] });
    const marked = (over: Rec = {}) => order({ guest: true, account_logged_in: false, ...over });

    it('is the buyer\'s when its cart was signed in: members only, terms and the company', async () => {
      expect(await guard(marked(), { settings: membersOnly, db: cart() }).run()).toEqual({ $app: { wholesale_desk: { company_id: ids.company } } });
      expect(await guard(marked(onTerms), { db: cart() }).run()).toMatchObject({ $app: { wholesale_desk: { terms: true, company_id: ids.company } } });
    });

    it('stays a guest\'s when only the email was typed, or the cart is another account\'s', async () => {
      for (const db of [cart({ account_logged_in: false }), cart({ account_logged_in: undefined }), cart({ account_id: ids.other }), {}]) {
        expect((await rejection(guard(marked(), { settings: membersOnly, db }).run())).code).toBe('wholesale_not_approved');
        expect((await rejection(guard(marked(onTerms), { db }).run())).message).toBe('Sign in to your account to pay on terms.');
      }
    });

    it('whose cart can\'t be read: refused for members only, asked to try again on terms', async () => {
      const fail = (m: string, url: string) => (url.startsWith('/carts/') ? new Error('down') : null);
      expect((await rejection(guard(marked(), { settings: membersOnly, db: cart(), fail }).run())).code).toBe('wholesale_not_approved');
      expect((await rejection(guard(marked(onTerms), { db: cart(), fail }).run())).code).toBe('wholesale_credit_unknown');
      expect(await guard(marked(), { db: cart(), fail }).run()).toBeUndefined();
    });
  });

  it('members only off (the default): anyone may order; an unreadable buyer only means no terms', async () => {
    expect(await guard(order(), { company: null }).run()).toBeUndefined();
    expect(await guard(order({ guest: true })).run()).toBeUndefined();
    const unreadable = guard(order(onTerms), { fail: (m, url) => (url.startsWith('/accounts/') ? new Error('timeout') : null) });
    expect((await rejection(unreadable.run())).code).toBe('wholesale_credit_unknown'); // on terms: try again
    const ordinary = guard(order(), { fail: (m, url) => (url.startsWith('/accounts/') ? new Error('timeout') : null) });
    expect(await ordinary.run()).toBeUndefined();
  });

  it('the group\'s minimum order, after discounts: a 422 that names it and the next step', async () => {
    const settings = settingsWith({ terms: { minimums: [{ group: 'trade', amount: 150 }] } });
    expect(await rejection(guard(order({ sub_total: 120, grand_total: 130 }), { settings }).run())).toEqual({
      code: 'wholesale_minimum_order', status: 422,
      message: 'Orders for your account start at $150.00 before shipping and tax. Add $30.00 more to check out, or request a quote for a smaller order.',
    });
    expect(await guard(order({ sub_total: 150 }), { settings }).run()).toMatchObject({ $app: { wholesale_desk: { company_id: ids.company } } });
    expect((await rejection(guard(order({ sub_total: 160, discount_total: 20 }), { settings }).run())).code).toBe('wholesale_minimum_order');
    const fromCart = guard(order({ sub_total: undefined, grand_total: undefined }), { settings, db: { carts: [{ id: ids.cart, sub_total: 99, grand_total: 110 }] } });
    expect((await rejection(fromCart.run())).message).toMatch(/start at \$150\.00/);
    // no readable totals: the minimum is skipped
    const unknown = guard(order({ sub_total: undefined, grand_total: undefined }), { settings, fail: (m, url) => (url.startsWith('/carts/') ? new Error('down') : null) });
    expect(await unknown.run()).toMatchObject({ $app: { wholesale_desk: { company_id: ids.company } } });
    // a customer outside a company has no group minimum here
    expect(await guard(order({ sub_total: 10 }), { settings, company: null }).run()).toBeUndefined();
  });

  it('the first order minimum: for a company with no orders yet; its orders can\'t be read: the minimum order', async () => {
    const settings = settingsWith({ terms: { minimums: [{ group: 'trade', amount: 150, first_amount: 400 }] } });
    expect(await rejection(guard(order({ sub_total: 300 }), { settings }).run())).toMatchObject({
      code: 'wholesale_minimum_order',
      message: 'Your first order starts at $400.00 before shipping and tax. Add $100.00 more to check out, or request a quote for a smaller order.',
    });
    // a canceled order doesn't count; an order of the company does
    const canceled = { orders: [{ id: 'o1', canceled: true, $app: { wholesale_desk: { company_id: ids.company } } }] };
    expect((await rejection(guard(order({ sub_total: 300 }), { settings, db: canceled }).run())).code).toBe('wholesale_minimum_order');
    const ordered = { orders: [{ id: 'o1', $app: { wholesale_desk: { company_id: ids.company } } }] };
    expect(await guard(order({ sub_total: 300 }), { settings, db: ordered }).run()).toMatchObject({ $app: { wholesale_desk: { company_id: ids.company } } });
    const unread = guard(order({ sub_total: 300 }), { settings, fail: (m, url) => (url === '/orders' ? new Error('down') : null) });
    expect(await unread.run()).toMatchObject({ $app: { wholesale_desk: { company_id: ids.company } } });
    // no first order minimum for the group: the orders aren't read
    const plain = guard(order({ sub_total: 300 }), { settings: settingsWith({ terms: { minimums: [{ group: 'trade', amount: 150 }] } }) });
    await plain.run();
    expect(plain.fake.reads('/orders')).toEqual([]);
  });

  it('terms: refuses a company without terms, without a limit, paused, a guest, and a non-buyer', async () => {
    expect(await rejection(guard(order(onTerms), { company: { net_days: null } }).run())).toEqual({
      code: 'wholesale_terms_unavailable', status: 422, message: 'Your account doesn\'t have payment terms. Please choose another payment method, or contact us to apply for terms.',
    });
    expect((await rejection(guard(order(onTerms), { company: { credit_limit: null } }).run())).code).toBe('wholesale_terms_unavailable');
    expect((await rejection(guard(order(onTerms), { company: { terms_hold: true } }).run())).message).toMatch(/paused for your account/);
    expect(await rejection(guard(order({ ...onTerms, guest: true })).run())).toEqual({
      code: 'wholesale_terms_unavailable', status: 422, message: 'Sign in to your account to pay on terms.',
    });
    expect((await rejection(guard(order(onTerms), { company: null }).run())).code).toBe('wholesale_terms_unavailable');
  });

  it('terms: the overdue hold refuses new terms orders while an invoice is past it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'));
    const late = { orders: [openOrder('o1', 100, '2026-11-10T00:00:00.000Z')] }; // 21 days late
    expect(await rejection(guard(order(onTerms), { db: late }).run())).toEqual({
      code: 'wholesale_terms_on_hold', status: 422,
      message: 'New orders on terms are on hold: 1 invoice is overdue. Pay it first, or choose another payment method.',
    });
    const recent = { orders: [openOrder('o1', 100, '2026-11-25T00:00:00.000Z')] }; // 6 days late: no hold yet
    expect(await guard(order(onTerms), { db: recent }).run()).toMatchObject({ $app: { wholesale_desk: { terms: true } } });
    const off = settingsWith({ terms: { overdue_hold: false } });
    expect(await guard(order(onTerms), { db: late, settings: off }).run()).toMatchObject({ $app: { wholesale_desk: { terms: true } } });
  });

  it('terms: over the credit limit (the company\'s open orders), no credit at all, unreadable orders', async () => {
    const db = { orders: [openOrder('o1', 3000), openOrder('o2', 1500), { ...openOrder('o3', 999), paid: true }] };
    expect(await rejection(guard(order(onTerms), { db }).run())).toEqual({
      code: 'wholesale_credit_limit', status: 422,
      message: 'This order is over your credit limit: $500.00 of $5,000.00 is available. Pay open invoices first, request a quote, or choose another payment method.',
    });
    expect((await rejection(guard(order(onTerms), { company: { credit_limit: 0 } }).run())).message).toMatch(/no credit for payment terms/);
    const down = guard(order(onTerms), { fail: (m, url) => (url === '/orders' ? new Error('down') : null) });
    expect((await rejection(down.run())).code).toBe('wholesale_credit_unknown');
  });

  it('terms: a PO number when the store requires one', async () => {
    const settings = settingsWith({ terms: { po_required: true } });
    expect(await rejection(guard(order(onTerms), { settings }).run())).toEqual({
      code: 'wholesale_po_required', status: 422, message: 'Enter your PO number in your cart to pay on terms.',
    });
    expect(await guard(order({ ...onTerms, metadata: { po_number: 'PO-9' } }), { settings }).run()).toMatchObject({ $app: { wholesale_desk: { terms: true, po_number: 'PO-9' } } });
  });

  it('terms granted: the company, terms, net days and the due date in the order\'s app fields', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-13T15:00:00.000Z'));
    const { fake, run } = guard(order(onTerms), { db: { orders: [openOrder('o1', 1240)] } });
    expect(await run()).toEqual({ $app: { wholesale_desk: { company_id: ids.company, terms: true, net_days: 30, date_due: '2026-12-13T15:00:00.000Z' } } });
    expect(fake.reads('/orders')[0]!.data.where).toMatchObject({ '$app.wholesale_desk.company_id': ids.company });
  });

  it('copies the PO number, cleaned and at most 60', async () => {
    const po = ` PO-7781\u0007 ${'x'.repeat(80)}`;
    expect(await guard(order({ metadata: { po_number: po } }), { company: null }).run()).toEqual({ $app: { wholesale_desk: { po_number: `PO-7781 ${'x'.repeat(52)}` } } });
  });

  describe('a quote\'s checkout', () => {
    const quote = (over: Rec = {}) => ({
      id: ids.quote, number: 'Q-1004', account_id: ids.account, company_id: ids.company, cart_id: ids.cart, status: 'accepted',
      date_expires: '2099-01-01T00:00:00.000Z',
      items: [{ product_id: P1, quantity: 24, price: 21.5, price_quoted: 19.9 }, { product_id: P2, variant_id: P1, quantity: 4, price: 96, price_quoted: null }],
      ...over,
    });
    const items = [{ product_id: P1, quantity: 24, price: 19.9 }, { product_id: P2, variant_id: P1, quantity: 4, price: 96 }];
    const fromQuote = (over: Rec = {}) => order({ metadata: { quote_id: ids.quote, quote_number: 'forged' }, items, ...over });

    it('as quoted: copies the quote and skips the minimum', async () => {
      const settings = settingsWith({ terms: { minimums: [{ group: 'trade', amount: 5000 }] } });
      expect(await guard(fromQuote(), { settings, db: { [QUOTES]: [quote()] } }).run()).toEqual({ $app: { wholesale_desk: { company_id: ids.company, quote_id: ids.quote, quote_number: 'Q-1004' } } });
    });

    it('refuses a changed quantity, an added line, a moved price, another cart or account, expired, not accepted, a bad id', async () => {
      const cases: [Rec, Rec | null][] = [
        [fromQuote({ items: [{ ...items[0], quantity: 48 }, items[1]] }), quote()],
        [fromQuote({ items: [...items, { product_id: 'f0000000000000000000000a', quantity: 1, price: 5 }] }), quote()],
        [fromQuote({ items: [{ ...items[0], price: 9.9 }, items[1]] }), quote()],
        [fromQuote(), quote({ cart_id: 'c0000000000000000000000f' })],
        [fromQuote(), quote({ account_id: ids.other })],
        [fromQuote(), quote({ date_expires: '2020-01-01T00:00:00.000Z' })],
        [fromQuote(), quote({ status: 'ordered' })],
        [order({ metadata: { quote_id: '../orders' }, items }), quote()],
        [fromQuote({ guest: true }), quote()],
      ];
      for (const [data, q] of cases) {
        expect(await rejection(guard(data, { db: { [QUOTES]: q ? [q] : [] } }).run())).toMatchObject({ code: 'wholesale_quote_changed', status: 422 });
      }
    });

    it('reads the cart\'s lines when the order doesn\'t carry them', async () => {
      const { run } = guard(order({ metadata: { quote_id: ids.quote } }), { db: { [QUOTES]: [quote()], carts: [{ id: ids.cart, items }] } });
      expect(await run()).toMatchObject({ $app: { wholesale_desk: { quote_id: ids.quote } } });
    });
  });

  it('settings that can\'t be read: no checks, nothing granted, the company and PO still copied', async () => {
    const { run } = guard(order({ ...onTerms, metadata: { po_number: 'PO-1' } }), {
      fail: (m, url) => (url === '/settings/wholesale_desk' ? new Error('down') : null),
    });
    expect(await run()).toEqual({ $app: { wholesale_desk: { company_id: ids.company, po_number: 'PO-1' } } });
  });

  it('converts an order in another currency to the store\'s for the limit', async () => {
    // 820 EUR at a rate of 0.5 EUR per USD is 1,640 USD: over the 1,000 left
    const terms = { ...onTerms, currency: 'EUR', currency_base: 'USD', currency_rate: 0.5, grand_total: 820 };
    expect((await rejection(guard(order(terms), { company: { credit_limit: 1000 } }).run())).code).toBe('wholesale_credit_limit');
    expect(await guard(order({ ...terms, grand_total: 400 }), { company: { credit_limit: 1000 } }).run()).toMatchObject({ $app: { wholesale_desk: { terms: true } } });
  });

  it('a company that stopped listing the buyer: not a buyer any more', async () => {
    const { fake, run } = guard(order(onTerms));
    fake.db[COMPANIES]![0]!.member_ids = [];
    expect((await rejection(run())).code).toBe('wholesale_terms_unavailable');
  });
});
