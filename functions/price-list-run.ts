// Apply prices, one page per run: after Apply prices sets a price list queued (page 1), each run processes one page of
// 50 products (active, in the list's categories when it has any), rewriting only this group's rows in their native
// price rules, then writes the next page (running) or done. That write is the next run's trigger.
// Never loops forever: it runs only while the status is queued or running (done and failed stop it), only for the
// writes that move the run on (status or page changed: a merchant's edit mid-run doesn't run a page twice), every run
// moves the page on or ends, and it fails after MAX_PAGES.
import { applyPage, priceListOf, RUN_PAGE } from './lib/price-lists';
import { PRICE_LISTS, errorText, isNum, isObj, isRecordId } from './lib/util';
import { swellPut } from './lib/write';

export const config: SwellConfig = {
  description: 'Group prices: applies a price list to a page of products per run',
  model: {
    events: ['apps/wholesale_desk/price-lists/price-list.updated'],
    conditions: { status: { $in: ['queued', 'running'] } },
  },
  timeout: 10000,
};

const MAX_PAGES = 2000; // 100,000 products

export default async function (req: SwellRequest) {
  const record = req.data; // the price list as stored now
  if (!isRecordId(record.id) || (record.status !== 'queued' && record.status !== 'running')) return;
  const changed = isObj(record.$event?.data) ? record.$event.data : {};
  if (!('status' in changed) && !('page' in changed)) return;

  const path = `${PRICE_LISTS}/${record.id}`;
  const page = isNum(record.page) && record.page >= 1 ? Math.floor(record.page) : 1;
  const applied = isNum(record.applied_count) && record.applied_count >= 0 ? record.applied_count : 0;
  try {
    const list = priceListOf(record);
    if (!list.group) throw new Error('The price list has no customer group.');
    if (page > MAX_PAGES) throw new Error(`Stopped after ${MAX_PAGES} pages of ${RUN_PAGE} products.`);
    const result = await applyPage(req.swell, list, page);
    const last = result.count < RUN_PAGE || (result.total !== null && page * RUN_PAGE >= result.total);
    const error = result.failed ? `${result.failed} product(s) on page ${page} not updated, e.g. ${result.firstError}` : null;
    await swellPut(req.swell, path, {
      status: last ? 'done' : 'running',
      page: page + 1,
      applied_count: applied + result.applied,
      ...(last ? { date_applied: new Date().toISOString() } : {}),
      // a product failure is kept (an earlier page's too) until the next Apply prices clears it
      ...(error ? { error } : {}),
    });
  } catch (err) {
    console.error(`wholesale: price list ${record.id}: page ${page} failed: ${errorText(err)}`);
    await swellPut(req.swell, path, { status: 'failed', error: errorText(err) });
  }
}
