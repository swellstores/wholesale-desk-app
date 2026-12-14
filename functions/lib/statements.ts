// A company's statement: what it owes on terms now, by age; its open invoices, oldest due first; and the payments
// received on its orders on terms in the last 90 days. Amounts are in the store's base currency. The statement page
// (frontend/app/app-api/storefront/statement) shows it, the Payment terms block links to it, and the monthly statement email sums it up.
import { OPEN_TERMS_FIELDS, dueAfterShipping, dueOf, invoiceNumber, openTermsOrders, wholesaleOf } from './companies';
import { baseAmount, owed } from './money';
import type { StoreApi } from './store-api';
import { APP_ID, DAY_MS, isNum, isObj, isRecordId, resultsOf, round2, type Obj } from './util';

export const PAYMENT_DAYS = 90;
const MAX_PAYMENTS = 200;

export interface StatementLine {
  order_id: string;
  number: string;
  invoice_number: string;
  date: string | null; // the order's
  date_due: string | null;
  due_after_shipping: number | null; // net days from the first shipment, while it hasn't shipped
  days_late: number;
  total: number;
  owed: number;
}
export interface StatementPayment { date: string | null; invoice_number: string; reference: string; amount: number }
export interface Aging { current: number; d1_30: number; d31_60: number; d60: number }
export interface Statement {
  as_of: string;
  total: number; // owed now
  overdue: number;
  aging: Aging;
  open: StatementLine[];
  payments: StatementPayment[];
  payments_since: string;
  received: number; // the payments' sum
}

const text = (v: unknown): string => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));
const invoiceOf = (o: Obj, prefix: string): string => {
  const n = wholesaleOf(o).invoice_number;
  return typeof n === 'string' && n ? n : invoiceNumber(prefix, o.number) ?? text(o.number);
};

export async function statementOf(api: Pick<StoreApi, 'get'>, companyId: string, prefix: string, now = Date.now()): Promise<Statement> {
  const since = new Date(now - PAYMENT_DAYS * DAY_MS).toISOString();
  const [open, recent] = await Promise.all([
    openTermsOrders(api, companyId),
    // orders on terms paid (or part paid) lately: payments on them belong on the statement
    api.get('/orders', {
      where: { [`$app.${APP_ID}.company_id`]: companyId, [`$app.${APP_ID}.terms`]: true, canceled: { $ne: true }, date_updated: { $gte: since } },
      fields: `${OPEN_TERMS_FIELDS},paid`,
      limit: 1000,
    }),
  ]);
  const orders = new Map<string, Obj>();
  for (const o of [...open, ...resultsOf(recent)]) if (isObj(o) && isRecordId(o.id)) orders.set(String(o.id), o);
  const ids = [...orders.keys()];
  const payments = ids.length
    ? resultsOf(await api.get('/payments', {
      where: { order_id: { $in: ids }, date_created: { $gte: since }, success: true },
      fields: 'id,order_id,amount,amount_refunded,method,transaction_id,date_created',
      sort: 'date_created desc',
      limit: MAX_PAYMENTS,
    }))
    : [];

  const aging: Aging = { current: 0, d1_30: 0, d31_60: 0, d60: 0 };
  const lines: StatementLine[] = [];
  for (const o of open) {
    const amount = round2(baseAmount(o, owed(o)));
    if (amount <= 0) continue;
    const due = dueOf(o);
    const late = Number.isFinite(due) && due < now ? Math.floor((now - due) / DAY_MS) : 0;
    if (late <= 0) aging.current += amount;
    else if (late <= 30) aging.d1_30 += amount;
    else if (late <= 60) aging.d31_60 += amount;
    else aging.d60 += amount;
    lines.push({
      order_id: String(o.id),
      number: text(o.number),
      invoice_number: invoiceOf(o, prefix),
      date: typeof o.date_created === 'string' ? o.date_created : null,
      date_due: Number.isFinite(due) ? new Date(due).toISOString() : null,
      due_after_shipping: dueAfterShipping(wholesaleOf(o)),
      days_late: late,
      total: round2(baseAmount(o, isNum(o.grand_total) ? o.grand_total : 0)),
      owed: amount,
    });
  }
  lines.sort((a, b) => (Date.parse(a.date_due ?? '') || Infinity) - (Date.parse(b.date_due ?? '') || Infinity));

  const paid: StatementPayment[] = [];
  for (const p of payments) {
    const order = orders.get(String(p.order_id));
    const amount = (isNum(p.amount) ? p.amount : 0) - (isNum(p.amount_refunded) ? p.amount_refunded : 0);
    if (!order || amount <= 0) continue;
    paid.push({
      date: typeof p.date_created === 'string' ? p.date_created : null,
      invoice_number: invoiceOf(order, prefix),
      reference: text(p.transaction_id).slice(0, 120),
      amount: round2(baseAmount(order, amount)),
    });
  }

  const total = round2(lines.reduce((s, l) => s + l.owed, 0));
  return {
    as_of: new Date(now).toISOString(),
    total,
    overdue: round2(aging.d1_30 + aging.d31_60 + aging.d60),
    aging: { current: round2(aging.current), d1_30: round2(aging.d1_30), d31_60: round2(aging.d31_60), d60: round2(aging.d60) },
    open: lines,
    payments: paid,
    payments_since: since,
    received: round2(paid.reduce((s, p) => s + p.amount, 0)),
  };
}
