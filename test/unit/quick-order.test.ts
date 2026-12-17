import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cartLinesOf, checkQuickOrder, errorsOf, parseLine, parseQuickOrder, resolveSkus, roundingSaid, roundingText, roundQuantity, summarize, unbuyable } from '../../functions/lib/quick-order';
import { post as quickOrder } from '../../functions/storefront-quick-order';
import { bridgeBody, buyerDb, fakeSwell, ids, requestFor, settingsWith, type Rec } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('the line parser', () => {
  it('reads "SKU qty", "SKU,qty", "SKU;qty", "SKU<tab>qty", "qty x SKU" and a SKU alone', () => {
    expect(parseLine('ESP-1 4')).toEqual({ sku: 'ESP-1', qty: '4' });
    expect(parseLine('ESP-1,4')).toEqual({ sku: 'ESP-1', qty: '4' });
    expect(parseLine('ESP-1 , 4')).toEqual({ sku: 'ESP-1', qty: '4' });
    expect(parseLine('ESP-1;4')).toEqual({ sku: 'ESP-1', qty: '4' });
    expect(parseLine('ESP-1\t4')).toEqual({ sku: 'ESP-1', qty: '4' });
    expect(parseLine('ESP-1\t4\t\t')).toEqual({ sku: 'ESP-1', qty: '4' }); // trailing spreadsheet cells
    expect(parseLine('4 x ESP-1')).toEqual({ sku: 'ESP-1', qty: '4' });
    expect(parseLine('4x ESP-1')).toEqual({ sku: 'ESP-1', qty: '4' });
    expect(parseLine('12 × CUP-12')).toEqual({ sku: 'CUP-12', qty: '12' });
    expect(parseLine('ESP-1')).toEqual({ sku: 'ESP-1', qty: '' });
    expect(parseLine('ESP-1,')).toEqual({ sku: 'ESP-1', qty: '' });
    expect(parseLine('4XL-TEE 2')).toEqual({ sku: '4XL-TEE', qty: '2' }); // not "4 x L-TEE"
    expect(parseLine('ESP-1 4 cases')).toBeNull();
    expect(parseLine('a,b,c')).toBeNull();
  });

  it('merges rows and pasted lines (identical SKUs in any case), skips blank lines, an empty quantity is 1', () => {
    const { entries, problems } = parseQuickOrder({
      sku_1: 'ESP-1', qty_1: 2,
      sku_2: 'CUP-12', // no quantity: 1
      qty_3: 5, // a quantity without a SKU is ignored
      lines: 'esp-1 3\n\n  \nOAT-B-12;10\r\n4 x cup-12\nTEA-9',
    });
    expect(problems).toEqual([]);
    expect(entries).toEqual([
      { sku: 'ESP-1', key: 'esp-1', quantity: 5, field: 'sku_1' },
      { sku: 'CUP-12', key: 'cup-12', quantity: 5, field: 'sku_2' },
      { sku: 'OAT-B-12', key: 'oat-b-12', quantity: 10, field: 'lines' },
      { sku: 'TEA-9', key: 'tea-9', quantity: 1, field: 'lines' },
    ]);
  });

  it('refuses bad quantities and SKUs, on the row or on lines', () => {
    const { problems } = parseQuickOrder({
      sku_1: 'ESP-1', qty_1: 0,
      sku_2: 'CUP 12', qty_2: 1,
      sku_3: 'OAT', qty_3: 2.5,
      lines: 'TEA-1 10000\nTEA-2 abc\nTEA-3 1 2\nTEA 4 -1',
    });
    // each problem as a word of the block's (code and values) and its English
    expect(problems).toEqual([
      { field: 'sku_1', code: 'qo_bad_qty', values: { sku: 'ESP-1' }, text: 'ESP-1: enter a quantity from 1 to 9999' },
      { field: 'sku_2', code: 'qo_not_sku', values: { sku: 'CUP 12' }, text: '"CUP 12" isn\'t a SKU' },
      { field: 'sku_3', code: 'qo_bad_qty', values: { sku: 'OAT' }, text: 'OAT: enter a quantity from 1 to 9999' },
      { field: 'lines', code: 'qo_line_bad_qty', values: { line: 1 }, text: 'Line 1: enter a quantity from 1 to 9999' },
      { field: 'lines', code: 'qo_line_bad_qty', values: { line: 2 }, text: 'Line 2: enter a quantity from 1 to 9999' },
      { field: 'lines', code: 'qo_line_unreadable', values: { line: 3 }, text: 'Line 3: use a SKU and a quantity' },
      { field: 'lines', code: 'qo_line_unreadable', values: { line: 4 }, text: 'Line 4: use a SKU and a quantity' },
    ]);
    expect(parseQuickOrder({ lines: 'x\n"A B" 2 3\nBAD^SKU 2' }).problems.map((p) => [p.code, p.values])).toEqual([
      ['qo_line_unreadable', { line: 2 }],
      ['qo_line_not_sku', { line: 3, sku: 'BAD^SKU' }],
    ]);
  });

  it('refuses a merged quantity over 9999 and more than 100 distinct SKUs', () => {
    expect(parseQuickOrder({ lines: 'ESP-1 9000\nesp-1 1000' }).problems).toEqual([
      { field: 'lines', code: 'qo_total_qty', values: { sku: 'ESP-1' }, text: 'ESP-1: enter a quantity from 1 to 9999 (all lines together)' },
    ]);
    const lines = Array.from({ length: 101 }, (_, i) => `SKU-${i} 1`).join('\n');
    expect(parseQuickOrder({ lines })).toEqual({
      entries: [],
      problems: [{ field: 'lines', code: 'qo_too_many', values: { max: 100, count: 101 }, text: 'Enter at most 100 different SKUs at a time (you entered 101)' }],
    });
    expect(parseQuickOrder({ lines: Array.from({ length: 100 }, (_, i) => `SKU-${i} 1`).join('\n') }).entries).toHaveLength(100);
  });

  it('summarizes at most 3 problems by name, within 300 characters', () => {
    expect(summarize(['a', 'b'])).toBe('a; b.');
    expect(summarize(['a', 'b', 'c', 'd', 'e', 'f', 'g'])).toBe('a; b; c; and 4 more.');
    expect(summarize(['x'.repeat(200), 'y'.repeat(200)]).length).toBeLessThanOrEqual(300);
    expect(errorsOf([{ field: 'lines', text: 'A' }, { field: 'sku_2', text: 'B' }, { field: 'lines', text: 'C' }])).toEqual({ lines: 'A; C.', sku_2: 'B.' });
  });

  it('rounds up to the minimum, then to a multiple of the case size, as Swell\'s cart does', () => {
    expect(roundQuantity(3, 0, 0)).toBe(3);
    expect(roundQuantity(3, 6, 0)).toBe(6);
    expect(roundQuantity(7, 0, 6)).toBe(12);
    expect(roundQuantity(12, 0, 6)).toBe(12);
    expect(roundQuantity(2, 10, 4)).toBe(12); // min 10, then case of 4
  });
});

// A small catalog: products, variants
const catalog = (): Record<string, Rec[]> => ({
  ...buyerDb(),
  products: [
    { id: 'p00000000000000000000001', sku: 'ESP-HOUSE-1K', name: 'House espresso', active: true, quantity_min: 6, quantity_inc: 6 },
    { id: 'p00000000000000000000002', sku: 'CUP-12', name: 'Cups 12 oz', active: true },
    { id: 'p00000000000000000000003', sku: 'OLD-1', name: 'Old', active: false },
    { id: 'p00000000000000000000004', sku: 'TEE', name: 'Tee', active: true, options: [{ name: 'Size', variant: true }] },
    { id: 'p00000000000000000000005', sku: 'GONE-1', name: 'Gone', active: true, stock_tracking: true, stock_status: 'out_of_stock' },
    { id: 'p00000000000000000000006', sku: 'BACK-1', name: 'Back', active: true, stock_tracking: true, stock_status: 'backorder' },
    { id: 'p00000000000000000000007', sku: 'SUB-1', name: 'Club', active: true, purchase_options: { subscription: { active: true, plans: [{ price: 9 }] } } },
    { id: 'p00000000000000000000008', sku: 'DISC-1', name: 'Disc', active: true, stock_tracking: true, stock_status: 'discontinued' },
    { id: 'p00000000000000000000009', sku: 'ANY-1', name: 'Any', active: true, stock_tracking: true, stock_status: 'out_of_stock', stock_purchasable: true },
  ],
  'products:variants': [
    { id: 'v00000000000000000000001', sku: 'TEE-S', name: 'S', parent_id: 'p00000000000000000000004', active: true },
    { id: 'v00000000000000000000002', sku: 'TEE-XXL', name: 'XXL', parent_id: 'p00000000000000000000004', active: false },
  ],
});

describe('SKU resolution', () => {
  it('stock and purchase options as Swell\'s checkout sees them', () => {
    expect(unbuyable({ stock_tracking: true, stock_status: 'out_of_stock' }, 'trade')).toBe('qo_out_of_stock');
    expect(unbuyable({ stock_tracking: true, stock_status: 'out_of_stock', stock_purchasable: true }, 'trade')).toBeNull();
    expect(unbuyable({ stock_tracking: false, stock_status: 'out_of_stock' }, 'trade')).toBeNull();
    expect(unbuyable({ stock_tracking: true, stock_status: 'preorder' }, 'trade')).toBeNull();
    expect(unbuyable({ purchase_options: { standard: { active: true, price: 5 } } }, 'trade')).toBeNull();
    expect(unbuyable({ purchase_options: { standard: { price: 5 } } }, 'trade')).toBeNull();
    expect(unbuyable({ purchase_options: { standard: { active: false }, subscription: { active: true } } }, 'trade')).toBe('qo_subscription_only');
    expect(unbuyable({ stock_tracking: true, stock_status: 'discontinued' }, 'trade')).toBe('qo_discontinued');
  });

  it('resolves products and variants case-insensitively in at most 3 reads, and explains the rest', async () => {
    const fake = fakeSwell({ db: catalog() });
    const skus = ['esp-house-1k', 'TEE-S', 'tee', 'TEE-XXL', 'OLD-1', 'NOPE-9', 'GONE-1', 'SUB-1', 'BACK-1', 'DISC-1', 'ANY-1'];
    const out = await resolveSkus(fake.swell, skus, 'trade');
    const no = (code: string, sku: string, text: string) => ({ problem: { code, values: { sku }, text } });
    expect(Object.fromEntries(out)).toEqual({
      'esp-house-1k': { ok: { product_id: 'p00000000000000000000001', name: 'House espresso', min: 6, inc: 6 } },
      'tee-s': { ok: { product_id: 'p00000000000000000000004', variant_id: 'v00000000000000000000001', name: 'Tee – S', min: 0, inc: 0 } },
      tee: no('qo_has_options', 'tee', 'tee comes in options: use the SKU of the one you want'),
      'tee-xxl': no('qo_unavailable', 'TEE-XXL', 'TEE-XXL isn\'t available'),
      'old-1': no('qo_not_found', 'OLD-1', 'OLD-1 isn\'t in the catalog'), // inactive products aren't read
      'nope-9': no('qo_not_found', 'NOPE-9', 'NOPE-9 isn\'t in the catalog'),
      'gone-1': no('qo_out_of_stock', 'GONE-1', 'GONE-1 is out of stock'),
      'sub-1': no('qo_subscription_only', 'SUB-1', 'SUB-1 is sold by subscription only'),
      'back-1': { ok: { product_id: 'p00000000000000000000006', name: 'Back', min: 0, inc: 0 } },
      'disc-1': no('qo_discontinued', 'DISC-1', 'DISC-1 is discontinued'),
      'any-1': { ok: { product_id: 'p00000000000000000000009', name: 'Any', min: 0, inc: 0 } },
    });
    const reads = fake.reads();
    expect(reads.length).toBeLessThanOrEqual(3);
    // the SKU filter is a top-level param (Swell copies it into `where`), asked as typed, upper and lower case
    expect(reads[0]!.data.sku.$in).toEqual(expect.arrayContaining(['esp-house-1k', 'ESP-HOUSE-1K', 'TEE-S', 'tee-s']));
  });

  it('lines: rounded to case sizes, with why', () => {
    const entries = parseQuickOrder({ lines: 'ESP-HOUSE-1K 4\nCUP-12 3' }).entries;
    const resolved = new Map([
      ['esp-house-1k', { ok: { product_id: 'p1', name: 'E', min: 6, inc: 6 } }],
      ['cup-12', { ok: { product_id: 'p2', variant_id: 'v2', name: 'C', min: 0, inc: 0 } }],
    ]);
    expect(cartLinesOf(entries, resolved)).toEqual({
      lines: [{ product_id: 'p1', quantity: 6 }, { product_id: 'p2', variant_id: 'v2', quantity: 3 }],
      rounded: [{ sku: 'ESP-HOUSE-1K', from: 4, to: 6, min: 6, inc: 6 }],
      problems: [],
    });
    expect(roundingText({ sku: 'CUP-12', from: 10, to: 12, min: 0, inc: 6 })).toBe('CUP-12 10 → 12 (sold in cases of 6)');
    expect(roundingText({ sku: 'ESP-1K', from: 4, to: 6, min: 6, inc: 6 })).toBe('ESP-1K 4 → 6 (minimum 6)');
    expect(roundingText({ sku: 'X', from: 2, to: 12, min: 10, inc: 4 })).toBe('X 2 → 12 (sold in cases of 4)');
    expect(roundingSaid({ sku: 'CUP-12', from: 10, to: 12, min: 0, inc: 6 })).toEqual({ code: 'qo_round_case', values: { sku: 'CUP-12', from: 10, to: 12, inc: 6 }, text: 'CUP-12 10 → 12 (sold in cases of 6)' });
    expect(roundingSaid({ sku: 'ESP-1K', from: 4, to: 6, min: 6, inc: 6 })).toEqual({ code: 'qo_round_min', values: { sku: 'ESP-1K', from: 4, to: 6, min: 6 }, text: 'ESP-1K 4 → 6 (minimum 6)' });
    const big = parseQuickOrder({ lines: 'ESP-HOUSE-1K 9998' }).entries;
    expect(cartLinesOf(big, resolved).problems).toEqual([
      { field: 'lines', code: 'qo_case_over_max', values: { sku: 'ESP-HOUSE-1K' }, text: 'ESP-HOUSE-1K: its case size takes it over 9999' },
    ]);
  });
});

describe('storefront-quick-order', () => {
  const call = (input: Rec) => bridgeBody('action', 'quick_order', input);
  const session = { account_id: ids.account };

  it('answers cart_add lines and a message, with quantities rounded up to case sizes; never a price', async () => {
    const fake = fakeSwell({ settings: settingsWith(), db: catalog() });
    const answer = await quickOrder(requestFor(fake, call({ sku_1: 'ESP-HOUSE-1K', qty_1: 4, lines: 'tee-s, 2\n3 x CUP-12' }), session));
    expect(answer).toEqual({
      cart_add: [
        { product_id: 'p00000000000000000000001', quantity: 6 },
        { product_id: 'p00000000000000000000004', variant_id: 'v00000000000000000000001', quantity: 2 },
        { product_id: 'p00000000000000000000002', quantity: 3 },
      ],
      message: { text: 'Added 3 lines to your cart. Rounded up: ESP-HOUSE-1K 4 → 6 (minimum 6).', tone: 'success' },
    });
    expect(fake.writes()).toEqual([]); // the shopper's cart is the host's to change
  });

  it('adds the valid lines and lists the rest in the message; nothing addable keeps the form with each row\'s error', async () => {
    const fake = fakeSwell({ settings: settingsWith(), db: catalog() });
    const partial = await quickOrder(requestFor(fake, call({ sku_2: 'GONE-1', lines: 'NOPE-1 1\nNOPE-2 1\nTEE 1\nSUB-1 1\nCUP-12 1\nNOPE-3 1' }), session));
    expect(partial).toEqual({
      cart_add: [{ product_id: 'p00000000000000000000002', quantity: 1 }],
      message: {
        text: 'Added 1 line to your cart. Not added: GONE-1 is out of stock; NOPE-1 isn\'t in the catalog; NOPE-2 isn\'t in the catalog; and 3 more.',
        tone: 'info',
      },
    });
    const none = await quickOrder(requestFor(fake, call({ sku_2: 'GONE-1', lines: 'NOPE-1 1\nNOPE-2 1\nTEE 1\nSUB-1 1\nNOPE-3 1' }), session));
    expect(none).toEqual({
      errors: {
        sku_2: 'GONE-1 is out of stock.',
        lines: 'NOPE-1 isn\'t in the catalog; NOPE-2 isn\'t in the catalog; TEE comes in options: use the SKU of the one you want; and 2 more.',
      },
    });
  });

  it('refuses a guest, a customer who isn\'t an approved buyer, an empty form and another action', async () => {
    const fake = fakeSwell({ settings: settingsWith(), db: catalog() });
    expect(await quickOrder(requestFor(fake, call({ lines: 'CUP-12 1' })))).toEqual({ errors: { _form: 'Sign in to your account first.' } });
    fake.db.accounts![0]!.$app = {};
    expect((await quickOrder(requestFor(fake, call({ lines: 'CUP-12 1' }), session))).errors?._form).toMatch(/isn't approved/);
    expect(fake.reads('/products')).toHaveLength(0);
    fake.db.accounts![0]!.$app = { wholesale_desk: { company_id: ids.company } };
    expect(await quickOrder(requestFor(fake, call({ lines: '\n \n' }), session))).toEqual({ errors: { lines: 'Enter at least one SKU and quantity.' } });
    expect(await quickOrder(requestFor(fake, bridgeBody('action', 'apply', { lines: 'CUP-12 1' }), session))).toEqual({ errors: { _form: 'This form isn\'t available.' } });
  });
});

describe('the quick order block\'s check', () => {
  it('names each SKU\'s product (and its rounding up), explains the rest, and answers only the lines that can be added', async () => {
    const fake = fakeSwell({ db: catalog() });
    const check = await checkQuickOrder(fake.swell, { sku_1: 'esp-house-1k', qty_1: '4', sku_2: 'NOPE-1', sku_3: 'bad sku', lines: 'TEE-S 2\nGONE-1 1' }, 'trade');
    expect(check).toEqual({
      entries: [
        { field: 'sku_1', sku: 'esp-house-1k', quantity: 4, name: 'House espresso', to: 6 },
        { field: 'sku_2', sku: 'NOPE-1', quantity: 1, problem: 'NOPE-1 isn\'t in the catalog' },
        { field: 'lines', sku: 'TEE-S', quantity: 2, name: 'Tee – S' },
        { field: 'lines', sku: 'GONE-1', quantity: 1, problem: 'GONE-1 is out of stock' },
      ],
      errors: { sku_3: '"bad sku" isn\'t a SKU.', sku_2: 'NOPE-1 isn\'t in the catalog.', lines: 'GONE-1 is out of stock.' },
      problems: [
        { field: 'sku_3', code: 'qo_not_sku', values: { sku: 'bad sku' }, text: '"bad sku" isn\'t a SKU' },
        { field: 'sku_2', code: 'qo_not_found', values: { sku: 'NOPE-1' }, text: 'NOPE-1 isn\'t in the catalog' },
        { field: 'lines', code: 'qo_out_of_stock', values: { sku: 'GONE-1' }, text: 'GONE-1 is out of stock' },
      ],
      lines: [
        { product_id: 'p00000000000000000000001', quantity: 6 },
        { product_id: 'p00000000000000000000004', variant_id: 'v00000000000000000000001', quantity: 2 },
      ],
      preview: [{ name: 'House espresso', quantity: 6 }, { name: 'Tee – S', quantity: 2 }],
      rounded: ['esp-house-1k 4 → 6 (minimum 6)'],
      rounding: [{ code: 'qo_round_min', values: { sku: 'esp-house-1k', from: 4, to: 6, min: 6 }, text: 'esp-house-1k 4 → 6 (minimum 6)' }],
    });
    expect(fake.writes()).toEqual([]);
  });

  it('a case size over 9999 is a problem, not a line', async () => {
    const check = await checkQuickOrder(fakeSwell({ db: catalog() }).swell, { lines: 'ESP-HOUSE-1K 9998' }, 'trade');
    expect(check.entries).toEqual([{ field: 'lines', sku: 'ESP-HOUSE-1K', quantity: 9998, problem: 'ESP-HOUSE-1K: its case size takes it over 9999' }]);
    expect(check.lines).toEqual([]);
    expect(check.preview).toEqual([]);
  });

  it('preview names fit the storefront cart\'s preview (at most 200 characters)', async () => {
    const db = catalog();
    db.products!.push({ id: 'p00000000000000000000010', sku: 'LONG-1', name: 'L'.repeat(260), active: true });
    const check = await checkQuickOrder(fakeSwell({ db }).swell, { lines: 'LONG-1 1' }, 'trade');
    expect(check.preview).toEqual([{ name: 'L'.repeat(200), quantity: 1 }]);
  });

  it('each line\'s price as Swell\'s cart works it out for the buyer\'s group, with a total, in the store\'s currency', async () => {
    const db = catalog();
    // Swell's answers to GET /products with $pricing (the fake returns the records as they are)
    Object.assign(db.products![0]!, { price: 12, prices: [{ price: 12, account_group: 'trade' }, { price: 10, quantity_min: 12 }] });
    Object.assign(db.products![1]!, { price: 3, prices: [{ price: 2.5, quantity_min: 10 }] });
    Object.assign(db.products![3]!, { price: 20, prices: [{ price: 15, quantity_min: 2 }], variants: { results: [{ id: 'v00000000000000000000001', price: 22, prices: [{ price: 22 }, { price: 18, quantity_min: 5 }] }] } });
    db['products:variants']![0]!.prices = [{ price: 22 }, { price: 18, quantity_min: 5 }];
    const fake = fakeSwell({ db, store: { currency: 'eur', locale: 'de-DE' } });
    const check = await checkQuickOrder(fake.swell, { sku_1: 'ESP-HOUSE-1K', qty_1: '4', lines: 'CUP-12 10\nTEE-S 2\nNOPE-1 1' }, 'trade');
    expect(check.entries.map((e) => [e.sku, e.price, e.amount])).toEqual([
      ['ESP-HOUSE-1K', 12, 72], // rounded up to 6: under the break at 12
      ['CUP-12', 2.5, 25], // its break at 10
      ['TEE-S', 22, 44], // a variant with prices of its own: its own breaks, not the product's
      ['NOPE-1', undefined, undefined],
    ]);
    expect(check).toMatchObject({ currency: 'EUR', total: 141 });
    const read = fake.calls.find((c: Rec) => c.url === '/products' && c.data.$pricing);
    expect(read?.data).toMatchObject({ $pricing: { quantity: 1, account_group: 'trade' }, expand: 'variants:300', where: { id: { $in: ['p00000000000000000000001', 'p00000000000000000000002', 'p00000000000000000000004'] } } });
  });

  it('no prices when Swell can\'t price every line', async () => {
    const db = catalog();
    Object.assign(db.products![0]!, { price: 12 }); // CUP-12 has none
    const check = await checkQuickOrder(fakeSwell({ db }).swell, { lines: 'ESP-HOUSE-1K 6\nCUP-12 1' }, 'trade');
    expect(check.entries.every((e) => e.price === undefined && e.amount === undefined)).toBe(true);
    expect(check.currency).toBeUndefined();
    expect(check.total).toBeUndefined();
  });

  it('nothing typed: nothing read', async () => {
    const fake = fakeSwell({ db: catalog() });
    expect(await checkQuickOrder(fake.swell, { lines: '\n' }, 'trade')).toEqual({ entries: [], errors: {}, problems: [], lines: [], preview: [], rounded: [], rounding: [] });
    expect(fake.reads()).toEqual([]);
  });
});
