import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { post as lists } from '../../functions/storefront-lists';
import { MAX_LISTS } from '../../functions/lib/lists';
import { buyerLists, listAction } from '../../frontend/lib/storefront';
import { bridgeBody, buyerDb, fakeSwell, ids, requestFor, settingsWith, type Rec } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const LISTS = 'apps/wholesale_desk/lists';
const OTHER_COMPANY = 'd00000000000000000000002';
const L1 = 'f00000000000000000000001';
const L2 = 'f00000000000000000000002';
const L3 = 'f00000000000000000000003';
const session = { account_id: ids.account };

const catalog = (): Record<string, Rec[]> => ({
  ...buyerDb({ account: { first_name: 'Maya', last_name: 'Chen' } }),
  products: [
    { id: 'p00000000000000000000001', sku: 'ESP-HOUSE-1K', name: 'House espresso', active: true, quantity_min: 6, quantity_inc: 6 },
    { id: 'p00000000000000000000002', sku: 'CUP-12', name: 'Cups 12 oz', active: true },
    { id: 'p00000000000000000000004', sku: 'TEE', name: 'Tee', active: true, options: [{ name: 'Size', variant: true }] },
    { id: 'p00000000000000000000005', sku: 'GONE-1', name: 'Gone', active: true, stock_tracking: true, stock_status: 'out_of_stock' },
    { id: 'p00000000000000000000008', sku: 'DISC-1', name: 'Disc', active: true, stock_tracking: true, stock_status: 'discontinued' },
  ],
  [LISTS]: [
    { id: L1, company_id: ids.company, name: 'weekly order', lines: [{ sku: 'CUP-12', name: 'Cups 12 oz', quantity: 4 }, { sku: 'GONE-1', name: '', quantity: 2 }], updated_by_name: 'Pat', date_updated: '2026-12-10T09:00:00.000Z' },
    { id: L2, company_id: ids.company, name: 'Kiosk', lines: [{ sku: 'ESP-HOUSE-1K', name: 'House espresso', quantity: 6 }], updated_by_name: 'Maya', date_updated: '2026-12-03T09:00:00.000Z' },
    { id: L3, company_id: OTHER_COMPANY, name: 'Not yours', lines: [{ sku: 'CUP-12', name: 'Cups 12 oz', quantity: 1 }] },
  ],
});
const call = (id: string, input: Rec = {}) => lists(requestFor(fakeOf(), bridgeBody('action', id, input), session));
let fake = fakeSwell();
const fakeOf = () => fake;
beforeEach(() => {
  fake = fakeSwell({ settings: settingsWith(), db: catalog() });
});

describe('the lists data', () => {
  it('the buyer\'s company\'s lists by name, as summaries; nothing for anyone else', async () => {
    expect(await lists(requestFor(fake, bridgeBody('data', 'lists'), session))).toEqual({
      approved: true,
      company: 'Harbor Street Café',
      lists: [
        { id: L2, name: 'Kiosk', line_count: 1, unit_count: 6, date_updated: expect.any(String), updated_by: 'Maya' },
        { id: L1, name: 'weekly order', line_count: 2, unit_count: 6, date_updated: expect.any(String), updated_by: 'Pat' },
      ],
      max_lists: 50,
      max_lines: 100,
    });
    expect(await lists(requestFor(fake, bridgeBody('data', 'lists')))).toEqual({ approved: false });
  });

  it('the block\'s lists carry their lines', async () => {
    const context = { appId: 'wholesale_desk', accountId: ids.account } as never;
    const data = await buyerLists(fake.swell as never, context) as Rec;
    expect(data.lists[1].lines).toEqual([{ sku: 'CUP-12', name: 'Cups 12 oz', quantity: 4 }, { sku: 'GONE-1', name: '', quantity: 2 }]);
    expect(await buyerLists(fake.swell as never, { appId: 'wholesale_desk' } as never)).toEqual({ approved: false, signed_in: false });
  });
});

describe('save_list', () => {
  it('a new list for the company: quantities rounded up to case sizes, out of stock kept', async () => {
    const answer = await call('save_list', { name: ' Saturday market ', lines: 'esp-house-1k 4\nGONE-1, 3\n2 x CUP-12' });
    expect(answer).toEqual({ message: { text: 'Saved "Saturday market". Rounded up: esp-house-1k 4 → 6 (minimum 6).', tone: 'success' }, reload: true });
    const saved = fake.db[LISTS]!.find((l) => l.name === 'Saturday market')!;
    expect(saved).toMatchObject({
      company_id: ids.company, created_by: ids.account, updated_by: ids.account, updated_by_name: 'Maya',
      lines: [{ sku: 'esp-house-1k', name: 'House espresso', quantity: 6 }, { sku: 'GONE-1', name: '', quantity: 3 }, { sku: 'CUP-12', name: 'Cups 12 oz', quantity: 2 }],
    });
  });

  it('changes a list: its name and lines replaced', async () => {
    await call('save_list', { id: L1, name: 'Weekly order', lines: 'CUP-12 10' });
    expect(fake.find(LISTS, L1)).toMatchObject({ name: 'Weekly order', lines: [{ sku: 'CUP-12', quantity: 10 }], updated_by_name: 'Maya' });
    expect(fake.writes(`/${LISTS}/${L1}`)[0]!.data).toEqual({ $set: expect.objectContaining({ name: 'Weekly order' }) });
  });

  it('refuses SKUs the buyer can never order, line by line; nothing is saved', async () => {
    const answer = await call('save_list', { name: 'New', lines: 'NOPE-1 1\nDISC-1 1\nTEE 2\nCUP-12 1' });
    expect(answer).toEqual({ errors: { lines: 'NOPE-1 isn\'t in the catalog; DISC-1 is discontinued; TEE comes in options: use the SKU of the one you want.' } });
    expect(fake.db[LISTS]).toHaveLength(3);
  });

  it('the block gets the problems one by one, and the roundings, to word them', async () => {
    const context = { appId: 'wholesale_desk', accountId: ids.account } as never;
    const refused = await listAction(fake.swell as never, context, 'save', { name: 'New', lines: 'NOPE-1 1' }) as Rec;
    expect(refused.problems).toEqual([{ field: 'lines', code: 'qo_not_found', values: { sku: 'NOPE-1' }, text: 'NOPE-1 isn\'t in the catalog' }]);
    const saved = await listAction(fake.swell as never, context, 'save', { name: 'New', sku_1: 'ESP-HOUSE-1K', qty_1: 1 }) as Rec;
    expect(saved.rounding).toEqual([{ code: 'qo_round_min', values: { sku: 'ESP-HOUSE-1K', from: 1, to: 6, min: 6 }, text: 'ESP-HOUSE-1K 1 → 6 (minimum 6)' }]);
  });

  it('a name is required and unique in the company; lines are required; at most 50 lists', async () => {
    expect(await call('save_list', { name: '  ', lines: 'CUP-12 1' })).toEqual({ errors: { name: 'Enter a name for the list.' } });
    expect(await call('save_list', { name: 'KIOSK', lines: 'CUP-12 1' })).toEqual({ errors: { name: 'Your company already has a list named "KIOSK".' } });
    expect(await call('save_list', { id: L2, name: 'kiosk', lines: 'CUP-12 1' })).toMatchObject({ reload: true }); // its own name
    expect(await call('save_list', { name: 'Not yours', lines: 'CUP-12 1' })).toMatchObject({ reload: true }); // another company's
    expect(await call('save_list', { name: 'Empty', lines: '\n' })).toEqual({ errors: { lines: 'Enter at least one SKU and quantity.' } });
    fake.db[LISTS] = Array.from({ length: MAX_LISTS }, (_, i) => ({ id: `f1${String(i).padStart(22, '0')}`, company_id: ids.company, name: `List ${i}`, lines: [] }));
    expect(await call('save_list', { name: 'One more', lines: 'CUP-12 1' })).toEqual({ errors: { _form: 'Your company keeps 50 lists, the most it can. Delete one to save another.' } });
  });

  it('another company\'s list, or a deleted one, is refused', async () => {
    const gone = { errors: { _form: 'That list was deleted. Reload the page to see your company\'s lists.' } };
    expect(await call('save_list', { id: L3, name: 'Mine now', lines: 'CUP-12 1' })).toEqual(gone);
    expect(await call('delete_list', { id: L3 })).toEqual(gone);
    expect(await call('add_list', { id: L3 })).toEqual(gone);
    expect(await call('add_list', { id: 'f00000000000000000000009' })).toEqual(gone);
    expect(fake.find(LISTS, L3)).toMatchObject({ name: 'Not yours' });
  });

  it('refuses guests and customers who aren\'t approved buyers', async () => {
    expect(await lists(requestFor(fake, bridgeBody('action', 'save_list', { name: 'X', lines: 'CUP-12 1' })))).toEqual({ errors: { _form: 'Sign in to your account first.' } });
  });
});

describe('save_list from an order', () => {
  const O1 = 'e00000000000000000000001';
  const O2 = 'e00000000000000000000002';
  const item = (product: string, quantity: number, more: Rec = {}) => ({ product_id: product, quantity, ...more });
  beforeEach(() => {
    fake.db['products:variants'] = [{ id: 'v00000000000000000000001', parent_id: 'p00000000000000000000004', sku: 'TEE-M', name: 'M', active: true }];
    fake.db.products!.push({ id: 'p00000000000000000000009', name: 'Gift wrap', active: true });
    fake.db.orders = [
      {
        id: O1, number: '1042', account_id: ids.account, items: [
          item('p00000000000000000000001', 4, { product_name: 'House espresso' }),
          item('p00000000000000000000002', 2),
          item('p00000000000000000000002', 3),
          item('p00000000000000000000005', 1),
          item('p00000000000000000000008', 1),
          item('p00000000000000000000009', 1, { product_name: 'Gift wrap' }),
        ],
      },
      { id: O2, number: '1043', account_id: 'a00000000000000000000099', items: [item('p00000000000000000000002', 1)] },
    ];
  });

  it('one of the buyer\'s orders as a new list: SKUs merged, out of stock kept, the rest left out and named', async () => {
    const context = { appId: 'wholesale_desk', accountId: ids.account } as never;
    const answer = await listAction(fake.swell as never, context, 'save', { order_id: O1, name: 'Order 1042', id: L1 }) as Rec;
    expect(answer).toMatchObject({
      message: { text: 'Saved "Order 1042". Rounded up: ESP-HOUSE-1K 4 → 6 (minimum 6). Left out: DISC-1 is discontinued; Gift wrap has no SKU.', tone: 'info' },
      left_out: [
        { code: 'qo_discontinued', values: { sku: 'DISC-1' }, text: 'DISC-1 is discontinued' },
        { code: 'qo_no_sku', values: { name: 'Gift wrap' }, text: 'Gift wrap has no SKU' },
      ],
    });
    const saved = fake.db[LISTS]!.find((l) => l.name === 'Order 1042')!;
    expect(saved.lines).toEqual([
      { sku: 'ESP-HOUSE-1K', name: 'House espresso', quantity: 6 },
      { sku: 'CUP-12', name: 'Cups 12 oz', quantity: 5 },
      { sku: 'GONE-1', name: '', quantity: 1 },
    ]);
    expect(fake.find(LISTS, L1)).toMatchObject({ name: 'weekly order' }); // always a new list
  });

  it('the action: named for the order when no name is given; a variant by its own SKU', async () => {
    fake.db.orders![0]!.items = [item('p00000000000000000000004', 2, { variant_id: 'v00000000000000000000001' })];
    const answer = await call('save_list', { order_id: O1 });
    expect(answer).toMatchObject({ message: { text: 'Saved "Order 1042".', tone: 'success' }, reload: true });
    expect(fake.db[LISTS]!.find((l) => l.name === 'Order 1042')!.lines).toEqual([{ sku: 'TEE-M', name: expect.any(String), quantity: 2 }]);
  });

  it('refuses another account\'s order, a name already taken, and an order with nothing to keep', async () => {
    expect(await call('save_list', { order_id: O2, name: 'Theirs' })).toEqual({ errors: { _form: 'That order isn\'t one of yours.' } });
    expect(await call('save_list', { order_id: 'nope', name: 'X' })).toEqual({ errors: { _form: 'That order isn\'t one of yours.' } });
    expect(await call('save_list', { order_id: O1, name: 'kiosk' })).toEqual({ errors: { name: 'Your company already has a list named "kiosk".' } });
    fake.db.orders![0]!.items = [item('p00000000000000000000009', 1, { product_name: 'Gift wrap' })];
    expect(await call('save_list', { order_id: O1 })).toEqual({ errors: { _form: 'Nothing on this order can be saved as a list: Gift wrap has no SKU.' } });
    expect(fake.db[LISTS]).toHaveLength(3);
  });
});

describe('add_list and delete_list', () => {
  it('add_list: the lines that can be added go to the cart; the message names the rest', async () => {
    expect(await call('add_list', { id: L1 })).toEqual({
      cart_add: [{ product_id: 'p00000000000000000000002', quantity: 4 }],
      message: { text: 'Added 1 line from "weekly order" to your cart. Not added: GONE-1 is out of stock.', tone: 'info' },
    });
    expect(fake.writes()).toEqual([]); // the shopper's cart is the host's to change
  });

  it('add_list: nothing addable is refused', async () => {
    fake.db[LISTS]![0]!.lines = [{ sku: 'GONE-1', quantity: 2 }];
    expect(await call('add_list', { id: L1 })).toEqual({ errors: { _form: 'Nothing on "weekly order" can be added to your cart: GONE-1 is out of stock.' } });
  });

  it('the block\'s check: the list checked as quick order checks its rows', async () => {
    const context = { appId: 'wholesale_desk', accountId: ids.account } as never;
    const check = await listAction(fake.swell as never, context, 'check', { id: L1 }) as Rec;
    expect(check).toMatchObject({
      name: 'weekly order',
      lines: [{ product_id: 'p00000000000000000000002', quantity: 4 }],
      problems: [{ code: 'qo_out_of_stock', values: { sku: 'GONE-1' } }],
    });
  });

  it('delete_list: gone for the whole company', async () => {
    expect(await call('delete_list', { id: L2 })).toEqual({ message: { text: 'Deleted "Kiosk".', tone: 'success' }, reload: true });
    expect(fake.find(LISTS, L2)).toBeNull();
  });
});
