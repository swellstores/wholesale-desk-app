import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { quoteTotals, quotedDates, becomesQuoted, isExpired } from '../../functions/lib/quotes';
import quoteTotalsHook, { config as totalsConfig } from '../../functions/quote-totals';
import { post as requestQuote } from '../../functions/storefront-request-quote';
import { cartState, type CartState } from '../../functions/lib/cart-state';
import { post as acceptQuote } from '../../functions/storefront-accept-quote';
import { post as declineQuote } from '../../functions/storefront-decline-quote';
import orderCreated, { config as orderCreatedConfig } from '../../functions/order-created';
import { bridgeBody, buyerDb, fakeSwell, ids, requestFor, settingsWith, type Rec } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const DAY = 86_400_000;
const QUOTES = 'apps/wholesale_desk/quotes';
const session = { account_id: ids.account };
const sampleItems = [
  { product_name: 'House espresso beans, 1 kg', sku: 'ESP-HOUSE-1K', quantity: 24, price: 21.5, price_quoted: 19.9 },
  { product_name: 'Compostable cups, 12 oz', variant_name: 'Case of 1,000', sku: 'CUP-12-1000', quantity: 4, price: 96, price_quoted: 89 },
];

describe('quote totals and dates', () => {
  it('item_count, total_requested and total (the swell.json sample\'s numbers)', () => {
    expect(quoteTotals(sampleItems)).toEqual({ item_count: 2, total_requested: 900, total: 833.6 });
  });

  it('total is null while no line is priced, and unpriced lines count at the asked price', () => {
    expect(quoteTotals([{ quantity: 10, price: 34, price_quoted: null }])).toEqual({ item_count: 1, total_requested: 340, total: null });
    expect(quoteTotals([{ quantity: 10, price: 34, price_quoted: 30 }, { quantity: 2, price: 5 }])).toEqual({ item_count: 2, total_requested: 350, total: 310 });
    expect(quoteTotals(undefined)).toEqual({ item_count: 0, total_requested: 0, total: null });
  });

  it('quoted dates: date_quoted now, date_expires valid_days later unless given', () => {
    const now = Date.parse('2026-11-11T10:00:00.000Z');
    expect(quotedDates({ status: 'quoted' }, 30, now)).toEqual({ date_quoted: '2026-11-11T10:00:00.000Z', date_expires: '2026-12-11T10:00:00.000Z' });
    expect(quotedDates({ status: 'quoted', date_expires: '2026-11-20T00:00:00.000Z' }, 30, now)).toEqual({ date_quoted: '2026-11-11T10:00:00.000Z' });
    expect(becomesQuoted({ status: 'quoted', $record: { status: 'requested' } })).toBe(true);
    expect(becomesQuoted({ status: 'quoted' })).toBe(true); // created as quoted
    expect(becomesQuoted({ status: 'quoted', $record: { status: 'quoted' } })).toBe(false);
    expect(becomesQuoted({ reply: 'x', $record: { status: 'requested' } })).toBe(false);
    expect(isExpired({ date_expires: '2026-11-10T00:00:00.000Z' }, now)).toBe(true);
    expect(isExpired({ date_expires: '2026-11-12T00:00:00.000Z' }, now)).toBe(false);
    expect(isExpired({}, now)).toBe(false);
  });
});

describe('quote-totals (before:quote.created / before:quote.updated)', () => {
  it('subscribes to both hooks in one function', () => {
    expect(totalsConfig.model?.events).toEqual(['apps/wholesale_desk/quotes/before:quote.created', 'apps/wholesale_desk/quotes/before:quote.updated']);
  });

  it('on create: the totals; on an update: totals only when the lines change', async () => {
    const fake = fakeSwell({ settings: settingsWith() });
    expect(await quoteTotalsHook(requestFor(fake, { status: 'requested', items: sampleItems, $event: { type: 'quote.created' } })))
      .toEqual({ item_count: 2, total_requested: 900, total: 833.6 });
    expect(await quoteTotalsHook(requestFor(fake, { reply: 'Thanks', $record: { status: 'requested', items: sampleItems } }))).toBeUndefined();
    expect(await quoteTotalsHook(requestFor(fake, { items: [{ quantity: 1, price: 10, price_quoted: 8 }], $record: { status: 'requested', items: sampleItems } })))
      .toEqual({ item_count: 1, total_requested: 10, total: 8 });
    expect(fake.calls).toEqual([]); // no reads or writes: it can't re-enter itself
  });

  it('when the status becomes quoted: date_quoted and date_expires (valid_days from the settings, unless given)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-11T10:00:00.000Z'));
    const fake = fakeSwell({ settings: settingsWith({ quotes: { valid_days: 14 } }) });
    expect(await quoteTotalsHook(requestFor(fake, { status: 'quoted', $record: { status: 'requested', items: sampleItems } })))
      .toEqual({ date_quoted: '2026-11-11T10:00:00.000Z', date_expires: '2026-11-25T10:00:00.000Z' });
    expect(await quoteTotalsHook(requestFor(fake, { status: 'quoted', date_expires: '2026-12-01T00:00:00.000Z', items: sampleItems, $record: { status: 'requested' } })))
      .toEqual({ item_count: 2, total_requested: 900, total: 833.6, date_quoted: '2026-11-11T10:00:00.000Z' });
    expect(await quoteTotalsHook(requestFor(fake, { status: 'quoted', $record: { status: 'quoted' } }))).toBeUndefined();
  });
});

const catalog = () => ({
  products: [
    { id: 'p00000000000000000000001', sku: 'ESP-HOUSE-1K', name: 'House espresso beans, 1 kg', active: true },
    { id: 'p00000000000000000000002', sku: 'CUP-12', name: 'Compostable cups, 12 oz', active: true },
  ],
  'products:variants': [{ id: 'v00000000000000000000001', sku: 'CUP-12-1000', name: 'Case of 1,000', parent_id: 'p00000000000000000000002' }],
});
const cart = (over: Rec = {}) => ({
  id: ids.cart, account_id: ids.account, currency: 'USD', item_quantity: 28, date_updated: '2026-11-12T10:00:00.000Z',
  items: [
    { product_id: 'p00000000000000000000001', product_name: 'House espresso beans, 1 kg', quantity: 24, price: 21.5 },
    { product_id: 'p00000000000000000000002', variant_id: 'v00000000000000000000001', product_name: 'Compostable cups, 12 oz', quantity: 4, price: 96 },
  ],
  ...over,
});

describe('storefront-request-quote', () => {
  const call = (input: Rec = {}, extra: Rec = {}) => bridgeBody('action', 'request_quote', input, extra);
  const db = (carts: Rec[]) => ({ ...catalog(), ...buyerDb(), carts });

  it('uses the PO number saved on the cart when the request has none', async () => {
    const fake = fakeSwell({ settings: settingsWith(), db: db([cart({ metadata: { po_number: 'PO-CART-9' } })]) });
    await requestQuote(requestFor(fake, call({ notes: '' }), { ...session, cart_id: ids.cart }));
    expect(fake.db[QUOTES]![0]).toMatchObject({ po_number: 'PO-CART-9' });
    const typed = fakeSwell({ settings: settingsWith(), db: db([cart({ metadata: { po_number: 'PO-CART-9' } })]) });
    await requestQuote(requestFor(typed, call({ po_number: 'PO-TYPED-1' }), { ...session, cart_id: ids.cart }));
    expect(typed.db[QUOTES]![0]).toMatchObject({ po_number: 'PO-TYPED-1' });
  });

  it('the company\'s sales rep gets a notice of the request; without a rep, none', async () => {
    const rep = { id: 'e00000000000000000000001', name: 'Jordan Lee', email: 'jordan@harbor-roasters.com' };
    const fake = fakeSwell({ settings: settingsWith(), db: { ...catalog(), ...buyerDb({ account: { first_name: 'Maya', last_name: 'Okafor' }, company: { rep_id: rep.id } }), carts: [cart()], 'apps/wholesale_desk/reps': [rep] } });
    await requestQuote(requestFor(fake, call(), { ...session, cart_id: ids.cart }));
    expect(fake.db['apps/wholesale_desk/rep-notices']).toEqual([expect.objectContaining({
      kind: 'quote', rep_email: 'jordan@harbor-roasters.com', company_name: 'Harbor Street Café', buyer_name: 'Maya Okafor', number: 'Q-1001', amount: 900, currency: 'USD',
    })]);
    const none = fakeSwell({ settings: settingsWith(), db: db([cart()]) });
    await requestQuote(requestFor(none, call(), { ...session, cart_id: ids.cart }));
    expect(none.db['apps/wholesale_desk/rep-notices']).toBeUndefined();
  });

  it('copies the session\'s cart into a requested quote (names, SKUs, prices), and never changes the cart', async () => {
    const fake = fakeSwell({ settings: settingsWith(), db: db([cart()]) });
    const answer = await requestQuote(requestFor(fake, call({ notes: 'Monthly order\nfor two sites', po_number: ' PO-7781 ' }), { ...session, cart_id: ids.cart }));
    expect(answer).toEqual({ message: { text: 'Quote Q-1001 requested. We\'ll email you when it\'s priced.', tone: 'success' }, redirect: '/wholesale/quotes' });
    expect(fake.db[QUOTES]![0]).toMatchObject({
      number: 'Q-1001', account_id: ids.account, company_id: ids.company, status: 'requested', currency: 'USD', notes: 'Monthly order\nfor two sites', po_number: 'PO-7781',
      item_count: 2, total_requested: 900, total: null,
      items: [
        { product_id: 'p00000000000000000000001', product_name: 'House espresso beans, 1 kg', variant_name: '', sku: 'ESP-HOUSE-1K', quantity: 24, price: 21.5 },
        { product_id: 'p00000000000000000000002', variant_id: 'v00000000000000000000001', product_name: 'Compostable cups, 12 oz', variant_name: 'Case of 1,000', sku: 'CUP-12-1000', quantity: 4, price: 96 },
      ],
    });
    expect(fake.writes('/carts')).toEqual([]);
    // the cart, then products and variants for SKUs: 3 reads besides settings
    expect(fake.reads().filter((r) => r.url !== '/accounts/' + ids.account && !r.url.startsWith('/apps/wholesale_desk/companies'))).toHaveLength(3);
  });

  it('without a session cart: the host\'s cart_id hint, else the latest cart with items; never another account\'s or a quote\'s cart', async () => {
    const carts = [
      cart({ id: 'c0000000000000000000000f', account_id: ids.other, date_updated: '2026-11-13T00:00:00.000Z' }),
      cart({ id: 'c0000000000000000000000e', metadata: { quote_id: ids.quote }, date_updated: '2026-11-13T00:00:00.000Z' }),
      cart({ id: 'c0000000000000000000000d', items: [{ product_id: 'p00000000000000000000002', quantity: 1, price: 4 }], date_updated: '2026-11-12T00:00:00.000Z' }),
      cart({ id: 'c0000000000000000000000c', date_updated: '2026-11-11T00:00:00.000Z' }),
    ];
    const fake = fakeSwell({ settings: settingsWith(), db: db(carts) });
    // a foreign cart in the session and in the hint are ignored: the latest own cart with items is used
    await requestQuote(requestFor(fake, call({}, { cart_id: 'c0000000000000000000000f' }), { ...session, cart_id: 'c0000000000000000000000f' }));
    expect(fake.db[QUOTES]![0]!.items).toHaveLength(1);
    // an own cart named by the hint is used
    await requestQuote(requestFor(fake, call({}, { cart_id: 'c0000000000000000000000c' }), session));
    expect(fake.db[QUOTES]![1]!.items).toHaveLength(2);
  });

  it('refuses an empty cart, too many lines, quotes turned off, a guest and a non-member', async () => {
    const fake = fakeSwell({ settings: settingsWith({ quotes: { max_lines: 1 } }), db: db([cart({ items: [] , item_quantity: 0 })]) });
    expect(await requestQuote(requestFor(fake, call(), { ...session, cart_id: ids.cart }))).toEqual({
      errors: { _form: 'Your cart is empty. Add the products you want priced, then request a quote.' },
    });
    fake.db.carts![0] = cart();
    expect((await requestQuote(requestFor(fake, call(), { ...session, cart_id: ids.cart }))).errors?._form).toBe(
      'A quote can have up to 1 line and your cart has 2. Remove some, then request a quote.',
    );
    fake.setSettings(settingsWith({ quotes: { quotes_enabled: false } }));
    expect((await requestQuote(requestFor(fake, call(), session))).errors?._form).toMatch(/aren't available/);
    expect((await requestQuote(requestFor(fake, call()))).errors?._form).toBe('Sign in to your account first.');
    fake.setSettings(settingsWith());
    fake.db.accounts![0]!.$app = {};
    expect((await requestQuote(requestFor(fake, call(), session))).errors?._form).toMatch(/isn't approved/);
    expect(fake.db[QUOTES]).toBeUndefined();
  });
});

const quote = (over: Rec = {}) => ({
  id: ids.quote, number: 'Q-1004', account_id: ids.account, status: 'quoted', currency: 'USD', po_number: 'PO-7781',
  items: [
    { product_id: 'p00000000000000000000001', sku: 'ESP-HOUSE-1K', quantity: 24, price: 21.5, price_quoted: 19.9 },
    { product_id: 'p00000000000000000000002', variant_id: 'v00000000000000000000001', sku: 'CUP-12-1000', quantity: 4, price: 96, price_quoted: null },
  ],
  date_expires: new Date(Date.now() + 10 * DAY).toISOString(),
  ...over,
});

describe('storefront-accept-quote', () => {
  const call = (id: unknown = ids.quote) => bridgeBody('action', 'accept_quote', { quote: id });
  const db = (q: Rec) => ({ ...buyerDb(), [QUOTES]: [q], carts: [cart()] });

  it('creates a separate cart at the quoted prices for the buyer, stores its checkout link, accepts the quote', async () => {
    const fake = fakeSwell({ settings: settingsWith(), db: db(quote()) });
    const answer = await acceptQuote(requestFor(fake, call(), { ...session, cart_id: ids.cart }));
    expect(answer).toEqual({ message: { text: 'Quote Q-1004 accepted. Continue to checkout from your quotes.', tone: 'success' }, reload: true });
    const created = fake.db.carts!.find((c) => c.id !== ids.cart)!;
    expect(created).toMatchObject({
      account_id: ids.account, account_logged_in: true, currency: 'USD',
      items: [
        { product_id: 'p00000000000000000000001', quantity: 24, price: 19.9 },
        { product_id: 'p00000000000000000000002', variant_id: 'v00000000000000000000001', quantity: 4, price: 96 }, // unpriced: the asked price
      ],
      metadata: { quote_id: ids.quote, quote_number: 'Q-1004', po_number: 'PO-7781' },
    });
    expect(fake.find(QUOTES, ids.quote)).toMatchObject({ status: 'accepted', cart_id: created.id, checkout_url: created.checkout_url });
    expect(fake.find(QUOTES, ids.quote)!.date_accepted).toBeTruthy();
    expect(fake.find('carts', ids.cart)).toEqual(cart()); // the shopper's own cart is untouched
  });

  it('an accepted quote with its checkout link: a friendly message, no second cart; without one: a new cart', async () => {
    const fake = fakeSwell({ settings: settingsWith(), db: db(quote({ status: 'accepted', checkout_url: 'https://store.example/checkout/1' })) });
    expect(await acceptQuote(requestFor(fake, call(), session))).toEqual({
      message: { text: 'Quote Q-1004 is already accepted. Continue to checkout from your quotes.', tone: 'info' }, reload: true,
    });
    expect(fake.writes()).toEqual([]);
    const retry = fakeSwell({ settings: settingsWith(), db: db(quote({ status: 'accepted', checkout_url: null })) });
    await acceptQuote(requestFor(retry, call(), session));
    expect(retry.writes('/carts')).toHaveLength(1);
  });

  it('refuses another account\'s quote (as not found), an expired one, one not priced yet, a bad id and a non-member', async () => {
    const foreign = fakeSwell({ settings: settingsWith(), db: db(quote({ account_id: ids.other })) });
    expect(await acceptQuote(requestFor(foreign, call(), session))).toEqual({ errors: { _form: 'We couldn\'t find that quote.' } });
    const expired = fakeSwell({ settings: settingsWith(), db: db(quote({ date_expires: new Date(Date.now() - DAY).toISOString() })) });
    expect((await acceptQuote(requestFor(expired, call(), session))).errors?._form).toBe('Quote Q-1004 has expired. Ask us for a new one.');
    const requested = fakeSwell({ settings: settingsWith(), db: db(quote({ status: 'requested' })) });
    expect((await acceptQuote(requestFor(requested, call(), session))).errors?._form).toBe('Quote Q-1004 isn\'t priced yet. We\'ll email you when it is.');
    expect(await acceptQuote(requestFor(requested, call('../../carts'), session))).toEqual({ errors: { _form: 'We couldn\'t find that quote.' } });
    const nonMember = fakeSwell({ settings: settingsWith(), db: { ...db(quote()), accounts: [{ id: ids.account, group: 'retail' }] } });
    expect((await acceptQuote(requestFor(nonMember, call(), session))).errors?._form).toMatch(/isn't approved/);
    for (const f of [foreign, expired, requested, nonMember]) expect(f.writes()).toEqual([]);
  });
});

describe('storefront-decline-quote', () => {
  const call = (input: Rec) => bridgeBody('action', 'decline_quote', input);

  it('declines the account\'s quote with the reason', async () => {
    const fake = fakeSwell({ settings: settingsWith(), db: { ...buyerDb(), [QUOTES]: [quote()] } });
    const answer = await declineQuote(requestFor(fake, call({ quote: ids.quote, reason: 'Found it cheaper.' }), session));
    expect(answer).toEqual({ message: { text: 'Quote Q-1004 declined. Thanks for letting us know.', tone: 'success' }, reload: true });
    expect(fake.find(QUOTES, ids.quote)).toMatchObject({ status: 'declined', decline_reason: 'Found it cheaper.' });
    expect(fake.find(QUOTES, ids.quote)!.date_declined).toBeTruthy();
  });

  it('refuses another account\'s quote and one already ordered', async () => {
    const foreign = fakeSwell({ settings: settingsWith(), db: { ...buyerDb(), [QUOTES]: [quote({ account_id: ids.other })] } });
    expect(await declineQuote(requestFor(foreign, call({ quote: ids.quote }), session))).toEqual({ errors: { _form: 'We couldn\'t find that quote.' } });
    const ordered = fakeSwell({ settings: settingsWith(), db: { ...buyerDb(), [QUOTES]: [quote({ status: 'ordered' })] } });
    expect((await declineQuote(requestFor(ordered, call({ quote: ids.quote }), session))).errors?._form).toBe('Quote Q-1004 can\'t be declined any more (it\'s ordered).');
    expect(foreign.writes()).toEqual([]);
    expect(ordered.writes()).toEqual([]);
  });
});

describe('order-created', () => {
  const order = (over: Rec = {}) => ({ id: 'o00000000000000000000001', number: '1043', account_id: ids.account, cart_id: 'c00000000000000000000009', $app: { wholesale_desk: { company_id: ids.company, quote_id: ids.quote } }, ...over });

  it('runs only for approved buyers\' orders ($ne: null, not $exists)', () => {
    expect(orderCreatedConfig.model).toEqual({ events: ['order.created'], conditions: { '$app.wholesale_desk.company_id': { $ne: null } } });
  });

  it('an order on terms gets its invoice number: the prefix and the order number, once', async () => {
    const terms = { id: 'o00000000000000000000001', number: '1043', account_id: ids.account, $app: { wholesale_desk: { company_id: ids.company, terms: true } } };
    const fake = fakeSwell({ settings: settingsWith({ terms: { invoice_prefix: 'H-' } }), db: { orders: [terms] } });
    await orderCreated(requestFor(fake, terms));
    expect(fake.find('orders', terms.id)).toMatchObject({ $app: { wholesale_desk: { invoice_number: 'H-1043' } } });
    const numbered = { ...terms, $app: { wholesale_desk: { ...terms.$app.wholesale_desk, invoice_number: 'H-1043' } } };
    const again = fakeSwell({ settings: settingsWith(), db: { orders: [numbered] } });
    await orderCreated(requestFor(again, numbered));
    expect(again.writes()).toEqual([]);
  });

  it('marks the account\'s quote ordered with the order\'s id and number, once', async () => {
    const fake = fakeSwell({ db: { [QUOTES]: [quote({ status: 'accepted' })] } });
    await orderCreated(requestFor(fake, order()));
    expect(fake.find(QUOTES, ids.quote)).toMatchObject({ status: 'ordered', order_id: 'o00000000000000000000001', order_number: '1043' });
    await orderCreated(requestFor(fake, order()));
    expect(fake.writes()).toHaveLength(1);
  });

  it('leaves another account\'s quote alone', async () => {
    const fake = fakeSwell({ db: { [QUOTES]: [quote({ status: 'accepted', account_id: ids.other })] } });
    await orderCreated(requestFor(fake, order()));
    expect(fake.writes()).toEqual([]);
  });
});

describe('the cart block\'s state', () => {
  // an approved buyer's state, typed as one
  const approved = async (...a: Parameters<typeof cartState>) => (await cartState(...a)) as Extract<CartState, { approved: true }>;
  const db = (carts: Rec[], company: Rec = {}) => ({ ...catalog(), ...buyerDb({ company }), carts });

  it('an approved buyer: quotes on, the PO the checkout asks for on terms, and the cart\'s PO number', async () => {
    const fake = fakeSwell({ settings: settingsWith({ terms: { po_required: true } }), db: db([cart({ metadata: { po_number: 'PO-CART-9' } })]) });
    expect(await cartState(fake.swell, ids.account, ids.cart)).toEqual({ signed_in: true, approved: true, quotes: true, po_required: true, po_number: 'PO-CART-9', terms: { net_days: 30, from_shipment: false }, minimum: null });
    expect(fake.writes()).toEqual([]);
  });

  it('without the platform\'s cart: the account\'s latest open cart with items; none gives an empty PO', async () => {
    const fake = fakeSwell({ settings: settingsWith(), db: db([
      cart({ id: 'c0000000000000000000000d', metadata: { po_number: 'OLDER' }, date_updated: '2026-11-11T00:00:00.000Z' }),
      cart({ id: 'c0000000000000000000000e', metadata: { po_number: 'NEWER' }, date_updated: '2026-11-12T00:00:00.000Z' }),
      cart({ id: 'c0000000000000000000000f', account_id: ids.other, metadata: { po_number: 'THEIRS' }, date_updated: '2026-11-13T00:00:00.000Z' }),
    ]) });
    expect(await cartState(fake.swell, ids.account, null)).toMatchObject({ po_number: 'NEWER', po_required: false });
    // another account's cart named by the platform is never used for this buyer
    expect(await cartState(fake.swell, ids.account, 'c0000000000000000000000f')).toMatchObject({ po_number: 'NEWER' });
    expect(await cartState(fakeSwell({ settings: settingsWith(), db: db([]) }).swell, ids.account, null)).toMatchObject({ po_number: '' });
  });

  it('a PO is asked for only with payment terms; quotes follow the setting', async () => {
    const fake = fakeSwell({ settings: settingsWith({ terms: { po_required: true }, quotes: { quotes_enabled: false } }), db: db([], { net_days: 0 }) });
    expect(await cartState(fake.swell, ids.account, null)).toMatchObject({ quotes: false, po_required: false });
  });

  it('the minimum order: what\'s left to add, after discounts, until the cart reaches it; nothing left once it does', async () => {
    const settings = settingsWith({ terms: { minimums: [{ group: 'trade', amount: 150 }] } });
    const under = fakeSwell({ settings, db: db([cart({ sub_total: 117.5, discount_total: 10 })]) });
    expect((await approved(under.swell, ids.account, ids.cart)).minimum).toEqual({
      amount: { amount: 150, currency: 'USD', formatted: '$150.00' }, first: false, short: { amount: 42.5, currency: 'USD', formatted: '$42.50' },
    });
    const over = fakeSwell({ settings, db: db([cart({ sub_total: 150 })]) });
    expect((await approved(over.swell, ids.account, ids.cart)).minimum).toMatchObject({ first: false, short: null });
    // another group's minimum doesn't apply
    const other = fakeSwell({ settings: settingsWith({ terms: { minimums: [{ group: 'retail', amount: 150 }] } }), db: db([cart({ sub_total: 10 })]) });
    expect((await approved(other.swell, ids.account, ids.cart)).minimum).toBeNull();
  });

  it('the first order minimum while the company has no orders, in the store\'s currency', async () => {
    const settings = settingsWith({ terms: { minimums: [{ group: 'trade', amount: 150, first_amount: 400 }] } });
    const fake = fakeSwell({ settings, db: db([cart({ sub_total: 100 })]), store: { currency: 'EUR', locale: 'de-DE' } });
    const state = await approved(fake.swell, ids.account, ids.cart);
    expect(state).toMatchObject({ minimum: { first: true, amount: { amount: 400, currency: 'EUR' }, short: { amount: 300, currency: 'EUR' } } });
    expect(state.minimum?.short?.formatted).toMatch(/^300,00\s€$/);
  });

  it('terms: Net days and whether they count from shipment, only for a company that can pay on terms', async () => {
    const shipment = fakeSwell({ settings: settingsWith({ terms: { due_from: 'shipment' } }), db: db([cart()], { net_days: 45 }) });
    expect((await approved(shipment.swell, ids.account, ids.cart)).terms).toEqual({ net_days: 45, from_shipment: true });
    const paused = fakeSwell({ settings: settingsWith(), db: db([cart()], { terms_hold: true }) });
    expect((await approved(paused.swell, ids.account, ids.cart)).terms).toBeNull();
    const off = fakeSwell({ settings: settingsWith({ terms: { terms_method: null } }), db: db([cart()]) });
    expect((await approved(off.swell, ids.account, ids.cart)).terms).toBeNull();
  });

  it('a guest and a customer who isn\'t an approved buyer get nothing else', async () => {
    const fake = fakeSwell({ settings: settingsWith(), db: db([cart()]) });
    expect(await cartState(fake.swell, null, null)).toEqual({ signed_in: false, approved: false });
    fake.db.accounts![0]!.$app = {};
    expect(await cartState(fake.swell, ids.account, ids.cart)).toEqual({ signed_in: true, approved: false });
    expect(fake.reads('/carts')).toHaveLength(0);
  });
});
