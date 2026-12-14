import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { checkVat, reverseChargeApplies, vatNumberOf } from '../../functions/lib/vat';
import { readSettings } from '../../functions/lib/settings';
import { post as apply } from '../../functions/storefront-apply';
import applicationEvents from '../../functions/application-events';
import cartTax, { forgetAnswers } from '../../functions/cart-tax';
import orderGuard from '../../functions/order-guard';
import { getCompany, updateCompany } from '../../frontend/lib/admin';
import { invoiceHtml } from '../../frontend/lib/invoice-page';
import { bridgeBody, buyerDb, COMPANIES, fakeSwell, ids, requestFor, settingsWith, type Rec } from '../helpers/fake-swell';

const APPS = 'apps/wholesale_desk/applications';
const NOW = Date.parse('2026-12-14T12:00:00.000Z');
const STORE_VAT = 'DE123456789';
const vatSettings = (vat: Rec = {}) => ({ ...settingsWith(), vat: { vat_number: STORE_VAT, reverse_charge: true, ...vat } });

// VIES answers, by the number asked about
type Answer = { status?: number; body: unknown } | Error;
let vies: Map<string, Answer>;
let viesCalls: Rec[];
// VIES calls answered from `vies`; anything else goes to the fetch underneath (the fake's, for its writes)
function hookVies() {
  const inner = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init: any = {}) => {
    const url = String(input);
    if (!url.startsWith('https://ec.europa.eu/')) return inner(input, init);
    const body = JSON.parse(String(init.body));
    viesCalls.push({ url, ...body });
    const answer = vies.get(`${body.countryCode}${body.vatNumber}`) ?? { body: { valid: false, name: '---', address: '---' } };
    if (answer instanceof Error) throw answer;
    return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200, headers: { 'Content-Type': 'application/json' } });
  });
}
function viesFake(options: Parameters<typeof fakeSwell>[0] = {}) {
  const f = fakeSwell(options);
  hookVies();
  return f;
}
const valid = (name = 'HAFEN KAFFEE GMBH') => ({ body: { countryCode: 'FR', vatNumber: '12345678901', valid: true, name, address: '1 Rue X', requestIdentifier: 'WAPIAAAA1234' } });

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vies = new Map();
  viesCalls = [];
  hookVies();
  forgetAnswers();
});
afterEach(() => vi.restoreAllMocks());

describe('VAT numbers', () => {
  it('reads EU and UK numbers with their country code, cleaned; anything else isn\'t one', () => {
    expect(vatNumberOf(' fr 12.345-678 901 ')).toEqual({ country: 'FR', number: '12345678901', full: 'FR12345678901' });
    expect(vatNumberOf('GR123456789')).toEqual({ country: 'EL', number: '123456789', full: 'EL123456789' });
    expect(vatNumberOf('GB123456789')!.country).toBe('GB');
    expect(vatNumberOf('XI123456789')!.country).toBe('XI');
    for (const x of ['12-3456789', 'SR EH 123-456789', 'US123456789', 'DEABC', 'D', '', null]) expect(vatNumberOf(x)).toBeNull();
  });

  it('checks a number in VIES, with the store\'s own number for a consultation number', async () => {
    vies.set('FR12345678901', valid());
    expect(await checkVat(vatNumberOf('FR12345678901')!, vatNumberOf(STORE_VAT), NOW)).toEqual({
      vat_number: 'FR12345678901', vat_status: 'valid', vat_name: 'HAFEN KAFFEE GMBH', vat_checked_at: '2026-12-14T12:00:00.000Z', vat_consultation: 'WAPIAAAA1234',
    });
    expect(viesCalls[0]).toEqual({ url: 'https://ec.europa.eu/taxation_customs/vies/rest-api/check-vat-number', countryCode: 'FR', vatNumber: '12345678901', requesterMemberStateCode: 'DE', requesterNumber: '123456789' });
  });

  it('invalid; VIES down or a member state unavailable; a number VIES can\'t read; a UK number isn\'t checked', async () => {
    const fr = vatNumberOf('FR12345678901')!;
    expect(await checkVat(fr, null, NOW)).toMatchObject({ vat_status: 'invalid', vat_name: null });
    vies.set('FR12345678901', { status: 200, body: { actionSucceed: false, errorWrappers: [{ error: 'MS_UNAVAILABLE' }] } });
    expect((await checkVat(fr, null, NOW)).vat_status).toBe('unavailable');
    vies.set('FR12345678901', new Error('network down'));
    expect((await checkVat(fr, null, NOW)).vat_status).toBe('unavailable');
    vies.set('FR12345678901', { status: 400, body: { actionSucceed: false, errorWrappers: [{ error: 'INVALID_INPUT' }] } });
    expect((await checkVat(fr, null, NOW)).vat_status).toBe('invalid');
    viesCalls.length = 0;
    expect(await checkVat(vatNumberOf('GB123456789')!, null, NOW)).toMatchObject({ vat_number: 'GB123456789', vat_status: 'not_checked', vat_checked_at: null });
    expect(viesCalls).toEqual([]);
  });

  it('no VAT only for a valid number from another EU country, shipped to another EU country, with the setting on', () => {
    const seller = vatNumberOf(STORE_VAT);
    const fr = { vat_number: 'FR12345678901', vat_status: 'valid' };
    expect(reverseChargeApplies(fr, seller, true, 'FR')).toBe(true);
    expect(reverseChargeApplies(fr, seller, true, 'NL')).toBe(true);
    expect(reverseChargeApplies(fr, seller, true, 'DE')).toBe(false); // shipped within the store's country
    expect(reverseChargeApplies(fr, seller, true, 'US')).toBe(false); // an export, not an EU supply
    expect(reverseChargeApplies(fr, seller, false, 'FR')).toBe(false); // the setting is off
    expect(reverseChargeApplies({ ...fr, vat_status: 'unavailable' }, seller, true, 'FR')).toBe(false);
    expect(reverseChargeApplies({ vat_number: 'DE999999999', vat_status: 'valid' }, seller, true, 'FR')).toBe(false); // the store's own country
    expect(reverseChargeApplies({ vat_number: 'GB123456789', vat_status: 'valid' }, seller, true, 'FR')).toBe(false);
    expect(reverseChargeApplies(fr, vatNumberOf('GB123456789'), true, 'FR')).toBe(false); // a UK store
    expect(reverseChargeApplies(fr, null, true, 'FR')).toBe(false);
    expect(reverseChargeApplies({ vat_number: 'EL123456789', vat_status: 'valid' }, seller, true, 'GR')).toBe(true);
  });

  it('settings: the store\'s number, cleaned, and the switch off by default', () => {
    expect(readSettings({ vat: { vat_number: 'de 123 456 789' } }).vat).toEqual({ vat_number: { country: 'DE', number: '123456789', full: 'DE123456789' }, reverse_charge: false });
    expect(readSettings({}).vat).toEqual({ vat_number: null, reverse_charge: false });
  });
});

describe('VAT numbers on applications', () => {
  const form = (over: Rec = {}) => ({ company: 'Hafen Kaffee', first_name: 'Lena', last_name: 'Vogel', email: 'lena@hafen.fr', tax_id: 'FR 12345678901', ...over });
  const call = (input: Rec) => bridgeBody('action', 'apply', input);

  it('a store with its own number checks the business\'s in VIES and keeps the result', async () => {
    vies.set('FR12345678901', valid());
    const fake = viesFake({ settings: vatSettings() });
    await apply(requestFor(fake, call(form())));
    expect(fake.db[APPS]![0]).toMatchObject({ tax_id: 'FR 12345678901', vat_number: 'FR12345678901', vat_status: 'valid', vat_name: 'HAFEN KAFFEE GMBH', vat_consultation: 'WAPIAAAA1234' });
  });

  it('a number VIES rejects can be corrected; VIES being down doesn\'t stop the application', async () => {
    const fake = viesFake({ settings: vatSettings() });
    const answer = await apply(requestFor(fake, call(form())));
    expect(answer).toMatchObject({ errors: { tax_id: expect.stringContaining('VIES, the EU\'s VAT register, says this VAT number isn\'t valid') } });
    expect(fake.db[APPS]).toBeUndefined();
    vies.set('FR12345678901', new Error('down'));
    await apply(requestFor(fake, call(form())));
    expect(fake.db[APPS]![0]).toMatchObject({ vat_number: 'FR12345678901', vat_status: 'unavailable' });
  });

  it('without the store\'s own number, or for a number that isn\'t a VAT number, nothing is checked', async () => {
    const us = viesFake({ settings: settingsWith() });
    await apply(requestFor(us, call(form())));
    const eu = viesFake({ settings: vatSettings() });
    await apply(requestFor(eu, call(form({ tax_id: '12-3456789' }))));
    expect(viesCalls).toEqual([]);
    expect(us.db[APPS]![0]!.vat_number).toBeUndefined();
    expect(eu.db[APPS]![0]!.vat_number).toBeUndefined();
  });

  it('approval checks it again for the company and gives the buyer\'s account the number; VIES down keeps the earlier check', async () => {
    vies.set('FR12345678901', valid('HAFEN KAFFEE SARL'));
    const app = { id: 'e30000000000000000000001', status: 'approved', email: 'lena@hafen.fr', first_name: 'Lena', company: 'Hafen Kaffee', vat_number: 'FR12345678901', vat_status: 'valid', vat_checked_at: '2026-12-01T00:00:00.000Z', vat_name: 'HAFEN KAFFEE GMBH' };
    const fake = viesFake({ settings: vatSettings(), db: { [APPS]: [app] } });
    await applicationEvents(requestFor(fake, app));
    expect(fake.db[COMPANIES]![0]).toMatchObject({ vat_number: 'FR12345678901', vat_status: 'valid', vat_name: 'HAFEN KAFFEE SARL', vat_consultation: 'WAPIAAAA1234' });
    expect(fake.db.accounts![0]!.vat_number).toBe('FR12345678901');

    vies.set('FR12345678901', new Error('down'));
    const later = viesFake({ settings: vatSettings(), db: { [APPS]: [app] } });
    await applicationEvents(requestFor(later, app));
    expect(later.db[COMPANIES]![0]).toMatchObject({ vat_status: 'valid', vat_checked_at: '2026-12-01T00:00:00.000Z', vat_name: 'HAFEN KAFFEE GMBH' });
  });
});

describe('no VAT at checkout for a verified business in another EU country', () => {
  const frCompany = { vat_number: 'FR12345678901', vat_status: 'valid' };
  const cart = (country: string) => ({ account_id: ids.account, shipping: { country } });

  it('the cart: no taxes, marked as reverse charge; shipped within the store\'s country, taxed', async () => {
    const fake = viesFake({ settings: vatSettings(), db: buyerDb({ company: frCompany }) });
    expect(await cartTax(requestFor(fake, cart('FR')))).toMatchObject({ taxes_fixed: true, taxes: [], $app: { wholesale_desk: { tax_exempt: true, reverse_charge: true } } });
    forgetAnswers();
    expect(await cartTax(requestFor(fake, cart('DE')))).not.toHaveProperty('taxes_fixed');
  });

  it('with the setting off, taxed; a cart the app had zero-rated is taxed again', async () => {
    const fake = viesFake({ settings: vatSettings({ reverse_charge: false }), db: buyerDb({ company: frCompany }) });
    const data = { shipping: { country: 'FR' }, $record: { account_id: ids.account, $app: { wholesale_desk: { tax_exempt: true, reverse_charge: true } } } };
    expect(await cartTax(requestFor(fake, data))).toMatchObject({ taxes_fixed: false, $app: { wholesale_desk: { tax_exempt: false, reverse_charge: false } } });
  });

  it('a company without a valid number never reads the settings', async () => {
    const fake = viesFake({ settings: vatSettings(), db: buyerDb({ company: { vat_number: 'FR12345678901', vat_status: 'invalid' } }) });
    const settings = vi.spyOn(fake.swell, 'settings');
    expect(await cartTax(requestFor(fake, cart('FR')))).not.toHaveProperty('taxes_fixed');
    expect(settings).not.toHaveBeenCalled();
  });

  it('the order is marked with the business\'s number for its invoice; a taxed order isn\'t', async () => {
    const order = { cart_id: ids.cart, account_id: ids.account, guest: false, currency: 'EUR', sub_total: 800, grand_total: 800, billing: { method: 'card' }, metadata: {}, shipping: { country: 'FR' } };
    const fake = viesFake({ settings: vatSettings(), db: buyerDb({ company: frCompany }) });
    expect(await orderGuard(requestFor(fake, { ...order, taxes_fixed: true }))).toMatchObject({ $app: { wholesale_desk: { reverse_charge: true, vat_number: 'FR12345678901' } } });
    const taxed = (await orderGuard(requestFor(fake, order))) as Rec;
    expect(taxed.$app.wholesale_desk.reverse_charge).toBeUndefined();
  });
});

describe('VAT numbers in the admin', () => {
  const context = { appId: 'wholesale_desk' } as never;
  const PAT = 'a00000000000000000000002';
  const db = () => {
    const d = buyerDb({ company: { member_ids: [ids.account, PAT] } });
    d.accounts!.push({ id: PAT, email: 'pat@hafen.fr' });
    return d;
  };

  it('saving a number checks it and gives it to the company\'s buyers; removing clears it', async () => {
    vies.set('FR12345678901', valid());
    const fake = viesFake({ settings: vatSettings(), db: db() });
    const detail = await updateCompany(fake.swell as never, context, ids.company, { vat_number: 'fr12345678901' }, 'user:staff1');
    expect(detail.company).toMatchObject({ vat_number: 'FR12345678901', vat_status: 'valid', vat_name: 'HAFEN KAFFEE GMBH' });
    expect(fake.db.accounts!.map((a) => a.vat_number)).toEqual(['FR12345678901', 'FR12345678901']);
    expect(detail.vat).toEqual({ enabled: true });
    await updateCompany(fake.swell as never, context, ids.company, { vat_number: '' }, 'user:staff1');
    expect(fake.find(COMPANIES, ids.company)).toMatchObject({ vat_number: null, vat_status: null });
    await expect(updateCompany(fake.swell as never, context, ids.company, { vat_number: '12-3456789' }, 'user:staff1')).rejects.toThrow('Enter an EU or UK VAT number');
  });

  it('a store without its own number doesn\'t ask for one', async () => {
    const fake = viesFake({ settings: settingsWith(), db: db() });
    expect((await getCompany(fake.swell as never, context, ids.company)).vat).toEqual({ enabled: false });
  });
});

describe('the invoice', () => {
  const view = (over: Rec = {}) => invoiceHtml({
    store: { name: 'Harbor Roasters', remit_to: '', how_to_pay: '', vat_number: STORE_VAT },
    invoice_number: 'INV-1042', order: { number: '1042', currency: 'EUR', items: [], sub_total: 800, grand_total: 800, tax_total: 0, date_created: '2026-12-14T12:00:00.000Z' },
    company: 'Hafen Kaffee', po_number: null, quote_number: null, date_due: null, owed: 800, paid: false,
    vat_number: 'FR12345678901', reverse_charge: true, ...over,
  });

  it('shows both VAT numbers, and why an order has no VAT', () => {
    const html = view();
    expect(html).toContain('VAT number DE123456789');
    expect(html).toContain('VAT number FR12345678901');
    expect(html).toContain('Intra-Community supply of goods, exempt from VAT under Article 138 of Directive 2006/112/EC');
    expect(html).toContain('VAT (0%)');
    const plain = view({ store: { name: 'Harbor Roasters', remit_to: '', how_to_pay: '', vat_number: '' }, vat_number: null, reverse_charge: false });
    expect(plain).not.toContain('VAT number');
    expect(plain).not.toContain('Intra-Community');
    expect(plain).not.toContain('VAT (0%)');
  });
});
