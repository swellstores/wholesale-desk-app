import { describe, it, expect } from 'vitest';
import { buyerPriceList } from '../../frontend/lib/storefront';
import { buyerPriceCsv, buyerPriceRows } from '../../functions/lib/buyer-prices';
import { buyerDb, fakeSwell, ids, settingsWith, type Rec } from '../helpers/fake-swell';

const trade = (price: number, quantity_min?: number) => ({ account_group: 'trade', price, ...(quantity_min ? { quantity_min } : {}) });
const catalog = (): Record<string, Rec[]> => ({
  ...buyerDb(),
  products: [
    { id: 'a00000000000000000000001', sku: 'ESP-1K', name: 'House espresso, 1 kg', active: true, quantity_min: 6, quantity_inc: 6, price: 30, prices: [trade(22), trade(20, 24), { account_group: 'vip', price: 18 }] },
    { id: 'a00000000000000000000002', sku: 'TEE', name: 'Organic tee', active: true, quantity_inc: 12, options: [{ name: 'Size', variant: true }], prices: [trade(9)] },
    { id: 'a00000000000000000000003', sku: 'OLD-1', name: 'Old blend', active: false, prices: [trade(5)] },
    { id: 'a00000000000000000000004', sku: 'VIP-ONLY', name: 'Reserve', active: true, purchase_options: { standard: { active: true, price: 40, prices: [trade(30)], account_groups: ['vip'] } } },
    { id: 'a00000000000000000000005', sku: '=CMD', name: 'Apron "chef"', active: true, purchase_options: { standard: { active: true, price: 25, prices: [trade(19.5)] } } },
    { id: 'a00000000000000000000006', sku: 'CUP-12', name: 'Cups', active: true, price: 4 },
    { id: 'a00000000000000000000007', sku: 'BAG', name: 'Bag', active: false, options: [{ name: 'Color', variant: true }] },
  ],
  'products:variants': [
    { id: 'b00000000000000000000001', parent_id: 'a00000000000000000000002', sku: 'TEE-S', name: 'S', active: true, price: 12, prices: [trade(9)] },
    { id: 'b00000000000000000000002', parent_id: 'a00000000000000000000002', sku: 'TEE-M', name: 'M', active: true, price: 12, prices: [trade(9.5)] },
    { id: 'b00000000000000000000003', parent_id: 'a00000000000000000000002', sku: 'TEE-L', name: 'L', active: false, price: 12, prices: [trade(9)] },
    { id: 'b00000000000000000000004', parent_id: 'a00000000000000000000002', sku: 'TEE-XL', name: 'XL', active: true, archived: true, prices: [trade(9)] },
    { id: 'b00000000000000000000005', parent_id: 'a00000000000000000000007', sku: 'BAG-RED', name: 'Red', active: true, prices: [trade(3)] },
  ],
});
const api = () => fakeSwell({ settings: settingsWith(), db: catalog() }).swell as never;

describe('buyer price list', () => {
  it('the group\'s prices on active products and variants, by product name, with minimums and case sizes', async () => {
    const { rows, truncated } = await buyerPriceRows(api(), 'trade');
    expect(truncated).toBe(false);
    expect(rows).toEqual([
      { sku: '=CMD', product: 'Apron "chef"', option: '', price: 19.5, from: undefined, min: undefined, inc: undefined },
      { sku: 'ESP-1K', product: 'House espresso, 1 kg', option: '', price: 22, from: undefined, min: 6, inc: 6 },
      { sku: 'ESP-1K', product: 'House espresso, 1 kg', option: '', price: 20, from: 24, min: 6, inc: 6 },
      // the tee is ordered by variant: its own row is left out, its variants listed with its case size
      { sku: 'TEE-S', product: 'Organic tee', option: 'S', price: 9, from: undefined, min: undefined, inc: 12 },
      { sku: 'TEE-M', product: 'Organic tee', option: 'M', price: 9.5, from: undefined, min: undefined, inc: 12 },
    ]);
  });

  it('a spreadsheet that opens as written: quoted cells, no formulas, the store currency', () => {
    const csv = buyerPriceCsv([
      { sku: '=CMD', product: 'Apron "chef"', option: '', price: 19.5 },
      { sku: 'ESP-1K', product: 'House espresso, 1 kg', option: '', price: 20, from: 24, min: 6, inc: 6 },
    ], 'EUR');
    expect(csv).toBe('﻿SKU,Product,Option,Price (EUR),From quantity,Minimum quantity,Case size\r\n'
      + '\'=CMD,"Apron ""chef""",,19.50,,,\r\n'
      + 'ESP-1K,"House espresso, 1 kg",,20.00,24,6,6\r\n');
    expect(buyerPriceCsv([], 'USD', true)).toContain('\r\n,Only the first 0 prices fit in one download.\r\n');
  });

  it('only for an approved buyer', async () => {
    const answer = await buyerPriceList(api(), { appId: 'wholesale_desk', accountId: ids.account } as never) as Rec;
    expect(answer.csv.split('\r\n')[0]).toBe('﻿SKU,Product,Option,Price (USD),From quantity,Minimum quantity,Case size');
    expect(answer.csv.split('\r\n')).toHaveLength(7);
    expect(await buyerPriceList(api(), { appId: 'wholesale_desk' } as never)).toEqual({ errors: { _form: 'Sign in to your account first.' } });
    const unapproved = fakeSwell({ settings: settingsWith(), db: { ...catalog(), ...buyerDb({ company: { approved_at: null } }) } }).swell as never;
    expect(await buyerPriceList(unapproved, { appId: 'wholesale_desk', accountId: ids.account } as never)).toEqual({ errors: { _form: 'Your account isn\'t approved for wholesale ordering yet.' } });
  });
});
