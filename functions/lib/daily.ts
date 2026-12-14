// The daily job's steps: expire quotes, payment-terms reminders, credit-used snapshots, monthly statements. Each pages through its
// records (100 at a time, by id) and stops when the time budget runs out; the next day carries on.
import { OPEN_TERMS, OPEN_TERMS_FIELDS, wholesaleOf } from './companies';
import type { TermsSettings } from './settings';
import { baseAmount, owed } from './money';
import { statementOf } from './statements';
import { APP_ID, APPLICATIONS, COMPANIES, DAY_MS, QUOTES, REMINDERS, STATEMENTS, errorText, isNum, isRecordId, mapLimit, resultsOf, round2, type Obj } from './util';
import { notifyRep } from './reps';
import { functionsApi, swellPost, swellPut } from './write';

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

// 2. The reminder an open order on terms is due, each once and in order: due_soon within `dueSoonDays` of its due
// date, due_today on it, overdue 7 days after it, and hold once it's past the overdue hold (new terms orders then wait
// for payment). None for a paid, canceled or fully paid order, or one without a due date.
export type ReminderKind = 'due_soon' | 'due_today' | 'overdue' | 'hold';
const ORDER: (ReminderKind | 'none')[] = ['none', 'due_soon', 'due_today', 'overdue', 'hold'];
export const OVERDUE_AFTER_DAYS = 7;

export function reminderKind(order: Obj, now: number, dueSoonDays: number, holdDays: number | null = null): ReminderKind | null {
  const w = wholesaleOf(order);
  if (w.terms !== true || order.paid === true || order.canceled === true || order.draft === true) return null;
  if (owed(order) <= 0) return null;
  const due = typeof w.date_due === 'string' ? Date.parse(w.date_due) : NaN;
  if (!Number.isFinite(due)) return null;
  const sent = Math.max(0, ORDER.indexOf((w.reminder_sent as ReminderKind) ?? 'none'));
  const late = now - due; // ms past due (negative before)
  let kind: ReminderKind | null = null;
  if (holdDays !== null && late > holdDays * DAY_MS) kind = 'hold';
  else if (late > OVERDUE_AFTER_DAYS * DAY_MS) kind = 'overdue';
  else if (new Date(due).toISOString().slice(0, 10) === new Date(now).toISOString().slice(0, 10)) kind = 'due_today';
  else if (late < 0 && -late <= dueSoonDays * DAY_MS) kind = 'due_soon';
  if (!kind) return null;
  return ORDER.indexOf(kind) > sent ? kind : null;
}

export interface ReminderCtx {
  appValues: AppValues;
  budget: Budget;
  now: number;
  terms: TermsSettings;
  // a signed link to an order's invoice, or null
  invoiceUrl: (orderId: string) => Promise<string | null>;
}

// Creates a reminders record (the Terms reminder notification emails it), then marks the order. A failed mark means
// the reminder is sent again the next day rather than never. Companies with reminders paused get none.
export async function sendReminders(swell: SwellAPI, ctx: ReminderCtx): Promise<number> {
  const { budget, now, terms } = ctx;
  let sent = 0;
  const where = {
    ...OPEN_TERMS,
    [`$app.${APP_ID}.date_due`]: { $lte: new Date(now + terms.due_soon_days * DAY_MS).toISOString() },
    [`$app.${APP_ID}.reminder_sent`]: { $ne: 'hold' },
  };
  await eachPage(swell, '/orders', { where, fields: `${OPEN_TERMS_FIELDS},number` }, budget, async (page) => {
    const due = page.map((order) => ({ order, kind: reminderKind(order, now, terms.due_soon_days, terms.overdue_hold_days) })).filter((x) => x.kind !== null);
    if (!due.length) return;
    const accountIds = [...new Set(due.map((x) => String(x.order.account_id ?? '')).filter(isRecordId))];
    const companyIds = [...new Set(due.map((x) => String(wholesaleOf(x.order).company_id ?? '')).filter(isRecordId))];
    const [accounts, companies] = await Promise.all([
      accountIds.length ? swell.get('/accounts', { where: { id: { $in: accountIds } }, fields: 'id,email', limit: accountIds.length }) : null,
      companyIds.length ? swell.get(COMPANIES, { where: { id: { $in: companyIds } }, fields: 'id,name,reminders_paused,rep_id', limit: companyIds.length }) : null,
    ]);
    const emails = new Map(resultsOf(accounts).map((a) => [String(a.id), typeof a.email === 'string' ? a.email : '']));
    const paused = new Set(resultsOf(companies).filter((c) => c.reminders_paused === true).map((c) => String(c.id)));
    const companyById = new Map(resultsOf(companies).map((c) => [String(c.id), c]));
    // a hold notice names how many of the company's invoices are past the hold
    const holdCount = new Map<string, number>();
    for (const x of due) if (x.kind === 'hold') {
      const c = String(wholesaleOf(x.order).company_id ?? '');
      holdCount.set(c, (holdCount.get(c) ?? 0) + 1);
    }
    await mapLimit(due, CONCURRENCY, async ({ order, kind }) => {
      const w = wholesaleOf(order);
      if (paused.has(String(w.company_id ?? ''))) return;
      const email = emails.get(String(order.account_id)) ?? '';
      if (!email) {
        console.warn(`wholesale: daily: order ${order.id} has no customer email; no reminder`);
        return;
      }
      try {
        const link = await ctx.invoiceUrl(String(order.id));
        await swellPost(swell, REMINDERS, {
          order_id: String(order.id),
          order_number: String(order.number ?? ''),
          account_id: String(order.account_id),
          ...(isRecordId(w.company_id) ? { company_id: String(w.company_id) } : {}),
          email,
          kind,
          amount: owed(order),
          ...(typeof order.currency === 'string' ? { currency: order.currency } : {}),
          date_due: w.date_due,
          invoice_number: typeof w.invoice_number === 'string' ? w.invoice_number : `${terms.invoice_prefix}${String(order.number ?? '')}`,
          ...(link ? { invoice_url: link } : {}),
          ...(terms.how_to_pay ? { how_to_pay: terms.how_to_pay } : {}),
          ...(kind === 'hold' ? { overdue_count: holdCount.get(String(w.company_id ?? '')) ?? 1 } : {}),
        });
        await swellPut(swell, `/orders/${order.id}`, ctx.appValues({ reminder_sent: kind }));
        sent += 1;
        // the company's sales rep hears when an invoice goes overdue (once: the order is marked)
        if (kind === 'overdue') {
          await notifyRep(functionsApi(swell), companyById.get(String(w.company_id ?? '')) ?? null, {
            kind: 'overdue',
            number: typeof w.invoice_number === 'string' ? w.invoice_number : `${terms.invoice_prefix}${String(order.number ?? '')}`,
            amount: owed(order),
            ...(typeof order.currency === 'string' ? { currency: order.currency } : {}),
            ...(typeof w.date_due === 'string' ? { date_due: w.date_due } : {}),
          });
        }
      } catch (err) {
        console.error(`wholesale: daily: reminder for order ${order.id} failed: ${errorText(err)}`);
      }
    });
  });
  return sent;
}

// 3. credit_used on companies: what their open orders on terms owe (base currency), and 0 for companies whose
// snapshot is above 0 with nothing open any more. Written only where it changed; nothing is written when the sums
// couldn't be finished within the budget (null).
export async function refreshCreditUsed(swell: SwellAPI, budget: Budget): Promise<number | null> {
  const owedBy = new Map<string, number>();
  const complete = await eachPage(swell, '/orders', { where: OPEN_TERMS, fields: 'id,payment_balance,currency,currency_base,currency_rate,$app' }, budget, async (page) => {
    for (const o of page) {
      const id = wholesaleOf(o).company_id;
      if (!isRecordId(id)) continue;
      owedBy.set(String(id), round2((owedBy.get(String(id)) ?? 0) + baseAmount(o, owed(o))));
    }
  });
  if (!complete) return null;

  const snapshots = new Map<string, number>();
  const read = await eachPage(swell, COMPANIES, { where: { credit_used: { $gt: 0 } }, fields: 'id,credit_used' }, budget, async (page) => {
    for (const c of page) snapshots.set(String(c.id), isNum(c.credit_used) ? c.credit_used : 0);
  });
  if (!read) return null;

  const changes: [string, number][] = [];
  for (const [id, used] of owedBy) if (round2(snapshots.get(id) ?? 0) !== used) changes.push([id, used]);
  for (const id of snapshots.keys()) if (!owedBy.has(id)) changes.push([id, 0]);

  let written = 0;
  await mapLimit(changes, CONCURRENCY, async ([id, used]) => {
    if (budget.left() <= 0 || !isRecordId(id)) return;
    try {
      await swellPut(swell, `${COMPANIES}/${id}`, { credit_used: used });
      written += 1;
    } catch (err) {
      console.error(`wholesale: daily: credit used of company ${id} not written: ${errorText(err)}`);
    }
  });
  return written;
}

// 4. Declined applications older than `months` months are deleted (they hold business and tax details); 0 keeps them
export async function deleteDeclined(swell: SwellAPI, budget: Budget, now: number, months: number): Promise<number> {
  if (months <= 0) return 0;
  const before = new Date(now);
  before.setUTCMonth(before.getUTCMonth() - months);
  let deleted = 0;
  await eachPage(swell, APPLICATIONS, { where: { status: 'declined', date_reviewed: { $lt: before.toISOString() } }, fields: 'id' }, budget, async (page) => {
    await mapLimit(page, CONCURRENCY, async (a) => {
      try {
        await swell.delete(`${APPLICATIONS}/${a.id}`);
        deleted += 1;
      } catch (err) {
        console.error(`wholesale: daily: declined application ${a.id} not deleted: ${errorText(err)}`);
      }
    });
  });
  return deleted;
}

// 5. Monthly statements, when they're on: in the first STATEMENT_DAYS days of a month, each company with open invoices
// on terms and a contact email that hasn't had this month's statement gets one. A statements record (the Monthly
// statement notification emails it), then the company is marked with the month, so a failed mark sends it again the
// next day rather than never.
export const STATEMENT_DAYS = 7;

export interface StatementCtx {
  budget: Budget;
  now: number;
  terms: TermsSettings;
  currency: string; // the store's base currency: statements are in it
  // a signed link to a company's statement, or null
  statementUrl: (companyId: string) => Promise<string | null>;
}

export async function sendStatements(swell: SwellAPI, ctx: StatementCtx): Promise<number> {
  const { budget, now, terms } = ctx;
  if (!terms.statements || new Date(now).getUTCDate() > STATEMENT_DAYS) return 0;
  const period = new Date(now).toISOString().slice(0, 7);
  const ids = new Set<string>();
  await eachPage(swell, '/orders', { where: OPEN_TERMS, fields: 'id,$app' }, budget, async (page) => {
    for (const o of page) {
      const id = wholesaleOf(o).company_id;
      if (isRecordId(id)) ids.add(String(id));
    }
  });
  const all = [...ids];
  let sent = 0;
  for (let i = 0; i < all.length && budget.left() > 0; i += PAGE) {
    const chunk = all.slice(i, i + PAGE);
    const due = resultsOf(await swell.get(COMPANIES, { where: { id: { $in: chunk }, statement_period: { $ne: period } }, fields: 'id,name,contact_email', limit: chunk.length }));
    await mapLimit(due, CONCURRENCY, async (company) => {
      const email = typeof company.contact_email === 'string' ? company.contact_email : '';
      if (!email || budget.left() <= 0) return;
      try {
        const statement = await statementOf(swell, String(company.id), terms.invoice_prefix, now);
        if (statement.total <= 0) return;
        const link = await ctx.statementUrl(String(company.id));
        await swellPost(swell, STATEMENTS, {
          company_id: String(company.id),
          ...(typeof company.name === 'string' ? { company_name: company.name } : {}),
          email,
          period,
          total: statement.total,
          overdue: statement.overdue,
          currency: ctx.currency,
          open_count: statement.open.length,
          received: statement.received,
          ...(link ? { statement_url: link } : {}),
          ...(terms.how_to_pay ? { how_to_pay: terms.how_to_pay } : {}),
        });
        await swellPut(swell, `${COMPANIES}/${company.id}`, { statement_period: period });
        sent += 1;
      } catch (err) {
        console.error(`wholesale: daily: statement for company ${company.id} failed: ${errorText(err)}`);
      }
    });
  }
  return sent;
}
