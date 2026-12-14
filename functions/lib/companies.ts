// Companies and payment terms. A company is an approved business: its buyers (members), customer group, terms,
// credit and tax exemption. Every buyer in a company shares its terms and credit. A buyer's account names its company
// ($app.wholesale_desk.company_id), and the company lists the account (member_ids): both must agree, so neither an
// edited account nor a stale company alone makes someone a buyer.
import { NOT_APPROVED, SIGN_IN, storefrontAccountId, type ActionAnswer } from './bridge';
import { baseAmount, money, owed, type Money, type StoreLocale } from './money';
import { hasFirstOrderMinimum, loadSettings, minimumFor, type AppSettings, type TermsSettings } from './settings';
import type { StoreApi } from './store-api';
import { APP_ID, COMPANIES, DAY_MS, isNum, isObj, isRecordId, resultsOf, round2, type Obj } from './util';

// The app's fields on a standard record ($app.wholesale_desk.*)
export const wholesaleOf = (record: unknown): Obj => {
  const app = isObj(record) && isObj(record.$app) ? record.$app[APP_ID] : undefined;
  return isObj(app) ? app : {};
};

export async function readAccount(swell: Pick<SwellAPI, 'get'>, id: string): Promise<Obj | null> {
  if (!isRecordId(id)) return null;
  const account = await swell.get(`/accounts/${id}`);
  return isObj(account) && account.id ? account : null;
}

export async function readCompany(swell: Pick<SwellAPI, 'get'>, id: unknown): Promise<Obj | null> {
  if (!isRecordId(id)) return null;
  const company = await swell.get(`${COMPANIES}/${id}`);
  return isObj(company) && company.id ? company : null;
}

const memberIdsOf = (company: Obj | null): string[] =>
  company && Array.isArray(company.member_ids) ? company.member_ids.map(String) : [];

// The member's entry in a company, or null
export function memberOf(company: Obj | null, accountId: string): Obj | null {
  if (!company || !memberIdsOf(company).includes(accountId)) return null;
  const list = Array.isArray(company.members) ? company.members.filter(isObj) : [];
  return list.find((m) => String(m.account_id) === accountId) ?? { account_id: accountId, role: 'buyer' };
}

// An approved buyer: the account names an approved company that lists it
export function isApprovedBuyer(account: Obj | null, company: Obj | null): boolean {
  if (!account || !company || !company.approved_at) return false;
  return String(wholesaleOf(account).company_id ?? '') === String(company.id) && memberOf(company, String(account.id)) !== null;
}

// An account's company, when the account names one that lists it
export async function companyOfAccount(swell: Pick<SwellAPI, 'get'>, account: Obj | null): Promise<Obj | null> {
  if (!account) return null;
  const company = await readCompany(swell, wholesaleOf(account).company_id);
  return company && memberOf(company, String(account.id)) ? company : null;
}

export interface Buyer { accountId: string; account: Obj; company: Obj; settings: AppSettings }

// The signed-in approved buyer of a storefront action, or the refusal to answer. Quotes, quick order and the other
// buyer forms are for approved buyers whatever "Only approved customers can order" says.
export const signedInBuyer = (req: SwellRequest): Promise<Buyer | ActionAnswer> =>
  buyerFor(req.swell, storefrontAccountId(req as SwellRequest & { swellContext?: unknown }));

// The same for any reader (the functions' req.swell, or the frontend's storefront routes): accountId is the signed-in
// customer as the platform says, never a request's input
export async function buyerFor(api: Pick<StoreApi, 'get' | 'settings'>, accountId: string | null): Promise<Buyer | ActionAnswer> {
  if (!accountId) return SIGN_IN;
  const [settings, account] = await Promise.all([loadSettings(api), readAccount(api, accountId)]);
  const company = await companyOfAccount(api, account);
  return account && company && isApprovedBuyer(account, company) ? { accountId, account, company, settings } : NOT_APPROVED;
}

export const isRefusal = (v: Buyer | ActionAnswer): v is ActionAnswer => !('accountId' in v);

// ---------------------------------------------------------------------------------------------------------------
// Terms and credit

export interface Terms { eligible: boolean; netDays: number | null; limit: number | null; hold: boolean }

// A company's payment terms. Eligible: approved, net days > 0, a credit limit set, and not paused.
export function termsOf(company: Obj | null): Terms {
  const netDays = company && isNum(company.net_days) && Number.isInteger(company.net_days) && company.net_days >= 0 ? company.net_days : null;
  const limit = company && isNum(company.credit_limit) && company.credit_limit >= 0 ? round2(company.credit_limit) : null;
  const hold = company?.terms_hold === true;
  const eligible = Boolean(company?.approved_at) && (netDays ?? 0) > 0 && limit !== null && !hold;
  return { eligible, netDays, limit, hold };
}

const ORDER_APP = `$app.${APP_ID}`;
// Open orders on terms: paid on terms, not paid, not canceled, not drafts
export const OPEN_TERMS = { [`${ORDER_APP}.terms`]: true, paid: { $ne: true }, canceled: { $ne: true }, draft: { $ne: true } };
export const OPEN_TERMS_FIELDS = 'id,number,account_id,grand_total,payment_balance,payment_total,currency,currency_base,currency_rate,date_created,$app';

export async function openTermsOrders(swell: Pick<SwellAPI, 'get'>, companyId: string): Promise<Obj[]> {
  const page = await swell.get('/orders', {
    where: { [`${ORDER_APP}.company_id`]: companyId, ...OPEN_TERMS },
    fields: OPEN_TERMS_FIELDS,
    sort: 'date_created asc',
    limit: 1000,
  });
  return resultsOf(page);
}

// Whether a company's next order is its first, asked only when its group has a first order minimum (false without a
// read otherwise). Its orders are the storefront orders the checkout guard marked with it, less canceled ones.
export async function firstOrderPending(swell: Pick<SwellAPI, 'get'>, company: Obj, terms: TermsSettings): Promise<boolean> {
  if (!hasFirstOrderMinimum(company.group, terms)) return false;
  const page = await swell.get('/orders', {
    where: { [`${ORDER_APP}.company_id`]: String(company.id), canceled: { $ne: true }, draft: { $ne: true } },
    fields: 'id',
    limit: 1,
  });
  return resultsOf(page).length === 0;
}

// Credit used: what open orders on terms still owe, in the store's base currency
export const creditUsed = (orders: readonly Obj[]): number => round2(orders.reduce((sum, o) => sum + baseAmount(o, owed(o)), 0));

export const dueOf = (order: Obj): number => {
  const due = wholesaleOf(order).date_due;
  return typeof due === 'string' ? Date.parse(due) : NaN;
};

// Open orders more than `days` days past their due date (they put new terms orders on hold)
export function overdueBeyond(orders: readonly Obj[], days: number, now = Date.now()): Obj[] {
  return orders.filter((o) => {
    const due = dueOf(o);
    return Number.isFinite(due) && due + days * DAY_MS < now && owed(o) > 0;
  });
}

// The net days of an order on terms that count from its first shipment, while it hasn't shipped (it has no due date
// yet), given its app fields; else null
export const dueAfterShipping = (w: Obj): number | null =>
  w.terms === true && w.due_from === 'shipment' && typeof w.date_due !== 'string' && isNum(w.net_days) ? w.net_days : null;

// Whether an order has something to ship: Swell's shipment_delivery, else a line delivered by shipment
export const shipsSomething = (order: Obj): boolean =>
  order.shipment_delivery === true || (Array.isArray(order.items) && order.items.some((it) => isObj(it) && it.delivery === 'shipment'));

// The due date of an order placed now on `netDays` days (ISO)
export const dueDate = (netDays: number, now = Date.now()): string => new Date(now + netDays * DAY_MS).toISOString();

// An order's invoice number: the prefix and the order number (Swell numbers orders in sequence)
export const invoiceNumber = (prefix: string, orderNumber: unknown): string | null =>
  orderNumber === undefined || orderNumber === null || orderNumber === '' ? null : `${prefix}${String(orderNumber)}`;

// ---------------------------------------------------------------------------------------------------------------
// The `terms` data source

export interface OpenInvoice {
  order_id: string;
  number: string;
  invoice_number: string | null;
  total: Money;
  date_due: string | null;
  due_after_shipping: number | null; // net days from the first shipment, while it hasn't shipped
  overdue: boolean;
  invoice_url: string | null;
}

export interface TermsData {
  approved: boolean;
  company?: string | null;
  group?: string | null;
  eligible?: boolean;
  net_days?: number | null;
  credit_limit?: Money | null;
  credit_used?: Money;
  credit_available?: Money | null;
  on_hold?: boolean;
  minimum_order?: Money | null;
  minimum_first_order?: boolean; // minimum_order is the first order minimum
  how_to_pay?: string;
  open_orders?: OpenInvoice[];
  overdue_count?: number;
  overdue_total?: Money;
}

export const MAX_OPEN_ORDERS = 20;

// `invoiceUrl` signs a link to an order's printable invoice, when the app can (lib/invoice-links)
export function termsData(
  account: Obj | null, company: Obj | null, settings: AppSettings, orders: readonly Obj[], store: StoreLocale,
  invoiceUrl: (order: Obj) => string | null = () => null, now = Date.now(), firstOrder = false,
): TermsData {
  if (!isApprovedBuyer(account, company) || !company) return { approved: false };
  const terms = termsOf(company);
  const used = creditUsed(orders);
  const minimum = minimumFor(company.group, settings.terms, firstOrder);
  const firstMinimum = firstOrder && hasFirstOrderMinimum(company.group, settings.terms);
  const open = orders
    .map((o) => ({ order: o, dueMs: dueOf(o), owed: baseAmount(o, owed(o)) }))
    .filter((x) => x.owed > 0)
    // oldest due first; orders without a due date last
    .sort((x, y) => (Number.isFinite(x.dueMs) ? x.dueMs : Infinity) - (Number.isFinite(y.dueMs) ? y.dueMs : Infinity))
    .map((x) => ({ ...x, overdue: Number.isFinite(x.dueMs) && x.dueMs < now }));
  const overdue = open.filter((x) => x.overdue);
  const held = settings.terms.overdue_hold_days !== null && overdueBeyond(orders, settings.terms.overdue_hold_days, now).length > 0;
  return {
    approved: true,
    company: typeof company.name === 'string' && company.name ? company.name : null,
    group: typeof company.group === 'string' && company.group ? company.group : null,
    eligible: terms.eligible && !held,
    net_days: terms.eligible ? terms.netDays : null,
    credit_limit: terms.limit === null || !terms.eligible ? null : money(terms.limit, store),
    credit_used: money(used, store),
    credit_available: terms.limit === null || !terms.eligible ? null : money(Math.max(0, terms.limit - used), store),
    on_hold: terms.hold || held,
    minimum_order: minimum === null ? null : money(minimum, store),
    minimum_first_order: firstMinimum,
    how_to_pay: settings.terms.how_to_pay,
    open_orders: open.slice(0, MAX_OPEN_ORDERS).map((x) => ({
      order_id: String(x.order.id),
      number: String(x.order.number ?? ''),
      invoice_number: typeof wholesaleOf(x.order).invoice_number === 'string' ? wholesaleOf(x.order).invoice_number : invoiceNumber(settings.terms.invoice_prefix, x.order.number),
      total: money(x.owed, store),
      date_due: Number.isFinite(x.dueMs) ? new Date(x.dueMs).toISOString() : null,
      due_after_shipping: dueAfterShipping(wholesaleOf(x.order)),
      overdue: x.overdue,
      invoice_url: invoiceUrl(x.order),
    })),
    overdue_count: overdue.length,
    overdue_total: money(overdue.reduce((sum, x) => sum + x.owed, 0), store),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Approval

const personOf = (account: Obj, application: Obj): string =>
  [account.first_name ?? application.first_name, account.last_name ?? application.last_name].filter(Boolean).join(' ');

// The new company for an approved application: its name, group and first buyer (an admin). No terms: staff give
// payment terms as a separate step, with a credit limit.
export function newCompany(account: Obj, application: Obj, group: string, now = Date.now()): Obj {
  const name = (typeof application.company === 'string' && application.company.trim()) || (typeof account.name === 'string' && account.name) || personOf(account, application) || String(account.email ?? '');
  const id = String(account.id);
  return {
    name: name.slice(0, 200),
    contact_email: String(account.email ?? application.email ?? '').toLowerCase() || undefined,
    group,
    members: [{ account_id: id, role: 'admin', date_added: new Date(now).toISOString() }],
    member_ids: [id],
    application_id: application.id ? String(application.id) : undefined,
    approved_at: new Date(now).toISOString(),
  };
}

// What approval writes to the buyer's account: the group (its prices), type business (Swell then requires a name:
// the company, for an account that wasn't a business or has none), and the company it now orders for.
export function accountOnApproval(account: Obj, company: Obj, application: Obj): { fields: Obj; app: Obj } {
  const needsName = account.type !== 'business' || !account.name;
  const name = String(company.name || personOf(account, application) || account.email || '');
  return {
    fields: { group: company.group, type: 'business', ...(needsName && name ? { name } : {}) },
    app: { company_id: String(company.id), ...(application.id ? { application_id: String(application.id) } : {}) },
  };
}
