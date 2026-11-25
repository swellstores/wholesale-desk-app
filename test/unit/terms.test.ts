import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { termsData } from '../../functions/lib/accounts';
import { baseAmount, formatMoney, money, owed, storeLocaleOf } from '../../functions/lib/money';
import { readSettings } from '../../functions/lib/settings';
import { post as terms, config } from '../../functions/storefront-terms';
import { bridgeBody, fakeSwell, ids, requestFor, settingsWith, type Rec } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const NOW = Date.parse('2026-11-13T12:00:00.000Z');
const usd = { currency: 'USD', locale: 'en-US' };
const account = (app: Rec = {}, over: Rec = {}) => ({
  id: ids.account, group: 'trade', type: 'business', name: 'Harbor Street Café LLC', balance: 0,
  $app: { wholesale: { company: 'Harbor Street Café', net_days: 30, credit_limit: 5000, ...app } }, ...over,
});
const termsOrder = (number: string, owed: number, due: string | null, over: Rec = {}) => ({
  id: `o${number.padStart(23, '0')}`, number, account_id: ids.account, grand_total: owed, payment_balance: -owed,
  $app: { wholesale: { terms: true, ...(due ? { date_due: due } : {}) } }, ...over,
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
  const settings = readSettings(settingsWith({ terms: { minimums: [{ group: 'trade', amount: 150 }] } }));

  it('matches the swell.json sample: company, terms, credit, balance, minimum, open invoices oldest due first', () => {
    const orders = [
      termsOrder('1042', 820, '2026-12-04T00:00:00.000Z'),
      termsOrder('1037', 420, '2026-11-20T00:00:00.000Z'),
      termsOrder('1001', 0, '2026-10-01T00:00:00.000Z'), // fully paid: not open
    ];
    expect(termsData(account(), settings, orders, usd, NOW)).toEqual({
      approved: true, company: 'Harbor Street Café', group: 'trade', eligible: true, net_days: 30,
      credit_limit: { amount: 5000, currency: 'USD', formatted: '$5,000.00' },
      credit_used: { amount: 1240, currency: 'USD', formatted: '$1,240.00' },
      credit_available: { amount: 3760, currency: 'USD', formatted: '$3,760.00' },
      balance: { amount: 0, currency: 'USD', formatted: '$0.00' },
      minimum_order: { amount: 150, currency: 'USD', formatted: '$150.00' },
      open_orders: [
        { number: '1037', total: { amount: 420, currency: 'USD', formatted: '$420.00' }, date_due: '2026-11-20T00:00:00.000Z', overdue: false },
        { number: '1042', total: { amount: 820, currency: 'USD', formatted: '$820.00' }, date_due: '2026-12-04T00:00:00.000Z', overdue: false },
      ],
      overdue_count: 0,
      overdue_total: { amount: 0, currency: 'USD', formatted: '$0.00' },
    });
  });

  it('overdue invoices, no limit (credit_available null), on hold, at most 20 open orders', () => {
    const orders = [
      termsOrder('1', 100, '2026-11-01T00:00:00.000Z'),
      termsOrder('2', 50.5, '2026-11-10T00:00:00.000Z', { currency: 'EUR', currency_base: 'USD', currency_rate: 0.5 }),
      ...Array.from({ length: 25 }, (_, i) => termsOrder(String(100 + i), 10, '2026-12-20T00:00:00.000Z')),
    ];
    const data = termsData(account({ credit_limit: null, terms_hold: true }, { balance: 25 }), settings, orders, usd, NOW);
    expect(data).toMatchObject({
      eligible: false, credit_limit: null, credit_available: null,
      credit_used: { amount: 451 }, // 100 + 101 (50.50 EUR) + 25 × 10
      balance: { amount: 25, formatted: '$25.00' },
      overdue_count: 2,
      overdue_total: { amount: 201, formatted: '$201.00' },
    });
    expect(data.open_orders).toHaveLength(20);
    expect(data.open_orders!.slice(0, 2).map((o) => [o.number, o.overdue])).toEqual([['1', true], ['2', true]]);
    expect(JSON.stringify(data).length).toBeLessThan(32 * 1024);
  });

  it('{approved: false} for an account that isn\'t approved, or none', () => {
    expect(termsData(account({}, { group: 'retail' }), settings, [], usd, NOW)).toEqual({ approved: false });
    expect(termsData(null, settings, [], usd, NOW)).toEqual({ approved: false });
  });
});

describe('storefront-terms', () => {
  const call = bridgeBody('data', 'terms', undefined, { page: { type: 'account' } });

  it('is a public POST route', () => {
    expect(config.route).toEqual({ methods: ['post'], public: true });
  });

  it('answers the signed-in customer\'s terms in at most 4 reads, in the store\'s currency', async () => {
    const fake = fakeSwell({
      settings: settingsWith(),
      store: { currency: 'CAD', locale: 'en-CA' },
      db: {
        accounts: [account()],
        orders: [
          termsOrder('1042', 820, '2026-12-04T00:00:00.000Z'),
          termsOrder('1040', 300, '2026-11-01T00:00:00.000Z', { paid: true }),
          termsOrder('1039', 200, '2026-11-01T00:00:00.000Z', { $app: { wholesale: {} } }), // not on terms
          termsOrder('1038', 100, '2026-11-01T00:00:00.000Z', { account_id: ids.other }),
        ],
      },
    });
    const data = await terms(requestFor(fake, call, { account_id: ids.account }));
    expect(data).toMatchObject({ approved: true, credit_used: { amount: 820, currency: 'CAD' }, open_orders: [{ number: '1042' }] });
    expect(fake.reads().length).toBeLessThanOrEqual(3); // + settings: 4
  });

  it('a guest gets {approved: false} without a read; a non-member while the gate is on too', async () => {
    const fake = fakeSwell({ settings: settingsWith(), db: { accounts: [account({}, { group: 'retail' })] } });
    expect(await terms(requestFor(fake, call))).toEqual({ approved: false });
    expect(fake.calls).toEqual([]);
    expect(await terms(requestFor(fake, call, { account_id: ids.account }))).toEqual({ approved: false });
  });

  it('refuses a call that isn\'t for this source', async () => {
    const fake = fakeSwell({ settings: settingsWith() });
    await expect(terms(requestFor(fake, bridgeBody('data', 'quotes'), { account_id: ids.account }))).rejects.toMatchObject({ status: 400 });
  });
});
