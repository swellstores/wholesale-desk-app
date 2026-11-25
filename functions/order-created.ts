// After an order is placed by an approved buyer (order-guard copied $app.wholesale_desk.company_id):
// - on terms: the order gets its invoice number (the invoice prefix and the order number, which Swell assigns only
//   once the order exists);
// - from a quote's checkout (order-guard proved the quote): the quote becomes ordered, with the order's id and number.
import { invoiceNumber, wholesaleOf } from './lib/companies';
import { loadSettings } from './lib/settings';
import { QUOTES, errorText, isObj, isRecordId } from './lib/util';
import { swellPut } from './lib/write';

export const config: SwellConfig = {
  description: 'An approved buyer\'s order: its invoice number when on terms, and its quote marked as ordered',
  model: {
    events: ['order.created'],
    // `$ne: null` rather than `$exists: true`: Swell's condition matcher walks a dotted path to null when $app or
    // $app.wholesale_desk is missing, and $exists counts null as existing
    conditions: { '$app.wholesale_desk.company_id': { $ne: null } },
  },
};

export default async function (req: SwellRequest) {
  const order = req.data;
  if (!order.id) return;
  const w = wholesaleOf(order);

  if (w.terms === true && !w.invoice_number && order.number) {
    try {
      const { terms } = await loadSettings(req.swell);
      const number = invoiceNumber(terms.invoice_prefix, order.number);
      if (number) await swellPut(req.swell, `/orders/${order.id}`, req.appValues({ invoice_number: number }));
    } catch (err) {
      console.error(`wholesale: order ${order.id}: invoice number not set: ${errorText(err)}`);
    }
  }

  const quoteId = w.quote_id;
  if (!isRecordId(quoteId)) return;
  const quote = await req.swell.get(`${QUOTES}/${quoteId}`);
  if (!isObj(quote) || !quote.id || String(quote.account_id) !== String(order.account_id)) {
    console.warn(`wholesale: order ${order.id} names quote ${quoteId}, which isn't its account's: left alone`);
    return;
  }
  if (quote.status === 'ordered' && String(quote.order_id ?? '') === String(order.id)) return; // done already (a retried delivery)

  await swellPut(req.swell, `${QUOTES}/${quote.id}`, {
    status: 'ordered',
    order_id: String(order.id),
    ...(order.number ? { order_number: String(order.number) } : {}),
  });
}
