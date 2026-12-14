// The approved buyer's price list as a CSV download: their customer group's prices on active products and variants
// (where Apply prices writes them, as the admin's Export CSV reads them), with each product's minimum and case size.
// A product with variant options is ordered by variant, so only its variants' rows are listed.
import { exportRowsOf, MAX_EXPORT } from './price-lists';
import { buyableBy } from './quick-order';
import type { StoreApi } from './store-api';
import { isNum, isObj, oneLine, resultsOf, round2, type Obj } from './util';

export interface BuyerPriceRow { sku: string; product: string; option: string; price: number; from?: number; min?: number; inc?: number }

const PRODUCT_FIELDS = 'id,sku,name,active,prices,purchase_options,quantity_min,quantity_inc,options.variant';
const groupRowsWhere = (group: string) => ({ $or: [{ 'prices.account_group': group }, { 'purchase_options.standard.prices.account_group': group }] });
const positiveInt = (v: unknown) => (isNum(v) && Number.isInteger(v) && v > 0 ? v : undefined);
const hasVariantOptions = (p: Obj) => Array.isArray(p.options) && p.options.some((o: unknown) => isObj(o) && o.variant === true);

export async function buyerPriceRows(api: Pick<StoreApi, 'get'>, group: string, budgetMs = 7000): Promise<{ rows: BuyerPriceRow[]; truncated: boolean }> {
  const rows: BuyerPriceRow[] = [];
  const end = Date.now() + budgetMs;
  let cut = false;
  const full = () => (cut = cut || rows.length >= MAX_EXPORT || Date.now() > end);
  const rowsOf = (record: Obj, isVariant: boolean, product: Obj, option: string) => {
    if (typeof record.sku !== 'string' || !record.sku) return;
    for (const r of exportRowsOf(record, isVariant, group)) {
      rows.push({
        sku: record.sku,
        product: oneLine(product.name, 200),
        option,
        price: round2(r.price),
        from: isNum(r.quantity_min) && r.quantity_min > 1 ? r.quantity_min : undefined,
        min: positiveInt(product.quantity_min),
        inc: positiveInt(product.quantity_inc),
      });
    }
  };

  for (let page = 1; ; page++) {
    if (full()) break;
    const products = resultsOf(await api.get('/products', { where: { active: true, ...groupRowsWhere(group) }, fields: PRODUCT_FIELDS, sort: 'id asc', limit: 100, page }));
    for (const p of products) if (!hasVariantOptions(p) && buyableBy(p, group)) rowsOf(p, false, p, '');
    if (products.length < 100) break;
  }

  const parents = new Map<string, Obj | null>();
  for (let page = 1; ; page++) {
    if (full()) break;
    const variants = resultsOf(await api.get('/products:variants', { where: { active: true, archived: { $ne: true }, ...groupRowsWhere(group) }, fields: 'id,sku,name,parent_id,prices,purchase_options', sort: 'id asc', limit: 100, page }));
    const missing = [...new Set(variants.map((v) => String(v.parent_id ?? '')).filter((id) => id && !parents.has(id)))];
    if (missing.length) {
      const found = resultsOf(await api.get('/products', { where: { id: { $in: missing } }, fields: PRODUCT_FIELDS, limit: 100 }));
      for (const id of missing) parents.set(id, found.find((p) => String(p.id) === id) ?? null);
    }
    for (const v of variants) {
      const parent = parents.get(String(v.parent_id ?? ''));
      if (parent && parent.active === true && buyableBy(parent, group)) rowsOf(v, true, parent, oneLine(v.name, 200));
    }
    if (variants.length < 100) break;
  }
  // by product name, each product's variants in the catalog's order
  const byName = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
  rows.sort((a, b) => byName.compare(a.product, b.product));
  return { rows: rows.slice(0, MAX_EXPORT), truncated: cut || rows.length > MAX_EXPORT };
}

// A spreadsheet cell: quoted when it holds a comma, quote or line break, and never read as a formula
function cell(value: string | number | undefined): string {
  if (value === undefined) return '';
  if (typeof value === 'number') return String(value);
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// truncated: a last row says the list stops early
export function buyerPriceCsv(rows: readonly BuyerPriceRow[], currency: string, truncated = false): string {
  const head = ['SKU', 'Product', 'Option', `Price (${currency})`, 'From quantity', 'Minimum quantity', 'Case size'];
  const lines = rows.map((r) => [r.sku, r.product, r.option, r.price.toFixed(2), r.from, r.min, r.inc].map(cell).join(','));
  if (truncated) lines.push(['', `Only the first ${rows.length} prices fit in one download.`].map(cell).join(','));
  // a byte order mark, so spreadsheet apps read the names as UTF-8
  return `﻿${[head.join(','), ...lines].join('\r\n')}\r\n`;
}
