/// <reference types="@swell/app-types" />
// The storefront routes behind the embed blocks (/.swell/apps/wholesale_desk/* on a storefront's own origin, which
// Swell forwards to /app-api/storefront/* with a signed Swell-Context). Server-only. The logic is the app's own, shared
// with its functions (functions/lib), so a block and a theme's form answer alike.
//
// Who is signed in comes only from the context (context.accountId, from the shopper's session); every request is
// otherwise public, and its body untrusted.
import type { SwellBackendAPI, SwellRequestContext } from "@swell/apps-sdk";
import { submitApplication } from "../../functions/lib/apply";
import type { ActionAnswer } from "../../functions/lib/bridge";
import { cartState } from "../../functions/lib/cart-state";
import { buyerFor, companyOfAccount, firstOrderPending, isRefusal, openTermsOrders, readAccount, termsData } from "../../functions/lib/companies";
import { storeLocaleOf } from "../../functions/lib/money";
import { checkList, deleteList, listsData, saveList } from "../../functions/lib/lists";
import { acceptInvite, companyData, inviteMember, inviteState, removeMember, saveLocation } from "../../functions/lib/members";
import { optionsData } from "../../functions/lib/options";
import { checkQuickOrder } from "../../functions/lib/quick-order";
import { acceptQuote, declineQuote } from "../../functions/lib/quote-actions";
import { loadSettings } from "../../functions/lib/settings";
import { variantGrid } from "../../functions/lib/variant-grid";
import { buyerPriceCsv, buyerPriceRows } from "../../functions/lib/buyer-prices";
import { repContact, repOf } from "../../functions/lib/reps";
import { fail } from "./swell";
import { invoiceKey, invoiceToken, isObj, pathsOf, resultsOf, type Obj } from "./wholesale";

// Applications a minute from one shopper (per isolate): the form is public, so this keeps one address from filling the
// queue. Keyed on the shopper's address as Swell saw it (context.clientIp), never the proxy's own.
const APPLY_LIMIT = 5;
const WINDOW_MS = 60_000;
const recent = new Map<string, number[]>();
function allowed(key: string, now = Date.now()) {
  const hits = (recent.get(key) ?? []).filter((t) => t > now - WINDOW_MS);
  if (hits.length >= APPLY_LIMIT) return false;
  recent.set(key, [...hits, now]);
  if (recent.size > 5000) recent.delete(recent.keys().next().value as string);
  return true;
}

const storeOf = (backend: SwellBackendAPI) => backend.get("/settings/store").catch(() => null);

// What the application block shows: the form, the review in progress, or that the account is approved
export async function wholesaleState(backend: SwellBackendAPI, context: SwellRequestContext) {
  const accountId = context.accountId ?? null;
  const p = pathsOf(context);
  const [settings, account, latest] = await Promise.all([
    loadSettings(backend),
    accountId ? readAccount(backend, accountId) : null,
    accountId ? backend.get(p.applications, { where: { account_id: accountId }, fields: "status,company,date_created,date_reviewed", sort: "date_created desc", limit: 1 }) : null,
  ]);
  const company = account ? await companyOfAccount(backend, account) : null;
  const buyer = accountId ? await buyerFor(backend, accountId) : null;
  const a = resultsOf(latest)[0] ?? null;
  return {
    signed_in: Boolean(accountId),
    approved: Boolean(buyer && !isRefusal(buyer)),
    company: company ? (company.name as string) ?? null : null,
    account: account ? { first_name: account.first_name ?? "", last_name: account.last_name ?? "", email: account.email ?? "" } : null,
    application: a ? { status: a.status, company: a.company ?? null, date_created: a.date_created ?? null, date_reviewed: a.date_reviewed ?? null } : null,
    review_time: settings.approval.review_time,
    // a store with its own VAT number asks for the business's
    vat: Boolean(settings.vat.vat_number),
  };
}

// What the Wholesale info block shows: the store's wholesale terms summary (the "options" data) and where the shopper
// stands: approved buyer, application under review, or neither
export async function wholesaleInfo(backend: SwellBackendAPI, context: SwellRequestContext) {
  const accountId = context.accountId ?? null;
  const [settings, store, buyer, latest] = await Promise.all([
    loadSettings(backend),
    storeOf(backend),
    accountId ? buyerFor(backend, accountId) : null,
    accountId ? backend.get(pathsOf(context).applications, { where: { account_id: accountId }, fields: "status", sort: "date_created desc", limit: 1 }) : null,
  ]);
  const approved = Boolean(buyer && !isRefusal(buyer));
  // an approved buyer's sales rep, their contact in place of the store's
  const rep = buyer && !isRefusal(buyer) ? repContact(await repOf(backend, buyer.company.rep_id).catch(() => null)) : null;
  return {
    ...optionsData(settings, storeLocaleOf(store)),
    signed_in: Boolean(accountId),
    approved,
    rep,
    under_review: !approved && resultsOf(latest)[0]?.status === "new",
  };
}

export async function apply(backend: SwellBackendAPI, context: SwellRequestContext, input: unknown): Promise<ActionAnswer> {
  if (!allowed(context.clientIp || context.accountId || "anonymous")) {
    return { errors: { _form: "Too many applications from here. Please wait a minute and try again." } };
  }
  return submitApplication(backend, context.accountId ?? null, isObj(input) ? input : {});
}

// The signed-in buyer's payment terms and open invoices, each with a signed link to its printable invoice on this
// storefront (a path: the block is on the storefront's own origin)
export async function buyerTerms(backend: SwellBackendAPI, context: SwellRequestContext) {
  const accountId = context.accountId ?? null;
  if (!accountId) return { approved: false, signed_in: false };
  const [settings, account, store] = await Promise.all([loadSettings(backend), readAccount(backend, accountId), storeOf(backend)]);
  const company = await companyOfAccount(backend, account);
  if (!company) return { approved: false, signed_in: true };
  const [orders, first] = await Promise.all([
    openTermsOrders(backend, String(company.id)),
    firstOrderPending(backend, company, settings.terms).catch(() => false),
  ]);
  const key = orders.length ? await invoiceKey(backend, pathsOf(context)).catch(() => null) : null;
  const links = new Map<string, string>();
  if (key) {
    for (const o of orders) links.set(String(o.id), `/.swell/apps/${context.appId}/invoice/${o.id}?t=${await invoiceToken(key, String(o.id))}`);
  }
  return { signed_in: true, ...termsData(account, company, settings, orders, storeLocaleOf(store), (o: Obj) => links.get(String(o.id)) ?? null, undefined, first) };
}

const QUOTE_FIELDS = "id,number,status,items,item_count,total_requested,total,currency,notes,po_number,reply,date_created,date_quoted,date_expires,checkout_url,order_number";

// The signed-in customer's own quotes, newest first
export async function buyerQuotes(backend: SwellBackendAPI, context: SwellRequestContext) {
  const accountId = context.accountId ?? null;
  if (!accountId) return { signed_in: false, results: [] };
  const page = await backend.get(pathsOf(context).quotes, { where: { account_id: accountId }, fields: QUOTE_FIELDS, sort: "date_created desc", limit: 20 });
  return { signed_in: true, results: resultsOf(page) };
}

export async function quoteAction(backend: SwellBackendAPI, context: SwellRequestContext, action: string, body: unknown): Promise<ActionAnswer> {
  const input = isObj(body) ? body : {};
  const buyer = await buyerFor(backend, context.accountId ?? null);
  if (isRefusal(buyer)) return buyer;
  if (action === "accept") return acceptQuote(backend, buyer, input.quote);
  if (action === "decline") return declineQuote(backend, buyer, input.quote, input.reason);
  fail("Unknown action", 404);
}

// The company block: the signed-in buyer's company, its buyers, invitations (admins) and locations
export async function buyerCompany(backend: SwellBackendAPI, context: SwellRequestContext) {
  const buyer = await buyerFor(backend, context.accountId ?? null);
  if (isRefusal(buyer)) return { approved: false, signed_in: Boolean(context.accountId) };
  return companyData(backend, buyer, await storeOf(backend));
}

const COMPANY_ACTIONS = { invite: inviteMember, remove: removeMember, location: saveLocation } as const;

export async function companyAction(backend: SwellBackendAPI, context: SwellRequestContext, action: string, body: unknown): Promise<ActionAnswer> {
  const act = COMPANY_ACTIONS[action as keyof typeof COMPANY_ACTIONS];
  if (!act) fail("Unknown action", 404);
  const buyer = await buyerFor(backend, context.accountId ?? null);
  if (isRefusal(buyer)) return buyer;
  return act(backend, buyer, isObj(body) ? body : {});
}

// An invitation link's page (/wholesale/apply?invite=…): whose invitation, and accepting it as the signed-in account
export const invitation = (backend: SwellBackendAPI, context: SwellRequestContext, link: string | null) =>
  inviteState(backend, context.accountId ?? null, link);

export const joinCompany = (backend: SwellBackendAPI, context: SwellRequestContext, body: unknown) =>
  acceptInvite(backend, context.accountId ?? null, isObj(body) ? body.invite : null);

// The saved lists block: the signed-in buyer's company's lists, with their lines
export async function buyerLists(backend: SwellBackendAPI, context: SwellRequestContext) {
  const buyer = await buyerFor(backend, context.accountId ?? null);
  if (isRefusal(buyer)) return { approved: false, signed_in: Boolean(context.accountId) };
  return listsData(backend, buyer, true);
}

// A buyer's change to a list (save {id?, name, lines or quick order's rows}, delete {id}), or a list checked for the
// storefront's cart (check {id})
const LIST_ACTIONS = { save: saveList, delete: deleteList, check: checkList } as const;

export async function listAction(backend: SwellBackendAPI, context: SwellRequestContext, action: string, body: unknown) {
  const act = LIST_ACTIONS[action as keyof typeof LIST_ACTIONS];
  if (!act) fail("Unknown action", 404);
  const buyer = await buyerFor(backend, context.accountId ?? null);
  if (isRefusal(buyer)) return buyer;
  return act(backend, buyer, isObj(body) ? body : {});
}

// The approved buyer's prices as a spreadsheet (the Wholesale info block's Download price list), or a refusal
export async function buyerPriceList(backend: SwellBackendAPI, context: SwellRequestContext): Promise<{ csv: string } | ActionAnswer> {
  const buyer = await buyerFor(backend, context.accountId ?? null);
  if (isRefusal(buyer)) return buyer;
  const group = typeof buyer.account?.group === "string" ? buyer.account.group : "";
  const [{ rows, truncated }, store] = await Promise.all([group ? buyerPriceRows(backend, group) : { rows: [], truncated: false }, storeOf(backend)]);
  return { csv: buyerPriceCsv(rows, storeLocaleOf(store).currency, truncated) };
}

// The bulk order grid on a product page: the product's variants by option, for any shopper (the block decides whom
// it shows to); the product is the page's (?product=)
export const productGrid = (backend: SwellBackendAPI, context: SwellRequestContext, productId: string | null) =>
  variantGrid(backend, context.accountId ?? null, productId);

// The quick order block's rows and pasted list, checked against the catalog for an approved buyer: each SKU's product
// name or problem, and the lines that can be added. Nothing is added here: the storefront's cart does that.
export async function quickOrderCheck(backend: SwellBackendAPI, context: SwellRequestContext, body: unknown) {
  const buyer = await buyerFor(backend, context.accountId ?? null);
  if (isRefusal(buyer)) return buyer;
  return checkQuickOrder(backend, isObj(body) ? body : {}, buyer.account.group);
}

// The cart block's state: whether the buyer may request quotes, whether terms orders need a PO, and the cart's PO.
// The cart comes from the context's cart claim once the platform sends one (Swell-Context cart_id), never from the browser.
export function cartOf(backend: SwellBackendAPI, context: SwellRequestContext) {
  const cartId = (context as SwellRequestContext & { cartId?: string }).cartId ?? null;
  return cartState(backend, context.accountId ?? null, cartId);
}
