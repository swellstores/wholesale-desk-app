/// <reference types="vite/client" />
// swell.json's `storefront` declaration as a storefront host reads it (Wave's strict reader,
// wave/frontend/src/app-bridge.ts): every data source and action is kept (the host ignores the gate), and they match this
// app's models, settings and functions. Then forms the host accepts go through the functions, and their answers
// through the host's reader. (Files are read with Vite's import.meta.glob: the tests run in workerd, without the
// host's file system.)
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { bridgeEntryOf, checkActionInput, readActionResult, type BridgeAction, type BridgeEntry } from '../../../wave/frontend/src/app-bridge.ts';
import { termsData } from '../../functions/lib/accounts';
import { readSettings } from '../../functions/lib/settings';
import { post as apply } from '../../functions/storefront-apply';
import { post as quickOrder } from '../../functions/storefront-quick-order';
import { post as requestQuote } from '../../functions/storefront-request-quote';
import { post as acceptQuote } from '../../functions/storefront-accept-quote';
import { post as declineQuote } from '../../functions/storefront-decline-quote';
import { bridgeBody, fakeSwell, ids, requestFor, settingsWith, type Rec } from '../helpers/fake-swell';

const json = import.meta.glob(['../../swell.json', '../../models/*.json', '../../settings/*.json'], { eager: true, import: 'default' }) as Record<string, any>;
const functionFiles = Object.keys(import.meta.glob('../../functions/*.ts'));
const swellJson = json['../../swell.json'];
const model = (name: string) => json[`../../models/${name}.json`];
const settingsFile = (name: string) => json[`../../settings/${name}.json`];
const fieldIds = (fields: any[] = []): string[] => fields.flatMap((f) => [...(f.id ? [f.id] : []), ...fieldIds(f.fields)]);

let warnings: string[] = [];
beforeEach(() => {
  warnings = [];
  vi.spyOn(console, 'warn').mockImplementation((...a: unknown[]) => void warnings.push(a.join(' ')));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const read = (storefront: Rec = swellJson.storefront): BridgeEntry => bridgeEntryOf('wholesale', 'app-id', swellJson.name, storefront)!;
const actionOf = (id: string): BridgeAction => read().actions.find((a) => a.id === id)!;

describe('the storefront declaration', () => {
  it('reads whole and strictly: every data source and action is kept, nothing logged', () => {
    const entry = read();
    expect(warnings).toEqual([]);
    expect(entry.data.map((d) => d.id)).toEqual(swellJson.storefront.data.map((d: Rec) => d.id));
    expect(entry.actions.map((a) => a.id)).toEqual(swellJson.storefront.actions.map((a: Rec) => a.id));
    expect(entry.data.map((d) => d.id)).toEqual(['quotes', 'terms', 'application']);
    expect(entry.actions.map((a) => a.id)).toEqual(['apply', 'quick_order', 'request_quote', 'accept_quote', 'decline_quote']);
  });

  it('collection sources read fields their models have (plus id, date_created, date_updated)', () => {
    for (const source of read().data) {
      if (!('collection' in source.from)) continue;
      const m = model(source.from.collection);
      expect(m, `models/${source.from.collection}.json`).toBeTruthy();
      const known = new Set([...Object.keys(m.fields), 'id', 'date_created', 'date_updated']);
      for (const f of [...(source.from.fields ?? []), ...Object.keys(source.from.where)]) {
        expect(known.has(f), `${source.id}: ${f} isn't a field of models/${source.from.collection}.json`).toBe(true);
      }
    }
  });

  it('every action function and function source exists', () => {
    const names = [...read().actions.map((a) => a.function), ...read().data.flatMap((d) => ('function' in d.from ? [d.from.function] : []))];
    for (const name of names) expect(functionFiles, `functions/${name}.ts`).toContain(`../../functions/${name}.ts`);
  });

  it('the terms function answers the sample\'s shape', () => {
    const sample = read().data.find((d) => d.id === 'terms')!.sample as Rec;
    const settings = readSettings(settingsWith({ terms: { minimums: [{ group: 'trade', amount: 150 }] } }));
    const data = termsData({ id: ids.account, group: 'trade', $app: { wholesale: { net_days: 30, credit_limit: 5000 } } }, settings, [], { currency: 'USD', locale: 'en-US' });
    expect(Object.keys(data).sort()).toEqual(Object.keys(sample).sort());
  });

  it('the gate\'s settings exist, as <settings file>.<field>, in settings/access.json', () => {
    const { gate } = swellJson.storefront;
    for (const path of [gate.mode_setting, gate.groups_setting]) {
      const [file, field] = String(path).split('.');
      expect(settingsFile(file!), `settings/${file}.json`).toBeTruthy();
      expect(fieldIds(settingsFile(file!).fields), `${path}`).toContain(field);
    }
  });

  // The host ignores storefront.gate: who may see a storefront is the theme's own
  // setting. The gate declaration and access.gate_mode remain only for this app's own server checks, until B6 replaces
  // them with the storefront's theme setting (theme-build-board.md).
  it('the host ignores the gate: no warning, and the entry carries none', () => {
    const entry = read();
    expect('gate' in entry).toBe(false);
    expect(warnings).toEqual([]);
  });
});

describe('end to end through the host\'s checks', () => {
  const session = { account_id: ids.account };
  const store = () => fakeSwell({
    settings: settingsWith(),
    db: {
      accounts: [{ id: ids.account, group: 'trade', email: 'b@harbor.com' }],
      products: [{ id: 'p00000000000000000000001', sku: 'ESP-HOUSE-1K', name: 'House espresso', active: true, quantity_min: 6, quantity_inc: 6 }],
      carts: [{ id: ids.cart, account_id: ids.account, currency: 'USD', item_quantity: 6, items: [{ product_id: 'p00000000000000000000001', product_name: 'House espresso', quantity: 6, price: 21.5 }] }],
      'apps/wholesale/quotes': [{ id: ids.quote, number: 'Q-1004', account_id: ids.account, status: 'quoted', currency: 'USD', items: [{ product_id: 'p00000000000000000000001', quantity: 6, price: 21.5, price_quoted: 19.9 }] }],
    },
  });
  // a form the host accepts → the function → the host's reading of the answer
  async function roundTrip(actionId: string, form: Record<string, string>, fn: (req: SwellRequest) => Promise<unknown>, fake = store()) {
    const action = actionOf(actionId);
    const checked = checkActionInput(action, new URLSearchParams({ ...form, extra_field: 'dropped by the host' }));
    if (!('input' in checked)) throw new Error(`the host refused the form: ${JSON.stringify(checked.errors)}`);
    const answer = await fn(requestFor(fake, bridgeBody('action', actionId, checked.input, { cart_id: null }), session));
    return readActionResult(action, answer);
  }

  it('apply', async () => {
    const result = await roundTrip('apply', { company: 'Harbor Street Café', first_name: 'Maya', last_name: 'Okafor', email: 'maya@harborstreetcafe.com', nickname: '' }, apply);
    expect(result).toEqual({ cartAdd: [], message: { text: 'Thanks, we\'ve received your application. We\'ll email you at b@harbor.com once it\'s reviewed.', tone: 'success' }, redirect: null, reload: false, errors: null });
  });

  it('quick_order: cart lines the host adds through Swell\'s cart; a refusal is shown on the form', async () => {
    expect(await roundTrip('quick_order', { sku_1: 'esp-house-1k', qty_1: '4' }, quickOrder)).toEqual({
      cartAdd: [{ product_id: 'p00000000000000000000001', quantity: 6 }],
      message: { text: 'Added 1 line to your cart. 1 quantity was rounded up to case sizes.', tone: 'success' },
      redirect: null, reload: false, errors: null,
    });
    expect((await roundTrip('quick_order', { sku_2: 'NOPE', lines: 'NADA 2' }, quickOrder))?.errors).toEqual({ sku_2: 'NOPE isn\'t in the catalog.', lines: 'NADA isn\'t in the catalog.' });
  });

  it('request_quote: a message and a redirect to /account', async () => {
    const fake = store();
    const result = await roundTrip('request_quote', { notes: 'Monthly', po_number: 'PO-1' }, requestQuote, fake);
    expect(result).toEqual({ cartAdd: [], message: { text: 'Quote Q-1002 requested. We\'ll email you when it\'s priced.', tone: 'success' }, redirect: '/account', reload: false, errors: null });
  });

  it('accept_quote and decline_quote: a message and a reload', async () => {
    expect(await roundTrip('accept_quote', { quote: ids.quote }, acceptQuote)).toEqual({
      cartAdd: [], message: { text: 'Quote Q-1004 accepted. Continue to checkout from your quotes.', tone: 'success' }, redirect: null, reload: true, errors: null,
    });
    expect(await roundTrip('decline_quote', { quote: ids.quote, reason: 'Too far out' }, declineQuote)).toEqual({
      cartAdd: [], message: { text: 'Quote Q-1004 declined. Thanks for letting us know.', tone: 'success' }, redirect: null, reload: true, errors: null,
    });
  });
});
