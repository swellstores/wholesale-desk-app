import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import cartTax, { config, forgetAnswers } from '../../functions/cart-tax';
import { buyerDb, fakeSwell, ids, requestFor, type Rec } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  forgetAnswers();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const NOW = Date.parse('2026-12-01T12:00:00.000Z');
const minutesAgo = (n: number) => new Date(NOW - n * 60_000).toISOString();
const exemptDb = () => buyerDb({ company: { tax_exempt: true, certificate: { permit: 'SR-1' } } });
const checked = (at = NOW) => ({ tax_account: ids.account, tax_checked: new Date(at).toISOString() });
// an update: the changed fields, with the cart as it was in $record
const update = (changes: Rec, record: Rec) => ({ ...changes, $record: { account_id: ids.account, ...record } });

describe('cart-tax (before:cart.created / updated)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  it('runs on signed-in customers\' carts', () => {
    expect(config.model).toEqual({ events: ['before:cart.created', 'before:cart.updated'], conditions: { account_id: { $ne: null } } });
  });

  it('an exempt company\'s buyer: no taxes, marked as the app\'s exemption and when it was checked', async () => {
    const fake = fakeSwell({ db: exemptDb() });
    expect(await cartTax(requestFor(fake, { account_id: ids.account }))).toEqual({
      taxes_fixed: true, taxes: [], $app: { wholesale_desk: { tax_exempt: true, ...checked() } },
    });
  });

  it('not exempt: only the check is recorded; exemption ended: the app undoes only its own', async () => {
    const fake = fakeSwell({ db: buyerDb() });
    expect(await cartTax(requestFor(fake, { account_id: ids.account }))).toEqual({ $app: { wholesale_desk: checked() } });
    const ours = { taxes_fixed: true, $app: { wholesale_desk: { tax_exempt: true } } };
    expect(await cartTax(requestFor(fake, update({ items: [] }, ours)))).toEqual({
      taxes_fixed: false, $app: { wholesale_desk: { tax_exempt: false, ...checked() } },
    });
    // someone else's taxes_fixed is left alone
    expect(await cartTax(requestFor(fake, update({ items: [] }, { taxes_fixed: true })))).toEqual({ $app: { wholesale_desk: checked() } });
  });

  it('a retail customer costs one read', async () => {
    const fake = fakeSwell({ db: { accounts: [{ id: ids.account, group: 'retail' }] } });
    await cartTax(requestFor(fake, { account_id: ids.account }));
    expect(fake.reads()).toHaveLength(1);
  });

  it('an update that keeps a lately checked account reads nothing: add to cart, quantities, coupons', async () => {
    const fake = fakeSwell({ db: exemptDb() });
    const record = { taxes_fixed: true, $app: { wholesale_desk: { tax_exempt: true, ...checked(NOW - 9 * 60_000) } } };
    for (const changes of [{ items: [{ product_id: 'p1', quantity: 2 }] }, { coupon_code: 'SAVE' }, {}]) {
      expect(await cartTax(requestFor(fake, update(changes, record)))).toBeUndefined();
    }
    expect(fake.reads()).toHaveLength(0);
  });

  it('checks again at the checkout steps, after 10 minutes, for another account, or when its exemption was undone', async () => {
    const fake = fakeSwell({ db: exemptDb() });
    const record = (over: Rec = {}) => ({ taxes_fixed: true, $app: { wholesale_desk: { tax_exempt: true, ...checked(), ...over } } });
    const cases: Rec[] = [
      update({ shipping: { country: 'US' } }, record()),
      update({ billing: { method: 'card' } }, record()),
      update({ items: [] }, record({ tax_checked: minutesAgo(11) })),
      update({ items: [] }, record({ tax_account: ids.company })),
      update({ taxes_fixed: false }, record()),
    ];
    for (const data of cases) {
      expect(await cartTax(requestFor(fake, data)), JSON.stringify(data)).toMatchObject({ taxes_fixed: true, taxes: [] });
    }
  });

  it('keeps an account\'s answer for a minute, then reads again', async () => {
    const fake = fakeSwell({ db: exemptDb() });
    await cartTax(requestFor(fake, { account_id: ids.account }));
    await cartTax(requestFor(fake, { account_id: ids.account }));
    expect(fake.reads()).toHaveLength(2); // the account and its company, once
    vi.setSystemTime(NOW + 61_000);
    await cartTax(requestFor(fake, { account_id: ids.account }));
    expect(fake.reads()).toHaveLength(4);
  });

  it('an unreadable account leaves the cart as it is', async () => {
    const fake = fakeSwell({ db: exemptDb(), fail: (method) => (method === 'GET' ? new Error('down') : null) });
    expect(await cartTax(requestFor(fake, { account_id: ids.account }))).toBeUndefined();
  });
});
