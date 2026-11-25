import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import cartTax, { config } from '../../functions/cart-tax';
import { buyerDb, fakeSwell, ids, requestFor } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('cart-tax (before:cart.created / updated)', () => {
  it('runs on signed-in customers\' carts', () => {
    expect(config.model).toEqual({ events: ['before:cart.created', 'before:cart.updated'], conditions: { account_id: { $ne: null } } });
  });

  it('an exempt company\'s buyer: no taxes, marked as the app\'s exemption', async () => {
    const fake = fakeSwell({ db: buyerDb({ company: { tax_exempt: true, certificate: { permit: 'SR-1' } } }) });
    expect(await cartTax(requestFor(fake, { account_id: ids.account }))).toEqual({ taxes_fixed: true, taxes: [], $app: { wholesale_desk: { tax_exempt: true } } });
    // already exempted by the app: nothing to change
    expect(await cartTax(requestFor(fake, { account_id: ids.account, taxes_fixed: true, $app: { wholesale_desk: { tax_exempt: true } } }))).toBeUndefined();
  });

  it('not exempt: nothing; exemption ended: the app undoes only its own', async () => {
    const fake = fakeSwell({ db: buyerDb() });
    expect(await cartTax(requestFor(fake, { account_id: ids.account }))).toBeUndefined();
    expect(await cartTax(requestFor(fake, { account_id: ids.account, taxes_fixed: true, $app: { wholesale_desk: { tax_exempt: true } } }))).toEqual({ taxes_fixed: false, $app: { wholesale_desk: { tax_exempt: false } } });
    // someone else's taxes_fixed is left alone
    expect(await cartTax(requestFor(fake, { account_id: ids.account, taxes_fixed: true }))).toBeUndefined();
  });

  it('a retail customer costs one read', async () => {
    const fake = fakeSwell({ db: { accounts: [{ id: ids.account, group: 'retail' }] } });
    expect(await cartTax(requestFor(fake, { account_id: ids.account }))).toBeUndefined();
    expect(fake.reads()).toHaveLength(1);
  });
});
