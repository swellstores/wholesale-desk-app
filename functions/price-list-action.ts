// Record actions on a price list (content/price-lists.json):
// - apply: queue the price list (page 1); price-list-run then processes it a page at a time;
// - import_csv: the saved Import CSV lines (sku,price[,min_qty]) → the overrides, SKUs resolved to products/variants;
// - export_csv: this group's current rows on products and variants → Export CSV.
import { catalogBySku, exportCsv, exportRows, MAX_EXPORT, parsePriceCsv, priceListOf, type Override } from './lib/price-lists';
import { summarize } from './lib/quick-order';
import { PRICE_LISTS, isObj, isRecordId, type Obj } from './lib/util';
import { swellPut } from './lib/write';

export const config: SwellConfig = {
  description: 'Group prices: Apply prices, Import CSV, Export CSV',
  action: true,
  timeout: 10000,
};

const STALE_MS = 15 * 60 * 1000; // a run that hasn't moved for this long may be started again
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const lineOf = (text: string) => Number(/^Line (\d+)/.exec(text)?.[1] ?? 0);

// a thrown 400 shows in the dashboard as an error, a returned message as a notice
function fail(message: string, status = 400): never {
  throw new SwellError(message, { status });
}

export default async function (req: SwellRequest) {
  const action = req.data.$action;
  const id = action?.record_id;
  if (!isRecordId(id)) fail('Open a price list first.');
  const record = await req.swell.get(`${PRICE_LISTS}/${id}`);
  if (!isObj(record) || !record.id) fail('This price list doesn\'t exist any more.', 404);
  const list = priceListOf(record);
  if (!list.group) fail('Enter the customer group ID and save, then try again.');
  const path = `${PRICE_LISTS}/${id}`;

  switch (action?.id) {
    case 'apply':
      return apply(req.swell, path, record, list.group);
    case 'import_csv':
      return importCsv(req.swell, path, record);
    case 'export_csv':
      return exportGroup(req.swell, path, list.group);
    default:
      fail('This action isn\'t one of Apply prices, Import CSV or Export CSV.');
  }
}

async function apply(swell: SwellAPI, path: string, record: Obj, group: string) {
  const running = record.status === 'queued' || record.status === 'running';
  const updated = Date.parse(String(record.date_updated ?? ''));
  if (running && Number.isFinite(updated) && Date.now() - updated < STALE_MS) {
    return { message: `The ${group} prices are already being applied (next page ${record.page ?? 1}). Progress shows on this page.` };
  }
  // a run stopped while queued: step off queued first, so queueing it again is a change that starts a run
  if (record.status === 'queued') await swellPut(swell, path, { status: 'idle' });
  await swellPut(swell, path, { status: 'queued', page: 1, applied_count: 0, error: null });
  return { message: `Applying the ${group} prices to your products in the background, 50 at a time. Progress shows on this page.` };
}

async function importCsv(swell: SwellAPI, path: string, record: Obj) {
  const { rows, errors } = parsePriceCsv(record.import_csv);
  if (!rows.length) {
    fail(errors.length ? `Nothing imported. ${summarize(errors)}` : 'Paste lines of sku,price[,min_qty] into Import CSV and save, then choose Import CSV.');
  }
  const catalog = await catalogBySku(swell, rows.map((r) => r.sku));
  const overrides: Override[] = [];
  const skipped = [...errors];
  for (const r of rows) {
    const hit = catalog.get(r.sku.toLowerCase());
    if (!hit) {
      skipped.push(`Line ${r.line}: ${r.sku} isn't in the catalog`);
      continue;
    }
    overrides.push({ sku: hit.sku, product_id: hit.product_id, ...(hit.variant_id ? { variant_id: hit.variant_id } : {}), price: r.price, ...(r.quantity_min ? { quantity_min: r.quantity_min } : {}) });
  }
  skipped.sort((a, b) => lineOf(a) - lineOf(b));
  if (!overrides.length) fail(`Nothing imported. ${summarize(skipped)}`);

  await swellPut(swell, path, { $set: { overrides } }); // replaces the list (arrays merge by position otherwise)
  const skus = new Set(overrides.map((o) => (o.sku as string).toLowerCase())).size;
  const skippedText = skipped.length ? ` Skipped ${plural(skipped.length, 'line')}: ${summarize(skipped)}` : '';
  return { message: `Imported ${plural(overrides.length, 'price')} for ${plural(skus, 'SKU')}.${skippedText} Choose Apply prices to update your products.` };
}

async function exportGroup(swell: SwellAPI, path: string, group: string) {
  const { rows, withoutSku, truncated } = await exportRows(swell, group);
  await swellPut(swell, path, { export_csv: exportCsv(rows) });
  const notes = [
    truncated ? `only the first ${Math.min(rows.length, MAX_EXPORT)} rows fit` : '',
    withoutSku ? `${plural(withoutSku, 'product')} without a SKU left out` : '',
  ].filter(Boolean);
  return { message: `Exported ${plural(rows.length, 'row')} of ${group} prices to Export CSV${notes.length ? ` (${notes.join('; ')})` : ''}.` };
}
