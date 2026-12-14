// A company's statement (open invoices by age, payments received) and the monthly statement emails the daily job makes.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { budgetOf, sendStatements, type StatementCtx } from '../../functions/lib/daily';
import { readSettings } from '../../functions/lib/settings';
import { statementOf } from '../../functions/lib/statements';
import { statementHtml } from '../../frontend/lib/statement-page';
import { COMPANIES, fakeSwell, ids, settingsWith, type Rec } from '../helpers/fake-swell';

beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-01T06:00:00.000Z');
const iso = (ms: number) => new Date(ms).toISOString();
const STATEMENTS = 'apps/wholesale_desk/statements';
const OTHER = 'd00000000000000000000002';
let n = 0;
const order = (owed: number, due: number | null, app: Rec = {}, over: Rec = {}) => {
  n += 1;
  const id = `e000000000000000000000${String(n).padStart(2, '0')}`;
  return {
    id, number: String(1000 + n), account_id: ids.account, currency: 'USD', grand_total: owed + (over.paid_part ?? 0), payment_balance: -owed, paid: owed <= 0, canceled: false,
    date_created: iso(NOW - 40 * DAY), date_updated: iso(NOW - 5 * DAY),
    $app: { wholesale_desk: { terms: true, company_id: ids.company, ...(due !== null ? { date_due: iso(due) } : {}), ...app } }, ...over,
  };
};
const payment = (orderId: string, amount: number, daysAgo: number, over: Rec = {}) => ({
  id: `f0000000000000000000${String((n += 1)).padStart(4, '0')}`, order_id: orderId, amount, success: true, transaction_id: 'ACH: 88213045', date_created: iso(NOW - daysAgo * DAY), ...over,
});

describe('a company statement', () => {
  it('open invoices oldest due first, aged; payments of the last 90 days; other companies left out', async () => {
    n = 0;
    const late45 = order(300, NOW - 45 * DAY);
    const late9 = order(420, NOW - 9 * DAY, { invoice_number: 'INV-X9' });
    const current = order(820, NOW + 14 * DAY);
    const shipping = order(1000, null, { due_from: 'shipment', net_days: 30 });
    const paidOff = order(0, NOW - 20 * DAY, {}, { paid: true, grand_total: 500 });
    const euro = order(100, NOW + 3 * DAY, {}, { currency: 'EUR', currency_base: 'USD', currency_rate: 0.5 });
    const others = order(999, NOW - 70 * DAY, { company_id: OTHER });
    const fake = fakeSwell({
      db: {
        orders: [late45, late9, current, shipping, paidOff, euro, others],
        payments: [
          payment(paidOff.id, 500, 10),
          payment(current.id, 56, 20, { amount_refunded: 6 }),
          payment(late9.id, 100, 120), // older than 90 days
          payment(late9.id, 80, 3, { success: false }),
          payment(others.id, 999, 2),
        ],
      },
    });
    const s = await statementOf(fake.swell, ids.company, 'INV-', NOW);
    expect(s.open.map((l) => [l.invoice_number, l.days_late, l.owed])).toEqual([
      ['INV-1001', 45, 300], ['INV-X9', 9, 420], ['INV-1006', 0, 200], ['INV-1003', 0, 820], ['INV-1004', 0, 1000],
    ]);
    expect(s.open[4]).toMatchObject({ date_due: null, due_after_shipping: 30 });
    expect(s.aging).toEqual({ current: 2020, d1_30: 420, d31_60: 300, d60: 0 });
    expect(s).toMatchObject({ total: 2740, overdue: 720, received: 550, as_of: iso(NOW), payments_since: iso(NOW - 90 * DAY) });
    expect(s.payments).toEqual([
      { date: iso(NOW - 10 * DAY), invoice_number: 'INV-1005', reference: 'ACH: 88213045', amount: 500 },
      { date: iso(NOW - 20 * DAY), invoice_number: 'INV-1003', reference: 'ACH: 88213045', amount: 50 },
    ]);
  });

  it('the page: aging, invoice links, after-shipping dues and empty states, with text escaped', async () => {
    n = 0;
    const fake = fakeSwell({ db: { orders: [order(420, NOW - 9 * DAY), order(1000, null, { due_from: 'shipment', net_days: 30 })], payments: [] } });
    const s = await statementOf(fake.swell, ids.company, 'INV-', NOW);
    const html = statementHtml({
      store: { name: 'Harbor <Roasters>', remit_to: '', how_to_pay: 'ACH', vat_number: '' }, company: 'Pike & Co', vat_number: null, currency: 'USD',
      statement: s, invoiceUrl: (id) => `/.swell/apps/wholesale_desk/invoice/${id}?t=x`,
    });
    expect(html).toContain('Harbor &lt;Roasters&gt;');
    expect(html).toContain('Pike &amp; Co');
    expect(html).toContain('$1,420.00');
    expect(html).toContain('9 days late');
    expect(html).toContain('30 days after shipping');
    expect(html).toContain(`href="/.swell/apps/wholesale_desk/invoice/${s.open[0]!.order_id}?t=x"`);
    expect(html).toContain('No payments received in the last 90 days.');
    const clear = statementHtml({ store: { name: 'H', remit_to: '', how_to_pay: '', vat_number: '' }, company: 'Pike', vat_number: null, currency: 'USD', statement: { ...s, open: [], total: 0, overdue: 0 }, invoiceUrl: () => null });
    expect(clear).toContain('No open invoices.');
    expect(clear).toContain('Nothing owed');
  });
});

describe('monthly statement emails', () => {
  const companies = (over: Rec = {}) => [
    { id: ids.company, name: 'Harbor Street Café', contact_email: 'maya@harbor.example', ...over },
    { id: OTHER, name: 'Pike Grocers', contact_email: '' },
  ];
  const ctx = (over: Partial<StatementCtx> = {}, terms: Rec = { statements: true, how_to_pay: 'ACH to Harbor' }): StatementCtx => ({
    budget: budgetOf(5000), now: NOW, currency: 'USD',
    terms: readSettings(settingsWith({ terms })).terms,
    statementUrl: async (id) => `https://shop.example/statement/${id}?t=x`,
    ...over,
  });
  const setup = (company: Rec = {}, fail?: (method: string, url: string) => Error | null) => {
    n = 0;
    return fakeSwell({ fail, db: { orders: [order(420, NOW - 9 * DAY), order(820, NOW + 14 * DAY), order(999, NOW, { company_id: OTHER })], payments: [], [COMPANIES]: companies(company) } });
  };

  it('in the first days of the month, once per company: a statements record, then the company marked', async () => {
    const fake = setup();
    expect(await sendStatements(fake.swell, ctx())).toBe(1);
    expect(fake.db[STATEMENTS]).toEqual([expect.objectContaining({
      company_id: ids.company, company_name: 'Harbor Street Café', email: 'maya@harbor.example', period: '2026-12',
      total: 1240, overdue: 420, currency: 'USD', open_count: 2, received: 0,
      statement_url: `https://shop.example/statement/${ids.company}?t=x`, how_to_pay: 'ACH to Harbor',
    })]);
    expect(fake.find(COMPANIES, ids.company)!.statement_period).toBe('2026-12');
    // the next day: already sent this month
    expect(await sendStatements(fake.swell, ctx({ now: NOW + DAY }))).toBe(0);
    // next month: again
    expect(await sendStatements(fake.swell, ctx({ now: Date.parse('2027-01-02T06:00:00.000Z') }))).toBe(1);
    expect(fake.db[STATEMENTS]).toHaveLength(2);
  });

  it('none when the setting is off, after the first days of the month, or for a company with nothing owed', async () => {
    const fake = setup();
    expect(await sendStatements(fake.swell, ctx({}, { statements: false }))).toBe(0);
    expect(await sendStatements(fake.swell, ctx({ now: Date.parse('2026-12-08T06:00:00.000Z') }))).toBe(0);
    fake.db.orders = fake.db.orders!.map((o) => ({ ...o, payment_balance: 0 }));
    expect(await sendStatements(fake.swell, ctx())).toBe(0);
    expect(fake.db[STATEMENTS] ?? []).toHaveLength(0);
    expect(readSettings(settingsWith()).terms.statements).toBe(false);
  });

  it('a failed record leaves the company unmarked, so the next day tries again', async () => {
    const fake = setup({}, (method, url) => (method === 'POST' && url.includes('statements') ? new Error('down') : null));
    expect(await sendStatements(fake.swell, ctx())).toBe(0);
    expect(fake.find(COMPANIES, ids.company)!.statement_period).toBeUndefined();
  });
});
