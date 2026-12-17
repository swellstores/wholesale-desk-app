// Quick order: lines of SKU and quantity → cart lines, with Swell's own minimum and case-size rules.
import { clip, type ActionErrors } from './bridge';
import { breaksOf, priceAt, storeLocaleOf } from './money';
import { SKU_RE, isNum, isObj, oneLine, resultsOf, round2, type Obj } from './util';

export const ROWS = 10; // sku_1/qty_1 … sku_10/qty_10 (swell.json quick_order fields)
export const MAX_SKUS = 100; // distinct SKUs per order (and the host's cart_add limit)
export const MAX_QTY = 9999; // the host's cart_add limit per line
const MAX_PREVIEW_NAME = 200; // the storefront cart's preview line name (context.cart.add)
// "4 x SKU" (also "4x SKU", "4 × SKU"): the x needs a space after it, so "4XL-TEE 2" stays SKU 4XL-TEE
const QTY_X_SKU = /^(\d{1,7})\s*[xX×]\s+(\S+)$/;

export interface Entry {
  sku: string; // as first typed
  key: string; // lower case: identical SKUs merge, and match the catalog case-insensitively
  quantity: number;
  field: string; // where its errors go: `lines` or the row's `sku_N`
}
// What the app says about a quick order, as a word of swell.json storefront.text (the block words it in the page's
// language) with its values, and its English text (for the action's messages and older blocks)
export const QO_WORDS = {
  qo_not_sku: '"{sku}" isn\'t a SKU',
  qo_bad_qty: '{sku}: enter a quantity from 1 to 9999',
  qo_line_unreadable: 'Line {line}: use a SKU and a quantity',
  qo_line_not_sku: 'Line {line}: "{sku}" isn\'t a SKU',
  qo_line_bad_qty: 'Line {line}: enter a quantity from 1 to 9999',
  qo_total_qty: '{sku}: enter a quantity from 1 to 9999 (all lines together)',
  qo_too_many: 'Enter at most {max} different SKUs at a time (you entered {count})',
  qo_has_options: '{sku} comes in options: use the SKU of the one you want',
  qo_discontinued: '{sku} is discontinued',
  qo_out_of_stock: '{sku} is out of stock',
  qo_subscription_only: '{sku} is sold by subscription only',
  qo_not_found: '{sku} isn\'t in the catalog',
  qo_unavailable: '{sku} isn\'t available',
  qo_case_over_max: '{sku}: its case size takes it over 9999',
  qo_round_case: '{sku} {from} → {to} (sold in cases of {inc})',
  qo_round_min: '{sku} {from} → {to} (minimum {min})',
  qo_no_sku: '{name} has no SKU',
  qo_more_lines: '{count} more lines: a list holds {max}',
} as const;
export type QoWord = keyof typeof QO_WORDS;
export type Values = Record<string, string | number>;
export interface Said { code: QoWord; values: Values; text: string }
export interface Problem extends Said { field: string }

export function said(code: QoWord, values: Values): Said {
  return { code, values, text: QO_WORDS[code].replace(/\{([a-z]+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m)) };
}
const problem = (field: string, code: QoWord, values: Values): Problem => ({ field, ...said(code, values) });

function parseQty(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return 1; // an empty quantity means 1
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\s*\d+\s*$/.test(raw) ? Number(raw) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= MAX_QTY ? n : null;
}

// One pasted line: "SKU qty", "SKU,qty", "SKU;qty", "SKU<tab>qty" (spreadsheet paste), "qty x SKU", or a SKU alone
export function parseLine(line: string): { sku: string; qty: string } | null {
  const m = QTY_X_SKU.exec(line);
  if (m) return { sku: m[2] as string, qty: m[1] as string };
  const parts = line.split(/\s*[,;\t]\s*/);
  if (parts.length > 1) {
    while (parts.length > 1 && parts[parts.length - 1] === '') parts.pop(); // trailing empty spreadsheet cells
    if (parts.length === 1) return { sku: parts[0] as string, qty: '' };
    return parts.length === 2 ? { sku: parts[0] as string, qty: parts[1] as string } : null;
  }
  const words = line.split(/\s+/);
  if (words.length === 1) return { sku: words[0] as string, qty: '' };
  if (words.length === 2) return { sku: words[0] as string, qty: words[1] as string };
  return null;
}

// The rows and pasted lines of a quick_order input → merged entries, or the problems with them
export function parseQuickOrder(input: Obj): { entries: Entry[]; problems: Problem[] } {
  const merged = new Map<string, Entry>();
  const problems: Problem[] = [];
  const add = (sku: string, quantity: number, field: string) => {
    const key = sku.toLowerCase();
    const seen = merged.get(key);
    if (seen) seen.quantity += quantity;
    else merged.set(key, { sku, key, quantity, field });
  };

  for (let n = 1; n <= ROWS; n++) {
    const sku = oneLine(input[`sku_${n}`], 200);
    if (!sku) continue; // a quantity without a SKU is ignored
    const field = `sku_${n}`;
    if (!SKU_RE.test(sku)) {
      problems.push(problem(field, 'qo_not_sku', { sku: sku.slice(0, 64) }));
      continue;
    }
    const qty = parseQty(input[`qty_${n}`]);
    if (qty === null) problems.push(problem(field, 'qo_bad_qty', { sku }));
    else add(sku, qty, field);
  }

  const lines = typeof input.lines === 'string' ? input.lines.split(/\r\n|\r|\n/) : [];
  lines.forEach((raw, i) => {
    const line = raw.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim();
    if (!line) return; // blank lines are skipped
    const at = i + 1;
    const parsed = parseLine(line);
    if (!parsed) {
      problems.push(problem('lines', 'qo_line_unreadable', { line: at }));
      return;
    }
    if (!SKU_RE.test(parsed.sku)) {
      problems.push(problem('lines', 'qo_line_not_sku', { line: at, sku: parsed.sku.slice(0, 64) }));
      return;
    }
    const qty = parseQty(parsed.qty);
    if (qty === null) problems.push(problem('lines', 'qo_line_bad_qty', { line: at }));
    else add(parsed.sku, qty, 'lines');
  });

  const entries = [...merged.values()];
  for (const e of entries) {
    if (e.quantity > MAX_QTY) problems.push(problem(e.field, 'qo_total_qty', { sku: e.sku }));
  }
  if (entries.length > MAX_SKUS) {
    return { entries: [], problems: [problem('lines', 'qo_too_many', { max: MAX_SKUS, count: entries.length })] };
  }
  return { entries, problems };
}

// "a; b; c; and 4 more." (at most `shown` problems by name), within the host's 300 characters
export function summarize(texts: readonly string[], shown = 3): string {
  const head = texts.slice(0, shown).join('; ');
  const rest = texts.length - shown;
  return clip(rest > 0 ? `${head}; and ${rest} more.` : `${head}.`);
}

// Problems → the action's errors: each field gets its own summary (`lines`, or a row's `sku_N`)
export function errorsOf(problems: readonly Pick<Problem, 'field' | 'text'>[]): ActionErrors {
  const byField = new Map<string, string[]>();
  for (const p of problems) byField.set(p.field, [...(byField.get(p.field) ?? []), p.text]);
  return Object.fromEntries([...byField].map(([field, texts]) => [field, summarize(texts)]));
}

// ---------------------------------------------------------------------------------------------------------------
// SKU resolution

export const PRODUCT_FIELDS = 'id,sku,name,active,quantity_min,quantity_inc,stock_status,stock_tracking,stock_purchasable,purchase_options,options.variant';
export const VARIANT_FIELDS = 'id,sku,name,parent_id,active,archived,prices';

// own_prices: a variant with prices of its own, whose quantity breaks count its own quantity
export interface Resolved { product_id: string; variant_id?: string; own_prices?: true; name: string; min: number; inc: number }
export type Resolution = { ok: Resolved } | { problem: Said };

const positiveInt = (v: unknown): number => (isNum(v) && Number.isInteger(v) && v > 0 ? v : 0);

// The customer groups a product's one-time purchase is limited to (Who can buy), or none for everyone. Swell drops a
// purchase option limited to groups (purchase_options.standard.account_groups) for shoppers outside them, guests
// included (SAS products/pricing.js), but its checkout doesn't refuse such a line, so the app does.
export function onlyGroupsOf(product: Obj): string[] {
  const std = isObj(product.purchase_options) ? product.purchase_options.standard : null;
  return isObj(std) && Array.isArray(std.account_groups) ? std.account_groups.filter((g): g is string => typeof g === 'string' && g !== '') : [];
}
export function buyableBy(product: Obj, group: unknown): boolean {
  const only = onlyGroupsOf(product);
  return !only.length || (typeof group === 'string' && only.includes(group));
}

// Why a product can't be bought by SKU by a buyer in this customer group, or null. Limited to other groups first, so
// nothing else about the product is told. Stock as Swell's checkout sees it: purchasable regardless when
// stock_purchasable, else (with stock tracking) only available, preorder or backorder. A product with purchase
// options must offer the standard (one-time) purchase.
export function unbuyable(product: Obj, group: unknown): 'qo_unavailable' | 'qo_discontinued' | 'qo_out_of_stock' | 'qo_subscription_only' | null {
  if (!buyableBy(product, group)) return 'qo_unavailable';
  if (product.stock_purchasable !== true && product.stock_tracking === true) {
    const status = product.stock_status;
    if (status === 'discontinued') return 'qo_discontinued';
    if (typeof status === 'string' && status && !['available', 'preorder', 'backorder'].includes(status)) return 'qo_out_of_stock';
  }
  const po = product.purchase_options;
  if (isObj(po) && Object.keys(po).length) {
    const std = po.standard;
    const anyActive = Object.values(po).some((o) => isObj(o) && o.active === true);
    const standardOk = isObj(std) && (std.active === true || (!anyActive && std.active !== false));
    if (!standardOk) return 'qo_subscription_only';
  }
  return null;
}

const hasVariantOptions = (product: Obj): boolean =>
  Array.isArray(product.options) && product.options.some((o: unknown) => isObj(o) && o.variant === true);

// The catalog's records for SKUs typed in any case. Swell matches SKUs exactly, so each is asked as typed, upper
// and lower case; mixed-case SKUs typed in another mixed case are not found.
export const spellings = (skus: readonly string[]) => [...new Set(skus.flatMap((s) => [s, s.toUpperCase(), s.toLowerCase()]))];

export function pick(records: readonly Obj[], sku: string): Obj | undefined {
  const key = sku.toLowerCase();
  const same = records.filter((r) => typeof r.sku === 'string' && r.sku.toLowerCase() === key);
  return same.find((r) => r.sku === sku) ?? same[0];
}

// Resolves SKUs to products or variants, for a buyer in this customer group, in at most 3 reads: products and
// variants by SKU (in parallel), then the parents of matched variants that the first read didn't bring. The SKU filter
// is a top-level query param (Swell copies those into `where`), which keeps the GET's URL about a third shorter than
// where[sku][$in][n].
export async function resolveSkus(swell: Pick<SwellAPI, 'get'>, skus: readonly string[], group: unknown): Promise<Map<string, Resolution>> {
  const out = new Map<string, Resolution>();
  if (!skus.length) return out;
  const asked = spellings(skus);
  const [productPage, variantPage] = await Promise.all([
    swell.get('/products', { sku: { $in: asked }, active: true, fields: PRODUCT_FIELDS, limit: 1000 }),
    swell.get('/products:variants', { sku: { $in: asked }, fields: VARIANT_FIELDS, limit: 1000 }),
  ]);
  const products = resultsOf(productPage);
  const variants = resultsOf(variantPage);
  const productsById = new Map(products.map((p) => [String(p.id), p]));
  const missingParents = [...new Set(variants.map((v) => String(v.parent_id ?? '')).filter((id) => id && !productsById.has(id)))];
  if (missingParents.length) {
    for (const p of resultsOf(await swell.get('/products', { where: { id: { $in: missingParents } }, fields: PRODUCT_FIELDS, limit: 1000 }))) {
      productsById.set(String(p.id), p);
    }
  }

  for (const sku of skus) {
    const key = sku.toLowerCase();
    const product = pick(products, sku);
    if (product) {
      if (hasVariantOptions(product)) {
        out.set(key, { problem: said('qo_has_options', { sku }) });
        continue;
      }
      const why = unbuyable(product, group);
      out.set(key, why ? { problem: said(why, { sku }) } : {
        ok: { product_id: String(product.id), name: String(product.name ?? sku), min: positiveInt(product.quantity_min), inc: positiveInt(product.quantity_inc) },
      });
      continue;
    }
    const variant = pick(variants, sku);
    if (!variant) {
      out.set(key, { problem: said('qo_not_found', { sku }) });
      continue;
    }
    const parent = productsById.get(String(variant.parent_id ?? ''));
    if (variant.active !== true || variant.archived === true || !parent || parent.active !== true) {
      out.set(key, { problem: said('qo_unavailable', { sku }) });
      continue;
    }
    const why = unbuyable(parent, group);
    out.set(key, why ? { problem: said(why, { sku }) } : {
      ok: {
        product_id: String(parent.id),
        variant_id: String(variant.id),
        ...(Array.isArray(variant.prices) && variant.prices.length ? { own_prices: true as const } : {}),
        name: [parent.name, variant.name].filter(Boolean).join(' – ') || sku,
        min: positiveInt(parent.quantity_min),
        inc: positiveInt(parent.quantity_inc),
      },
    });
  }
  return out;
}

// A quantity rounded up as Swell's cart does (SAS orders/items.js): at least the minimum, then up to a multiple of
// the increment (the case size).
export function roundQuantity(quantity: number, min: number, inc: number): number {
  let q = quantity;
  if (min > 0 && q < min) q = min;
  if (inc > 0) q = q > 0 ? Math.ceil(q / inc) * inc : inc;
  return q;
}

export interface CartLine { product_id: string; variant_id?: string; quantity: number }
export interface Rounding { sku: string; from: number; to: number; min: number; inc: number }

// Entries and their resolutions → cart lines, the quantities rounded up (and why), and any problems
export function cartLinesOf(entries: readonly Entry[], resolved: Map<string, Resolution>): { lines: CartLine[]; rounded: Rounding[]; problems: Problem[] } {
  const lines: CartLine[] = [];
  const problems: Problem[] = [];
  const rounded: Rounding[] = [];
  for (const e of entries) {
    const r = resolved.get(e.key);
    if (!r) {
      problems.push(problem(e.field, 'qo_not_found', { sku: e.sku }));
      continue;
    }
    if ('problem' in r) {
      problems.push({ field: e.field, ...r.problem });
      continue;
    }
    const quantity = roundQuantity(e.quantity, r.ok.min, r.ok.inc);
    if (quantity > MAX_QTY) {
      problems.push(problem(e.field, 'qo_case_over_max', { sku: e.sku }));
      continue;
    }
    if (quantity !== e.quantity) rounded.push({ sku: e.sku, from: e.quantity, to: quantity, min: r.ok.min, inc: r.ok.inc });
    lines.push({ product_id: r.ok.product_id, ...(r.ok.variant_id ? { variant_id: r.ok.variant_id } : {}), quantity });
  }
  return { lines, rounded, problems };
}

// Why a quantity was rounded: "CUP-12 10 → 12 (sold in cases of 6)"
export function roundingSaid(r: Rounding): Said {
  return r.inc > 0 && r.to % r.inc === 0 && (r.min <= 0 || r.to > r.min)
    ? said('qo_round_case', { sku: r.sku, from: r.from, to: r.to, inc: r.inc })
    : said('qo_round_min', { sku: r.sku, from: r.from, to: r.to, min: r.min || r.inc });
}
export const roundingText = (r: Rounding): string => roundingSaid(r).text;

// ---------------------------------------------------------------------------------------------------------------
// The quick order block's check, before anything goes to the cart

// price: for one at the line's quantity; amount: the line's (both only when the check has a currency)
export interface CheckedEntry { field: string; sku: string; quantity: number; name?: string; to?: number; price?: number; amount?: number; problem?: string }
export interface QuickOrderCheck {
  entries: CheckedEntry[]; // every SKU that could be read, with its product's name, or why it can't be added
  errors: ActionErrors; // per field (`sku_N` or `lines`), as the quick_order action would refuse them
  problems: Problem[]; // the same, one by one, for the block to word in the page's language
  lines: CartLine[]; // what can be added, quantities rounded up
  preview: { name: string; quantity: number }[]; // the same lines, named, for the cart's own display
  rounded: string[];
  rounding: Said[]; // the same, for the block to word
  currency?: string; // with total and each line's price: only when Swell priced every line
  total?: number;
}

const MAX_PRICED_VARIANTS = 300; // a product's variants read for their prices (as the bulk order grid)

interface PricedLine { product_id: string; variant_id?: string; own_prices?: true; quantity: number }

// Each line's price for one, as Swell's cart works it out for this customer group ($pricing): a variant with prices
// of its own breaks on its own quantity, any other line on its product's quantity across the lines (SAS
// orders/items.js combinedQuantityAcrossVariants / AcrossProducts). Things already in the cart aren't counted. Null
// when Swell can't price every line.
export async function linePrices(swell: Pick<SwellAPI, 'get'>, lines: readonly PricedLine[], group: unknown): Promise<{ currency: string; prices: number[] } | null> {
  if (!lines.length) return null;
  const ids = [...new Set(lines.map((l) => l.product_id))];
  const [page, store] = await Promise.all([
    swell.get('/products', {
      where: { id: { $in: ids } },
      fields: 'id,price,prices,variants.id,variants.price,variants.prices',
      limit: ids.length,
      $pricing: { quantity: 1, ...(typeof group === 'string' && group ? { account_group: group } : {}) },
      ...(lines.some((l) => l.variant_id) ? { expand: `variants:${MAX_PRICED_VARIANTS}` } : {}),
    }).catch(() => null),
    swell.get('/settings/store').catch(() => null),
  ]);
  const products = new Map(resultsOf(page).map((p) => [String(p.id), p]));
  const ofProduct = new Map<string, number>();
  for (const l of lines) ofProduct.set(l.product_id, (ofProduct.get(l.product_id) ?? 0) + l.quantity);
  const prices: number[] = [];
  for (const l of lines) {
    const product = products.get(l.product_id);
    const priced = l.variant_id ? resultsOf(product?.variants).find((v) => String(v.id) === l.variant_id) : product;
    if (!product || !priced || !isNum(priced.price) || priced.price < 0) return null;
    prices.push(l.own_prices
      ? priceAt(priced.price, breaksOf(priced), l.quantity)
      : priceAt(priced.price, breaksOf(product), ofProduct.get(l.product_id) ?? l.quantity));
  }
  return { currency: storeLocaleOf(store).currency, prices: prices.map(round2) };
}

// The rows and pasted lines checked against the catalog for a buyer in this customer group, without adding anything:
// the block shows each product's name or problem as the buyer types, then sends only the lines that can be added
export async function checkQuickOrder(swell: Pick<SwellAPI, 'get'>, input: Obj, group: unknown): Promise<QuickOrderCheck> {
  const { entries, problems } = parseQuickOrder(input);
  const resolved = await resolveSkus(swell, entries.map((e) => e.sku), group);
  const found = cartLinesOf(entries, resolved);
  const checked = entries.map((e): CheckedEntry => {
    const r = resolved.get(e.key);
    if (!r || 'problem' in r) return { field: e.field, sku: e.sku, quantity: e.quantity, problem: (r && 'problem' in r ? r.problem : said('qo_not_found', { sku: e.sku })).text };
    const to = roundQuantity(e.quantity, r.ok.min, r.ok.inc);
    if (to > MAX_QTY) return { field: e.field, sku: e.sku, quantity: e.quantity, problem: said('qo_case_over_max', { sku: e.sku }).text };
    return { field: e.field, sku: e.sku, quantity: e.quantity, name: r.ok.name, ...(to !== e.quantity ? { to } : {}) };
  });
  const all = [...problems, ...found.problems];
  const rounding = found.rounded.map(roundingSaid);
  // the found lines' prices, in the order of `checked`
  const good = checked.flatMap((e, i) => {
    const r = resolved.get(entries[i]!.key);
    return !e.problem && r && 'ok' in r ? [{ entry: e, line: { product_id: r.ok.product_id, variant_id: r.ok.variant_id, own_prices: r.ok.own_prices, quantity: e.to ?? e.quantity } }] : [];
  });
  const priced = await linePrices(swell, good.map((g) => g.line), group);
  if (priced) {
    good.forEach((g, i) => {
      g.entry.price = priced.prices[i];
      g.entry.amount = round2(priced.prices[i]! * g.line.quantity);
    });
  }
  return {
    entries: checked,
    errors: errorsOf(all),
    problems: all,
    lines: found.lines,
    preview: checked.filter((e) => !e.problem).map((e) => ({ name: (e.name as string).slice(0, MAX_PREVIEW_NAME), quantity: e.to ?? e.quantity })),
    rounded: rounding.map((s) => s.text),
    rounding,
    ...(priced ? { currency: priced.currency, total: round2(good.reduce((sum, g) => sum + (g.entry.amount ?? 0), 0)) } : {}),
  };
}
