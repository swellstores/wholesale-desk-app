import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { budgetOf, deleteDeclined, expireQuotes, refreshCreditUsed, reminderKind, sendReminders, type ReminderCtx } from '../../functions/lib/daily';
import daily, { config } from '../../functions/daily';
import { readSettings } from '../../functions/lib/settings';
import { COMPANIES, fakeSwell, ids, requestFor, settingsWith, type Rec } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const DAY = 86_400_000;
const NOW = Date.parse('2026-11-13T06:00:00.000Z');
const iso = (ms: number) => new Date(ms).toISOString();
const QUOTES = 'apps/wholesale_desk/quotes';
const REMINDERS = 'apps/wholesale_desk/reminders';
const APPS = 'apps/wholesale_desk/applications';
const appValues = (values: object) => ({ $app: { wholesale_desk: values } });
const termsOrder = (id: string, owed: number, due: number | null, app: Rec = {}, over: Rec = {}) => ({
  id, number: id.slice(-4), account_id: ids.account, currency: 'USD', grand_total: owed, payment_balance: -owed, paid: false, canceled: false,
  $app: { wholesale_desk: { terms: true, company_id: ids.company, ...(due !== null ? { date_due: iso(due) } : {}), ...app } }, ...over,
});
const ctx = (over: Partial<ReminderCtx> = {}): ReminderCtx => ({
  appValues, budget: budgetOf(5000), now: NOW,
  terms: readSettings(settingsWith({ terms: { how_to_pay: 'ACH to Harbor' } })).terms,
  invoiceUrl: async (id) => `https://shop.example/invoice/${id}`,
  ...over,
});

describe('reminder decisions', () => {
  const kind = (due: number | null, app: Rec = {}, over: Rec = {}, hold: number | null = 15) => reminderKind(termsOrder('o1', 100, due, app, over), NOW, 5, hold);

  it('due soon, due today, overdue after 7 days, then the hold, each once and in order', () => {
    expect(kind(NOW + 3 * DAY)).toBe('due_soon');
    expect(kind(NOW + 5 * DAY)).toBe('due_soon');
    expect(kind(NOW + 3 * DAY, { reminder_sent: 'none' })).toBe('due_soon');
    expect(kind(NOW + 3 * DAY, { reminder_sent: 'due_soon' })).toBeNull();
    expect(kind(NOW + 6 * DAY)).toBeNull();
    expect(kind(NOW + 2 * 3_600_000)).toBe('due_today'); // later today
    expect(kind(NOW - 3_600_000, { reminder_sent: 'due_soon' })).toBe('due_today'); // earlier today
    expect(kind(NOW - 3 * DAY, { reminder_sent: 'due_today' })).toBeNull(); // between: waits for overdue
    expect(kind(NOW - 8 * DAY, { reminder_sent: 'due_today' })).toBe('overdue');
    expect(kind(NOW - 8 * DAY, { reminder_sent: 'overdue' })).toBeNull();
    expect(kind(NOW - 16 * DAY, { reminder_sent: 'overdue' })).toBe('hold');
    expect(kind(NOW - 16 * DAY, { reminder_sent: 'hold' })).toBeNull();
    expect(kind(NOW - 16 * DAY, { reminder_sent: 'overdue' }, {}, null)).toBeNull(); // no hold set: no hold notice
  });

  it('none for paid, canceled, fully paid, not on terms, or without a due date', () => {
    expect(kind(NOW - 8 * DAY, {}, { paid: true })).toBeNull();
    expect(kind(NOW - 8 * DAY, {}, { canceled: true })).toBeNull();
    expect(kind(NOW - 8 * DAY, {}, { payment_balance: 0 })).toBeNull();
    expect(kind(NOW - 8 * DAY, { terms: false })).toBeNull();
    expect(kind(null)).toBeNull();
  });
});

describe('the daily steps', () => {
  it('expires quotes still quoted after their expiry date', async () => {
    const fake = fakeSwell({
      db: {
        [QUOTES]: [
          { id: 'b1', status: 'quoted', date_expires: iso(NOW - DAY) },
          { id: 'b2', status: 'quoted', date_expires: iso(NOW + DAY) },
          { id: 'b3', status: 'accepted', date_expires: iso(NOW - DAY) },
        ],
      },
    });
    expect(await expireQuotes(fake.swell, budgetOf(5000), NOW)).toBe(1);
    expect(fake.db[QUOTES]!.map((q) => q.status)).toEqual(['expired', 'quoted', 'accepted']);
  });

  it('creates reminders with the buyer\'s email, invoice link and How to pay, and marks the orders', async () => {
    const fake = fakeSwell({
      db: {
        accounts: [{ id: ids.account, email: 'b@harbor.com' }],
        [COMPANIES]: [{ id: ids.company, name: 'Harbor' }],
        orders: [
          termsOrder('o0000000000000000000a001', 420, NOW + 2 * DAY),
          termsOrder('o0000000000000000000a002', 820, NOW - 8 * DAY, { reminder_sent: 'due_today', invoice_number: 'INV-a002' }),
          termsOrder('o0000000000000000000a003', 50, NOW - 8 * DAY, { reminder_sent: 'overdue' }),
          termsOrder('o0000000000000000000a004', 75, NOW + 30 * DAY),
          termsOrder('o0000000000000000000a005', 60, NOW - 8 * DAY, {}, { paid: true }),
          termsOrder('o0000000000000000000a006', 90, NOW - 20 * DAY, { reminder_sent: 'overdue' }),
        ],
      },
    });
    expect(await sendReminders(fake.swell, ctx())).toBe(3);
    expect(fake.db[REMINDERS]).toEqual([
      expect.objectContaining({
        order_id: 'o0000000000000000000a001', order_number: 'a001', company_id: ids.company, email: 'b@harbor.com', kind: 'due_soon', amount: 420, currency: 'USD',
        date_due: iso(NOW + 2 * DAY), invoice_number: 'INV-a001', invoice_url: 'https://shop.example/invoice/o0000000000000000000a001', how_to_pay: 'ACH to Harbor',
      }),
      expect.objectContaining({ order_id: 'o0000000000000000000a002', kind: 'overdue', amount: 820, invoice_number: 'INV-a002' }),
      expect.objectContaining({ order_id: 'o0000000000000000000a006', kind: 'hold', overdue_count: 1 }),
    ]);
    expect(fake.db.orders!.map((o) => o.$app.wholesale_desk.reminder_sent)).toEqual(['due_soon', 'overdue', 'overdue', undefined, undefined, 'hold']);
  });

  it('an overdue reminder also tells the company\'s sales rep; other reminders don\'t', async () => {
    const rep = { id: 'e00000000000000000000001', name: 'Jordan Lee', email: 'jordan@harbor-roasters.com' };
    const fake = fakeSwell({
      db: {
        accounts: [{ id: ids.account, email: 'b@harbor.com' }],
        [COMPANIES]: [{ id: ids.company, name: 'Harbor', rep_id: rep.id }],
        'apps/wholesale_desk/reps': [rep],
        orders: [
          termsOrder('o0000000000000000000a001', 420, NOW + 2 * DAY),
          termsOrder('o0000000000000000000a002', 820, NOW - 8 * DAY, { reminder_sent: 'due_today', invoice_number: 'INV-a002' }),
        ],
      },
    });
    expect(await sendReminders(fake.swell, ctx())).toBe(2);
    expect(fake.db['apps/wholesale_desk/rep-notices']).toEqual([expect.objectContaining({
      kind: 'overdue', rep_email: 'jordan@harbor-roasters.com', company_id: ids.company, company_name: 'Harbor', number: 'INV-a002', amount: 820, currency: 'USD', date_due: iso(NOW - 8 * DAY),
    })]);
  });

  it('no reminders for a company with reminders paused', async () => {
    const fake = fakeSwell({
      db: {
        accounts: [{ id: ids.account, email: 'b@harbor.com' }],
        [COMPANIES]: [{ id: ids.company, name: 'Harbor', reminders_paused: true }],
        orders: [termsOrder('o0000000000000000000a001', 420, NOW + 2 * DAY)],
      },
    });
    expect(await sendReminders(fake.swell, ctx())).toBe(0);
    expect(fake.db[REMINDERS]).toBeUndefined();
  });

  it('refreshes companies\' credit used: changed ones, and 0 where nothing is open any more', async () => {
    const c2 = 'd00000000000000000000002';
    const c3 = 'd00000000000000000000003';
    const fake = fakeSwell({
      db: {
        [COMPANIES]: [{ id: ids.company, credit_used: 100 }, { id: c2, credit_used: 300 }, { id: c3, credit_used: 500 }],
        orders: [
          termsOrder('o1', 400, NOW), termsOrder('o2', 200, NOW),
          termsOrder('o3', 300, NOW, { company_id: c2 }),
        ],
      },
    });
    expect(await refreshCreditUsed(fake.swell, budgetOf(5000))).toBe(2);
    expect(fake.db[COMPANIES]!.map((c) => c.credit_used)).toEqual([600, 300, 0]);
  });

  it('deletes declined applications older than the retention; 0 keeps them', async () => {
    const fake = fakeSwell({
      db: {
        [APPS]: [
          { id: 'e1', status: 'declined', date_reviewed: '2025-10-01T00:00:00.000Z' },
          { id: 'e2', status: 'declined', date_reviewed: '2026-10-01T00:00:00.000Z' },
          { id: 'e3', status: 'approved', date_reviewed: '2025-01-01T00:00:00.000Z' },
        ],
      },
    });
    expect(await deleteDeclined(fake.swell, budgetOf(5000), NOW, 0)).toBe(0);
    expect(await deleteDeclined(fake.swell, budgetOf(5000), NOW, 12)).toBe(1);
    expect(fake.db[APPS]!.map((a) => a.id)).toEqual(['e2', 'e3']);
  });

  it('stops at the time budget: nothing half done is written', async () => {
    const fake = fakeSwell({ db: { [QUOTES]: [{ id: 'b1', status: 'quoted', date_expires: iso(NOW - DAY) }], orders: [termsOrder('o1', 1, NOW)] } });
    const spent = budgetOf(0);
    expect(await expireQuotes(fake.swell, spent, NOW)).toBe(0);
    expect(await refreshCreditUsed(fake.swell, spent)).toBeNull();
    expect(fake.calls).toEqual([]);
  });
});

describe('daily', () => {
  it('runs every day at 06:00 within the 10 s timeout', () => {
    expect(config.cron).toEqual({ schedule: '0 6 * * *' });
    expect(config.timeout).toBe(10000);
  });

  it('runs every step, with the reminder window from the settings', async () => {
    const fake = fakeSwell({
      settings: settingsWith({ terms: { due_soon_days: 10 } }),
      db: {
        accounts: [{ id: ids.account, email: 'b@harbor.com' }],
        [COMPANIES]: [{ id: ids.company, name: 'Harbor' }],
        [QUOTES]: [{ id: 'b1', status: 'quoted', date_expires: iso(Date.now() - DAY) }],
        orders: [termsOrder('o1', 100, Date.now() + 8 * DAY)],
      },
    });
    await daily(requestFor(fake, {}));
    expect(fake.db[QUOTES]![0]!.status).toBe('expired');
    expect(fake.db[REMINDERS]).toHaveLength(1);
    expect(fake.find(COMPANIES, ids.company)!.credit_used).toBe(100);
  });
});
