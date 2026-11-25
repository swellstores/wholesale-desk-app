// Quote totals and dates, before a quote is saved (created or updated):
// - item_count, total_requested and total from the lines, when the lines are written;
// - date_quoted now and date_expires valid_days later (unless the write gives one), when the status becomes quoted.
// Re-entrancy: it only returns values to merge into the save and never writes, so it can't trigger itself; a write
// from another function (accept, decline, the daily expiry) runs it again, and it recomputes the same values.
import { becomesQuoted, quoteTotals, quotedDates } from './lib/quotes';
import { loadSettings, readSettings } from './lib/settings';
import { errorText, isObj, type Obj } from './lib/util';

export const config: SwellConfig = {
  description: 'Quote totals, and the quoted and expiry dates',
  model: {
    events: ['apps/wholesale_desk/quotes/before:quote.created', 'apps/wholesale_desk/quotes/before:quote.updated'],
  },
};

export default async function (req: SwellRequest) {
  const data = req.data;
  const created = !isObj(data.$record); // $record (the quote before the write) is there on updates only
  const changes: Obj = {};

  // on an update, data holds the written fields only: totals change when the lines do
  if (created || 'items' in data) Object.assign(changes, quoteTotals(data.items));

  if (becomesQuoted(data)) {
    const settings = await loadSettings(req.swell).catch((err) => {
      console.error(`wholesale: quote-totals: settings not read, ${readSettings({}).quotes.valid_days} days used: ${errorText(err)}`);
      return readSettings({});
    });
    Object.assign(changes, quotedDates(data, settings.quotes.valid_days));
  }

  return Object.keys(changes).length ? changes : undefined;
}
