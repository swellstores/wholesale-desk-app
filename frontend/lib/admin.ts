// The admin API's reads and writes (app/app-api/admin/*). Every write that changes a company goes through the app's
// company-guard hook, which refuses rule breaks and logs the change with the store user named in `$user`.
import type { SwellBackendAPI, SwellRequestContext } from "@swell/apps-sdk";
import { fail } from "./swell";
import {
  agingOf, baseAmount, daysLate, ID, invoiceNumberOf, isNum, isObj, openTermsOrders, ORDER_FIELDS, owed, pathsOf, requireId,
  resultsOf, round2, settingsOf, termsOf, wholesaleOf, type Obj,
} from "./wholesale";

export const PAGE = 25;
const GROUP_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
const escapeRegex = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pageOf = (params: URLSearchParams) => Math.max(1, Number(params.get("page")) || 1);
const searchOf = (params: URLSearchParams) => (params.get("search") || "").trim().slice(0, 100);

export const userOf = (user: { userId?: string } | null | undefined) => (user?.userId ? `user:${user.userId}` : "admin");

// ---------------------------------------------------------------------------------------------------------------
// Overview

export async function overview(backend: SwellBackendAPI, context: SwellRequestContext) {
  const p = pathsOf(context);
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const lastMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString();
  const [apps, oldest, quotes, orders, companies, revenue, lastRevenue] = await Promise.all([
    backend.get(p.applications, { where: { status: "new" }, fields: "id", limit: 1 }),
    backend.get(p.applications, { where: { status: "new" }, fields: "id,company,date_created", sort: "date_created asc", limit: 1 }),
    backend.get(p.quotes, { where: { status: "requested" }, fields: "id", limit: 1 }),
    openTermsOrders(backend, context.appId),
    backend.get(p.companies, { fields: "id,name,credit_used,credit_limit", sort: "credit_used desc", limit: 5 }),
    backend.get("/orders", { where: { [`$app.${context.appId}.company_id`]: { $ne: null }, canceled: { $ne: true }, date_created: { $gte: monthStart } }, fields: "grand_total,currency,currency_base,currency_rate", limit: 1000 }),
    backend.get("/orders", { where: { [`$app.${context.appId}.company_id`]: { $ne: null }, canceled: { $ne: true }, date_created: { $gte: lastMonthStart, $lt: monthStart } }, fields: "grand_total,currency,currency_base,currency_rate", limit: 1000 }),
  ]);
  const sum = (page: unknown) => round2(resultsOf(page).reduce((s, o) => s + baseAmount(o, isNum(o.grand_total) ? o.grand_total : 0), 0));
  const first = resultsOf(oldest)[0];
  return {
    applications: { waiting: isObj(apps) ? Number(apps.count) || 0 : 0, oldest: first ? { company: first.company, date: first.date_created } : null },
    quotes: { to_price: isObj(quotes) ? Number(quotes.count) || 0 : 0 },
    aging: agingOf(orders, context.appId),
    revenue: { this_month: sum(revenue), last_month: sum(lastRevenue) },
    top: resultsOf(companies).map((c) => ({ id: c.id, name: c.name, credit_used: c.credit_used ?? 0, credit_limit: c.credit_limit ?? null })),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Applications

export async function listApplications(backend: SwellBackendAPI, context: SwellRequestContext, params: URLSearchParams) {
  const p = pathsOf(context);
  const tab = params.get("tab") || "new";
  const where: Obj = {};
  if (["new", "approved", "declined"].includes(tab)) where.status = tab;
  const search = searchOf(params);
  if (search) {
    const re = { $regex: escapeRegex(search), $options: "i" };
    where.$or = [{ company: re }, { email: re }, { first_name: re }, { last_name: re }];
  }
  const page = pageOf(params);
  const [list, ...counts] = await Promise.all([
    backend.get(p.applications, { where, sort: tab === "new" ? "date_created asc" : "date_created desc", limit: PAGE, page, fields: "id,company,first_name,last_name,email,business_type,city,country,status,date_created,date_reviewed,permit,company_id" }),
    ...["new", "approved", "declined"].map((s) => backend.get(p.applications, { where: { status: s }, fields: "id", limit: 1 })),
  ]);
  return {
    results: resultsOf(list),
    count: isObj(list) ? Number(list.count) || 0 : 0,
    page,
    pages: Math.max(1, Math.ceil((isObj(list) ? Number(list.count) || 0 : 0) / PAGE)),
    counts: Object.fromEntries(["new", "approved", "declined"].map((s, i) => [s, isObj(counts[i]) ? Number((counts[i] as Obj).count) || 0 : 0])),
  };
}

export async function getApplication(backend: SwellBackendAPI, context: SwellRequestContext, id: string) {
  const p = pathsOf(context);
  const app = (await backend.get(`${p.applications}/${requireId(id, "application")}`)) as Obj | null;
  if (!isObj(app) || !app.id) fail("Unknown application", 404);
  const email = typeof app!.email === "string" ? app!.email : "";
  const accounts = email ? resultsOf(await backend.get("/accounts", { where: { email }, fields: "id,name,email,group,order_count,order_value,date_created", limit: 1 })) : [];
  const account = accounts[0] ?? null;
  const orders = account ? resultsOf(await backend.get("/orders", { where: { account_id: account.id }, fields: "id,number,grand_total,currency,date_created", sort: "date_created desc", limit: 5 })) : [];
  // the tax ID is shown masked: staff see the last four characters
  const taxId = typeof app!.tax_id === "string" && app!.tax_id ? `•••• ${app!.tax_id.slice(-4)}` : "";
  return { application: { ...app, tax_id: taxId }, account, orders };
}

export async function reviewApplications(backend: SwellBackendAPI, context: SwellRequestContext, body: Obj, user: string) {
  const p = pathsOf(context);
  const ids: string[] = Array.isArray(body.ids) ? body.ids.filter((x: unknown) => typeof x === "string" && ID.test(x)).slice(0, 50) : [];
  if (!ids.length) fail("Choose at least one application.");
  const action = body.action;
  if (action !== "approve" && action !== "decline") fail("Approve or decline.");
  const group = typeof body.group === "string" && body.group.trim() ? body.group.trim() : null;
  if (group && !GROUP_RE.test(group)) fail("Enter a customer group ID: letters, digits, dashes and underscores.");
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 1000) : "";
  const list = resultsOf(await backend.get(p.applications, { where: { id: { $in: ids } }, fields: "id,status,company", limit: ids.length }));
  let done = 0;
  for (const a of list) {
    if (a.status !== "new") continue;
    const reviewed = { reviewed_by: user, date_reviewed: new Date().toISOString() };
    // approving sets the status: the app's application-events makes the company and emails the applicant
    if (action === "approve") await backend.put(`${p.applications}/${a.id}`, { status: "approved", ...(group ? { group } : {}), ...reviewed });
    else await backend.put(`${p.applications}/${a.id}`, { status: "declined", ...(reason ? { decline_reason: reason } : {}), ...reviewed });
    done += 1;
  }
  return { done };
}

// ---------------------------------------------------------------------------------------------------------------
// Quotes

const QUOTE_TABS: Record<string, Obj> = {
  requested: { status: "requested" },
  quoted: { status: "quoted" },
  accepted: { status: "accepted" },
  ordered: { status: "ordered" },
  closed: { status: { $in: ["declined", "expired"] } },
};

export async function listQuotes(backend: SwellBackendAPI, context: SwellRequestContext, params: URLSearchParams) {
  const p = pathsOf(context);
  const tab = params.get("tab") || "requested";
  const where: Obj = { ...(QUOTE_TABS[tab] ?? {}) };
  const company = params.get("company");
  if (company && ID.test(company)) where.company_id = company;
  const page = pageOf(params);
  const [list, ...counts] = await Promise.all([
    backend.get(p.quotes, { where, sort: "date_created desc", limit: PAGE, page, fields: "id,number,status,account_id,company_id,item_count,total_requested,total,currency,po_number,date_created,date_expires,order_number", expand: "account" }),
    ...Object.values(QUOTE_TABS).map((w) => backend.get(p.quotes, { where: w, fields: "id", limit: 1 })),
  ]);
  const count = isObj(list) ? Number(list.count) || 0 : 0;
  return {
    results: resultsOf(list).map((q) => ({ ...q, customer: isObj(q.account) ? q.account.name || q.account.email : "" , account: undefined })),
    count, page, pages: Math.max(1, Math.ceil(count / PAGE)),
    counts: Object.fromEntries(Object.keys(QUOTE_TABS).map((k, i) => [k, isObj(counts[i]) ? Number((counts[i] as Obj).count) || 0 : 0])),
  };
}

export async function getQuote(backend: SwellBackendAPI, context: SwellRequestContext, id: string) {
  const p = pathsOf(context);
  const quote = (await backend.get(`${p.quotes}/${requireId(id, "quote")}`, { expand: "account" })) as Obj | null;
  if (!isObj(quote) || !quote.id) fail("Unknown quote", 404);
  const company = quote!.company_id && ID.test(String(quote!.company_id)) ? ((await backend.get(`${p.companies}/${quote!.company_id}`, { fields: "id,name,group" })) as Obj | null) : null;
  const view: Obj = { ...quote, customer: isObj(quote!.account) ? { id: quote!.account.id, name: quote!.account.name, email: quote!.account.email } : null, account: undefined };
  return { quote: view, company };
}

// Prices a quote: each line's quoted price (or "X% off all"), a note, an expiry; `send` makes it quoted, which emails
// the buyer (the app's quote-totals hook fills the dates and totals).
export async function priceQuote(backend: SwellBackendAPI, context: SwellRequestContext, id: string, body: Obj) {
  const p = pathsOf(context);
  const { quote } = await getQuote(backend, context, id);
  if (!["requested", "quoted"].includes(String(quote.status))) fail(`This quote is ${quote.status} and can't be changed.`);
  const items: Obj[] = Array.isArray(quote.items) ? quote.items : [];
  const prices: unknown[] = Array.isArray(body.prices) ? body.prices : [];
  const percent = isNum(body.percent_off) && body.percent_off > 0 && body.percent_off < 100 ? body.percent_off : null;
  const next = items.map((it, i) => {
    const asked = isNum(it.price) ? it.price : 0;
    const given = prices[i];
    const quoted = isNum(given) && given >= 0 ? round2(given) : percent !== null ? round2(asked * (1 - percent / 100)) : isNum(it.price_quoted) ? it.price_quoted : null;
    return { ...it, price_quoted: quoted };
  });
  if (body.send && next.some((it) => !isNum(it.price_quoted))) fail("Price every line before sending the quote.");
  const expires = typeof body.date_expires === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date_expires) ? new Date(`${body.date_expires}T23:59:59.000Z`).toISOString() : undefined;
  const reply = typeof body.reply === "string" ? body.reply.trim().slice(0, 2000) : undefined;
  await backend.put(`${p.quotes}/${quote.id}`, {
    $set: { items: next },
    ...(reply !== undefined ? { reply } : {}),
    ...(expires ? { date_expires: expires } : {}),
    ...(body.send ? { status: "quoted" } : {}),
  });
  return getQuote(backend, context, id);
}

// A quote staff start for a customer (phone orders, trade shows): lines by SKU, priced like any request
export async function newQuote(backend: SwellBackendAPI, context: SwellRequestContext, body: Obj) {
  const p = pathsOf(context);
  const companyId = requireId(body.company_id, "company");
  const company = (await backend.get(`${p.companies}/${companyId}`)) as Obj | null;
  if (!isObj(company) || !company.id) fail("Unknown company", 404);
  const accountId = Array.isArray(company!.member_ids) && company!.member_ids.length ? String(company!.member_ids[0]) : null;
  if (!accountId) fail("This company has no buyers yet.");
  const lines: Obj[] = Array.isArray(body.lines) ? body.lines.slice(0, 100) : [];
  const skus = [...new Set(lines.map((l) => String(l.sku || "").trim()).filter(Boolean))];
  if (!skus.length) fail("Add at least one SKU.");
  const [products, variants] = await Promise.all([
    backend.get("/products", { where: { sku: { $in: skus } }, fields: "id,name,sku,price", limit: 200 }),
    backend.get("/products:variants", { where: { sku: { $in: skus } }, fields: "id,name,sku,price,parent_id", limit: 200 }),
  ]);
  const bySku = new Map<string, Obj>();
  for (const v of resultsOf(variants)) bySku.set(String(v.sku), { product_id: String(v.parent_id), variant_id: String(v.id), variant_name: v.name, sku: v.sku, price: v.price });
  for (const pr of resultsOf(products)) bySku.set(String(pr.sku), { product_id: String(pr.id), product_name: pr.name, sku: pr.sku, price: pr.price });
  const missing = skus.filter((s) => !bySku.has(s));
  if (missing.length) fail(`Not in the catalog: ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? "…" : ""}`);
  const items = lines.map((l) => {
    const m = bySku.get(String(l.sku).trim())!;
    const q = Number(l.quantity);
    return { ...m, quantity: Number.isInteger(q) && q > 0 ? Math.min(q, 9999) : 1, price: isNum(m.price) ? m.price : null };
  });
  const quote = (await backend.post(p.quotes, {
    account_id: accountId, company_id: companyId, status: "requested", items,
    ...(typeof body.po_number === "string" && body.po_number.trim() ? { po_number: body.po_number.trim().slice(0, 60) } : {}),
    notes: "Started by the store",
  })) as Obj;
  return { id: quote?.id };
}

// ---------------------------------------------------------------------------------------------------------------
// Companies

export async function listCompanies(backend: SwellBackendAPI, context: SwellRequestContext, params: URLSearchParams) {
  const p = pathsOf(context);
  const tab = params.get("tab") || "all";
  const where: Obj = {};
  if (tab === "terms") where.net_days = { $gt: 0 };
  if (tab === "paused") where.terms_hold = true;
  if (tab === "exempt") where.tax_exempt = true;
  if (tab === "no_terms") where.$or = [{ net_days: null }, { net_days: 0 }];
  const search = searchOf(params);
  if (search) where.name = { $regex: escapeRegex(search), $options: "i" };
  const page = pageOf(params);
  const list = await backend.get(p.companies, { where, sort: "name asc", limit: PAGE, page, fields: "id,name,group,net_days,credit_limit,credit_used,terms_hold,tax_exempt,member_ids,approved_at" });
  const companies = resultsOf(list);
  // overdue per company, from open orders on terms
  const ids = companies.map((c) => String(c.id));
  const orders = ids.length ? await openTermsOrders(backend, context.appId, { [`$app.${context.appId}.company_id`]: { $in: ids } }) : [];
  const overdue = new Map<string, number>();
  const lastOrder = new Map<string, string>();
  for (const o of orders) {
    const c = String(wholesaleOf(o, context.appId).company_id ?? "");
    if (daysLate(o, context.appId) > 0) overdue.set(c, round2((overdue.get(c) ?? 0) + baseAmount(o, owed(o))));
    lastOrder.set(c, String(o.date_created ?? ""));
  }
  const count = isObj(list) ? Number(list.count) || 0 : 0;
  return {
    results: companies.map((c) => ({ ...c, buyers: Array.isArray(c.member_ids) ? c.member_ids.length : 0, member_ids: undefined, overdue: overdue.get(String(c.id)) ?? 0, terms: termsOf(c) })),
    count, page, pages: Math.max(1, Math.ceil(count / PAGE)),
  };
}

export async function getCompany(backend: SwellBackendAPI, context: SwellRequestContext, id: string) {
  const p = pathsOf(context);
  const company = (await backend.get(`${p.companies}/${requireId(id, "company")}`)) as Obj | null;
  if (!isObj(company) || !company.id) fail("Unknown company", 404);
  const memberIds: string[] = Array.isArray(company!.member_ids) ? company!.member_ids.map(String) : [];
  const [members, orders, quotes, settings] = await Promise.all([
    memberIds.length ? backend.get("/accounts", { where: { id: { $in: memberIds } }, fields: "id,name,first_name,last_name,email,group,date_last_order", limit: memberIds.length }) : null,
    openTermsOrders(backend, context.appId, { [`$app.${context.appId}.company_id`]: company!.id }),
    backend.get(p.quotes, { where: { company_id: company!.id }, fields: "id,number,status,total,currency,date_created", sort: "date_created desc", limit: 10 }),
    settingsOf(backend),
  ]);
  const roles = new Map((Array.isArray(company!.members) ? company!.members : []).filter(isObj).map((m: Obj) => [String(m.account_id), m.role]));
  const used = round2(orders.reduce((s, o) => s + baseAmount(o, owed(o)), 0));
  const terms = termsOf(company);
  return {
    company: { ...company, log: Array.isArray(company!.log) ? [...company!.log].reverse().slice(0, 50) : [] } as Obj,
    terms: { ...terms, used, available: terms.limit === null ? null : round2(Math.max(0, terms.limit - used)) },
    members: resultsOf(members).map((a) => ({ ...a, role: roles.get(String(a.id)) ?? "buyer" })),
    invoices: orders.map((o) => ({
      id: o.id, number: o.number, invoice_number: invoiceNumberOf(o, context.appId, settings.invoice_prefix),
      owed: baseAmount(o, owed(o)), total: o.grand_total, currency: o.currency, date_due: wholesaleOf(o, context.appId).date_due ?? null,
      days_late: daysLate(o, context.appId), po_number: wholesaleOf(o, context.appId).po_number ?? null,
    })),
    quotes: resultsOf(quotes),
    defaults: { net_days: settings.default_net_days, terms_method: settings.terms_method },
  };
}

// Changes to a company. Terms come as {net_days, credit_limit}; the company-guard hook checks the rules and logs it.
export async function updateCompany(backend: SwellBackendAPI, context: SwellRequestContext, id: string, body: Obj, user: string) {
  const p = pathsOf(context);
  requireId(id, "company");
  const update: Obj = {};
  if ("net_days" in body) {
    const n = body.net_days === null || body.net_days === "" ? null : Number(body.net_days);
    if (n !== null && !(Number.isInteger(n) && n >= 0 && n <= 365)) fail("Net days: a whole number from 0 to 365.");
    update.net_days = n;
  }
  if ("credit_limit" in body) {
    const n = body.credit_limit === null || body.credit_limit === "" ? null : Number(body.credit_limit);
    if (n !== null && !(Number.isFinite(n) && n >= 0)) fail("Credit limit: an amount of 0 or more.");
    update.credit_limit = n === null ? null : round2(n);
  }
  for (const flag of ["terms_hold", "reminders_paused", "tax_exempt"]) if (flag in body) update[flag] = body[flag] === true;
  if ("group" in body) {
    const g = String(body.group || "").trim();
    if (!GROUP_RE.test(g)) fail("Enter a customer group ID: letters, digits, dashes and underscores.");
    update.group = g;
  }
  if ("name" in body) {
    const n = String(body.name || "").trim().slice(0, 200);
    if (!n) fail("Enter the company's name.");
    update.name = n;
  }
  if ("notes" in body) update.notes = String(body.notes || "").slice(0, 4000);
  if ("contact_email" in body) update.contact_email = String(body.contact_email || "").trim().toLowerCase().slice(0, 254);
  if (isObj(body.certificate)) {
    const c = body.certificate;
    update.certificate = {
      ...(typeof c.permit === "string" ? { permit: c.permit.trim().slice(0, 60) } : {}),
      ...(typeof c.states === "string" ? { states: c.states.trim().slice(0, 120) } : {}),
      ...(typeof c.expires === "string" && /^\d{4}-\d{2}-\d{2}$/.test(c.expires) ? { expires: new Date(c.expires).toISOString() } : c.expires === "" ? { expires: null } : {}),
    };
  }
  if (!Object.keys(update).length) fail("Nothing to change.");
  await backend.put(`${p.companies}/${id}`, { ...update, $user: user });
  return getCompany(backend, context, id);
}

// ---------------------------------------------------------------------------------------------------------------
// Invoices on terms

export async function listInvoices(backend: SwellBackendAPI, context: SwellRequestContext, params: URLSearchParams) {
  const p = pathsOf(context);
  const where: Obj = {};
  const company = params.get("company");
  if (company && ID.test(company)) where[`$app.${context.appId}.company_id`] = company;
  const [orders, settings] = await Promise.all([openTermsOrders(backend, context.appId, where), settingsOf(backend)]);
  const onlyOverdue = params.get("overdue") === "1";
  const rows = orders
    .map((o) => ({
      id: o.id, number: o.number, invoice_number: invoiceNumberOf(o, context.appId, settings.invoice_prefix),
      company_id: wholesaleOf(o, context.appId).company_id ?? null, account_id: o.account_id,
      owed: baseAmount(o, owed(o)), total: o.grand_total, currency: o.currency_base || o.currency,
      date_created: o.date_created, date_due: wholesaleOf(o, context.appId).date_due ?? null,
      days_late: daysLate(o, context.appId), po_number: wholesaleOf(o, context.appId).po_number ?? null,
      reminder_sent: wholesaleOf(o, context.appId).reminder_sent ?? null,
    }))
    .filter((r) => r.owed > 0 && (!onlyOverdue || r.days_late > 0))
    .sort((a, b) => (Date.parse(a.date_due ?? "") || Infinity) - (Date.parse(b.date_due ?? "") || Infinity));
  const companyIds = [...new Set(rows.map((r) => String(r.company_id ?? "")).filter((x) => ID.test(x)))];
  const names = companyIds.length ? resultsOf(await backend.get(p.companies, { where: { id: { $in: companyIds } }, fields: "id,name", limit: companyIds.length })) : [];
  const nameOf = new Map(names.map((c) => [String(c.id), c.name]));
  return { results: rows.map((r) => ({ ...r, company: nameOf.get(String(r.company_id)) ?? "" })), aging: agingOf(orders, context.appId) };
}

// A reminder now: a reminders record the Terms reminder email sends (kind: overdue when late, else due soon)
export async function remindNow(backend: SwellBackendAPI, context: SwellRequestContext, orderId: string) {
  const p = pathsOf(context);
  const order = (await backend.get(`/orders/${requireId(orderId, "order")}`, { fields: `${ORDER_FIELDS},account.email`, expand: "account" })) as Obj | null;
  if (!isObj(order) || !order.id || wholesaleOf(order, context.appId).terms !== true) fail("Not an invoice on terms", 404);
  if (owed(order!) <= 0) fail("This invoice is paid.");
  const email = isObj(order!.account) ? order!.account.email : null;
  if (!email) fail("The buyer has no email address.");
  const settings = await settingsOf(backend);
  const late = daysLate(order!, context.appId) > 0;
  await backend.post(`/apps/${context.appId}/reminders`, {
    order_id: String(order!.id), order_number: String(order!.number ?? ""), account_id: String(order!.account_id),
    company_id: wholesaleOf(order, context.appId).company_id, email, kind: late ? "overdue" : "due_soon",
    amount: owed(order!), currency: order!.currency, date_due: wholesaleOf(order, context.appId).date_due,
    invoice_number: invoiceNumberOf(order!, context.appId, settings.invoice_prefix),
    ...(settings.how_to_pay ? { how_to_pay: settings.how_to_pay } : {}),
  });
  return { sent: true, to: email };
}

export function csv(rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    const t = v === null || v === undefined ? "" : String(v);
    // a leading =, +, - or @ would run as a formula in a spreadsheet
    const safe = /^[=+\-@]/.test(t) ? `'${t}` : t;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return rows.map((r) => r.map(cell).join(",")).join("\n");
}

// ---------------------------------------------------------------------------------------------------------------
// The dashboard's own pages (component fields)

// A customer's Wholesale tab: their company (or their latest application)
export async function customerSummary(backend: SwellBackendAPI, context: SwellRequestContext, accountId: string) {
  const p = pathsOf(context);
  const account = (await backend.get(`/accounts/${requireId(accountId, "customer")}`, { fields: "id,email,group,$app" })) as Obj | null;
  if (!isObj(account) || !account.id) fail("Unknown customer", 404);
  const companyId = wholesaleOf(account, context.appId).company_id;
  if (typeof companyId === "string" && ID.test(companyId)) {
    const company = await getCompany(backend, context, companyId).catch(() => null);
    if (company && Array.isArray(company.company.member_ids) && company.company.member_ids.map(String).includes(String(account!.id))) return { company };
  }
  const email = typeof account!.email === "string" ? account!.email : "";
  const apps = resultsOf(await backend.get(p.applications, { where: { $or: [{ account_id: account!.id }, ...(email ? [{ email }] : [])] }, sort: "date_created desc", limit: 1, fields: "id,company,status,date_created,decline_reason" }));
  return { company: null, application: apps[0] ?? null };
}

// An order's Wholesale card
export async function orderSummary(backend: SwellBackendAPI, context: SwellRequestContext, orderId: string) {
  const order = (await backend.get(`/orders/${requireId(orderId, "order")}`, { fields: ORDER_FIELDS })) as Obj | null;
  if (!isObj(order) || !order.id) fail("Unknown order", 404);
  const w = wholesaleOf(order, context.appId);
  if (!w.company_id && !w.po_number && !w.terms) return { wholesale: false };
  const settings = await settingsOf(backend);
  const company = typeof w.company_id === "string" && ID.test(w.company_id) ? ((await backend.get(`${pathsOf(context).companies}/${w.company_id}`, { fields: "id,name" })) as Obj | null) : null;
  return {
    wholesale: true,
    order: { id: order!.id, number: order!.number, currency: order!.currency_base || order!.currency, paid: order!.paid === true },
    company: company ? { id: company.id, name: company.name } : null,
    po_number: w.po_number ?? null,
    quote: w.quote_id ? { id: w.quote_id, number: w.quote_number ?? null } : null,
    terms: w.terms === true,
    net_days: w.net_days ?? null,
    date_due: w.date_due ?? null,
    days_late: daysLate(order!, context.appId),
    owed: baseAmount(order!, owed(order!)),
    invoice_number: w.terms ? invoiceNumberOf(order!, context.appId, settings.invoice_prefix) : null,
  };
}

// A product's Trade prices tab: its group and tier prices from its own price rules (as Swell prices them)
export async function productPrices(backend: SwellBackendAPI, context: SwellRequestContext, productId: string) {
  const product = (await backend.get(`/products/${requireId(productId, "product")}`, { fields: "id,name,sku,price,currency,prices,purchase_options,quantity_min,quantity_inc,variants.id,variants.name,variants.sku,variants.price,variants.prices" })) as Obj | null;
  if (!isObj(product) || !product.id) fail("Unknown product", 404);
  const std = isObj(product!.purchase_options) && isObj(product!.purchase_options.standard) ? product!.purchase_options.standard : null;
  const rows = (Array.isArray(std?.prices) && std!.prices.length ? std!.prices : Array.isArray(product!.prices) ? product!.prices : []).filter(isObj);
  const groups = rows
    .filter((r: Obj) => isNum(r.price))
    .map((r: Obj) => ({ group: r.account_group || null, from_quantity: isNum(r.quantity_min) ? r.quantity_min : 1, price: r.price }))
    .sort((a: Obj, b: Obj) => String(a.group).localeCompare(String(b.group)) || a.from_quantity - b.from_quantity);
  const p = pathsOf(context);
  const lists = resultsOf(await backend.get(p.priceLists, { fields: "id,name,group,discount_percent,status,date_applied", limit: 50 }));
  const buyers = isObj(std) && Array.isArray(std.account_groups) ? std.account_groups : [];
  return {
    product: { id: product!.id, name: product!.name, sku: product!.sku, price: isNum(std?.price) ? std!.price : product!.price, quantity_min: product!.quantity_min ?? null, quantity_inc: product!.quantity_inc ?? null, who_can_buy: buyers },
    prices: groups,
    price_lists: lists,
  };
}

export async function priceLists(backend: SwellBackendAPI, context: SwellRequestContext) {
  const p = pathsOf(context);
  return { results: resultsOf(await backend.get(p.priceLists, { fields: "id,name,group,discount_percent,rounding,status,applied_count,date_applied,error", sort: "name asc", limit: 100 })) };
}

// Apply a price list: queue it, as its Apply prices action does; the app's price-list-run processes it page by page
export async function applyPriceList(backend: SwellBackendAPI, context: SwellRequestContext, id: string) {
  const p = pathsOf(context);
  const list = (await backend.get(`${p.priceLists}/${requireId(id, "price list")}`)) as Obj | null;
  if (!isObj(list) || !list.id) fail("Unknown price list", 404);
  if (!list!.group) fail("Give the price list a customer group first.");
  if (list!.status === "queued" || list!.status === "running") fail("This price list is already being applied.");
  await backend.put(`${p.priceLists}/${id}`, { status: "queued", page: 1, applied_count: 0, error: null });
  return { queued: true };
}
