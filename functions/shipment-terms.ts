// Terms counted from the first shipment (Payment terms › Count net days from: The first shipment): when an order on
// such terms gets its first shipment, the order's due date becomes the shipment's date plus its net days. Until
// then the order has no due date, so it isn't due, overdue or reminded. A later shipment changes nothing.
import { dueAfterShipping, dueDate, wholesaleOf } from './lib/companies';
import { errorText, isObj, isRecordId } from './lib/util';
import { swellPut } from './lib/write';

export const config: SwellConfig = {
  description: 'Payment terms from the first shipment: sets the order\'s due date',
  model: {
    events: ['shipment.created', 'shipment.updated'],
    // a draft or canceled shipment hasn't shipped
    conditions: { draft: { $ne: true }, canceled: { $ne: true } },
  },
};

export default async function (req: SwellRequest) {
  const shipment = req.data;
  if (!isRecordId(shipment.order_id) || shipment.draft === true || shipment.canceled === true) return;
  const order = await req.swell.get(`/orders/${shipment.order_id}`);
  if (!isObj(order) || !order.id) return;
  const netDays = dueAfterShipping(wholesaleOf(order));
  if (netDays === null) return;
  const shipped = typeof shipment.date_created === 'string' && Number.isFinite(Date.parse(shipment.date_created)) ? Date.parse(shipment.date_created) : Date.now();
  try {
    await swellPut(req.swell, `/orders/${order.id}`, req.appValues({ date_due: dueDate(netDays, shipped) }));
  } catch (err) {
    console.error(`wholesale: order ${order.id}: due date not set from its shipment: ${errorText(err)}`);
    throw err;
  }
}
