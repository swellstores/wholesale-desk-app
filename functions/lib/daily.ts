// The daily job's steps: expire quotes, payment-terms reminders, credit-used snapshots. Each pages through its
// records (100 at a time, by id) and stops when the time budget runs out; the next day carries on.
import { OPEN_TERMS, OPEN_TERMS_FIELDS, wholesaleOf } from './accounts';
import { baseAmount, owed } from './money';
import { APP_ID, DAY_MS, QUOTES, REMINDERS, errorText, isNum, isRecordId, mapLimit, resultsOf, round2, type Obj } from './util';
import { swellPost, swellPut } from './write';

export const PAGE = 100;
const CONCURRENCY = 5;

export interface Budget { left(): number }
export const budgetOf = (ms: number, clock: () => number = Date.now): Budget => {
  const end = clock() + ms;
  return { left: () => end - clock() };
};

type AppValues = (values: object) => object;

// Pages of a collection after a cursor (id order), while the budget lasts
async function eachPage(swell: SwellAPI, url: string, query: Obj, budget: Budget, fn: (page: Obj[]) => Promise<void>): Promise<boolean> {
  let after: string | null = null;
  for (;;) {
    if (budget.left() <= 0) return false;
    const where = { ...(query.where ?? {}), ...(after ? { id: { $gt: after } } : {}) };
    const page = resultsOf(await swell.get(url, { ...query, where, sort: 'id asc', limit: PAGE }));
    if (page.length) await fn(page);
    if (page.length < PAGE) return true;
    after = String(page[page.length - 1]?.id);
  }
}

// 1. Quotes still quoted after their expiry date → expired
export async function expireQuotes(swell: SwellAPI, budget: Budget, now: number): Promise<number> {
  let expired = 0;
  await eachPage(swell, QUOTES, { where: { status: 'quoted', date_expires: { $lt: new Date(now).toISOString() } }, fields: 'id' }, budget, async (page) => {
    await mapLimit(page, CONCURRENCY, async (quote) => {
      try {
        await swellPut(swell, `${QUOTES}/${quote.id}`, { status: 'expired' });
        expired += 1;
      } catch (err) {
        console.error(`wholesale: daily: quote ${quote.id} not expired: ${errorText(err)}`);
      }
    });
  });
  return expired;
}

// 2. The reminder an open order on terms is due: due_soon within `dueSoonDays` of its due date (once), overdue
// after it (once more); none for a paid, canceled or fully paid order, or one without a due date
export function reminderKind(order: Obj, now: number, dueSoonDays: number): 'due_soon' | 'overdue' | null {
  const w = wholesaleOf(order);
  if (w.terms !== true || order.paid === true || order.canceled === true || order.draft === true) return null;
  if (owed(order) <= 0) return null;
  const due = typeof w.date_due === 'string' ? Date.parse(w.date_due) : NaN;
  if (!Number.isFinite(due)) return null;
  const sent = w.reminder_sent;
  if (due < now) return sent === 'overdue' ? null : 'overdue';
  if (due - now <= dueSoonDays * DAY_MS) return !sent || sent === 'none' ? 'due_soon' : null;
  return null;
}

// Creates a reminders record (the Terms reminder notification emails it), then marks the order. A failed mark means
// the reminder is sent again the next day rather than never.
export async function sendReminders(swell: SwellAPI, appValues: AppValues, budget: Budget, now: number, dueSoonDays: number): Promise<number> {
  let sent = 0;
  const where = {
    ...OPEN_TERMS,
    [`$app.${APP_ID}.date_due`]: { $lte: new Date(now + dueSoonDays * DAY_MS).toISOString() },
    [`$app.${APP_ID}.reminder_sent`]: { $ne: 'overdue' },
  };
  await eachPage(swell, '/orders', { where, fields: OPEN_TERMS_FIELDS }, budget, async (page) => {
    const due = page.map((order) => ({ order, kind: reminderKind(order, now, dueSoonDays) })).filter((x) => x.kind !== null);
    if (!due.length) return;
    const ids = [...new Set(due.map((x) => String(x.order.account_id ?? '')).filter(isRecordId))];
    const accounts = ids.length ? resultsOf(await swell.get('/accounts', { where: { id: { $in: ids } }, fields: 'id,email', limit: ids.length })) : [];
    const emails = new Map(accounts.map((a) => [String(a.id), typeof a.email === 'string' ? a.email : '']));
    await mapLimit(due, CONCURRENCY, async ({ order, kind }) => {
      const email = emails.get(String(order.account_id)) ?? '';
      if (!email) {
        console.warn(`wholesale: daily: order ${order.id} has no customer email; no reminder`);
        return;
      }
      try {
        await swellPost(swell, REMINDERS, {
          order_id: String(order.id),
          order_number: String(order.number ?? ''),
          account_id: String(order.account_id),
          email,
          kind,
          amount: owed(order),
          ...(typeof order.currency === 'string' ? { currency: order.currency } : {}),
          date_due: wholesaleOf(order).date_due,
        });
        await swellPut(swell, `/orders/${order.id}`, appValues({ reminder_sent: kind }));
        sent += 1;
      } catch (err) {
        console.error(`wholesale: daily: reminder for order ${order.id} failed: ${errorText(err)}`);
      }
    });
  });
  return sent;
}

// 3. $app.wholesale.credit_used on accounts: what their open orders on terms owe (base currency), and 0 for accounts
// whose snapshot is above 0 with nothing open any more. Written only where it changed; nothing is written when the
// sums couldn't be finished within the budget (null).
export async function refreshCreditUsed(swell: SwellAPI, appValues: AppValues, budget: Budget): Promise<number | null> {
  const owedBy = new Map<string, number>();
  const complete = await eachPage(swell, '/orders', { where: OPEN_TERMS, fields: 'id,account_id,payment_balance,currency,currency_base,currency_rate' }, budget, async (page) => {
    for (const o of page) {
      if (!o.account_id) continue;
      const id = String(o.account_id);
      owedBy.set(id, round2((owedBy.get(id) ?? 0) + baseAmount(o, owed(o))));
    }
  });
  if (!complete) return null;

  const snapshots = new Map<string, number>();
  const read = await eachPage(swell, '/accounts', { where: { [`$app.${APP_ID}.credit_used`]: { $gt: 0 } }, fields: 'id,$app' }, budget, async (page) => {
    for (const a of page) {
      const used = wholesaleOf(a).credit_used;
      snapshots.set(String(a.id), isNum(used) ? used : 0);
    }
  });
  if (!read) return null;

  const changes: [string, number][] = [];
  for (const [id, used] of owedBy) if (round2(snapshots.get(id) ?? 0) !== used) changes.push([id, used]);
  for (const id of snapshots.keys()) if (!owedBy.has(id)) changes.push([id, 0]);

  let written = 0;
  await mapLimit(changes, CONCURRENCY, async ([id, used]) => {
    if (budget.left() <= 0 || !isRecordId(id)) return;
    try {
      await swellPut(swell, `/accounts/${id}`, appValues({ credit_used: used }));
      written += 1;
    } catch (err) {
      console.error(`wholesale: daily: credit used of account ${id} not written: ${errorText(err)}`);
    }
  });
  return written;
}
