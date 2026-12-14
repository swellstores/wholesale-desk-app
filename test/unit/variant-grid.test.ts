import { describe, it, expect } from 'vitest';
import { productGrid } from '../../frontend/lib/storefront';
import { buyerDb, fakeSwell, ids, settingsWith, type Rec } from '../helpers/fake-swell';

const TEE = 'a00000000000000000000001';
const options = [
  { id: 'o1', name: 'Color', variant: true, values: [{ id: 'navy', name: 'Navy' }, { id: 'oat', name: 'Oat' }] },
  { id: 'o2', name: 'Size', variant: true, values: [{ id: 's', name: 'S' }, { id: 'm', name: 'M' }] },
  { id: 'o3', name: 'Gift wrap', variant: false, values: [{ id: 'w', name: 'Yes' }] },
];
const variant = (n: number, values: string[], over: Rec = {}) => ({ id: `v0000000000000000000000${n}`, parent_id: TEE, sku: `TEE-${values.join('-').toUpperCase()}`, active: true, option_value_ids: values, stock_level: 10, ...over });
const db = (product: Rec = {}, variants?: Rec[]) => ({
  ...buyerDb(),
  products: [
    { id: TEE, name: 'Organic tee', active: true, options, quantity_min: 6, quantity_inc: 6, stock_tracking: true, ...product },
    { id: 'a00000000000000000000002', name: 'Cups', active: true },
  ],
  'products:variants': variants ?? [
    variant(1, ['navy', 's']),
    variant(2, ['navy', 'm'], { stock_level: 0 }),
    variant(3, ['oat', 's'], { active: false }),
    variant(4, ['oat', 'm'], { archived: true }),
    variant(5, ['oat'], {}), // no size: not in the grid
  ],
});
const grid = (data: Record<string, Rec[]>, accountId: string | null = ids.account, product = TEE) =>
  productGrid(fakeSwell({ settings: settingsWith(), db: data }).swell as never, { appId: 'wholesale_desk', accountId } as never, product) as Promise<Rec>;

describe('bulk order grid data', () => {
  it('the variant options, each variant offered with whether it can be added now, and the product\'s minimum and case size', async () => {
    const g = await grid(db());
    expect(g).toMatchObject({ signed_in: true, approved: true, available: true, product: { id: TEE, name: 'Organic tee' }, min: 6, inc: 6 });
    expect(g.options.map((o: Rec) => o.name)).toEqual(['Color', 'Size']);
    expect(g.options[1].values).toEqual([{ id: 's', name: 'S' }, { id: 'm', name: 'M' }]);
    // turned off, archived and incomplete variants are left out; out of stock is listed as not available
    expect(g.variants).toEqual([
      { id: 'v00000000000000000000001', sku: 'TEE-NAVY-S', values: ['navy', 's'], available: true },
      { id: 'v00000000000000000000002', sku: 'TEE-NAVY-M', values: ['navy', 'm'], available: false },
    ]);
  });

  it('stock counts only when Swell\'s checkout would refuse it', async () => {
    for (const product of [{ stock_tracking: false }, { stock_purchasable: true }, { stock_backorder: true }]) {
      const g = await grid(db(product));
      expect(g.variants.every((v: Rec) => v.available)).toBe(true);
    }
  });

  it('any shopper may read it; the block decides whom it shows to', async () => {
    const g = await grid(db(), null);
    expect(g).toMatchObject({ signed_in: false, approved: false, available: true });
    const other = buyerDb({ company: { approved_at: null } });
    expect(await grid({ ...db(), ...other })).toMatchObject({ signed_in: true, approved: false, available: true });
  });

  it('nothing for a product without variant options, an inactive or discontinued one, one sold by subscription only, or another group\'s', async () => {
    expect(await grid(db(), ids.account, 'a00000000000000000000002')).toEqual({ signed_in: true, approved: true, available: false });
    expect((await grid(db({ active: false }))).available).toBe(false);
    expect((await grid(db({ stock_status: 'discontinued' }))).available).toBe(false);
    expect((await grid(db({ purchase_options: { subscription: { active: true, plans: [{ price: 10 }] }, standard: { active: false } } }))).available).toBe(false);
    expect((await grid(db({ purchase_options: { standard: { active: true, price: 20, account_groups: ['vip'] } } }))).available).toBe(false);
    expect((await grid(db({ purchase_options: { standard: { active: true, price: 20, account_groups: ['trade'] } } }))).available).toBe(true);
    expect((await grid(db(), ids.account, 'not-an-id')).available).toBe(false);
    expect((await grid(db({}, [variant(3, ['oat', 's'], { active: false })]))).available).toBe(false);
  });

  it('one option: one row per value; three options; four or more: no grid (variants would share a cell)', async () => {
    const opt = (id: string, values: string[]) => ({ id, name: id, variant: true, values: values.map((v) => ({ id: v, name: v.toUpperCase() })) });
    const one = await grid(db({ options: [opt('size', ['s', 'm'])] }, [variant(1, ['s']), variant(2, ['m'])]));
    expect(one).toMatchObject({ available: true, options: [{ id: 'size' }] });
    expect((one.variants as Rec[]).map((v) => v.values)).toEqual([['s'], ['m']]);
    const three = [opt('color', ['navy']), opt('size', ['s', 'm']), opt('fit', ['slim', 'loose'])];
    const threeGrid = await grid(db({ options: three }, [variant(1, ['navy', 's', 'slim']), variant(2, ['navy', 'm', 'loose'])]));
    expect((threeGrid.variants as Rec[]).map((v) => v.values)).toEqual([['navy', 's', 'slim'], ['navy', 'm', 'loose']]);
    const four = [...three, opt('wrap', ['yes', 'no'])];
    expect((await grid(db({ options: four }, [variant(1, ['navy', 's', 'slim', 'yes']), variant(2, ['navy', 's', 'slim', 'no'])]))).available).toBe(false);
  });

  it('an out of stock product still lists its variants (stock is each variant\'s)', async () => {
    const g = await grid(db({ stock_status: 'out_of_stock' }));
    expect(g.available).toBe(true);
  });
});
