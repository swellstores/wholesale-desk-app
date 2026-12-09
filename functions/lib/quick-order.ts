// Quick order: lines of SKU and quantity → cart lines, with Swell's own minimum and case-size rules.
import { clip, type ActionErrors } from './bridge';
import { SKU_RE, isNum, isObj, oneLine, resultsOf, type Obj } from './util';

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
export interface Problem { field: string; text: string }

const qtyHint = 'enter a quantity from 1 to 9999';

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
      problems.push({ field, text: `"${sku.slice(0, 64)}" isn't a SKU` });
      continue;
    }
    const qty = parseQty(input[`qty_${n}`]);
    if (qty === null) problems.push({ field, text: `${sku}: ${qtyHint}` });
    else add(sku, qty, field);
  }

  const lines = typeof input.lines === 'string' ? input.lines.split(/\r\n|\r|\n/) : [];
  lines.forEach((raw, i) => {
    const line = raw.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim();
    if (!line) return; // blank lines are skipped
    const at = `Line ${i + 1}`;
    const parsed = parseLine(line);
    if (!parsed) {
      problems.push({ field: 'lines', text: `${at}: use a SKU and a quantity` });
      return;
    }
    if (!SKU_RE.test(parsed.sku)) {
      problems.push({ field: 'lines', text: `${at}: "${parsed.sku.slice(0, 64)}" isn't a SKU` });
      return;
    }
    const qty = parseQty(parsed.qty);
    if (qty === null) problems.push({ field: 'lines', text: `${at}: ${qtyHint}` });
    else add(parsed.sku, qty, 'lines');
  });

  const entries = [...merged.values()];
  for (const e of entries) {
    if (e.quantity > MAX_QTY) problems.push({ field: e.field, text: `${e.sku}: ${qtyHint} (all lines together)` });
  }
  if (entries.length > MAX_SKUS) {
    return { entries: [], problems: [{ field: 'lines', text: `Enter at most ${MAX_SKUS} different SKUs at a time (you entered ${entries.length})` }] };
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
export function errorsOf(problems: readonly Problem[]): ActionErrors {
  const byField = new Map<string, string[]>();
  for (const p of problems) byField.set(p.field, [...(byField.get(p.field) ?? []), p.text]);
  return Object.fromEntries([...byField].map(([field, texts]) => [field, summarize(texts)]));
}

// ---------------------------------------------------------------------------------------------------------------
// SKU resolution

export const PRODUCT_FIELDS = 'id,sku,name,active,quantity_min,quantity_inc,stock_status,stock_tracking,stock_purchasable,purchase_options,options.variant';
export const VARIANT_FIELDS = 'id,sku,name,parent_id,active,archived';

export interface Resolved { product_id: string; variant_id?: string; name: string; min: number; inc: number }
export type Resolution = { ok: Resolved } | { problem: string };

const positiveInt = (v: unknown): number => (isNum(v) && Number.isInteger(v) && v > 0 ? v : 0);

// Why a product can't be bought by SKU, or null. Stock as Swell's checkout sees it: purchasable regardless when
// stock_purchasable, else (with stock tracking) only available, preorder or backorder. A product with purchase
// options must offer the standard (one-time) purchase.
export function unbuyable(product: Obj): string | null {
  if (product.stock_purchasable !== true && product.stock_tracking === true) {
    const status = product.stock_status;
    if (status === 'discontinued') return 'is discontinued';
    if (typeof status === 'string' && status && !['available', 'preorder', 'backorder'].includes(status)) return 'is out of stock';
  }
  const po = product.purchase_options;
  if (isObj(po) && Object.keys(po).length) {
    const std = po.standard;
    const anyActive = Object.values(po).some((o) => isObj(o) && o.active === true);
    const standardOk = isObj(std) && (std.active === true || (!anyActive && std.active !== false));
    if (!standardOk) return 'is sold by subscription only';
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

// Resolves SKUs to products or variants in at most 3 reads: products and variants by SKU (in parallel), then the
// parents of matched variants that the first read didn't bring. The SKU filter is a top-level query param (Swell
// copies those into `where`), which keeps the GET's URL about a third shorter than where[sku][$in][n].
export async function resolveSkus(swell: Pick<SwellAPI, 'get'>, skus: readonly string[]): Promise<Map<string, Resolution>> {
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
        out.set(key, { problem: `${sku} comes in options: use the SKU of the one you want` });
        continue;
      }
      const why = unbuyable(product);
      out.set(key, why ? { problem: `${sku} ${why}` } : {
        ok: { product_id: String(product.id), name: String(product.name ?? sku), min: positiveInt(product.quantity_min), inc: positiveInt(product.quantity_inc) },
      });
      continue;
    }
    const variant = pick(variants, sku);
    if (!variant) {
      out.set(key, { problem: `${sku} isn't in the catalog` });
      continue;
    }
    const parent = productsById.get(String(variant.parent_id ?? ''));
    if (variant.active !== true || variant.archived === true || !parent || parent.active !== true) {
      out.set(key, { problem: `${sku} isn't available` });
      continue;
    }
    const why = unbuyable(parent);
    out.set(key, why ? { problem: `${sku} ${why}` } : {
      ok: {
        product_id: String(parent.id),
        variant_id: String(variant.id),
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
      problems.push({ field: e.field, text: `${e.sku} isn't in the catalog` });
      continue;
    }
    if ('problem' in r) {
      problems.push({ field: e.field, text: r.problem });
      continue;
    }
    const quantity = roundQuantity(e.quantity, r.ok.min, r.ok.inc);
    if (quantity > MAX_QTY) {
      problems.push({ field: e.field, text: `${e.sku}: its case size takes it over 9999` });
      continue;
    }
    if (quantity !== e.quantity) rounded.push({ sku: e.sku, from: e.quantity, to: quantity, min: r.ok.min, inc: r.ok.inc });
    lines.push({ product_id: r.ok.product_id, ...(r.ok.variant_id ? { variant_id: r.ok.variant_id } : {}), quantity });
  }
  return { lines, rounded, problems };
}

// Why a quantity was rounded: "CUP-12 10 → 12 (sold in cases of 6)"
export function roundingText(r: Rounding): string {
  const why = r.inc > 0 && r.to % r.inc === 0 && (r.min <= 0 || r.to > r.min) ? `sold in cases of ${r.inc}` : `minimum ${r.min || r.inc}`;
  return `${r.sku} ${r.from} → ${r.to} (${why})`;
}

// ---------------------------------------------------------------------------------------------------------------
// The quick order block's check, before anything goes to the cart

export interface CheckedEntry { field: string; sku: string; quantity: number; name?: string; to?: number; problem?: string }
export interface QuickOrderCheck {
  entries: CheckedEntry[]; // every SKU that could be read, with its product's name, or why it can't be added
  errors: ActionErrors; // per field (`sku_N` or `lines`), as the quick_order action would refuse them
  lines: CartLine[]; // what can be added, quantities rounded up
  preview: { name: string; quantity: number }[]; // the same lines, named, for the cart's own display
  rounded: string[];
}

// The rows and pasted lines checked against the catalog, without adding anything: the block shows each product's name
// or problem as the buyer types, then sends only the lines that can be added
export async function checkQuickOrder(swell: Pick<SwellAPI, 'get'>, input: Obj): Promise<QuickOrderCheck> {
  const { entries, problems } = parseQuickOrder(input);
  const resolved = await resolveSkus(swell, entries.map((e) => e.sku));
  const found = cartLinesOf(entries, resolved);
  const checked = entries.map((e): CheckedEntry => {
    const r = resolved.get(e.key);
    if (!r || 'problem' in r) return { field: e.field, sku: e.sku, quantity: e.quantity, problem: r && 'problem' in r ? r.problem : `${e.sku} isn't in the catalog` };
    const to = roundQuantity(e.quantity, r.ok.min, r.ok.inc);
    if (to > MAX_QTY) return { field: e.field, sku: e.sku, quantity: e.quantity, problem: `${e.sku}: its case size takes it over 9999` };
    return { field: e.field, sku: e.sku, quantity: e.quantity, name: r.ok.name, ...(to !== e.quantity ? { to } : {}) };
  });
  return {
    entries: checked,
    errors: errorsOf([...problems, ...found.problems]),
    lines: found.lines,
    preview: checked.filter((e) => !e.problem).map((e) => ({ name: (e.name as string).slice(0, MAX_PREVIEW_NAME), quantity: e.to ?? e.quantity })),
    rounded: found.rounded.map(roundingText),
  };
}
