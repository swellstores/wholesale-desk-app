import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  exportCsv, groupRows, parsePriceCsv, planProduct, priceHome, priceListOf, rewriteRows, roundPrice, type PriceRow,
} from '../../functions/lib/price-lists';
import priceListAction from '../../functions/price-list-action';
import priceListRun, { config as runConfig } from '../../functions/price-list-run';
import { fakeSwell, requestFor, type Rec } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const LISTS = 'apps/wholesale_desk/price-lists';
const LIST_ID = 'f00000000000000000000001';
const list = (over: Rec = {}) => priceListOf({ group: 'trade', discount_percent: 20, rounding: 'none', overrides: [], ...over });

describe('rounding', () => {
  it('none: to the cent', () => {
    expect(roundPrice(12.345, 'none')).toBe(12.35);
    expect(roundPrice(17.2, 'none')).toBe(17.2);
  });
  it('cents_99: to the nearest .99, never above retail', () => {
    expect(roundPrice(12.375, 'cents_99', 15)).toBe(11.99);
    expect(roundPrice(12.7, 'cents_99', 15)).toBe(12.99);
    expect(roundPrice(12.7, 'cents_99', 12.83)).toBe(11.99); // 12.99 would be above retail
    expect(roundPrice(0.5, 'cents_99', 1)).toBe(0.5);
  });
  it('nickel: to the nearest 0.05, never above retail', () => {
    expect(roundPrice(12.37, 'nickel', 20)).toBe(12.35);
    expect(roundPrice(12.38, 'nickel', 20)).toBe(12.4);
    expect(roundPrice(12.38, 'nickel', 12.39)).toBe(12.35);
  });
});

describe('rows', () => {
  const current: PriceRow[] = [
    { price: 18, account_group: 'distributor' },
    { price: 19, quantity_min: 10 }, // a tier for everyone
    { price: 20, account_group: 'trade' }, // this group's old row
  ];

  it('rewrites only this group\'s rows: every other row is kept exactly', () => {
    expect(rewriteRows(current, 'trade', [{ account_group: 'trade', price: 16 }])).toEqual([
      { price: 18, account_group: 'distributor' },
      { price: 19, quantity_min: 10 },
      { account_group: 'trade', price: 16 },
    ]);
  });

  it('the retail-derived row, rounded; none without a discount or a retail price', () => {
    expect(groupRows({ id: 'p1', sku: 'A' }, 'product', 21.5, list())).toEqual([{ account_group: 'trade', price: 17.2 }]);
    expect(groupRows({ id: 'p1', sku: 'A' }, 'product', 21.5, list({ rounding: 'cents_99' }))).toEqual([{ account_group: 'trade', price: 16.99 }]);
    expect(groupRows({ id: 'p1', sku: 'A' }, 'product', 21.5, list({ discount_percent: 0 }))).toEqual([]);
    expect(groupRows({ id: 'p1', sku: 'A' }, 'product', null, list())).toEqual([]);
  });

  it('an override wins over the discount for its SKU, with its quantity tiers', () => {
    const l = list({ overrides: [{ sku: 'esp-1', price: 19.9 }, { sku: 'ESP-1', price: 18.5, quantity_min: 24 }, { sku: 'OTHER', price: 1 }] });
    expect(groupRows({ id: 'p1', sku: 'ESP-1' }, 'product', 21.5, l)).toEqual([
      { account_group: 'trade', price: 19.9 },
      { account_group: 'trade', price: 18.5, quantity_min: 24 },
    ]);
  });

  it('variants match their own overrides (by variant id or SKU); a product override isn\'t a variant\'s', () => {
    const l = list({
      overrides: [
        { sku: 'TEE', product_id: 'p00000000000000000000004', price: 9 },
        { sku: 'TEE-S', product_id: 'p00000000000000000000004', variant_id: 'v00000000000000000000001', price: 8 },
        { sku: 'tee-m', price: 7 },
      ],
    });
    expect(groupRows({ id: 'p00000000000000000000004', sku: 'TEE' }, 'product', 10, l)).toEqual([{ account_group: 'trade', price: 9 }]);
    expect(groupRows({ id: 'v00000000000000000000001', sku: 'TEE-S' }, 'variant', 10, l)).toEqual([{ account_group: 'trade', price: 8 }]);
    expect(groupRows({ id: 'v00000000000000000000002', sku: 'TEE-M' }, 'variant', 10, l)).toEqual([{ account_group: 'trade', price: 7 }]);
    expect(groupRows({ id: 'v00000000000000000000003', sku: 'TEE-L' }, 'variant', 10, l)).toEqual([{ account_group: 'trade', price: 8 }]); // 20% off
  });

  it('where the rules live: the standard purchase option when it prices the record, else its own prices', () => {
    expect(priceHome({ price: 10 }, false)).toBe('root');
    expect(priceHome({ purchase_options: { standard: { active: true, price: 10 } } }, false)).toBe('standard');
    expect(priceHome({ purchase_options: { standard: { price: 10 } } }, false)).toBe('standard');
    expect(priceHome({ purchase_options: { subscription: { active: true, plans: [{ price: 9 }] }, standard: { active: false, price: 10 } } }, false)).toBeNull();
    expect(priceHome({ purchase_options: { standard: { prices: [] } } }, true)).toBe('root'); // a variant without its own option price
  });

  it('plans a product\'s write: own prices $set, a purchase-option product\'s whole purchase_options, variants through the product', () => {
    const product = { id: 'p1', sku: 'ESP-1', price: 21.5, prices: [{ price: 18, account_group: 'distributor' }] };
    expect(planProduct(product, [], list())).toEqual({
      body: { $set: { prices: [{ price: 18, account_group: 'distributor' }, { account_group: 'trade', price: 17.2 }] } },
      skipped: false,
    });
    const po = {
      id: 'p2', sku: 'TEE', price: 10,
      purchase_options: { standard: { active: true, price: 10, prices: [{ price: 8.5, account_group: 'trade' }] }, subscription: { active: false } },
    };
    const variants = [
      { id: 'v1', parent_id: 'p2', sku: 'TEE-S', price: 12 },
      { id: 'v2', parent_id: 'p2', sku: 'TEE-M', purchase_options: { standard: { price: 15, prices: [] } } },
      { id: 'v3', parent_id: 'p2', sku: 'TEE-X', archived: true },
    ];
    expect(planProduct(po, variants, list())).toEqual({
      body: {
        $set: { purchase_options: { standard: { active: true, price: 10, prices: [{ account_group: 'trade', price: 8 }] }, subscription: { active: false } } },
        variants: [
          { id: 'v1', $set: { prices: [{ account_group: 'trade', price: 9.6 }] } },
          { id: 'v2', $set: { purchase_options: { standard: { price: 15, prices: [{ account_group: 'trade', price: 12 }] } } } },
        ],
      },
      skipped: false,
    });
    // already applied: nothing to write
    expect(planProduct({ ...product, prices: [{ price: 18, account_group: 'distributor' }, { price: 17.2, account_group: 'trade' }] }, [], list())).toEqual({ body: null, skipped: false });
    // priced by a subscription: left alone
    expect(planProduct({ id: 'p3', purchase_options: { subscription: { active: true, plans: [{ price: 5 }] } } }, [], list())).toEqual({ body: null, skipped: true });
  });
});

describe('CSV', () => {
  it('parses sku,price[,min_qty] with comma, semicolon or tab, an optional header, and a decimal comma after ;', () => {
    expect(parsePriceCsv('sku,price,min_qty\nESP-1,19.90\nESP-1,18.5,24\n\nCUP-12;89,50\nOAT-B\t34\t1\n"TEA-1","$4.50"')).toEqual({
      rows: [
        { line: 2, sku: 'ESP-1', price: 19.9 },
        { line: 3, sku: 'ESP-1', price: 18.5, quantity_min: 24 },
        { line: 5, sku: 'CUP-12', price: 89.5 },
        { line: 6, sku: 'OAT-B', price: 34 },
        { line: 7, sku: 'TEA-1', price: 4.5 },
      ],
      errors: [],
    });
  });

  it('reports bad lines and keeps the good ones', () => {
    expect(parsePriceCsv('ESP-1\nESP-2,abc\nESP-3,5,0\nESP 4,5\nESP-5,1\nesp-5,2\nESP-6,1,2,3\nESP-7,3')).toEqual({
      rows: [{ line: 5, sku: 'ESP-5', price: 1 }, { line: 8, sku: 'ESP-7', price: 3 }],
      errors: [
        'Line 1: use sku,price[,min_qty]',
        'Line 2: the price must be a number',
        'Line 3: min_qty must be a whole number from 1',
        'Line 4: "ESP 4" isn\'t a SKU',
        'Line 6: esp-5 is already on line 5',
        'Line 7: use sku,price[,min_qty]',
      ],
    });
    const big = Array.from({ length: 1001 }, (_, i) => `S-${i},1`).join('\n');
    expect(parsePriceCsv(big)).toEqual({ rows: [], errors: ['Import at most 1000 lines at a time (this has 1001)'] });
  });

  it('exports sku,price,min_qty', () => {
    expect(exportCsv([{ sku: 'ESP-1', price: 19.9 }, { sku: 'ESP-1', price: 18.5, quantity_min: 24 }])).toBe('sku,price,min_qty\nESP-1,19.90,\nESP-1,18.50,24\n');
  });
});

const record = (over: Rec = {}) => ({ id: LIST_ID, group: 'trade', name: 'Trade', discount_percent: 20, rounding: 'none', status: 'idle', overrides: [], ...over });
const action = (id: string, extra: Rec = {}) => ({ $action: { id, source: 'record', collection: LISTS, record_id: LIST_ID, user_id: 'u1' }, ...extra });

describe('price-list-action', () => {
  it('apply: queues the list at page 1', async () => {
    const fake = fakeSwell({ db: { [LISTS]: [record({ status: 'done', page: 7, applied_count: 300, error: 'old' })] } });
    const answer = await priceListAction(requestFor(fake, action('apply')));
    expect(answer.message).toMatch(/Applying the trade prices/);
    expect(fake.find(LISTS, LIST_ID)).toMatchObject({ status: 'queued', page: 1, applied_count: 0, error: null });
  });

  it('apply: not twice while a run moves; a run stuck while queued is restarted through idle', async () => {
    const busy = fakeSwell({ db: { [LISTS]: [record({ status: 'running', page: 3, date_updated: new Date().toISOString() })] } });
    expect((await priceListAction(requestFor(busy, action('apply')))).message).toMatch(/already being applied \(next page 3\)/);
    expect(busy.writes()).toEqual([]);
    const stuck = fakeSwell({ db: { [LISTS]: [record({ status: 'queued', page: 1, date_updated: '2026-01-01T00:00:00.000Z' })] } });
    await priceListAction(requestFor(stuck, action('apply')));
    expect(stuck.writes().map((w) => w.data.status)).toEqual(['idle', 'queued']);
  });

  it('import_csv: resolves SKUs (products and variants, any case) and replaces the overrides; unknown SKUs are skipped', async () => {
    const fake = fakeSwell({
      db: {
        [LISTS]: [record({ import_csv: 'sku,price,min_qty\nesp-1,19.90\nESP-1,18.50,24\nTEE-S,8\nNOPE,1\nBAD', overrides: [{ sku: 'OLD', price: 1 }] })],
        products: [{ id: 'p00000000000000000000001', sku: 'ESP-1' }],
        'products:variants': [{ id: 'v00000000000000000000001', sku: 'TEE-S', parent_id: 'p00000000000000000000004' }],
      },
    });
    const answer = await priceListAction(requestFor(fake, action('import_csv')));
    expect(answer.message).toBe('Imported 3 prices for 2 SKUs. Skipped 2 lines: Line 5: NOPE isn\'t in the catalog; Line 6: use sku,price[,min_qty]. Choose Apply prices to update your products.');
    expect(fake.find(LISTS, LIST_ID)!.overrides).toEqual([
      { sku: 'ESP-1', product_id: 'p00000000000000000000001', price: 19.9 },
      { sku: 'ESP-1', product_id: 'p00000000000000000000001', price: 18.5, quantity_min: 24 },
      { sku: 'TEE-S', product_id: 'p00000000000000000000004', variant_id: 'v00000000000000000000001', price: 8 },
    ]);
    expect(fake.writes(`/${LISTS}`)[0]!.data).toHaveProperty('$set.overrides');
  });

  it('import_csv: nothing to import is an error, and the overrides stay', async () => {
    const fake = fakeSwell({ db: { [LISTS]: [record({ import_csv: 'NOPE,1', overrides: [{ sku: 'OLD', price: 1 }] })] } });
    await expect(priceListAction(requestFor(fake, action('import_csv')))).rejects.toMatchObject({ status: 400, message: 'Nothing imported. Line 1: NOPE isn\'t in the catalog.' });
    const empty = fakeSwell({ db: { [LISTS]: [record()] } });
    await expect(priceListAction(requestFor(empty, action('import_csv')))).rejects.toMatchObject({ status: 400 });
    expect(fake.writes()).toEqual([]);
  });

  it('export_csv: writes this group\'s current rows on products and variants', async () => {
    const fake = fakeSwell({
      db: {
        [LISTS]: [record()],
        products: [
          { id: 'p1', sku: 'ESP-1', prices: [{ price: 19.9, account_group: 'trade' }, { price: 18.5, account_group: 'trade', quantity_min: 24 }, { price: 17, account_group: 'distributor' }] },
          { id: 'p2', sku: 'CUP-12', purchase_options: { standard: { price: 96, prices: [{ price: 89, account_group: 'trade' }] } } },
          { id: 'p3', prices: [{ price: 5, account_group: 'trade' }] },
          { id: 'p4', sku: 'RETAIL-1', prices: [{ price: 5, account_group: 'distributor' }] },
        ],
        'products:variants': [{ id: 'v1', parent_id: 'p9', sku: 'TEE-S', prices: [{ price: 8, account_group: 'trade' }] }],
      },
    });
    const answer = await priceListAction(requestFor(fake, action('export_csv')));
    expect(answer.message).toBe('Exported 4 rows of trade prices to Export CSV (1 product without a SKU left out).');
    expect(fake.find(LISTS, LIST_ID)!.export_csv).toBe('sku,price,min_qty\nESP-1,19.90,\nESP-1,18.50,24\nCUP-12,89.00,\nTEE-S,8.00,\n');
  });

  it('checks the record id and the action', async () => {
    const fake = fakeSwell({ db: { [LISTS]: [record()] } });
    await expect(priceListAction(requestFor(fake, { $action: { id: 'apply', record_id: '../x' } }))).rejects.toMatchObject({ status: 400 });
    await expect(priceListAction(requestFor(fake, action('drop')))).rejects.toMatchObject({ status: 400 });
  });
});

describe('price-list-run', () => {
  const event = (over: Rec, changed: Rec) => ({ ...record(over), $event: { type: 'price-list.updated', data: changed } });
  const products = (n: number) => Array.from({ length: n }, (_, i) => ({
    id: `p${String(i).padStart(23, '0')}`, sku: `SKU-${i}`, price: 10, active: true, prices: [{ price: 7, account_group: 'distributor' }],
  }));

  it('runs while queued or running, on the price list\'s own updates', () => {
    expect(runConfig.model).toEqual({ events: ['apps/wholesale_desk/price-lists/price-list.updated'], conditions: { status: { $in: ['queued', 'running'] } } });
  });

  it('processes one page of 50 products, then writes the next page (running)', async () => {
    const fake = fakeSwell({ db: { [LISTS]: [record({ status: 'queued', page: 1, applied_count: 0 })], products: products(120) } });
    await priceListRun(requestFor(fake, event({ status: 'queued', page: 1, applied_count: 0 }, { status: 'queued', page: 1 })));
    expect(fake.writes('/products/')).toHaveLength(50);
    expect(fake.db.products![0]!.prices).toEqual([{ price: 7, account_group: 'distributor' }, { account_group: 'trade', price: 8 }]);
    expect(fake.db.products![50]!.prices).toEqual([{ price: 7, account_group: 'distributor' }]); // the next page's
    expect(fake.find(LISTS, LIST_ID)).toMatchObject({ status: 'running', page: 2, applied_count: 50 });
  });

  it('the last page: done, with date_applied', async () => {
    const fake = fakeSwell({ db: { [LISTS]: [record({ status: 'running', page: 3, applied_count: 100 })], products: products(120) } });
    await priceListRun(requestFor(fake, event({ status: 'running', page: 3, applied_count: 100 }, { page: 3 })));
    expect(fake.writes('/products/')).toHaveLength(20);
    expect(fake.find(LISTS, LIST_ID)).toMatchObject({ status: 'done', page: 4, applied_count: 120 });
    expect(fake.find(LISTS, LIST_ID)!.date_applied).toBeTruthy();
  });

  it('never loops: ignores updates that don\'t move the run, and other statuses; fails past the page limit or on an error', async () => {
    const fake = fakeSwell({ db: { [LISTS]: [record({ status: 'running', page: 2 })], products: products(5) } });
    await priceListRun(requestFor(fake, event({ status: 'running', page: 2 }, { name: 'Renamed' })));
    await priceListRun(requestFor(fake, event({ status: 'done', page: 2 }, { status: 'done' })));
    expect(fake.calls).toEqual([]);

    const far = fakeSwell({ db: { [LISTS]: [record({ status: 'running', page: 2001 })] } });
    await priceListRun(requestFor(far, event({ status: 'running', page: 2001 }, { page: 2001 })));
    expect(far.find(LISTS, LIST_ID)).toMatchObject({ status: 'failed', error: expect.stringMatching(/Stopped after 2000 pages/) });

    const broken = fakeSwell({ db: { [LISTS]: [record({ status: 'queued', page: 1 })] }, fail: (m, url) => (m === 'GET' && url === '/products' ? new Error('products down') : null) });
    await priceListRun(requestFor(broken, event({ status: 'queued', page: 1 }, { status: 'queued' })));
    expect(broken.find(LISTS, LIST_ID)).toMatchObject({ status: 'failed', error: 'products down' });
  });

  it('a product that fails is reported; the others are applied and the run goes on', async () => {
    const fake = fakeSwell({
      db: { [LISTS]: [record({ status: 'queued', page: 1 })], products: products(3) },
      fail: (m, url) => (m === 'PUT' && url === '/products/p00000000000000000000001' ? new Error('locked') : null),
    });
    await priceListRun(requestFor(fake, event({ status: 'queued', page: 1 }, { status: 'queued' })));
    expect(fake.find(LISTS, LIST_ID)).toMatchObject({ status: 'done', applied_count: 2, error: '1 product(s) on page 1 not updated, e.g. SKU-1: locked' });
  });
});
