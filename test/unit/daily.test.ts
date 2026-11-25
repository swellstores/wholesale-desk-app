import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { budgetOf, expireQuotes, refreshCreditUsed, reminderKind, sendReminders } from '../../functions/lib/daily';
import daily, { config } from '../../functions/daily';
import { fakeSwell, ids, requestFor, settingsWith, type Rec } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const DAY = 86_400_000;
const NOW = Date.parse('2026-11-13T06:00:00.000Z');
const iso = (ms: number) => new Date(ms).toISOString();
const QUOTES = 'apps/wholesale/quotes';
const REMINDERS = 'apps/wholesale/reminders';
const appValues = (values: object) => ({ $app: { wholesale: values } });
const termsOrder = (id: string, owed: number, due: number | null, app: Rec = {}, over: Rec = {}) => ({
  id, number: id.slice(-4), account_id: ids.account, currency: 'USD', grand_total: owed, payment_balance: -owed, paid: false, canceled: false,
  $app: { wholesale: { terms: true, ...(due !== null ? { date_due: iso(due) } : {}), ...app } }, ...over,
});

describe('reminder decisions', () => {
  const kind = (due: number | null, app: Rec = {}, over: Rec = {}) => reminderKind(termsOrder('o1', 100, due, app, over), NOW, 5);

  it('due soon (within due_soon_days) once; overdue once more', () => {
    expect(kind(NOW + 3 * DAY)).toBe('due_soon');
    expect(kind(NOW + 5 * DAY)).toBe('due_soon');
    expect(kind(NOW + 3 * DAY, { reminder_sent: 'none' })).toBe('due_soon');
    expect(kind(NOW + 3 * DAY, { reminder_sent: 'due_soon' })).toBeNull();
    expect(kind(NOW + 6 * DAY)).toBeNull();
    expect(kind(NOW - 1)).toBe('overdue');
    expect(kind(NOW - DAY, { reminder_sent: 'due_soon' })).toBe('overdue');
    expect(kind(NOW - DAY, { reminder_sent: 'overdue' })).toBeNull();
  });

  it('none for paid, canceled, fully paid, not on terms, or without a due date', () => {
    expect(kind(NOW - DAY, {}, { paid: true })).toBeNull();
    expect(kind(NOW - DAY, {}, { canceled: true })).toBeNull();
    expect(kind(NOW - DAY, {}, { payment_balance: 0 })).toBeNull();
    expect(kind(NOW - DAY, { terms: false })).toBeNull();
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

  it('creates reminders with the customer\'s email and marks the orders', async () => {
    const fake = fakeSwell({
      db: {
        accounts: [{ id: ids.account, email: 'b@harbor.com' }],
        orders: [
          termsOrder('o0000000000000000000a001', 420, NOW + 2 * DAY),
          termsOrder('o0000000000000000000a002', 820, NOW - DAY, { reminder_sent: 'due_soon' }),
          termsOrder('o0000000000000000000a003', 50, NOW - DAY, { reminder_sent: 'overdue' }),
          termsOrder('o0000000000000000000a004', 75, NOW + 30 * DAY),
          termsOrder('o0000000000000000000a005', 60, NOW - DAY, {}, { paid: true }),
        ],
      },
    });
    expect(await sendReminders(fake.swell, appValues, budgetOf(5000), NOW, 5)).toBe(2);
    expect(fake.db[REMINDERS]).toEqual([
      expect.objectContaining({ order_id: 'o0000000000000000000a001', order_number: 'a001', email: 'b@harbor.com', kind: 'due_soon', amount: 420, currency: 'USD', date_due: iso(NOW + 2 * DAY) }),
      expect.objectContaining({ order_id: 'o0000000000000000000a002', kind: 'overdue', amount: 820 }),
    ]);
    expect(fake.db.orders!.map((o) => o.$app.wholesale.reminder_sent)).toEqual(['due_soon', 'overdue', 'overdue', undefined, undefined]);
  });

  it('refreshes credit used: changed accounts, and 0 where nothing is open any more', async () => {
    const other = 'a00000000000000000000003';
    const fake = fakeSwell({
      db: {
        accounts: [
          { id: ids.account, $app: { wholesale: { credit_used: 100 } } },
          { id: ids.other, $app: { wholesale: { credit_used: 300 } } },
          { id: other, $app: { wholesale: { credit_used: 500 } } },
        ],
        orders: [
          termsOrder('o1', 400, NOW), termsOrder('o2', 200, NOW),
          termsOrder('o3', 300, NOW, {}, { account_id: ids.other }),
        ],
      },
    });
    expect(await refreshCreditUsed(fake.swell, appValues, budgetOf(5000))).toBe(2);
    expect(fake.db.accounts!.map((a) => a.$app.wholesale.credit_used)).toEqual([600, 300, 0]);
  });

  it('stops at the time budget: nothing half done is written', async () => {
    const fake = fakeSwell({ db: { [QUOTES]: [{ id: 'b1', status: 'quoted', date_expires: iso(NOW - DAY) }], orders: [termsOrder('o1', 1, NOW)] } });
    const spent = budgetOf(0);
    expect(await expireQuotes(fake.swell, spent, NOW)).toBe(0);
    expect(await refreshCreditUsed(fake.swell, appValues, spent)).toBeNull();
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
        [QUOTES]: [{ id: 'b1', status: 'quoted', date_expires: iso(Date.now() - DAY) }],
        orders: [termsOrder('o1', 100, Date.now() + 8 * DAY)],
      },
    });
    await daily(requestFor(fake, {}));
    expect(fake.db[QUOTES]![0]!.status).toBe('expired');
    expect(fake.db[REMINDERS]).toHaveLength(1);
    expect(fake.find('accounts', ids.account)!.$app.wholesale.credit_used).toBe(100);
  });
});
