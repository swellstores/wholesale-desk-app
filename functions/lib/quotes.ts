// Quotes: totals and dates, the shopper's cart, and a quote's owner.
import { DAY_MS, QUOTES, isNum, isObj, isRecordId, resultsOf, round2, type Obj } from './util';

export interface QuoteItem {
  product_id: string;
  variant_id?: string;
  product_name?: string;
  variant_name?: string;
  sku?: string;
  quantity: number;
  price: number | null;
  price_quoted?: number | null;
}

// item_count (lines), total_requested (Σ price × quantity) and total (Σ (price_quoted ?? price) × quantity; null
// while no line is priced)
export function quoteTotals(items: unknown): { item_count: number; total_requested: number; total: number | null } {
  const list = Array.isArray(items) ? items.filter(isObj) : [];
  let requested = 0;
  let quoted = 0;
  let priced = false;
  for (const it of list) {
    const quantity = isNum(it.quantity) && it.quantity > 0 ? it.quantity : 0;
    const price = isNum(it.price) ? it.price : 0;
    const each = isNum(it.price_quoted) ? it.price_quoted : null;
    if (each !== null) priced = true;
    requested += round2(price * quantity);
    quoted += round2((each ?? price) * quantity);
  }
  return { item_count: list.length, total_requested: round2(requested), total: priced ? round2(quoted) : null };
}

// Whether a before:quote.created/updated write makes the status quoted ($record: the quote before an update)
export function becomesQuoted(data: Obj): boolean {
  return data.status === 'quoted' && (!isObj(data.$record) || data.$record.status !== 'quoted');
}

// date_quoted now, and date_expires valid_days later unless this write gives one
export function quotedDates(data: Obj, validDays: number, now = Date.now()): Obj {
  const given = typeof data.date_expires === 'string' ? data.date_expires.trim() !== '' : data.date_expires instanceof Date;
  return {
    date_quoted: new Date(now).toISOString(),
    ...(given ? {} : { date_expires: new Date(now + validDays * DAY_MS).toISOString() }),
  };
}

export function isExpired(quote: Obj, now = Date.now()): boolean {
  if (!quote.date_expires) return false;
  const t = Date.parse(String(quote.date_expires));
  return Number.isFinite(t) && t <= now;
}

// The quote with this id when it belongs to the account, else null (a missing and a foreign quote look the same)
export async function readOwnQuote(swell: Pick<SwellAPI, 'get'>, id: unknown, accountId: string): Promise<Obj | null> {
  if (!isRecordId(id)) return null;
  const quote = await swell.get(`${QUOTES}/${id}`);
  return isObj(quote) && quote.id && String(quote.account_id) === accountId ? quote : null;
}

// A cart a quote request may read: the account's, not converted to an order, and not a quote's own checkout cart
const ownCart = (cart: unknown, accountId: string): cart is Obj =>
  isObj(cart) && Boolean(cart.id) && String(cart.account_id ?? '') === accountId && !cart.order_id
  && !(isObj(cart.metadata) && cart.metadata.quote_id);

// The shopper's cart: the session's (req.session.cart_id), else the body's cart_id hint, else the account's most
// recently updated cart with items. Every candidate must belong to the account; a session or hinted cart is used
// even when empty (that's the shopper's cart now).
export async function findShopperCart(swell: Pick<SwellAPI, 'get'>, accountId: string, sessionCartId: unknown, hintCartId: unknown): Promise<Obj | null> {
  for (const id of [...new Set([sessionCartId, hintCartId])]) {
    if (!isRecordId(id)) continue;
    const cart = await swell.get(`/carts/${id}`);
    if (ownCart(cart, accountId)) return cart;
  }
  const page = await swell.get('/carts', {
    where: { account_id: accountId, order_id: null, item_quantity: { $gt: 0 }, 'metadata.quote_id': null },
    sort: 'date_updated desc',
    limit: 1,
  });
  const cart = resultsOf(page)[0];
  return ownCart(cart, accountId) ? cart : null;
}

export const cartItems = (cart: Obj): Obj[] => (Array.isArray(cart.items) ? cart.items.filter((it) => isObj(it) && it.product_id) : []);

// A cart's lines as quote lines: product, variant, names, SKU, quantity and the buyer's price. Cart lines keep the
// names; SKUs come from the catalog in at most 2 reads (products and variants, in parallel).
export async function quoteItemsOf(swell: Pick<SwellAPI, 'get'>, items: readonly Obj[]): Promise<QuoteItem[]> {
  const productIds = [...new Set(items.map((it) => String(it.product_id)))];
  const variantIds = [...new Set(items.filter((it) => it.variant_id).map((it) => String(it.variant_id)))];
  const [productPage, variantPage] = await Promise.all([
    productIds.length ? swell.get('/products', { where: { id: { $in: productIds } }, fields: 'id,name,sku', limit: 1000 }) : null,
    variantIds.length ? swell.get('/products:variants', { where: { id: { $in: variantIds } }, fields: 'id,name,sku', limit: 1000 }) : null,
  ]);
  const products = new Map(resultsOf(productPage).map((p) => [String(p.id), p]));
  const variants = new Map(resultsOf(variantPage).map((v) => [String(v.id), v]));
  return items.map((it) => {
    const product = products.get(String(it.product_id));
    const variant = it.variant_id ? variants.get(String(it.variant_id)) : undefined;
    const text = (...v: unknown[]) => v.find((x): x is string => typeof x === 'string' && x !== '') ?? '';
    const sku = text(variant?.sku, it.variant_id ? undefined : product?.sku);
    return {
      product_id: String(it.product_id),
      ...(it.variant_id ? { variant_id: String(it.variant_id) } : {}),
      product_name: text(it.product_name, product?.name),
      variant_name: it.variant_id ? text(it.variant_name, variant?.name) : '',
      ...(sku ? { sku } : {}),
      quantity: isNum(it.quantity) && it.quantity >= 1 ? Math.floor(it.quantity) : 1,
      price: isNum(it.price) ? round2(it.price) : null,
    };
  });
}

// Whether a checkout's lines are exactly a quote's: the same products and variants, quantities and unit prices (the
// quoted price, else the asked price). A buyer who changed a quantity, added or removed a line, or a price that
// moved, no longer has the quote's checkout: tier prices depend on quantity, so a quoted price only holds as quoted.
export function quoteMatchesCart(quote: Obj, items: unknown): boolean {
  const want = (Array.isArray(quote.items) ? quote.items : []).filter((it: unknown) => isObj(it) && it.product_id);
  const have = (Array.isArray(items) ? items : []).filter((it: unknown) => isObj(it) && it.product_id);
  if (!want.length || want.length !== have.length) return false;
  const key = (it: Obj) => `${String(it.product_id)}:${it.variant_id ? String(it.variant_id) : ''}`;
  const lines = new Map<string, Obj>();
  for (const it of have as Obj[]) {
    if (lines.has(key(it))) return false; // the same product twice: not a quote's cart as the app made it
    lines.set(key(it), it);
  }
  return (want as Obj[]).every((w) => {
    const h = lines.get(key(w));
    if (!h || !isNum(h.quantity) || h.quantity !== w.quantity) return false;
    const each = isNum(w.price_quoted) ? w.price_quoted : isNum(w.price) ? w.price : null;
    return each === null || (isNum(h.price) && Math.abs(round2(h.price) - round2(each)) < 0.005);
  });
}
