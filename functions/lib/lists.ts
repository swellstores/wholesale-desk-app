// Saved lists: named lists of SKUs and quantities that a company's buyers keep and add to the cart in one go. A list
// belongs to the company: every buyer in it sees, changes and uses it. Each line keeps its SKU (and the product's
// name when saved), so adding a list checks every SKU again, as quick order does.
import { formError, message, refuse, type ActionAnswer } from './bridge';
import type { Buyer } from './companies';
import {
  MAX_QTY, MAX_SKUS, cartLinesOf, checkQuickOrder, errorsOf, parseQuickOrder, resolveSkus, roundQuantity, roundingSaid, said, summarize,
  type Entry, type Problem, type QuickOrderCheck, type Rounding, type Said,
} from './quick-order';
import { cartItems, quoteItemsOf } from './quotes';
import type { StoreApi } from './store-api';
import { LISTS, isObj, isRecordId, oneLine, resultsOf, type Obj } from './util';

export const MAX_LISTS = 50; // per company
export const MAX_LIST_LINES = MAX_SKUS; // one cart_add
const MAX_NAME = 80;

export interface ListLine { sku: string; name: string; quantity: number }
export interface ListSummary { id: string; name: string; line_count: number; unit_count: number; date_updated: string | null; updated_by: string }
export interface SavedList extends ListSummary { lines: ListLine[] }
export interface ListsData { approved: true; company: string | null; lists: ListSummary[] | SavedList[]; max_lists: number; max_lines: number }
// The block's answers also carry the problems and roundings one by one, to word them in the page's language
export type ListAnswer = ActionAnswer & { problems?: Problem[]; rounding?: Said[]; left_out?: Said[] };

const GONE = formError('That list was deleted. Reload the page to see your company\'s lists.');

const nameOf = (list: Obj): string => oneLine(list.name, MAX_NAME);
const firstName = (account: Obj): string => oneLine(account.first_name, 60) || oneLine(account.name, 120).split(' ')[0] || '';

export function linesOf(list: Obj): ListLine[] {
  const raw = Array.isArray(list.lines) ? list.lines.filter(isObj) : [];
  return raw
    .map((l) => ({ sku: oneLine(l.sku, 64), name: oneLine(l.name, 200), quantity: Number.isInteger(l.quantity) && l.quantity > 0 ? Math.min(l.quantity, MAX_QTY) : 1 }))
    .filter((l) => l.sku)
    .slice(0, MAX_LIST_LINES);
}

function summaryOf(list: Obj): ListSummary {
  const lines = linesOf(list);
  return {
    id: String(list.id),
    name: nameOf(list),
    line_count: lines.length,
    unit_count: lines.reduce((sum, l) => sum + l.quantity, 0),
    date_updated: typeof list.date_updated === 'string' ? list.date_updated : null,
    updated_by: oneLine(list.updated_by_name, 60),
  };
}

// The company's lists by name
async function companyLists(api: Pick<StoreApi, 'get'>, companyId: string): Promise<Obj[]> {
  const page = await api.get(LISTS, { where: { company_id: companyId }, limit: MAX_LISTS + 10 });
  return resultsOf(page).sort((a, b) => nameOf(a).localeCompare(nameOf(b), undefined, { sensitivity: 'base', numeric: true }));
}

// One of the buyer's company's lists, or null
async function readList(api: Pick<StoreApi, 'get'>, buyer: Buyer, id: unknown): Promise<Obj | null> {
  const listId = oneLine(id, 40);
  if (!isRecordId(listId)) return null;
  const list = await api.get(`${LISTS}/${listId}`);
  return isObj(list) && String(list.company_id) === String(buyer.company.id) ? list : null;
}

// The `lists` data (summaries: a data source is at most 32 KB) and the block's lists (with their lines)
export async function listsData(api: Pick<StoreApi, 'get'>, buyer: Buyer, withLines: boolean): Promise<ListsData> {
  const lists = await companyLists(api, String(buyer.company.id));
  return {
    approved: true,
    company: oneLine(buyer.company.name, 120) || null,
    lists: lists.slice(0, MAX_LISTS).map((l) => (withLines ? { ...summaryOf(l), lines: linesOf(l) } : summaryOf(l))),
    max_lists: MAX_LISTS,
    max_lines: MAX_LIST_LINES,
  };
}

// One of the signed-in buyer's own orders, or null
async function readOrder(api: Pick<StoreApi, 'get'>, buyer: Buyer, id: string): Promise<Obj | null> {
  if (!isRecordId(id)) return null;
  const order = await api.get(`/orders/${id}`, { fields: 'id,number,account_id,items' });
  return isObj(order) && String(order.account_id) === String(buyer.accountId) ? order : null;
}

// An order's lines as a list's entries (a SKU on several lines once, its quantities added up), and the lines it can't
// keep: one without a SKU, and any after the first 100 SKUs
async function orderEntries(api: Pick<StoreApi, 'get'>, order: Obj): Promise<{ entries: Entry[]; left: Problem[] }> {
  const items = await quoteItemsOf(api, cartItems(order));
  const merged = new Map<string, Entry>();
  const left: Problem[] = [];
  for (const it of items) {
    if (!it.sku) {
      left.push({ field: 'lines', ...said('qo_no_sku', { name: [it.product_name, it.variant_name].filter(Boolean).join(' – ') || it.product_id }) });
      continue;
    }
    const key = it.sku.toLowerCase();
    const seen = merged.get(key);
    if (seen) seen.quantity = Math.min(seen.quantity + it.quantity, MAX_QTY);
    else merged.set(key, { sku: it.sku, key, quantity: Math.min(it.quantity, MAX_QTY), field: 'lines' });
  }
  const entries = [...merged.values()];
  if (entries.length > MAX_LIST_LINES) left.push({ field: 'lines', ...said('qo_more_lines', { count: entries.length - MAX_LIST_LINES, max: MAX_LIST_LINES }) });
  return { entries: entries.slice(0, MAX_LIST_LINES), left };
}

// A list as quick order's pasted lines
const textOf = (list: Obj): string => linesOf(list).map((l) => `${l.sku}\t${l.quantity}`).join('\n');

// save_list {id?, name, lines} (or quick order's rows, sku_N/qty_N): each SKU must be one the buyer can order; out of
// stock is fine, it may be back by the next order. Quantities are rounded up to the product's minimum and case size.
// save_list {order_id, name?} saves one of the buyer's own orders as a new list (named "Order <number>" when no name
// is given): its lines that can't be on a list are left out and named (left_out), rather than refusing the list.
export async function saveList(api: StoreApi, buyer: Buyer, input: Obj): Promise<ListAnswer> {
  const companyId = String(buyer.company.id);
  const orderId = oneLine(input.order_id, 40);
  const order = orderId ? await readOrder(api, buyer, orderId) : null;
  if (orderId && !order) return formError('That order isn\'t one of yours.');
  const id = order ? '' : oneLine(input.id, 40);
  const name = oneLine(input.name, MAX_NAME) || (order ? oneLine(`Order ${order.number ?? ''}`, MAX_NAME) : '');
  const lists = await companyLists(api, companyId);
  const current = id ? lists.find((l) => String(l.id) === id) ?? null : null;
  if (id && !current) return GONE;
  if (!name) return refuse({ name: 'Enter a name for the list.' });
  if (lists.some((l) => l !== current && nameOf(l).toLowerCase() === name.toLowerCase())) return refuse({ name: `Your company already has a list named "${name}".` });
  if (!current && lists.length >= MAX_LISTS) return formError(`Your company keeps ${MAX_LISTS} lists, the most it can. Delete one to save another.`);

  const { entries, problems, left } = order ? { ...(await orderEntries(api, order)), problems: [] } : { ...parseQuickOrder(input), left: [] };
  if (problems.length) return { ...refuse(errorsOf(problems)), problems };
  if (!order && !entries.length) return refuse({ lines: 'Enter at least one SKU and quantity.' });

  const resolved = entries.length ? await resolveSkus(api, entries.map((e) => e.sku), buyer.account.group) : new Map();
  const lines: ListLine[] = [];
  const found: Problem[] = [];
  const rounded: Rounding[] = [];
  for (const e of entries) {
    const r = resolved.get(e.key) ?? { problem: said('qo_not_found', { sku: e.sku }) };
    if ('problem' in r) {
      if (r.problem.code === 'qo_out_of_stock') lines.push({ sku: e.sku, name: '', quantity: e.quantity });
      else found.push({ field: e.field, ...r.problem });
      continue;
    }
    const quantity = roundQuantity(e.quantity, r.ok.min, r.ok.inc);
    if (quantity > MAX_QTY) {
      found.push({ field: e.field, ...said('qo_case_over_max', { sku: e.sku }) });
      continue;
    }
    if (quantity !== e.quantity) rounded.push({ sku: e.sku, from: e.quantity, to: quantity, min: r.ok.min, inc: r.ok.inc });
    lines.push({ sku: e.sku, name: r.ok.name.slice(0, 200), quantity });
  }
  if (found.length && !order) return { ...refuse(errorsOf(found)), problems: found };
  const leftOut = [...found, ...left];
  if (!lines.length) return { ...formError(`Nothing on this order can be saved as a list: ${summarize(leftOut.map((p) => p.text))}`), problems: leftOut };

  const fields = { name, lines, updated_by: buyer.accountId, updated_by_name: firstName(buyer.account) };
  if (current) await api.put(`${LISTS}/${current.id}`, { $set: fields });
  else await api.post(LISTS, { company_id: companyId, ...fields, created_by: buyer.accountId });
  const rounding = rounded.map(roundingSaid);
  const roundedText = rounding.length ? ` Rounded up: ${summarize(rounding.map((s) => s.text))}` : '';
  const leftText = leftOut.length ? ` Left out: ${summarize(leftOut.map((p) => p.text))}` : '';
  const leftSaid = leftOut.map(({ code, values, text }) => ({ code, values, text }));
  return { message: message(`Saved "${name}".${roundedText}${leftText}`, leftOut.length ? 'info' : 'success'), reload: true, rounding, ...(leftSaid.length ? { left_out: leftSaid } : {}) };
}

// delete_list {id}
export async function deleteList(api: StoreApi, buyer: Buyer, input: Obj): Promise<ActionAnswer> {
  const list = await readList(api, buyer, input.id);
  if (!list) return GONE;
  await api.delete(`${LISTS}/${list.id}`);
  return { message: message(`Deleted "${nameOf(list)}".`), reload: true };
}

// add_list {id}: what can be added goes to the cart (Swell prices it); the message says what wasn't, and why
export async function addList(api: Pick<StoreApi, 'get'>, buyer: Buyer, input: Obj): Promise<ActionAnswer> {
  const list = await readList(api, buyer, input.id);
  if (!list) return GONE;
  const { entries } = parseQuickOrder({ lines: textOf(list) });
  const resolved = await resolveSkus(api, entries.map((e) => e.sku), buyer.account.group);
  const { lines, rounded, problems } = cartLinesOf(entries, resolved);
  if (!lines.length) return formError(`Nothing on "${nameOf(list)}" can be added to your cart: ${summarize(problems.map((p) => p.text))}`);
  const parts = [`Added ${lines.length} ${lines.length === 1 ? 'line' : 'lines'} from "${nameOf(list)}" to your cart.`];
  if (problems.length) parts.push(`Not added: ${summarize(problems.map((p) => p.text))}`);
  if (rounded.length) parts.push(`Rounded up: ${summarize(rounded.map((r) => roundingSaid(r).text))}`);
  return { cart_add: lines, message: message(parts.join(' '), problems.length ? 'info' : 'success') };
}

// The block's Add to cart: the list checked as quick order checks its rows, for the storefront's own cart to add
export async function checkList(api: Pick<StoreApi, 'get'>, buyer: Buyer, input: Obj): Promise<(QuickOrderCheck & { name: string }) | ActionAnswer> {
  const list = await readList(api, buyer, input.id);
  if (!list) return GONE;
  return { name: nameOf(list), ...(await checkQuickOrder(api, { lines: textOf(list) }, buyer.account.group)) };
}

// An answer as the storefront's action takes it: without the block's extras
export const asAction = (a: ListAnswer): ActionAnswer => ({
  ...(a.errors ? { errors: a.errors } : {}),
  ...(a.message ? { message: a.message } : {}),
  ...(a.reload ? { reload: true as const } : {}),
  ...(a.cart_add ? { cart_add: a.cart_add } : {}),
});
