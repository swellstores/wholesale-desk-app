// The admin API's reads and writes (app/app-api/admin/*). Every write that changes a company goes through the app's
// company-guard hook, which refuses rule breaks and logs the change with the store user named in `$user`.
import type { SwellBackendAPI, SwellRequestContext } from "@swell/apps-sdk";
import { onlyGroupsOf } from "../../functions/lib/quick-order";
import { newToken } from "../../functions/lib/members";
import { accountOnApproval, newCompany } from "../../functions/lib/companies";
import { oneLine } from "../../functions/lib/util";
import { checkVat, vatNumberOf } from "../../functions/lib/vat";
import { DECLINE_REASONS_NEEDED, REASONS_NEEDED, adverseChange, decisionRecord, ecoaNotice } from "../../functions/lib/credit-decisions";
import { fail } from "./swell";
import {
  agingOf, baseAmount, daysLate, dueAfterShipping, ID, invoiceNumberOf, isNum, isObj, openTermsOrders, ORDER_FIELDS, owed, pathsOf, requireId,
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
    credit_notices: (await settingsOf(backend)).credit_notices,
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
  // a VAT number is public (VIES shows it), so it shows in full; any other tax number shows its last 4 characters
  const taxId = typeof app!.tax_id === "string" && app!.tax_id && !app!.vat_number ? `•••• ${app!.tax_id.slice(-4)}` : "";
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
  // credit decision notices: declining needs reasons, the declined email adds the ECOA notice, and the decision is kept
  const settings = action === "decline" ? await settingsOf(backend) : null;
  const notices = settings?.credit_notices === true;
  if (notices && !reason) fail(DECLINE_REASONS_NEEDED);
  const list = resultsOf(await backend.get(p.applications, { where: { id: { $in: ids } }, fields: "id,status,company,email", limit: ids.length }));
  let done = 0;
  for (const a of list) {
    if (a.status !== "new") continue;
    const reviewed = { reviewed_by: user, date_reviewed: new Date().toISOString() };
    // approving sets the status: the app's application-events makes the company and emails the applicant
    if (action === "approve") await backend.put(`${p.applications}/${a.id}`, { status: "approved", ...(group ? { group } : {}), ...reviewed });
    else {
      await backend.put(`${p.applications}/${a.id}`, {
        status: "declined", ...(reason ? { decline_reason: reason } : {}), ...reviewed,
        ...(notices ? { credit_notice: ecoaNotice(settings!.credit_notice_agency) } : {}),
      });
      if (notices) {
        await backend.post(p.creditDecisions, decisionRecord({
          kind: "application_declined", application_id: String(a.id), business: String(a.company ?? ""), email: String(a.email ?? ""),
          reasons: reason, user, agency: settings!.credit_notice_agency,
        })).catch((error: unknown) => console.error(`Application ${a.id}: credit decision not kept`, error));
      }
    }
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

export async function listCompanies(backend: SwellBackendAPI, context: SwellRequestContext, params: URLSearchParams, user = "admin") {
  const p = pathsOf(context);
  const tab = params.get("tab") || "all";
  const where: Obj = {};
  const [reps, groups] = await Promise.all([allReps(backend, context), wholesaleGroups(backend, context)]);
  const mine = reps.find((r) => user !== "admin" && r.user_id === user) ?? null;
  const my_rep = mine ? { id: mine.id, name: mine.name } : null;
  // No company: customers, not companies (the tab shows while there are any)
  if (tab === "no_company") {
    const customers = await listWithoutCompany(backend, context, params, groups);
    return { results: [], customers: customers.results, count: customers.count, page: customers.page, pages: customers.pages, my_rep, rep: null, without_company: customers.count };
  }
  const withoutCompanyCount = backend.get("/accounts", { where: withoutCompany(context.appId, groups), fields: "id", limit: 1 }).then(countOf);
  // My accounts without a linked rep: nothing (rep_id null would be every company without a rep)
  if (tab === "mine" && !mine) return { results: [], count: 0, page: 1, pages: 1, my_rep: null, rep: null, without_company: await withoutCompanyCount };
  if (tab === "mine") where.rep_id = mine!.id;
  // ?rep=<id>: one rep's companies (the Sales reps page links here)
  const repFilter = reps.find((r) => r.id === params.get("rep")) ?? null;
  if (repFilter && tab !== "mine") where.rep_id = repFilter.id;
  if (tab === "terms") where.net_days = { $gt: 0 };
  if (tab === "paused") where.terms_hold = true;
  if (tab === "exempt") where.tax_exempt = true;
  if (tab === "no_terms") where.$or = [{ net_days: null }, { net_days: 0 }];
  const search = searchOf(params);
  if (search) where.name = { $regex: escapeRegex(search), $options: "i" };
  const page = pageOf(params);
  const list = await backend.get(p.companies, { where, sort: "name asc", limit: PAGE, page, fields: "id,name,group,net_days,credit_limit,credit_used,terms_hold,tax_exempt,member_ids,approved_at,rep_id" });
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
    results: companies.map((c) => ({
      ...c, buyers: Array.isArray(c.member_ids) ? c.member_ids.length : 0, member_ids: undefined, overdue: overdue.get(String(c.id)) ?? 0, terms: termsOf(c),
      rep: reps.find((r) => r.id === c.rep_id)?.name ?? null,
    })),
    count, page, pages: Math.max(1, Math.ceil(count / PAGE)),
    // the signed-in store user's own rep record, for the My accounts tab
    my_rep,
    rep: repFilter && tab !== "mine" ? { id: repFilter.id, name: repFilter.name } : null,
    without_company: await withoutCompanyCount,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Customers without a company. A customer put in a wholesale group by hand (or by an import) gets the group's prices,
// but none of what belongs to a company: terms, quotes, saved lists, buyers. Make a company makes them its first
// buyer, as approving an application does.

const countOf = (page: unknown) => (isObj(page) ? Number(page.count) || 0 : 0);

// The customer groups Wholesale Desk sells to: the approval group, and its companies' and price lists' groups
async function wholesaleGroups(backend: SwellBackendAPI, context: SwellRequestContext): Promise<string[]> {
  const p = pathsOf(context);
  const [settings, companies, lists] = await Promise.all([
    settingsOf(backend),
    backend.get(p.companies, { fields: "group", limit: 1000 }),
    backend.get(p.priceLists, { fields: "group", limit: 1000 }),
  ]);
  const groups = [settings.approval_group, ...resultsOf(companies).map((c) => c.group), ...resultsOf(lists).map((l) => l.group)];
  return [...new Set(groups.filter((g): g is string => typeof g === "string" && GROUP_RE.test(g)))];
}

const withoutCompany = (appId: string, groups: string[]): Obj => ({ group: { $in: groups }, [`$app.${appId}.company_id`]: null });

async function listWithoutCompany(backend: SwellBackendAPI, context: SwellRequestContext, params: URLSearchParams, groups: string[]) {
  const where = withoutCompany(context.appId, groups);
  const search = searchOf(params);
  if (search) {
    const re = { $regex: escapeRegex(search), $options: "i" };
    where.$or = [{ name: re }, { email: re }, { first_name: re }, { last_name: re }];
  }
  const page = pageOf(params);
  const list = await backend.get("/accounts", { where, sort: "date_created desc", limit: PAGE, page, fields: "id,name,first_name,last_name,email,group,type,order_count,date_last_order,date_created" });
  const count = countOf(list);
  return { results: resultsOf(list), count, page, pages: Math.max(1, Math.ceil(count / PAGE)) };
}

// {account_id, name}: a company in the customer's group, with the customer as its first buyer (an admin). Its
// terms, rep and the rest are set on its page afterwards.
export async function makeCompany(backend: SwellBackendAPI, context: SwellRequestContext, body: Obj, user: string) {
  const p = pathsOf(context);
  const account = (await backend.get(`/accounts/${requireId(body.account_id, "customer")}`)) as Obj | null;
  if (!isObj(account) || !account.id) fail("Unknown customer", 404);
  const group = typeof account!.group === "string" ? account!.group : "";
  if (!(await wholesaleGroups(backend, context)).includes(group)) fail("This customer isn't in a wholesale customer group.");
  const current = wholesaleOf(account, context.appId).company_id;
  if (typeof current === "string" && ID.test(current)) {
    const company = (await backend.get(`${p.companies}/${current}`)) as Obj | null;
    if (isObj(company) && Array.isArray(company.member_ids) && company.member_ids.map(String).includes(String(account!.id))) {
      fail(`This customer already orders for ${company.name || "a company"}.`);
    }
  }
  const name = oneLine(body.name, 200);
  if (!name) fail("Enter the company's name.");
  const created = (await backend.post(p.companies, { ...newCompany(account!, { company: name }, group), $user: user })) as Obj | null;
  if (!isObj(created) || !created.id) fail("The company wasn't made. Please try again.");
  const { fields, app } = accountOnApproval(account!, created!, {});
  await backend.put(`/accounts/${account!.id}`, { ...fields, $app: { [context.appId]: app } });
  return { id: String(created!.id) };
}

// record: the company as a write just returned it (a read right after a write can still return the old record)
export async function getCompany(backend: SwellBackendAPI, context: SwellRequestContext, id: string, record?: Obj | null) {
  const p = pathsOf(context);
  const company = (isObj(record) && record.id ? record : await backend.get(`${p.companies}/${requireId(id, "company")}`)) as Obj | null;
  if (!isObj(company) || !company.id) fail("Unknown company", 404);
  const memberIds: string[] = Array.isArray(company!.member_ids) ? company!.member_ids.map(String) : [];
  const [members, orders, quotes, settings, reps] = await Promise.all([
    memberIds.length ? backend.get("/accounts", { where: { id: { $in: memberIds } }, fields: "id,name,first_name,last_name,email,group,date_last_order", limit: memberIds.length }) : null,
    openTermsOrders(backend, context.appId, { [`$app.${context.appId}.company_id`]: company!.id }),
    backend.get(p.quotes, { where: { company_id: company!.id }, fields: "id,number,status,total,currency,date_created", sort: "date_created desc", limit: 10 }),
    settingsOf(backend),
    allReps(backend, context),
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
      due_after_shipping: dueAfterShipping(wholesaleOf(o, context.appId)),
      days_late: daysLate(o, context.appId), po_number: wholesaleOf(o, context.appId).po_number ?? null,
    })),
    quotes: resultsOf(quotes),
    defaults: { net_days: settings.default_net_days, terms_method: settings.terms_method },
    // removing terms or lowering the limit needs reasons, sent to the business with the ECOA notice
    credit_notices: settings.credit_notices,
    reps: reps.map((r) => ({ id: r.id, name: r.name, email: r.email })),
    // VAT numbers are asked for when the store has its own
    vat: { enabled: Boolean(settings.vat_number) },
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
  if ("rep_id" in body) {
    const rep = body.rep_id ? String(body.rep_id) : null;
    if (rep && !(ID.test(rep) && (await allReps(backend, context)).some((r) => r.id === rep))) fail("That sales rep was deleted. Reload the page to see the current reps.");
    update.rep_id = rep;
  }
  // a VAT number, checked in VIES (sending the same number again checks it again); empty removes it
  if ("vat_number" in body) {
    const raw = String(body.vat_number ?? "").trim();
    const vat = raw ? vatNumberOf(raw) : null;
    if (raw && !vat) fail("Enter an EU or UK VAT number with its country code, like DE123456789.");
    Object.assign(update, vat
      ? await checkVat(vat, vatNumberOf((await settingsOf(backend)).vat_number))
      : { vat_number: null, vat_status: null, vat_name: null, vat_checked_at: null, vat_consultation: null });
  }
  if (isObj(body.certificate)) {
    const c = body.certificate;
    update.certificate = {
      ...(typeof c.permit === "string" ? { permit: c.permit.trim().slice(0, 60) } : {}),
      ...(typeof c.states === "string" ? { states: c.states.trim().slice(0, 120) } : {}),
      ...(typeof c.expires === "string" && /^\d{4}-\d{2}-\d{2}$/.test(c.expires) ? { expires: new Date(c.expires).toISOString() } : c.expires === "" ? { expires: null } : {}),
    };
  }
  if (!Object.keys(update).length) fail("Nothing to change.");
  // credit decision notices: removing terms or lowering the limit needs reasons and a contact email for the notice
  let decision: Obj | null = null;
  if ("net_days" in update || "credit_limit" in update) {
    const settings = await settingsOf(backend);
    if (settings.credit_notices) {
      const before = (await backend.get(`${p.companies}/${id}`, { fields: "id,name,contact_email,net_days,credit_limit" })) as Obj | null;
      const kind = isObj(before) ? adverseChange(before!, update) : null;
      if (kind) {
        const reasons = typeof body.reason === "string" ? body.reason.trim().slice(0, 2000) : "";
        if (!reasons) fail(REASONS_NEEDED);
        const email = typeof before!.contact_email === "string" ? before!.contact_email : "";
        if (!email) fail("This company has no contact email for the notice. Add one under Details first.");
        decision = decisionRecord({
          kind, company_id: id, business: String(before!.name ?? ""), email, reasons, before: before!, after: { ...before, ...update }, user, agency: settings.credit_notice_agency,
        });
      }
    }
  }
  const saved = (await backend.put(`${p.companies}/${id}`, { ...update, $user: user })) as Obj | null;
  // the record's notice event emails the business (the Credit decision notice)
  if (decision) {
    try {
      await backend.post(p.creditDecisions, decision);
    } catch (error) {
      console.error(`Company ${id}: credit decision not kept`, error);
      fail("The terms changed, but the notice wasn't sent. Try again, or email the business your reasons yourself.", 502);
    }
  }
  // its buyers' accounts carry the VAT number too, for Swell's own invoices and checkout
  if ("vat_number" in update && isObj(saved) && Array.isArray(saved.member_ids)) {
    for (const member of saved.member_ids.map(String).filter((m: string) => ID.test(m))) await backend.put(`/accounts/${member}`, { vat_number: update.vat_number });
  }
  return getCompany(backend, context, id, saved);
}

// ---------------------------------------------------------------------------------------------------------------
// Invoices on terms

// Swell's accounting apps: each invoices orders on terms with the due date and PO number Wholesale Desk writes
export const ACCOUNTING_APPS = [
  { id: "xero", name: "Xero" },
  { id: "lexware", name: "Lexware Office" },
  { id: "sevdesk", name: "sevdesk" },
  { id: "moneybird", name: "Moneybird" },
];

// The accounting apps installed on the store (their ids), or null when the store's apps can't be read. Only the
// installations' ids and state are asked for, never their tokens
async function installedAccounting(backend: SwellBackendAPI): Promise<string[] | null> {
  try {
    const page = await backend.get("/:clients/:self/apps", { fields: "app_public_id,app_private_id,active,uninstalled", limit: 1000 });
    const ids = new Set(
      resultsOf(page)
        .filter((r) => r.active !== false && r.uninstalled !== true)
        .flatMap((r) => [String(r.app_public_id ?? ""), String(r.app_private_id ?? "").replace(/^_/, "")]),
    );
    return ACCOUNTING_APPS.filter((a) => ids.has(a.id)).map((a) => a.id);
  } catch (err) {
    console.error("The store's apps weren't read for the Accounting panel", err);
    return null;
  }
}

export async function listInvoices(backend: SwellBackendAPI, context: SwellRequestContext, params: URLSearchParams) {
  const p = pathsOf(context);
  const where: Obj = {};
  const company = params.get("company");
  if (company && ID.test(company)) where[`$app.${context.appId}.company_id`] = company;
  const [orders, settings, accounting] = await Promise.all([openTermsOrders(backend, context.appId, where), settingsOf(backend), installedAccounting(backend)]);
  const onlyOverdue = params.get("overdue") === "1";
  const rows = orders
    .map((o) => ({
      id: o.id, number: o.number, invoice_number: invoiceNumberOf(o, context.appId, settings.invoice_prefix),
      company_id: wholesaleOf(o, context.appId).company_id ?? null, account_id: o.account_id,
      owed: baseAmount(o, owed(o)), total: o.grand_total, currency: o.currency_base || o.currency,
      date_created: o.date_created, date_due: wholesaleOf(o, context.appId).date_due ?? null,
      due_after_shipping: dueAfterShipping(wholesaleOf(o, context.appId)),
      days_late: daysLate(o, context.appId), po_number: wholesaleOf(o, context.appId).po_number ?? null,
      reminder_sent: wholesaleOf(o, context.appId).reminder_sent ?? null,
    }))
    .filter((r) => r.owed > 0 && (!onlyOverdue || r.days_late > 0))
    .sort((a, b) => (Date.parse(a.date_due ?? "") || Infinity) - (Date.parse(b.date_due ?? "") || Infinity));
  const companyIds = [...new Set(rows.map((r) => String(r.company_id ?? "")).filter((x) => ID.test(x)))];
  const names = companyIds.length ? resultsOf(await backend.get(p.companies, { where: { id: { $in: companyIds } }, fields: "id,name", limit: companyIds.length })) : [];
  const nameOf = new Map(names.map((c) => [String(c.id), c.name]));
  return {
    results: rows.map((r) => ({ ...r, company: nameOf.get(String(r.company_id)) ?? "" })),
    aging: agingOf(orders, context.appId),
    accounting: { installed: accounting, method: settings.terms_method },
  };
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
  const [lists, customer_groups] = await Promise.all([
    backend.get(p.priceLists, { fields: "id,name,group,discount_percent,status,date_applied", limit: 50 }).then(resultsOf),
    customerGroups(backend),
  ]);
  return {
    product: {
      id: product!.id, name: product!.name, sku: product!.sku, price: isNum(std?.price) ? std!.price : product!.price, quantity_min: product!.quantity_min ?? null, quantity_inc: product!.quantity_inc ?? null,
      who_can_buy: onlyGroupsOf(product!),
      // Who can buy limits the one-time purchase option; a product without one (subscription only, or saved before
      // purchase options) can't be limited here
      can_limit: isObj(std),
    },
    prices: groups,
    price_lists: lists,
    customer_groups,
  };
}

// Who can buy a product: everyone (no groups), or only customers in these groups. Written where Swell limits a
// purchase option to groups (purchase_options.standard.account_groups, with a dotted $set so its prices are left as
// they are): Swell's catalog drops the option for other shoppers, Wave hides the product from them, and the app's
// checkout guard refuses it.
export async function saveWhoCanBuy(backend: SwellBackendAPI, productId: string, body: Obj) {
  const id = requireId(productId, "product");
  const asked = body.groups;
  if (!Array.isArray(asked) || asked.length > 50 || !asked.every((g) => typeof g === "string")) fail("Choose the customer groups that can buy this product.");
  const product = (await backend.get(`/products/${id}`, { fields: "id,purchase_options" })) as Obj | null;
  if (!isObj(product) || !product.id) fail("Unknown product", 404);
  if (!isObj(product!.purchase_options) || !isObj(product!.purchase_options.standard)) {
    fail("This product has no one-time purchase option, so who can buy it can't be limited here.", 422);
  }
  // the store's groups, and those the product already has (a group removed from Settings can still be kept)
  const known = new Set([...(await customerGroups(backend)).map((g) => g.id), ...onlyGroupsOf(product!)]);
  const groups = [...new Set(asked as string[])];
  const unknown = groups.filter((g) => !known.has(g));
  if (unknown.length) fail(`${unknown.join(", ")} ${unknown.length === 1 ? "isn't a customer group" : "aren't customer groups"} in Settings › Customers.`);
  await backend.put(`/products/${id}`, { $set: { "purchase_options.standard.account_groups": groups } });
  return { who_can_buy: groups };
}

export async function priceLists(backend: SwellBackendAPI, context: SwellRequestContext) {
  const p = pathsOf(context);
  return {
    results: resultsOf(await backend.get(p.priceLists, { fields: "id,name,group,discount_percent,rounding,overrides,status,applied_count,date_applied,date_updated,error", sort: "name asc", limit: 100 }))
      .map(({ overrides, ...l }) => ({ ...l, sku_count: Array.isArray(overrides) ? overrides.length : 0 })),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Price lists: a customer group's prices (percent off retail, rounding, SKU prices with quantity tiers). Apply prices
// writes them into products' own price rules (the app's price-list-run, a page at a time).

const ROUNDING = ["none", "cents_99", "nickel"] as const;
const SKU_RE = /^[A-Za-z0-9][A-Za-z0-9._\-/#+]{0,63}$/;
export const MAX_SKU_PRICES = 1000;
const STALE_MS = 15 * 60 * 1000;

// The store's customer groups (Settings › Customer accounts)
async function customerGroups(backend: SwellBackendAPI): Promise<{ id: string; name: string }[]> {
  const settings = (await backend.get("/settings/accounts")) as Obj | null;
  const groups = isObj(settings) && Array.isArray(settings.groups) ? settings.groups.filter(isObj) : [];
  return groups.filter((g) => typeof g.id === "string").map((g) => ({ id: g.id as string, name: typeof g.name === "string" && g.name ? g.name : g.id as string }));
}

export async function getPriceList(backend: SwellBackendAPI, context: SwellRequestContext, id: string) {
  const p = pathsOf(context);
  const [groups, list, others] = await Promise.all([
    customerGroups(backend),
    id === "new" ? null : backend.get(`${p.priceLists}/${requireId(id, "price list")}`),
    backend.get(p.priceLists, { fields: "id,group", limit: 100 }),
  ]);
  if (id !== "new" && (!isObj(list) || !list.id)) fail("Unknown price list", 404);
  const l = list as Obj | null;
  return {
    list: l && {
      id: l.id, name: l.name ?? "", group: l.group ?? "", discount_percent: isNum(l.discount_percent) ? l.discount_percent : null,
      rounding: ROUNDING.includes(l.rounding) ? l.rounding : "none", status: l.status ?? "idle", applied_count: l.applied_count ?? 0,
      date_applied: l.date_applied ?? null, date_updated: l.date_updated ?? null, error: l.error ?? null,
      overrides: (Array.isArray(l.overrides) ? l.overrides.filter(isObj) : []).map((o) => ({ sku: o.sku ?? "", price: o.price, quantity_min: isNum(o.quantity_min) && o.quantity_min > 1 ? o.quantity_min : null })),
    },
    groups,
    // groups another price list already has (one price list per group)
    taken: resultsOf(others).filter((o) => o.id !== id && o.group).map((o) => o.group as string),
  };
}

// SKUs (any case) → products or variants, 100 at a time
async function skusInCatalog(backend: SwellBackendAPI, skus: string[]) {
  const found = new Map<string, { sku: string; product_id: string; variant_id?: string }>();
  const unique = [...new Map(skus.map((s) => [s.toLowerCase(), s])).values()];
  for (let i = 0; i < unique.length; i += 100) {
    const part = unique.slice(i, i + 100);
    const asked = [...new Set(part.flatMap((s) => [s, s.toLowerCase(), s.toUpperCase()]))];
    const [products, variants] = await Promise.all([
      backend.get("/products", { sku: { $in: asked }, fields: "id,sku", limit: 1000 }),
      backend.get("/products:variants", { sku: { $in: asked }, fields: "id,sku,parent_id", limit: 1000 }),
    ]);
    for (const r of resultsOf(variants)) if (r.sku && r.parent_id) found.set(String(r.sku).toLowerCase(), { sku: String(r.sku), product_id: String(r.parent_id), variant_id: String(r.id) });
    for (const r of resultsOf(products)) if (r.sku) found.set(String(r.sku).toLowerCase(), { sku: String(r.sku), product_id: String(r.id) });
  }
  return found;
}

// Create (id "new") or update a price list. Body: {name, group, discount_percent, rounding, overrides: [{sku, price, quantity_min?}]}
export async function savePriceList(backend: SwellBackendAPI, context: SwellRequestContext, id: string, body: Obj) {
  const p = pathsOf(context);
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
  if (!name) fail("Give the price list a name.");
  const group = typeof body.group === "string" ? body.group.trim() : "";
  const { groups, taken, list } = await getPriceList(backend, context, id);
  if (!groups.some((g) => g.id === group)) fail("Choose a customer group. Create groups in Settings › Customer accounts.");
  if (taken.includes(group)) fail(`The ${group} group already has a price list. Edit that one instead.`);
  const discount = body.discount_percent === null || body.discount_percent === "" || body.discount_percent === undefined ? null : Number(body.discount_percent);
  if (discount !== null && !(Number.isFinite(discount) && discount >= 0 && discount <= 95)) fail("Percent off retail must be from 0 to 95.");
  const rounding = ROUNDING.includes(body.rounding) ? body.rounding : "none";

  const rows = Array.isArray(body.overrides) ? body.overrides.filter(isObj) : [];
  if (rows.length > MAX_SKU_PRICES) fail(`A price list can have up to ${MAX_SKU_PRICES} SKU prices.`);
  const problems: string[] = [];
  const seen = new Set<string>();
  const clean: { sku: string; price: number; quantity_min?: number }[] = [];
  rows.forEach((r, i) => {
    const sku = typeof r.sku === "string" ? r.sku.trim() : "";
    const price = Number(r.price);
    const min = r.quantity_min === null || r.quantity_min === "" || r.quantity_min === undefined ? 1 : Number(r.quantity_min);
    if (!sku && (r.price === "" || r.price === null || r.price === undefined)) return; // an empty row
    if (!SKU_RE.test(sku)) return problems.push(`Row ${i + 1}: "${sku.slice(0, 64)}" isn't a SKU`);
    if (!(Number.isFinite(price) && price >= 0)) return problems.push(`Row ${i + 1}: enter a price for ${sku}`);
    if (!(Number.isInteger(min) && min >= 1 && min <= 100000)) return problems.push(`Row ${i + 1}: the quantity must be a whole number from 1`);
    const key = `${sku.toLowerCase()}|${min}`;
    if (seen.has(key)) return problems.push(`Row ${i + 1}: ${sku}${min > 1 ? ` from ${min}` : ""} is already in the list`);
    seen.add(key);
    clean.push({ sku, price: round2(price), ...(min > 1 ? { quantity_min: min } : {}) });
  });
  if (problems.length) fail(problems.slice(0, 5).join(". ") + (problems.length > 5 ? `, and ${problems.length - 5} more.` : "."));
  const catalog = await skusInCatalog(backend, clean.map((r) => r.sku));
  const unknown = [...new Set(clean.filter((r) => !catalog.has(r.sku.toLowerCase())).map((r) => r.sku))];
  if (unknown.length) fail(`Not in your catalog: ${unknown.slice(0, 8).join(", ")}${unknown.length > 8 ? `, and ${unknown.length - 8} more` : ""}. Check the SKUs, or remove those rows.`);
  const overrides = clean.map((r) => {
    const hit = catalog.get(r.sku.toLowerCase())!;
    return { sku: hit.sku, product_id: hit.product_id, ...(hit.variant_id ? { variant_id: hit.variant_id } : {}), price: r.price, ...(r.quantity_min ? { quantity_min: r.quantity_min } : {}) };
  });

  const fields = { name, group, discount_percent: discount, rounding };
  if (id === "new") {
    const created = (await backend.post(p.priceLists, { ...fields, overrides, status: "idle" })) as Obj;
    if (!isObj(created) || !created.id) fail("The price list couldn't be saved. Please try again.");
    return { id: created.id };
  }
  // a list already applied is out of date once its prices change: back to Not applied (a run in progress keeps going)
  const busy = list!.status === "queued" || list!.status === "running";
  await backend.put(`${p.priceLists}/${id}`, { ...fields, $set: { overrides }, ...(busy ? {} : { status: "idle" }) });
  return { id };
}

export async function deletePriceList(backend: SwellBackendAPI, context: SwellRequestContext, id: string) {
  const p = pathsOf(context);
  const list = (await backend.get(`${p.priceLists}/${requireId(id, "price list")}`)) as Obj | null;
  if (!isObj(list) || !list.id) fail("Unknown price list", 404);
  if (list!.status === "queued" || list!.status === "running") fail("Wait until the prices are applied, then delete the price list.");
  await backend.delete(`${p.priceLists}/${id}`);
  return { deleted: true };
}

// Apply a price list: queue it, as its Apply prices action does; the app's price-list-run processes it page by page
export async function applyPriceList(backend: SwellBackendAPI, context: SwellRequestContext, id: string) {
  const p = pathsOf(context);
  const path = `${p.priceLists}/${requireId(id, "price list")}`;
  const list = (await backend.get(path)) as Obj | null;
  if (!isObj(list) || !list.id) fail("Unknown price list", 404);
  if (!list!.group) fail("Give the price list a customer group first.");
  const running = list!.status === "queued" || list!.status === "running";
  const updated = Date.parse(String(list!.date_updated ?? ""));
  if (running && Number.isFinite(updated) && Date.now() - updated < STALE_MS) fail("This price list is already being applied.");
  // a run that stopped while queued: step off queued first, so queueing again is a change that starts a run
  if (list!.status === "queued") await backend.put(path, { status: "idle" });
  await backend.put(path, { status: "queued", page: 1, applied_count: 0, error: null });
  return { queued: true };
}

// ---------------------------------------------------------------------------------------------------------------
// The store's invitations to apply (kind business): an email with a link that opens the application prefilled for
// that email and approves it as soon as it's sent, into the group, with the terms, given here

export const MAX_INVITES = 200; // per send, as one form or a pasted CSV
export const BUSINESS_INVITE_DAYS = 30;
const EMAIL_RE = /^[^\s@%<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
const DAY = 86_400_000;

export interface InviteRow { email?: unknown; company?: unknown; first_name?: unknown; last_name?: unknown; group?: unknown; net_days?: unknown; credit_limit?: unknown }
const cell = (v: unknown, max: number) => (typeof v === "string" || typeof v === "number" ? String(v).trim().replace(/\s+/g, " ").slice(0, max) : "");

export async function listInvites(backend: SwellBackendAPI, context: SwellRequestContext, params: URLSearchParams) {
  const p = pathsOf(context);
  const now = new Date().toISOString();
  const where: Obj = { kind: "business" };
  const search = searchOf(params);
  if (search) {
    const re = { $regex: escapeRegex(search), $options: "i" };
    where.$or = [{ company_name: re }, { email: re }, { first_name: re }, { last_name: re }];
  }
  const page = pageOf(params);
  const [list, waiting, settings, groups] = await Promise.all([
    backend.get(p.invites, { where, sort: "date_created desc", limit: PAGE, page, fields: "id,email,company_name,first_name,last_name,group,net_days,credit_limit,status,date_created,date_expires,date_accepted,application_id" }),
    backend.get(p.invites, { where: { kind: "business", status: "pending", date_expires: { $gt: now } }, fields: "id", limit: 1 }),
    settingsOf(backend),
    customerGroups(backend),
  ]);
  const count = isObj(list) ? Number(list.count) || 0 : 0;
  // an open invitation past its date shows as expired
  const results = resultsOf(list).map((i) => ({ ...i, status: i.status === "pending" && !(Date.parse(String(i.date_expires)) > Date.now()) ? "expired" : i.status }));
  return {
    results,
    count,
    page,
    pages: Math.max(1, Math.ceil(count / PAGE)),
    waiting: isObj(waiting) ? Number(waiting.count) || 0 : 0,
    // for the invitation form
    groups: groups.some((g) => g.id === settings.approval_group) ? groups : [{ id: settings.approval_group, name: settings.approval_group }, ...groups],
    approval_group: settings.approval_group,
    terms_ready: Boolean(settings.terms_method),
    max: MAX_INVITES,
    days: BUSINESS_INVITE_DAYS,
  };
}

// Checks the rows (each problem names its row) and, unless only checking, sends an invitation for each good row. A
// pending invitation to the same email is replaced: its link stops working. The default group is the approval group.
export async function inviteBusinesses(backend: SwellBackendAPI, context: SwellRequestContext, body: Obj, user: string) {
  const p = pathsOf(context);
  const rows: InviteRow[] = Array.isArray(body.rows) ? body.rows.filter(isObj) : [];
  if (!rows.length) fail("Add at least one business to invite.");
  if (rows.length > MAX_INVITES) fail(`Invite at most ${MAX_INVITES} businesses at a time.`);
  const [settings, groups] = await Promise.all([settingsOf(backend), customerGroups(backend)]);
  const known = new Set([settings.approval_group, ...groups.map((g) => g.id)]);

  const problems: { row: number; email: string; text: string }[] = [];
  const good: Obj[] = [];
  const seen = new Set<string>();
  rows.forEach((r, i) => {
    const email = cell(r.email, 300).toLowerCase();
    const problem = (text: string) => problems.push({ row: i + 1, email, text });
    if (!email) return problem("Enter an email address.");
    if (email.length > 254 || !EMAIL_RE.test(email)) return problem("Isn't an email address.");
    if (seen.has(email)) return problem("Listed twice.");
    seen.add(email);
    const group = cell(r.group, 100) || settings.approval_group;
    if (!GROUP_RE.test(group) || !known.has(group)) return problem(`No customer group "${group}". Add it in Settings › Customers, or leave it empty for ${settings.approval_group}.`);
    const daysText = cell(r.net_days, 10);
    const limitText = cell(r.credit_limit, 20).replace(/^[$€£]\s*/, "").replace(/,/g, "");
    let net_days: number | null = null;
    let credit_limit: number | null = null;
    if (daysText) {
      net_days = Number(daysText);
      if (!Number.isInteger(net_days) || net_days < 1 || net_days > 365) return problem("Net days: a whole number from 1 to 365.");
      if (!settings.terms_method) return problem("Choose the terms payment method in the app's settings before giving terms.");
      credit_limit = limitText ? Number(limitText) : NaN;
      if (!Number.isFinite(credit_limit) || credit_limit < 0) return problem("Payment terms need a credit limit (0 for no credit).");
    } else if (limitText) {
      return problem("A credit limit goes with net days. Enter both, or neither.");
    }
    good.push({
      row: i + 1,
      email,
      company_name: cell(r.company, 120),
      first_name: cell(r.first_name, 60),
      last_name: cell(r.last_name, 60),
      group,
      ...(net_days ? { net_days, credit_limit: round2(credit_limit!) } : {}),
    });
  });

  // businesses that already order wholesale
  if (good.length) {
    const accounts = resultsOf(await backend.get("/accounts", { where: { email: { $in: good.map((g) => g.email) } }, fields: "id,email,$app", limit: good.length }));
    const companyIds = [...new Set(accounts.map((a) => wholesaleOf(a, context.appId).company_id).filter((id): id is string => typeof id === "string" && ID.test(id)))];
    const companies = companyIds.length ? resultsOf(await backend.get(p.companies, { where: { id: { $in: companyIds }, approved_at: { $ne: null } }, fields: "id,name", limit: companyIds.length })) : [];
    for (const a of accounts) {
      const company = companies.find((c) => c.id === wholesaleOf(a, context.appId).company_id);
      const at = good.findIndex((g) => g.email === String(a.email).toLowerCase());
      if (!company || at < 0) continue;
      problems.push({ row: good[at].row, email: good[at].email, text: `Already orders wholesale, for ${company.name || "a company"}.` });
      good.splice(at, 1);
    }
  }
  problems.sort((a, b) => a.row - b.row);
  if (body.check === true) return { sent: 0, ready: good.length, problems };

  const now = Date.now();
  const pending = good.length ? resultsOf(await backend.get(p.invites, { where: { kind: "business", status: "pending", email: { $in: good.map((g) => g.email) } }, fields: "id", limit: 1000 })) : [];
  for (const old of pending) await backend.put(`${p.invites}/${old.id}`, { status: "canceled" });
  // the inviting store user's sales rep becomes the company's
  const rep = user !== "admin" ? (await allReps(backend, context)).find((r) => r.user_id === user) : undefined;
  for (const { row: _row, ...g } of good) {
    await backend.post(p.invites, {
      kind: "business",
      ...g,
      ...(rep ? { rep_id: rep.id } : {}),
      staff: user,
      token: newToken(),
      status: "pending",
      date_expires: new Date(now + BUSINESS_INVITE_DAYS * DAY).toISOString(),
    });
  }
  return { sent: good.length, ready: 0, problems };
}

// Cancel: the link stops working. Resend: a new link (and email) replaces it, for another 30 days.
export async function changeInvite(backend: SwellBackendAPI, context: SwellRequestContext, id: string, body: Obj, user: string) {
  const p = pathsOf(context);
  const invite = (await backend.get(`${p.invites}/${requireId(id, "invitation")}`)) as Obj | null;
  if (!isObj(invite) || invite.kind !== "business") fail("Unknown invitation", 404);
  if (body.action === "cancel") {
    if (invite!.status !== "pending") fail("Only an open invitation can be canceled.");
    await backend.put(`${p.invites}/${id}`, { status: "canceled" });
    return { done: true };
  }
  if (body.action === "resend") {
    if (invite!.status === "accepted") fail("This invitation was used: the business has its account.");
    const result = await inviteBusinesses(backend, context, {
      rows: [{ email: invite!.email, company: invite!.company_name, first_name: invite!.first_name, last_name: invite!.last_name, group: invite!.group, net_days: invite!.net_days ?? "", credit_limit: invite!.credit_limit ?? "" }],
    }, user);
    if (result.problems.length) fail(result.problems[0]!.text);
    return { done: true };
  }
  fail("Cancel or resend.");
}

// ---------------------------------------------------------------------------------------------------------------
// Sales reps: the store's people who look after companies (functions/lib/reps.ts emails them). Each can link their own
// dashboard login (This is me) for the Companies page's My accounts tab; a login is linked to one rep at most.

export const MAX_REPS = 100;
export interface Rep { id: string; name: string; email: string; phone: string; user_id: string | null }

async function allReps(backend: SwellBackendAPI, context: SwellRequestContext): Promise<Rep[]> {
  const list = await backend.get(pathsOf(context).reps, { fields: "id,name,email,phone,user_id", sort: "name asc", limit: MAX_REPS });
  return resultsOf(list).map((r) => ({
    id: String(r.id), name: String(r.name ?? ""), email: String(r.email ?? ""), phone: typeof r.phone === "string" ? r.phone : "",
    user_id: typeof r.user_id === "string" && r.user_id ? r.user_id : null,
  }));
}

// The reps by name: how many companies each looks after, and which is the signed-in user
export async function listReps(backend: SwellBackendAPI, context: SwellRequestContext, user: string) {
  const [reps, assigned] = await Promise.all([
    allReps(backend, context),
    backend.get(pathsOf(context).companies, { where: { rep_id: { $ne: null } }, fields: "id,rep_id", limit: 1000 }),
  ]);
  const counts = new Map<string, number>();
  for (const c of resultsOf(assigned)) counts.set(String(c.rep_id), (counts.get(String(c.rep_id)) ?? 0) + 1);
  return {
    results: reps.map(({ user_id, ...r }) => ({ ...r, companies: counts.get(r.id) ?? 0, me: user !== "admin" && user_id === user, linked: Boolean(user_id) })),
    can_link: user !== "admin",
    max: MAX_REPS,
  };
}

// {name, email, phone}: a new rep (id null) or changes to one; {me: true|false}: link or unlink the signed-in user
export async function saveRep(backend: SwellBackendAPI, context: SwellRequestContext, id: string | null, body: Obj, user: string) {
  const p = pathsOf(context);
  const reps = await allReps(backend, context);
  const rep = id ? reps.find((r) => r.id === requireId(id, "sales rep")) : null;
  if (id && !rep) fail("That sales rep was deleted. Reload the page to see the current reps.", 404);
  if ("me" in body) {
    if (!rep) fail("Choose a sales rep.");
    if (user === "admin") fail("Your dashboard login couldn't be read. Reload the page and try again.");
    if (body.me === true) {
      for (const other of reps) if (other.user_id === user && other.id !== rep!.id) await backend.put(`${p.reps}/${other.id}`, { user_id: null });
      await backend.put(`${p.reps}/${rep!.id}`, { user_id: user });
    } else if (rep!.user_id === user) {
      await backend.put(`${p.reps}/${rep!.id}`, { user_id: null });
    }
    return listReps(backend, context, user);
  }
  const name = String(body.name ?? "").trim().slice(0, 100);
  const email = String(body.email ?? "").trim().toLowerCase().slice(0, 254);
  const phone = String(body.phone ?? "").trim().slice(0, 40);
  if (!name) fail("Enter the rep's name.");
  if (!EMAIL_RE.test(email)) fail("Enter the rep's email address, like jordan@example.com.");
  if (reps.some((r) => r.id !== rep?.id && r.email.toLowerCase() === email)) fail(`${email} is already a sales rep.`);
  if (!rep && reps.length >= MAX_REPS) fail(`You can have up to ${MAX_REPS} sales reps.`);
  if (rep) await backend.put(`${p.reps}/${rep.id}`, { name, email, phone: phone || null });
  else await backend.post(p.reps, { name, email, ...(phone ? { phone } : {}) });
  return listReps(backend, context, user);
}

// Deletes a rep: its companies and pending invitations are left without one
export async function deleteRep(backend: SwellBackendAPI, context: SwellRequestContext, id: string, user: string) {
  const p = pathsOf(context);
  requireId(id, "sales rep");
  for (const [path, where] of [[p.companies, { rep_id: id }], [p.invites, { rep_id: id, status: "pending" }]] as const) {
    // every id first: a read right after a write can still return the old record
    const ids: string[] = [];
    for (let page = 1; ; page++) {
      const found = resultsOf(await backend.get(path, { where, fields: "id", sort: "id asc", limit: 100, page }));
      ids.push(...found.map((r) => String(r.id)));
      if (found.length < 100) break;
    }
    for (const rid of ids) await backend.put(`${path}/${rid}`, { rep_id: null });
  }
  await backend.delete(`${p.reps}/${id}`);
  return listReps(backend, context, user);
}
