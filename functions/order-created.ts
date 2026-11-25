// An order from a quote's checkout cart (order-guard copied $app.wholesale.quote_id after checking the quote is the
// account's and the cart its own): the quote becomes ordered, with the order's id and number.
import { wholesaleOf } from './lib/accounts';
import { QUOTES, isObj, isRecordId } from './lib/util';
import { swellPut } from './lib/write';

export const config: SwellConfig = {
  description: 'Marks the quote an order came from as ordered',
  model: {
    events: ['order.created'],
    // `$ne: null` rather than `$exists: true`: Swell's condition matcher walks a dotted path to null when $app or
    // $app.wholesale is missing, and $exists counts null as existing
    conditions: { '$app.wholesale.quote_id': { $ne: null } },
  },
};

export default async function (req: SwellRequest) {
  const order = req.data;
  const quoteId = wholesaleOf(order).quote_id;
  if (!isRecordId(quoteId) || !order.id) return;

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
