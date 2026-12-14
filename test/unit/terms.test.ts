import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { termsData } from '../../functions/lib/companies';
import { invoiceToken, verifyInvoiceToken, invoiceUrl, statementToken, statementUrl } from '../../functions/lib/invoice-links';
import { verifyStatementToken, verifyInvoiceToken as verifyInvoiceTokenFrontend } from '../../frontend/lib/wholesale';
import { baseAmount, formatMoney, money, owed, storeLocaleOf } from '../../functions/lib/money';
import { readSettings } from '../../functions/lib/settings';
import { post as terms, config } from '../../functions/storefront-terms';
import { post as options } from '../../functions/storefront-options';
import { bridgeBody, buyerDb, fakeSwell, ids, requestFor, settingsWith, type Rec } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const NOW = Date.parse('2026-11-13T12:00:00.000Z');
const usd = { currency: 'USD', locale: 'en-US' };
const account = (over: Rec = {}) => ({ id: ids.account, group: 'trade', $app: { wholesale_desk: { company_id: ids.company } }, ...over });
const company = (over: Rec = {}) => ({
  id: ids.company, name: 'Harbor Street Café', group: 'trade', approved_at: '2026-11-01', member_ids: [ids.account], net_days: 30, credit_limit: 5000, ...over,
});
const termsOrder = (number: string, owed: number, due: string | null, over: Rec = {}) => ({
  id: `0${number.padStart(23, '0')}`, number, account_id: ids.account, grand_total: owed, payment_balance: -owed,
  $app: { wholesale_desk: { terms: true, company_id: ids.company, ...(due ? { date_due: due } : {}) } }, ...over,
});

describe('money', () => {
  it('formats in the store\'s currency and locale', () => {
    expect(money(5000, usd)).toEqual({ amount: 5000, currency: 'USD', formatted: '$5,000.00' });
    expect(money(1240.004, usd)).toEqual({ amount: 1240, currency: 'USD', formatted: '$1,240.00' });
    expect(formatMoney(1234.5, 'EUR', 'de-DE').replace(/\s/g, ' ')).toBe('1.234,50 €'); // ICU puts a no-break space
    expect(formatMoney(10, 'USD', 'not a locale!')).toBe('$10.00');
  });

  it('reads the store\'s currency and locale (GET /settings/store, or nested as GET /settings answers)', () => {
    expect(storeLocaleOf({ currency: 'eur', locale: 'de_DE' })).toEqual({ currency: 'EUR', locale: 'de-DE' });
    expect(storeLocaleOf({ store: { currency: 'GBP', locale: 'en-GB' } })).toEqual({ currency: 'GBP', locale: 'en-GB' });
    expect(storeLocaleOf(null)).toEqual(usd);
    expect(storeLocaleOf({ currency: 'dollars' })).toEqual(usd);
  });

  it('what an order owes, in the base currency', () => {
    expect(owed({ payment_balance: -820 })).toBe(820);
    expect(owed({ payment_balance: 0 })).toBe(0);
    expect(owed({ payment_balance: 15 })).toBe(0);
    expect(owed({})).toBe(0);
    expect(baseAmount({ currency: 'EUR', currency_base: 'USD', currency_rate: 0.5 }, 100)).toBe(200);
    expect(baseAmount({ currency: 'USD' }, 100)).toBe(100);
  });
});

describe('the terms data shape', () => {
  const settings = readSettings(settingsWith({ terms: { minimums: [{ group: 'trade', amount: 150 }], how_to_pay: 'ACH to Harbor' } }));

  it('matches the swell.json sample: company, terms, credit, hold, minimum, How to pay, open invoices oldest due first', () => {
    const orders = [
      termsOrder('1042', 820, '2026-12-04T00:00:00.000Z'),
      termsOrder('1037', 420, '2026-11-20T00:00:00.000Z', { $app: { wholesale_desk: { terms: true, company_id: ids.company, date_due: '2026-11-20T00:00:00.000Z', invoice_number: 'INV-1037' } } }),
      termsOrder('1001', 0, '2026-10-01T00:00:00.000Z'), // fully paid: not open
    ];
    const link = (o: Rec) => `https://x/${o.number}`;
    expect(termsData(account(), company(), settings, orders, usd, link, NOW)).toEqual({
      approved: true, company: 'Harbor Street Café', group: 'trade', eligible: true, net_days: 30,
      credit_limit: { amount: 5000, currency: 'USD', formatted: '$5,000.00' },
      credit_used: { amount: 1240, currency: 'USD', formatted: '$1,240.00' },
      credit_available: { amount: 3760, currency: 'USD', formatted: '$3,760.00' },
      on_hold: false,
      minimum_order: { amount: 150, currency: 'USD', formatted: '$150.00' },
      minimum_first_order: false,
      how_to_pay: 'ACH to Harbor',
      open_orders: [
        { order_id: orders[1]!.id, number: '1037', invoice_number: 'INV-1037', total: { amount: 420, currency: 'USD', formatted: '$420.00' }, date_due: '2026-11-20T00:00:00.000Z', due_after_shipping: null, overdue: false, invoice_url: 'https://x/1037' },
        { order_id: orders[0]!.id, number: '1042', invoice_number: 'INV-1042', total: { amount: 820, currency: 'USD', formatted: '$820.00' }, date_due: '2026-12-04T00:00:00.000Z', due_after_shipping: null, overdue: false, invoice_url: 'https://x/1042' },
      ],
      overdue_count: 0,
      overdue_total: { amount: 0, currency: 'USD', formatted: '$0.00' },
    });
  });

  it('overdue invoices, paused terms, the overdue hold, at most 20 open orders', () => {
    const orders = [
      termsOrder('1', 100, '2026-10-01T00:00:00.000Z'), // 43 days late: past the 15-day hold
      termsOrder('2', 50.5, '2026-11-10T00:00:00.000Z', { currency: 'EUR', currency_base: 'USD', currency_rate: 0.5 }),
      ...Array.from({ length: 25 }, (_, i) => termsOrder(String(100 + i), 10, '2026-12-20T00:00:00.000Z')),
    ];
    const held = termsData(account(), company(), settings, orders, usd, undefined, NOW);
    expect(held).toMatchObject({
      eligible: false, on_hold: true,
      credit_used: { amount: 451 }, // 100 + 101 (50.50 EUR) + 25 × 10
      overdue_count: 2,
      overdue_total: { amount: 201, formatted: '$201.00' },
    });
    expect(held.open_orders).toHaveLength(20);
    expect(held.open_orders!.slice(0, 2).map((o) => [o.number, o.overdue, o.invoice_url])).toEqual([['1', true, null], ['2', true, null]]);
    expect(JSON.stringify(held).length).toBeLessThan(32 * 1024);
    // paused by the store: no terms shown
    expect(termsData(account(), company({ terms_hold: true }), settings, [], usd, undefined, NOW)).toMatchObject({ eligible: false, on_hold: true, net_days: null, credit_limit: null, credit_available: null });
    // no terms yet: approved, not eligible
    expect(termsData(account(), company({ net_days: null, credit_limit: null }), settings, [], usd, undefined, NOW)).toMatchObject({ approved: true, eligible: false, net_days: null });
  });

  it('the first order minimum, flagged, for a company\'s first order', () => {
    const first = readSettings(settingsWith({ terms: { minimums: [{ group: 'trade', amount: 150, first_amount: 400 }] } }));
    expect(termsData(account(), company(), first, [], usd, undefined, NOW, true)).toMatchObject({ minimum_order: { amount: 400 }, minimum_first_order: true });
    expect(termsData(account(), company(), first, [], usd, undefined, NOW, false)).toMatchObject({ minimum_order: { amount: 150 }, minimum_first_order: false });
    // a group without one: its minimum order, not flagged
    expect(termsData(account(), company(), settings, [], usd, undefined, NOW, true)).toMatchObject({ minimum_order: { amount: 150 }, minimum_first_order: false });
  });

  it('{approved: false} for a customer who isn\'t a company\'s buyer, or none', () => {
    expect(termsData(account({ $app: {} }), company(), settings, [], usd, undefined, NOW)).toEqual({ approved: false });
    expect(termsData(account(), company({ member_ids: [] }), settings, [], usd, undefined, NOW)).toEqual({ approved: false });
    expect(termsData(null, null, settings, [], usd, undefined, NOW)).toEqual({ approved: false });
  });
});

describe('invoice links', () => {
  it('sign an order and an expiry with the store\'s key; nothing else verifies', async () => {
    const token = await invoiceToken('k'.repeat(43), 'order1', NOW);
    expect(await verifyInvoiceToken('k'.repeat(43), 'order1', token, NOW)).toBe(true);
    expect(await verifyInvoiceToken('k'.repeat(43), 'order2', token, NOW)).toBe(false);
    expect(await verifyInvoiceToken('j'.repeat(43), 'order1', token, NOW)).toBe(false);
    expect(await verifyInvoiceToken('k'.repeat(43), 'order1', token, NOW + 200 * 86_400_000)).toBe(false); // expired
    expect(await verifyInvoiceToken('k'.repeat(43), 'order1', 'nonsense', NOW)).toBe(false);
    expect(invoiceUrl('https://shop.example/', 'order1', 't 1')).toBe('https://shop.example/.swell/apps/wholesale_desk/invoice/order1?t=t%201');
    expect(invoiceUrl('', 'order1', 't')).toBeNull();
  });

  it('statement links sign a company; the page checks them, and an invoice link never opens a statement', async () => {
    const key = 'k'.repeat(43);
    const token = await statementToken(key, 'company1', NOW);
    expect(await verifyStatementToken(key, 'company1', token, NOW)).toBe(true);
    expect(await verifyStatementToken(key, 'company2', token, NOW)).toBe(false);
    expect(await verifyStatementToken(key, 'company1', await invoiceToken(key, 'company1', NOW), NOW)).toBe(false);
    expect(await verifyInvoiceTokenFrontend(key, 'company1', token, NOW)).toBe(false);
    expect(await verifyInvoiceTokenFrontend(key, 'order1', await invoiceToken(key, 'order1', NOW), NOW)).toBe(true);
    expect(statementUrl('https://shop.example', 'company1', 't')).toBe('https://shop.example/.swell/apps/wholesale_desk/statement/company1?t=t');
  });
});

describe('storefront-terms', () => {
  const call = bridgeBody('data', 'terms', undefined, { page: { type: 'account' } });

  it('is a public POST route', () => {
    expect(config.route).toEqual({ methods: ['post'], public: true });
  });

  it('answers the buyer\'s company terms in the store\'s currency, with signed invoice links', async () => {
    const fake = fakeSwell({
      settings: settingsWith(),
      store: { currency: 'CAD', locale: 'en-CA' },
      db: {
        ...buyerDb(),
        orders: [
          termsOrder('1042', 820, '2026-12-04T00:00:00.000Z'),
          termsOrder('1040', 300, '2026-11-01T00:00:00.000Z', { paid: true }),
          termsOrder('1039', 200, '2026-11-01T00:00:00.000Z', { $app: { wholesale_desk: { company_id: ids.company } } }), // not on terms
          termsOrder('1038', 100, '2026-11-01T00:00:00.000Z', { $app: { wholesale_desk: { terms: true, company_id: 'd0000000000000000000000f' } } }), // another company
        ],
      },
    });
    const req = requestFor(fake, call, { account_id: ids.account });
    (req as any).store = { id: 's', url: 'https://shop.example', admin_url: '' };
    const data = await terms(req);
    expect(data).toMatchObject({ approved: true, company: 'Harbor Street Café', credit_used: { amount: 820, currency: 'CAD' }, open_orders: [{ number: '1042' }] });
    expect(data.open_orders![0]!.invoice_url).toMatch(/^https:\/\/shop\.example\/\.swell\/apps\/wholesale_desk\/invoice\/0+1042\?t=\d+\./);
    expect(fake.db['apps/wholesale_desk/keys']).toHaveLength(1); // the store's key, made on first use
  });

  it('reads whether it\'s the company\'s first order only when its group has a first order minimum', async () => {
    const settings = settingsWith({ terms: { minimums: [{ group: 'trade', amount: 150, first_amount: 400 }] } });
    const fresh = fakeSwell({ settings, db: buyerDb() });
    expect(await terms(requestFor(fresh, call, { account_id: ids.account }))).toMatchObject({ minimum_order: { amount: 400 }, minimum_first_order: true });
    const ordered = fakeSwell({ settings, db: { ...buyerDb(), orders: [{ id: 'o1', $app: { wholesale_desk: { company_id: ids.company } } }] } });
    expect(await terms(requestFor(ordered, call, { account_id: ids.account }))).toMatchObject({ minimum_order: { amount: 150 }, minimum_first_order: false });
    // the company's orders can't be read: the minimum order
    const unread = fakeSwell({ settings, db: buyerDb(), fail: (m, url, q) => (url === '/orders' && q?.fields === 'id' ? new Error('down') : null) });
    expect(await terms(requestFor(unread, call, { account_id: ids.account }))).toMatchObject({ minimum_order: { amount: 150 }, minimum_first_order: false });
  });

  it('a guest gets {approved: false} without a read; a customer outside a company too', async () => {
    const fake = fakeSwell({ settings: settingsWith(), db: { accounts: [account({ $app: {} })] } });
    expect(await terms(requestFor(fake, call))).toEqual({ approved: false });
    expect(fake.calls).toEqual([]);
    expect(await terms(requestFor(fake, call, { account_id: ids.account }))).toEqual({ approved: false });
  });

  it('refuses a call that isn\'t for this source', async () => {
    const fake = fakeSwell({ settings: settingsWith() });
    await expect(terms(requestFor(fake, bridgeBody('data', 'quotes'), { account_id: ids.account }))).rejects.toMatchObject({ status: 400 });
  });
});

describe('storefront-options', () => {
  it('which features are on, the same for everyone', async () => {
    const fake = fakeSwell({ settings: settingsWith({ quotes: { quotes_enabled: false }, terms: { minimums: [{ group: 'trade', amount: 150 }, { group: 'new', first_amount: 300 }], po_required: true } }) });
    expect(await options(requestFor(fake, bridgeBody('data', 'options')))).toEqual({
      quotes: false, terms: true, members_only: false, po_required: true, review_time: 'within two business days',
      minimums: [{ group: 'trade', amount: { amount: 150, currency: 'USD', formatted: '$150.00' } }],
      first_order_minimums: [{ group: 'new', amount: { amount: 300, currency: 'USD', formatted: '$300.00' } }],
      approval_group: 'trade', net_days: 30, lead_time: '', contact_email: '',
    });
    const off = fakeSwell({ settings: settingsWith({ terms: { terms_method: '' } }) });
    expect((await options(requestFor(off, bridgeBody('data', 'options')))).terms).toBe(false);
    await expect(options(requestFor(off, bridgeBody('data', 'terms')))).rejects.toMatchObject({ status: 400 });
  });
});
