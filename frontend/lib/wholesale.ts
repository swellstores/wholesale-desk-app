// Wholesale Desk's data for the admin pages, the dashboard components and the invoice page. Server-only. The rules
// mirror the app's functions (functions/lib/companies.ts, settings.ts, invoice-links.ts); the company-guard hook
// enforces the company rules on every write whoever makes it, so these helpers never need to.
import type { SwellBackendAPI, SwellRequestContext } from "@swell/apps-sdk";
import { vatNumberOf } from "../../functions/lib/vat";
export { dueAfterShipping } from "../../functions/lib/companies";
import { appPath, fail } from "./swell";

export type Obj = Record<string, any>;
export const ID = /^[a-f0-9]{24}$/;
const DAY = 86_400_000;

export const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
export const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const resultsOf = (page: unknown): Obj[] => (isObj(page) && Array.isArray(page.results) ? page.results.filter(isObj) : []);
export const wholesaleOf = (record: unknown, appId: string): Obj => {
  const app = isObj(record) && isObj(record.$app) ? record.$app[appId] : undefined;
  return isObj(app) ? app : {};
};
export function requireId(id: unknown, what = "record"): string {
  if (typeof id !== "string" || !ID.test(id)) fail(`Unknown ${what}`, 404);
  return id;
}

// What an order still owes, and amounts in the store's base currency (as functions/lib/money.ts)
export const owed = (o: Obj) => (isNum(o.payment_balance) && o.payment_balance < 0 ? round2(-o.payment_balance) : 0);
export function baseAmount(o: Obj, amount: number) {
  const rate = isNum(o.currency_rate) && o.currency_rate > 0 ? o.currency_rate : 1;
  return o.currency && o.currency_base && o.currency !== o.currency_base ? round2(amount / rate) : round2(amount);
}

export interface Paths { companies: string; applications: string; quotes: string; priceLists: string; receipts: string; keys: string; invites: string; reps: string; creditDecisions: string }
export const pathsOf = (context: SwellRequestContext): Paths => ({
  companies: appPath(context, "companies"),
  applications: appPath(context, "applications"),
  quotes: appPath(context, "quotes"),
  priceLists: appPath(context, "price-lists"),
  receipts: appPath(context, "receipts"),
  keys: appPath(context, "keys"),
  invites: appPath(context, "invites"),
  reps: appPath(context, "reps"),
  creditDecisions: appPath(context, "credit-decisions"),
});

// ---------------------------------------------------------------------------------------------------------------
// Settings (as functions/lib/settings.ts reads them)

export interface Settings {
  approval_group: string;
  members_only: boolean;
  terms_method: string | null;
  default_net_days: number;
  overdue_hold_days: number | null;
  how_to_pay: string;
  invoice_prefix: string;
  remit_to: string;
  quotes_enabled: boolean;
  valid_days: number;
  vat_number: string; // the store's own VAT number, or ""
  reverse_charge: boolean;
  credit_notices: boolean;
  credit_notice_agency: string;
}
export async function settingsOf(backend: SwellBackendAPI): Promise<Settings> {
  const values: Obj = ((await backend.settings().catch((error: unknown) => {
    console.error("Settings read failed; using defaults", error);
    return null;
  })) ?? {}) as Obj;
  const a: Obj = isObj(values.approval) ? values.approval : {};
  const t: Obj = isObj(values.terms) ? values.terms : {};
  const q: Obj = isObj(values.quotes) ? values.quotes : {};
  const v: Obj = isObj(values.vat) ? values.vat : {};
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const int = (v: unknown, d: number, min: number) => (isNum(v) && Number.isInteger(v) && v >= min ? v : d);
  return {
    approval_group: text(a.approval_group) || "trade",
    members_only: a.members_only === true,
    terms_method: text(t.terms_method) || null,
    default_net_days: int(t.default_net_days, 30, 1),
    overdue_hold_days: t.overdue_hold === false ? null : int(t.overdue_hold_days, 15, 0),
    how_to_pay: typeof t.how_to_pay === "string" ? t.how_to_pay.trim().slice(0, 2000) : "",
    invoice_prefix: typeof t.invoice_prefix === "string" ? t.invoice_prefix.trim().slice(0, 20) : "INV-",
    remit_to: typeof t.remit_to === "string" ? t.remit_to.trim().slice(0, 1000) : "",
    quotes_enabled: q.quotes_enabled !== false,
    valid_days: int(q.valid_days, 30, 1),
    vat_number: vatNumberOf(v.vat_number)?.full ?? "",
    reverse_charge: v.reverse_charge === true,
    credit_notices: t.credit_notices === true,
    credit_notice_agency: typeof t.credit_notice_agency === "string" ? t.credit_notice_agency.trim().slice(0, 500) : "",
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Terms and credit (as functions/lib/companies.ts)

export function termsOf(company: Obj | null) {
  const netDays = company && isNum(company.net_days) && company.net_days >= 0 ? company.net_days : null;
  const limit = company && isNum(company.credit_limit) && company.credit_limit >= 0 ? round2(company.credit_limit) : null;
  const hold = company?.terms_hold === true;
  return { eligible: Boolean(company?.approved_at) && (netDays ?? 0) > 0 && limit !== null && !hold, netDays, limit, hold };
}

export const OPEN_TERMS = (appId: string) => ({ [`$app.${appId}.terms`]: true, paid: { $ne: true }, canceled: { $ne: true }, draft: { $ne: true } });
export const ORDER_FIELDS = "id,number,account_id,grand_total,payment_balance,payment_total,currency,currency_base,currency_rate,date_created,paid,canceled,billing.name,$app";

export async function openTermsOrders(backend: SwellBackendAPI, appId: string, where: Obj = {}, limit = 1000): Promise<Obj[]> {
  return resultsOf(await backend.get("/orders", { where: { ...OPEN_TERMS(appId), ...where }, fields: ORDER_FIELDS, sort: "date_created asc", limit }));
}

export const dueOf = (o: Obj, appId: string) => {
  const due = wholesaleOf(o, appId).date_due;
  return typeof due === "string" ? Date.parse(due) : NaN;
};
export const daysLate = (o: Obj, appId: string, now = Date.now()) => {
  const due = dueOf(o, appId);
  return Number.isFinite(due) && due < now ? Math.floor((now - due) / DAY) : 0;
};

export interface Aging { current: number; d1_30: number; d31_60: number; d60: number; total: number; overdue: number; overdue_count: number }
export function agingOf(orders: readonly Obj[], appId: string, now = Date.now()): Aging {
  const a: Aging = { current: 0, d1_30: 0, d31_60: 0, d60: 0, total: 0, overdue: 0, overdue_count: 0 };
  for (const o of orders) {
    const amount = baseAmount(o, owed(o));
    if (amount <= 0) continue;
    const late = daysLate(o, appId, now);
    a.total += amount;
    if (late <= 0) a.current += amount;
    else {
      a.overdue += amount;
      a.overdue_count += 1;
      if (late <= 30) a.d1_30 += amount;
      else if (late <= 60) a.d31_60 += amount;
      else a.d60 += amount;
    }
  }
  for (const k of Object.keys(a) as (keyof Aging)[]) if (k !== "overdue_count") a[k] = round2(a[k]);
  return a;
}

// ---------------------------------------------------------------------------------------------------------------
// Invoices

export const invoiceNumberOf = (o: Obj, appId: string, prefix: string) => {
  const n = wholesaleOf(o, appId).invoice_number;
  return typeof n === "string" && n ? n : `${prefix}${o.number ?? ""}`;
};

const b64url = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function hmac(key: string, text: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(text)));
}

// The store's invoice link key (functions/lib/invoice-links.ts makes it on first use); null when there's none yet
export async function invoiceKey(backend: SwellBackendAPI, paths: Paths): Promise<string | null> {
  const found = resultsOf(await backend.get(paths.keys, { where: { name: "invoice_links" }, limit: 1 }))[0];
  return found && typeof found.value === "string" && found.value.length >= 32 ? found.value : null;
}

export const verifyInvoiceToken = (key: string, orderId: string, token: unknown, now = Date.now()) => verifySignedToken(key, `invoice:${orderId}`, token, now);
export const verifyStatementToken = (key: string, companyId: string, token: unknown, now = Date.now()) => verifySignedToken(key, `statement:${companyId}`, token, now);

async function verifySignedToken(key: string, subject: string, token: unknown, now: number): Promise<boolean> {
  if (typeof token !== "string") return false;
  const m = /^(\d{1,12})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!m || Number(m[1]) * 1000 < now) return false;
  const want = await hmac(key, `${subject}:${m[1]}`);
  const got = m[2]!;
  let diff = want.length ^ got.length;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i % got.length);
  return diff === 0;
}

async function signedToken(key: string, subject: string, now: number): Promise<string> {
  const exp = Math.floor(now / 1000) + 180 * 86400;
  return `${exp}.${await hmac(key, `${subject}:${exp}`)}`;
}
export const invoiceToken = (key: string, orderId: string, now = Date.now()) => signedToken(key, `invoice:${orderId}`, now);
export const statementToken = (key: string, companyId: string, now = Date.now()) => signedToken(key, `statement:${companyId}`, now);

// ---------------------------------------------------------------------------------------------------------------
// Recording payments

export interface Allocation { order_id: string; amount: number }

// One payment split across invoices: a Swell payment on each order (method: the terms method, so accounting apps book
// it as a terms payment; the reference as its transaction id), and one receipt record with who and when.
export async function recordPayment(
  backend: SwellBackendAPI, context: SwellRequestContext, input: { allocations: Allocation[]; date: string; method: string; reference: string },
  settings: Settings, user: string,
): Promise<Obj> {
  if (!settings.terms_method) fail("Set the terms payment method in the app settings first.");
  const paths = pathsOf(context);
  const appId = context.appId;
  const lines = input.allocations.filter((a) => ID.test(a.order_id) && isNum(a.amount) && a.amount > 0);
  if (!lines.length) fail("Enter an amount for at least one invoice.");
  if (lines.length > 50) fail("Record at most 50 invoices in one payment.");
  const ids = [...new Set(lines.map((l) => l.order_id))];
  if (ids.length !== lines.length) fail("Each invoice can appear once in a payment.");
  const orders = resultsOf(await backend.get("/orders", { where: { id: { $in: ids } }, fields: ORDER_FIELDS, limit: ids.length }));
  const byId = new Map(orders.map((o) => [String(o.id), o]));
  for (const l of lines) {
    const o = byId.get(l.order_id);
    if (!o || wholesaleOf(o, appId).terms !== true) fail("One of these orders isn't an invoice on terms.");
    if (l.amount > owed(o!) + 0.005) fail(`That's more than invoice ${o!.number} still owes (${owed(o!).toFixed(2)}).`);
  }
  const companies = new Set(orders.map((o) => String(wholesaleOf(o, appId).company_id ?? "")));
  if (companies.size !== 1) fail("One payment can only cover invoices of one company.");
  const reference = String(input.reference || "").trim().slice(0, 100);
  const method = String(input.method || "").trim().slice(0, 40) || "Payment";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? new Date(input.date).toISOString() : new Date().toISOString();

  const payments: Obj[] = [];
  for (const l of lines) {
    const o = byId.get(l.order_id)!;
    const payment = (await backend.post("/payments", {
      order_id: l.order_id,
      account_id: o.account_id,
      method: settings.terms_method,
      amount: round2(l.amount),
      transaction_id: reference ? `${method}: ${reference}`.slice(0, 120) : method,
    })) as Obj;
    payments.push({ order_id: l.order_id, payment_id: payment?.id ?? null, amount: round2(l.amount), number: o.number });
  }
  return (await backend.post(paths.receipts, {
    company_id: [...companies][0],
    date,
    method,
    reference,
    amount: round2(lines.reduce((s, l) => s + l.amount, 0)),
    allocations: payments,
    user,
  })) as Obj;
}
