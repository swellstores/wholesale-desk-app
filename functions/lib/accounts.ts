// Accounts and payment terms: the app's fields on accounts and orders, approval, terms eligibility and credit.
import { NOT_APPROVED, SIGN_IN, storefrontAccountId, type ActionAnswer } from './bridge';
import { baseAmount, money, owed, type Money, type StoreLocale } from './money';
import { isMember, loadSettings, minimumFor, type AccessSettings, type AppSettings } from './settings';
import { APP_ID, DAY_MS, isNum, isObj, resultsOf, round2, type Obj } from './util';

// The app's fields on a standard record ($app.wholesale.*)
export const wholesaleOf = (record: unknown): Obj => {
  const app = isObj(record) && isObj(record.$app) ? record.$app[APP_ID] : undefined;
  return isObj(app) ? app : {};
};

export async function readAccount(swell: Pick<SwellAPI, 'get'>, id: string): Promise<Obj | null> {
  const account = await swell.get(`/accounts/${encodeURIComponent(id)}`);
  return isObj(account) && account.id ? account : null;
}

export interface Member { accountId: string; account: Obj | null; settings: AppSettings }

// The signed-in customer of a members-only storefront action, or the refusal to answer. While the gate is on with
// allowed groups, the account's group is read and must be allowed (the storefront gate never covers /functions:
// bridge-spec §4.6); otherwise the account isn't read here (account: null).
export async function signedInMember(req: SwellRequest): Promise<Member | ActionAnswer> {
  const accountId = storefrontAccountId(req as SwellRequest & { swellContext?: unknown });
  if (!accountId) return SIGN_IN;
  const settings = await loadSettings(req.swell);
  const { access } = settings;
  if (access.gate_mode === 'off' || !access.allowed_groups.length) return { accountId, account: null, settings };
  const account = await readAccount(req.swell, accountId);
  return account && isMember(account.group, access) ? { accountId, account, settings } : NOT_APPROVED;
}

export const isRefusal = (v: Member | ActionAnswer): v is ActionAnswer => !('accountId' in v);

// An approved wholesale account the gate lets in: a member (settings.isMember), approved by the app (approved_at)
// or in a wholesale group (an allowed group, or the approval group).
export function isApproved(account: Obj | null, access: AccessSettings): boolean {
  if (!account || !isMember(account.group, access)) return false;
  const group = typeof account.group === 'string' ? account.group : '';
  return Boolean(wholesaleOf(account).approved_at) || (group !== '' && (access.allowed_groups.includes(group) || group === access.approval_group));
}

export interface TermsAccount { approved: boolean; eligible: boolean; netDays: number | null; limit: number | null; hold: boolean }

// The account's payment terms. Eligible: approved, net days > 0 and not on hold (terms_hold).
export function termsOf(account: Obj | null, access: AccessSettings): TermsAccount {
  const w = wholesaleOf(account);
  const netDays = isNum(w.net_days) && Number.isInteger(w.net_days) && w.net_days >= 0 ? w.net_days : null;
  const limit = isNum(w.credit_limit) && w.credit_limit >= 0 ? round2(w.credit_limit) : null;
  const hold = w.terms_hold === true;
  const approved = isApproved(account, access);
  return { approved, eligible: approved && (netDays ?? 0) > 0 && !hold, netDays, limit, hold };
}

// Open orders on terms: paid on terms, not paid, not canceled, not drafts
export const OPEN_TERMS = { [`$app.${APP_ID}.terms`]: true, paid: { $ne: true }, canceled: { $ne: true }, draft: { $ne: true } };
export const OPEN_TERMS_FIELDS = 'id,number,account_id,grand_total,payment_balance,currency,currency_base,currency_rate,date_created,$app';

export async function openTermsOrders(swell: Pick<SwellAPI, 'get'>, accountId: string): Promise<Obj[]> {
  const page = await swell.get('/orders', {
    where: { account_id: accountId, ...OPEN_TERMS },
    fields: OPEN_TERMS_FIELDS,
    sort: 'date_created asc',
    limit: 1000,
  });
  return resultsOf(page);
}

// Credit used: what open orders on terms still owe, in the store's base currency
export const creditUsed = (orders: readonly Obj[]): number => round2(orders.reduce((sum, o) => sum + baseAmount(o, owed(o)), 0));

// The `terms` data source's answer (swell.json storefront.data "terms" sample).
export interface TermsData {
  approved: boolean;
  company?: string | null;
  group?: string | null;
  eligible?: boolean;
  net_days?: number | null;
  credit_limit?: Money | null;
  credit_used?: Money;
  credit_available?: Money | null;
  balance?: Money;
  minimum_order?: Money | null;
  open_orders?: { number: string; total: Money; date_due: string | null; overdue: boolean }[];
  overdue_count?: number;
  overdue_total?: Money;
}

export const MAX_OPEN_ORDERS = 20;

export function termsData(account: Obj | null, settings: AppSettings, orders: readonly Obj[], store: StoreLocale, now = Date.now()): TermsData {
  const terms = termsOf(account, settings.access);
  if (!account || !terms.approved) return { approved: false };
  const w = wholesaleOf(account);
  const used = creditUsed(orders);
  const minimum = minimumFor(account.group, settings.terms);
  const open = orders
    .map((o) => {
      const due = typeof wholesaleOf(o).date_due === 'string' ? (wholesaleOf(o).date_due as string) : null;
      const dueMs = due ? Date.parse(due) : NaN;
      return { order: o, due, dueMs, owed: baseAmount(o, owed(o)), overdue: Number.isFinite(dueMs) && dueMs < now };
    })
    .filter((x) => x.owed > 0)
    // oldest due first; orders without a due date last
    .sort((x, y) => (Number.isFinite(x.dueMs) ? x.dueMs : Infinity) - (Number.isFinite(y.dueMs) ? y.dueMs : Infinity));
  const overdue = open.filter((x) => x.overdue);
  const company = typeof w.company === 'string' && w.company ? w.company : account.type === 'business' && typeof account.name === 'string' && account.name ? account.name : null;
  return {
    approved: true,
    company,
    group: typeof account.group === 'string' && account.group ? account.group : null,
    eligible: terms.eligible,
    net_days: terms.netDays,
    credit_limit: terms.limit === null ? null : money(terms.limit, store),
    credit_used: money(used, store),
    credit_available: terms.limit === null ? null : money(Math.max(0, terms.limit - used), store),
    balance: money(isNum(account.balance) ? account.balance : 0, store),
    minimum_order: minimum === null ? null : money(minimum, store),
    open_orders: open.slice(0, MAX_OPEN_ORDERS).map((x) => ({
      number: String(x.order.number ?? ''),
      total: money(x.owed, store),
      date_due: x.due && Number.isFinite(x.dueMs) ? new Date(x.dueMs).toISOString() : null,
      overdue: x.overdue,
    })),
    overdue_count: overdue.length,
    overdue_total: money(overdue.reduce((sum, x) => sum + x.owed, 0), store),
  };
}

// What approving an application writes to its account: the group, type business (Swell then requires a name: the
// company, for an account that wasn't a business or has none), and the app's fields that aren't set yet: company,
// approved_at, application_id, and the default net days and credit limit.
export function approvalUpdate(account: Obj, application: Obj, group: string, settings: AppSettings, now = Date.now()): { fields: Obj; app: Obj } {
  const w = wholesaleOf(account);
  const company = typeof application.company === 'string' ? application.company.trim() : '';
  const app: Obj = {};
  if (!w.company && company) app.company = company;
  if (!w.approved_at) app.approved_at = new Date(now).toISOString();
  if (!w.application_id && application.id) app.application_id = String(application.id);
  if (w.net_days === undefined || w.net_days === null) app.net_days = settings.terms.default_net_days;
  if ((w.credit_limit === undefined || w.credit_limit === null) && settings.terms.default_credit_limit !== null) {
    app.credit_limit = settings.terms.default_credit_limit;
  }
  const person = [account.first_name ?? application.first_name, account.last_name ?? application.last_name].filter(Boolean).join(' ');
  const needsName = account.type !== 'business' || !account.name;
  const name = company || (typeof account.name === 'string' && account.name) || person || String(account.email ?? '');
  return { fields: { group, type: 'business', ...(needsName && name ? { name } : {}) }, app };
}

// The due date of an order placed now on `netDays` days (ISO)
export const dueDate = (netDays: number, now = Date.now()): string => new Date(now + netDays * DAY_MS).toISOString();
