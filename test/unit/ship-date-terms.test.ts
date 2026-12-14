// Payment terms counted from the first shipment (Payment terms › Count net days from): the checkout guard leaves the
// due date for the shipment hook, which sets it once; until then the order isn't due anywhere.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import orderGuard from '../../functions/order-guard';
import shipmentTerms, { config } from '../../functions/shipment-terms';
import { termsData } from '../../functions/lib/companies';
import { readSettings } from '../../functions/lib/settings';
import { invoicesPage } from '../../functions/lib/pages';
import { invoiceHtml } from '../../frontend/lib/invoice-page';
import { buyerDb, fakeSwell, ids, requestFor, settingsWith, type Rec } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-13T15:00:00.000Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const fromShipment = settingsWith({ terms: { due_from: 'shipment' } });
const checkout = (over: Rec = {}) => ({
  cart_id: ids.cart, account_id: ids.account, guest: false, currency: 'USD', sub_total: 800, grand_total: 820,
  billing: { method: 'net_terms' }, metadata: {}, items: [{ product_id: 'p1', quantity: 2, delivery: 'shipment' }], ...over,
});
const guard = (data: Rec, settings: Rec) => orderGuard(requestFor(fakeSwell({ settings, db: buyerDb() }), data));
const O1 = 'e00000000000000000000001';
const onTerms = (app: Rec = {}) => ({
  id: O1, number: '1042', account_id: ids.account, grand_total: 820, payment_balance: -820, paid: false, canceled: false, currency: 'USD',
  $app: { wholesale_desk: { terms: true, company_id: ids.company, net_days: 30, due_from: 'shipment', ...app } },
});
const ship = (fake: ReturnType<typeof fakeSwell>, shipment: Rec) => shipmentTerms(requestFor(fake, { order_id: O1, date_created: '2026-11-20T10:00:00.000Z', ...shipment }));

describe('terms from the first shipment', () => {
  it('the setting: the order date unless the first shipment is chosen', () => {
    expect(readSettings(settingsWith()).terms.due_from).toBe('order');
    expect(readSettings(fromShipment).terms.due_from).toBe('shipment');
    expect(readSettings(settingsWith({ terms: { due_from: 'whenever' } })).terms.due_from).toBe('order');
  });

  it('the checkout guard leaves the due date for the shipment; nothing to ship counts from the order date', async () => {
    expect(await guard(checkout(), fromShipment)).toEqual({ $app: { wholesale_desk: { company_id: ids.company, terms: true, net_days: 30, due_from: 'shipment' } } });
    expect(await guard(checkout({ items: [], shipment_delivery: true }), fromShipment)).toMatchObject({ $app: { wholesale_desk: { due_from: 'shipment' } } });
    const digital = await guard(checkout({ items: [{ product_id: 'p1', quantity: 1, delivery: null }] }), fromShipment) as Rec;
    expect(digital.$app.wholesale_desk).toMatchObject({ net_days: 30, date_due: '2026-12-13T15:00:00.000Z' });
    expect(digital.$app.wholesale_desk.due_from).toBeUndefined();
    expect(await guard(checkout(), settingsWith())).toMatchObject({ $app: { wholesale_desk: { date_due: '2026-12-13T15:00:00.000Z' } } });
  });

  it('the first shipment sets the due date: its date plus the net days; later shipments change nothing', async () => {
    expect(config.model).toMatchObject({ events: ['shipment.created', 'shipment.updated'], conditions: { draft: { $ne: true }, canceled: { $ne: true } } });
    const fake = fakeSwell({ db: { orders: [onTerms()] } });
    await ship(fake, {});
    expect(fake.find('orders', O1)!.$app.wholesale_desk).toMatchObject({ date_due: '2026-12-20T10:00:00.000Z', due_from: 'shipment' });
    await ship(fake, { date_created: '2026-11-25T10:00:00.000Z' });
    expect(fake.find('orders', O1)!.$app.wholesale_desk.date_due).toBe('2026-12-20T10:00:00.000Z');
    expect(fake.writes(`/orders/${O1}`)).toHaveLength(1);
  });

  it('leaves other orders alone: counted from the order date, not on terms, a draft shipment', async () => {
    const fake = fakeSwell({ db: { orders: [onTerms({ due_from: 'order', date_due: '2026-12-01T00:00:00.000Z' })] } });
    await ship(fake, {});
    fake.db.orders![0]!.$app = { wholesale_desk: { company_id: ids.company } };
    await ship(fake, {});
    fake.db.orders![0] = onTerms();
    await ship(fake, { draft: true });
    await ship(fake, { order_id: 'nope' });
    expect(fake.writes(`/orders/${O1}`)).toHaveLength(0);
  });

  it('until it ships: no due date, not overdue, and shown as "30 days after shipping"', () => {
    const store = { currency: 'USD', locale: 'en-US' } as never;
    const db = buyerDb();
    const data = termsData(db.accounts![0]!, Object.values(db).flat().find((r) => r.id === ids.company)!, readSettings(settingsWith()), [onTerms()], store);
    expect(data.open_orders![0]).toMatchObject({ date_due: null, due_after_shipping: 30, overdue: false });
    expect((invoicesPage(data, 'en-US') as { items: Rec[] }).items[0]!.text).toBe('Due 30 days after shipping');
    const html = invoiceHtml({
      store: { name: 'Harbor Roasters', remit_to: '', how_to_pay: '' }, invoice_number: 'INV-1042',
      order: { number: '1042', currency: 'USD', date_created: '2026-11-13T15:00:00.000Z', items: [], grand_total: 820 },
      company: 'Harbor', po_number: null, quote_number: null, date_due: null, due_after_shipping: 30, owed: 820, paid: false,
    } as never);
    expect(html).toContain('30 days after shipping');
    expect(html).toContain('Open');
  });
});
