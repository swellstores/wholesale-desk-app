// Group prices: a price list's rows in products' native price rules, rounding, and the CSV import/export.
//
// Where a product's (or variant's) price rules live mirrors Swell (SAS products/pricing.js getPriceOption, and the
// admin's own product and variant saves, swell-admin v2/pages/products/logic.js): when the standard purchase option
// is the record's price option, its purchase_options.standard.prices replace the record's prices when Swell prices
// it, so the rows go there (the whole purchase_options is $set, as the admin does); otherwise the record's own
// prices. A record priced by a subscription or trial option is left alone.
import { pick, spellings } from './quick-order';
import { SKU_RE, chunk, isNum, isObj, isRecordId, mapLimit, oneLine, resultsOf, round2, type Obj } from './util';
import { swellPut } from './write';

export type Rounding = 'none' | 'cents_99' | 'nickel';
export interface Override { sku?: string; product_id?: string; variant_id?: string; price: number; quantity_min?: number }
export interface PriceList { group: string; discount: number; rounding: Rounding; categoryIds: string[]; overrides: Override[] }
export interface PriceRow { price: number; account_group?: string; quantity_min?: number; [key: string]: unknown }
export type Home = 'standard' | 'root';

const posInt = (v: unknown): number | undefined => (isNum(v) && Number.isInteger(v) && v >= 1 ? v : undefined);

export function priceListOf(record: Obj): PriceList {
  return {
    group: oneLine(record.group, 100),
    discount: isNum(record.discount_percent) ? Math.min(95, Math.max(0, record.discount_percent)) : 0,
    rounding: record.rounding === 'cents_99' || record.rounding === 'nickel' ? record.rounding : 'none',
    categoryIds: (Array.isArray(record.category_ids) ? record.category_ids : []).filter(isRecordId),
    overrides: (Array.isArray(record.overrides) ? record.overrides : [])
      .filter((o): o is Obj => isObj(o) && isNum(o.price) && o.price >= 0)
      .map((o) => ({
        ...(oneLine(o.sku, 64) ? { sku: oneLine(o.sku, 64) } : {}),
        ...(isRecordId(o.product_id) ? { product_id: o.product_id } : {}),
        ...(isRecordId(o.variant_id) ? { variant_id: o.variant_id } : {}),
        price: round2(o.price),
        ...(posInt(o.quantity_min) ? { quantity_min: posInt(o.quantity_min) } : {}),
      })),
  };
}

// A price rounded per the list's rounding, never above `ceiling` (retail) when a rounding mode is set:
// none: to the cent; cents_99: to the nearest .99 (12.375 → 11.99, 12.70 → 12.99), one dollar lower if that is above
// retail, and to the cent below 0.99; nickel: to the nearest 0.05, rounded down if that is above retail.
export function roundPrice(value: number, mode: Rounding, ceiling = Infinity): number {
  const v = Math.max(0, value);
  if (mode === 'nickel') {
    let n = Math.round(v * 20) / 20;
    if (n > ceiling + 1e-9) n = Math.floor(v * 20) / 20;
    return round2(n);
  }
  if (mode === 'cents_99') {
    if (v < 0.99) return round2(v);
    let c = Math.round(v + 0.01) - 0.01;
    if (c > ceiling + 1e-9) c -= 1;
    return c < 0.99 ? round2(v) : round2(c);
  }
  return round2(v);
}

// Where a record's price rules live: 'standard', 'root', or null (priced by another purchase option: left alone)
export function priceHome(record: Obj, isVariant: boolean): Home | null {
  const po = record.purchase_options;
  if (!isObj(po) || !Object.keys(po).length) return 'root';
  const anyActive = Object.values(po).some((o) => isObj(o) && o.active === true);
  for (const type of ['standard', 'subscription', 'trial']) {
    const option = po[type];
    if (!isObj(option)) continue;
    const offered = isVariant || !anyActive ? true : option.active === true;
    const priced = option.price !== undefined || (Array.isArray(option.plans) && isObj(option.plans[0]) && option.plans[0].price !== undefined);
    if (offered && priced) return type === 'standard' ? 'standard' : null;
  }
  return 'root';
}

export function currentRows(record: Obj, home: Home): PriceRow[] {
  const std = isObj(record.purchase_options) ? record.purchase_options.standard : undefined;
  if (home === 'standard' && isObj(std) && Array.isArray(std.prices)) return std.prices.filter(isObj) as PriceRow[];
  return Array.isArray(record.prices) ? (record.prices.filter(isObj) as PriceRow[]) : [];
}

export function rowsWrite(record: Obj, home: Home, rows: PriceRow[]): Obj {
  if (home === 'standard') {
    const po = structuredClone(record.purchase_options) as Obj;
    po.standard = { ...po.standard, prices: rows };
    return { $set: { purchase_options: po } };
  }
  return { $set: { prices: rows } };
}

// A record's retail (list) price: its standard option's price when that prices it, else its own price
export function retailOf(record: Obj, home: Home): number | null {
  const std = isObj(record.purchase_options) ? record.purchase_options.standard : undefined;
  const price = home === 'standard' && isObj(std) && isNum(std.price) ? std.price : record.price;
  return isNum(price) && price > 0 ? price : null;
}

const sameSku = (a: unknown, b: unknown) => typeof a === 'string' && typeof b === 'string' && a !== '' && a.toLowerCase() === b.toLowerCase();

function overrideMatches(o: Override, target: Obj, kind: 'product' | 'variant'): boolean {
  if (kind === 'variant') return o.variant_id ? o.variant_id === String(target.id) : !o.product_id && sameSku(o.sku, target.sku);
  if (o.variant_id) return false;
  return o.product_id ? o.product_id === String(target.id) : sameSku(o.sku, target.sku);
}

// This group's rows for one product or variant: the overrides for its SKU, else the retail-derived row
export function groupRows(target: Obj, kind: 'product' | 'variant', retail: number | null, list: PriceList): PriceRow[] {
  const overrides = list.overrides.filter((o) => overrideMatches(o, target, kind));
  if (overrides.length) {
    return overrides.map((o) => ({ account_group: list.group, price: o.price, ...(o.quantity_min ? { quantity_min: o.quantity_min } : {}) }));
  }
  if (list.discount > 0 && retail !== null) {
    return [{ account_group: list.group, price: roundPrice(retail * (1 - list.discount / 100), list.rounding, retail) }];
  }
  return [];
}

// The rows with this group's replaced: every other row is kept exactly, in its place
export const rewriteRows = (current: readonly PriceRow[], group: string, rows: readonly PriceRow[]): PriceRow[] =>
  [...current.filter((r) => r.account_group !== group), ...rows];

const canon = (rows: readonly PriceRow[]) =>
  JSON.stringify(rows.map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined && v !== null).sort(([a], [b]) => a.localeCompare(b)))));

// The PUT /products/:id body that rewrites this group's rows on a product and its variants (variants are written
// through the product, as the admin saves them), or null when nothing changes. skipped: a product priced by another
// purchase option.
export function planProduct(product: Obj, variants: readonly Obj[], list: PriceList): { body: Obj | null; skipped: boolean } {
  const home = priceHome(product, false);
  if (!home) return { body: null, skipped: true };
  const retail = retailOf(product, home);
  const body: Obj = {};
  const current = currentRows(product, home);
  const rows = rewriteRows(current, list.group, groupRows(product, 'product', retail, list));
  if (canon(rows) !== canon(current)) Object.assign(body, rowsWrite(product, home, rows));
  const variantWrites: Obj[] = [];
  for (const variant of variants) {
    if (variant.archived === true) continue;
    const vHome = priceHome(variant, true);
    if (!vHome) continue;
    const vCurrent = currentRows(variant, vHome);
    const vRows = rewriteRows(vCurrent, list.group, groupRows(variant, 'variant', retailOf(variant, vHome) ?? retail, list));
    if (canon(vRows) !== canon(vCurrent)) variantWrites.push({ id: String(variant.id), ...rowsWrite(variant, vHome, vRows) });
  }
  if (variantWrites.length) body.variants = variantWrites;
  return { body: Object.keys(body).length ? body : null, skipped: false };
}

export const RUN_PAGE = 50; // products per Apply prices run
const VARIANT_FIELDS = 'id,parent_id,sku,price,prices,purchase_options,archived';

export interface PageResult { count: number; total: number | null; applied: number; skipped: number; failed: number; firstError: string | null }

// The variants of some products, by product id
async function variantsOf(swell: Pick<SwellAPI, 'get'>, parentIds: readonly string[]): Promise<Map<string, Obj[]>> {
  const byParent = new Map<string, Obj[]>();
  for (let page = 1; page <= 20; page++) {
    const rows = resultsOf(await swell.get('/products:variants', { where: { parent_id: { $in: parentIds } }, fields: VARIANT_FIELDS, sort: 'id asc', limit: 1000, page }));
    for (const v of rows) {
      const parent = String(v.parent_id ?? '');
      byParent.set(parent, [...(byParent.get(parent) ?? []), v]);
    }
    if (rows.length < 1000) break;
  }
  return byParent;
}

// One page of products (active, in the list's categories when it has any): rewrites this group's rows on each
// product and its variants. A product that fails is counted and logged; the others go on.
export async function applyPage(swell: SwellAPI, list: PriceList, page: number): Promise<PageResult> {
  const result = await swell.get('/products', {
    where: { active: true, ...(list.categoryIds.length ? { 'category_index.id': { $in: list.categoryIds } } : {}) },
    fields: 'id,sku,price,prices,purchase_options',
    sort: 'id asc',
    limit: RUN_PAGE,
    page,
  });
  const products = resultsOf(result);
  const total = isObj(result) && isNum(result.count) ? result.count : null;
  const out: PageResult = { count: products.length, total, applied: 0, skipped: 0, failed: 0, firstError: null };
  if (!products.length) return out;
  const variants = await variantsOf(swell, products.map((p) => String(p.id)));
  await mapLimit(products, 5, async (product) => {
    const { body, skipped } = planProduct(product, variants.get(String(product.id)) ?? [], list);
    if (skipped) {
      out.skipped += 1;
      return;
    }
    try {
      if (body) await swellPut(swell, `/products/${product.id}`, body);
      out.applied += 1;
    } catch (err) {
      out.failed += 1;
      const text = err instanceof Error ? err.message : String(err);
      out.firstError ??= `${product.sku ?? product.id}: ${text.slice(0, 200)}`;
      console.error(`wholesale: price list ${list.group}: product ${product.id} not updated: ${text}`);
    }
  });
  return out;
}

export const MAX_EXPORT = 2000;

// This group's current rows on products and variants (as sku,price,min_qty), until MAX_EXPORT rows or the budget
export async function exportRows(swell: Pick<SwellAPI, 'get'>, group: string, budgetMs = 7000): Promise<{ rows: CsvRow[]; withoutSku: number; truncated: boolean }> {
  const where = { $or: [{ 'prices.account_group': group }, { 'purchase_options.standard.prices.account_group': group }] };
  const rows: CsvRow[] = [];
  let withoutSku = 0;
  const end = Date.now() + budgetMs;
  for (const [url, isVariant] of [['/products', false], ['/products:variants', true]] as const) {
    for (let page = 1; ; page++) {
      if (rows.length >= MAX_EXPORT || Date.now() > end) return { rows: rows.slice(0, MAX_EXPORT), withoutSku, truncated: true };
      const records = resultsOf(await swell.get(url, { where, fields: 'id,sku,prices,purchase_options', sort: 'id asc', limit: 100, page }));
      for (const record of records) {
        const found = exportRowsOf(record, isVariant, group);
        if (!found.length) continue;
        if (typeof record.sku !== 'string' || !record.sku) {
          withoutSku += 1;
          continue;
        }
        for (const r of found) {
          rows.push({ line: rows.length + 1, sku: record.sku, price: round2(r.price), ...(isNum(r.quantity_min) && r.quantity_min > 1 ? { quantity_min: r.quantity_min } : {}) });
        }
      }
      if (records.length < 100) break;
    }
  }
  return { rows: rows.slice(0, MAX_EXPORT), withoutSku, truncated: rows.length > MAX_EXPORT };
}

// This group's rows on a product or variant, for the CSV export
export function exportRowsOf(record: Obj, isVariant: boolean, group: string): PriceRow[] {
  const home = priceHome(record, isVariant);
  return home ? currentRows(record, home).filter((r) => r.account_group === group && isNum(r.price)) : [];
}

// ---------------------------------------------------------------------------------------------------------------
// CSV

export interface CsvRow { line: number; sku: string; price: number; quantity_min?: number }
export const MAX_CSV_ROWS = 1000;

function parseAmount(text: string, delimiter: string): number | null {
  let t = text.replace(/^[$€£]\s*/, '').replace(/\s+/g, '');
  if (delimiter !== ',' && /^\d+,\d{1,4}$/.test(t)) t = t.replace(',', '.'); // a decimal comma, as in 12,50
  return /^\d+(\.\d+)?$/.test(t) ? round2(Number(t)) : null;
}

// Lines of sku,price[,min_qty]: comma, semicolon or tab separated, an optional header row (first cell "sku")
export function parsePriceCsv(text: unknown): { rows: CsvRow[]; errors: string[] } {
  const rows: CsvRow[] = [];
  const errors: string[] = [];
  const seen = new Map<string, number>();
  let first = true;
  String(typeof text === 'string' ? text : '').split(/\r\n|\r|\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const n = i + 1;
    const delimiter = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ',';
    const cells = line.split(delimiter).map((c) => c.trim().replace(/^"(.*)"$/, '$1').trim());
    if (first) {
      first = false;
      if (/^sku$/i.test(cells[0] ?? '')) return;
    }
    if (cells.length < 2 || cells.length > 3) {
      errors.push(`Line ${n}: use sku,price[,min_qty]`);
      return;
    }
    const [sku = '', priceText = '', minText = ''] = cells;
    if (!SKU_RE.test(sku)) {
      errors.push(`Line ${n}: "${sku.slice(0, 64)}" isn't a SKU`);
      return;
    }
    const price = parseAmount(priceText, delimiter);
    if (price === null) {
      errors.push(`Line ${n}: the price must be a number`);
      return;
    }
    let quantityMin: number | undefined;
    if (minText) {
      if (!/^\d+$/.test(minText) || Number(minText) < 1) {
        errors.push(`Line ${n}: min_qty must be a whole number from 1`);
        return;
      }
      quantityMin = Number(minText) > 1 ? Number(minText) : undefined;
    }
    const key = `${sku.toLowerCase()}|${quantityMin ?? 1}`;
    if (seen.has(key)) {
      errors.push(`Line ${n}: ${sku}${quantityMin ? ` from ${quantityMin}` : ''} is already on line ${seen.get(key)}`);
      return;
    }
    seen.set(key, n);
    rows.push({ line: n, sku, price, ...(quantityMin ? { quantity_min: quantityMin } : {}) });
  });
  if (rows.length > MAX_CSV_ROWS) return { rows: [], errors: [`Import at most ${MAX_CSV_ROWS} lines at a time (this has ${rows.length})`] };
  return { rows, errors };
}

export interface CatalogHit { sku: string; product_id: string; variant_id?: string }

// SKUs (any case) → products or variants, active or not: 100 SKUs per pair of reads, 3 pairs at a time
export async function catalogBySku(swell: Pick<SwellAPI, 'get'>, skus: readonly string[]): Promise<Map<string, CatalogHit>> {
  const out = new Map<string, CatalogHit>();
  const unique = [...new Map(skus.map((s) => [s.toLowerCase(), s])).values()];
  await mapLimit(chunk(unique, 100), 3, async (part) => {
    const asked = spellings(part);
    const [productPage, variantPage] = await Promise.all([
      swell.get('/products', { sku: { $in: asked }, fields: 'id,sku', limit: 1000 }),
      swell.get('/products:variants', { sku: { $in: asked }, fields: 'id,sku,parent_id', limit: 1000 }),
    ]);
    const products = resultsOf(productPage);
    const variants = resultsOf(variantPage);
    for (const sku of part) {
      const product = pick(products, sku);
      const variant = product ? undefined : pick(variants, sku);
      if (product) out.set(sku.toLowerCase(), { sku: String(product.sku), product_id: String(product.id) });
      else if (variant && variant.parent_id) {
        out.set(sku.toLowerCase(), { sku: String(variant.sku), product_id: String(variant.parent_id), variant_id: String(variant.id) });
      }
    }
  });
  return out;
}

export function exportCsv(rows: readonly { sku: string; price: number; quantity_min?: number }[]): string {
  return `${['sku,price,min_qty', ...rows.map((r) => `${r.sku},${r.price.toFixed(2)},${r.quantity_min ?? ''}`)].join('\n')}\n`;
}
