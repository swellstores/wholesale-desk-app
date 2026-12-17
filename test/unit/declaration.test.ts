/// <reference types="vite/client" />
// swell.json's `storefront` declaration as a storefront host reads it (Wave's strict reader,
// wave/frontend/src/app-bridge.ts): every data source and action is kept, and they match this app's models and
// functions. Then forms the host accepts go through the functions, and their answers through the host's reader.
// The host's reader is read from a Wave checkout beside this repo (../wave) when there is one; without it, those
// tests are skipped. (Files are read with Vite's import.meta.glob: the tests run in workerd, without the host's file
// system.)
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { termsData } from '../../functions/lib/companies';
import { readSettings } from '../../functions/lib/settings';
import { post as apply } from '../../functions/storefront-apply';
import { post as quickOrder } from '../../functions/storefront-quick-order';
import { post as requestQuote } from '../../functions/storefront-request-quote';
import { post as acceptQuote } from '../../functions/storefront-accept-quote';
import { post as declineQuote } from '../../functions/storefront-decline-quote';
import { bridgeBody, buyerDb, fakeSwell, ids, requestFor, settingsWith, type Rec } from '../helpers/fake-swell';

// Wave's reader, when a Wave checkout sits beside this repo
const HOST = '../../../wave/frontend/src/app-bridge.ts';
const loadHost = import.meta.glob('../../../wave/frontend/src/app-bridge.ts')[HOST];
const EMBEDS = '../../../wave/frontend/src/app-embeds.ts';
const loadEmbeds = import.meta.glob('../../../wave/frontend/src/app-embeds.ts')[EMBEDS];
const BLOCK = '../../../wave/frontend/src/app-block.ts';
const loadBlock = import.meta.glob('../../../wave/frontend/src/app-block.ts')[BLOCK];
type BridgeEntry = { data: any[]; actions: any[] };
type BridgeAction = any;
let host: any = null;
let embeds: any = null;
let blockLib: any = null;
beforeAll(async () => {
  if (loadHost) host = await loadHost();
  if (loadEmbeds) embeds = await loadEmbeds();
  if (loadBlock) blockLib = await loadBlock();
});

const json = import.meta.glob(['../../swell.json', '../../models/*.json', '../../settings/*.json'], { eager: true, import: 'default' }) as Record<string, any>;
const functionFiles = Object.keys(import.meta.glob('../../functions/*.ts'));
const swellJson = json['../../swell.json'];
const model = (name: string) => json[`../../models/${name}.json`];

let warnings: string[] = [];
beforeEach(() => {
  warnings = [];
  vi.spyOn(console, 'warn').mockImplementation((...a: unknown[]) => void warnings.push(a.join(' ')));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const read = (storefront: Rec = swellJson.storefront): BridgeEntry => host.bridgeEntryOf('wholesale_desk', 'app-id', swellJson.name, storefront)!;
const actionOf = (id: string): BridgeAction => read().actions.find((a) => a.id === id)!;

describe.skipIf(!loadHost)('the storefront declaration', () => {
  it('reads whole and strictly: every data source and action is kept, nothing logged', () => {
    const entry = read();
    expect(warnings).toEqual([]);
    expect(entry.data.map((d) => d.id)).toEqual(swellJson.storefront.data.map((d: Rec) => d.id));
    expect(entry.actions.map((a) => a.id)).toEqual(swellJson.storefront.actions.map((a: Rec) => a.id));
    expect(entry.data.map((d) => d.id)).toEqual(['options', 'quotes', 'terms', 'application', 'quotes_page', 'invoices_page', 'company', 'lists']);
    expect(entry.actions.map((a) => a.id)).toEqual(['apply', 'quick_order', 'request_quote', 'accept_quote', 'decline_quote', 'invite_member', 'remove_member', 'save_location', 'save_list', 'add_list', 'delete_list']);
  });

  it('reads both account pages and the application page, whose body is the application block', () => {
    const entry = read() as BridgeEntry & { pages?: any[]; refusedPages?: any[] };
    expect(warnings).toEqual([]);
    expect(entry.refusedPages).toBeUndefined();
    expect((entry.pages ?? []).map((p) => [p.id, p.path, p.requires, p.primary, p.block])).toEqual([
      ['quotes', '/wholesale/quotes', 'account', 'quotes_page', null],
      ['invoices', '/wholesale/invoices', 'account', 'invoices_page', null],
      ['apply', '/wholesale/apply', 'none', null, 'wholesale_application'],
      ['quick_order', '/wholesale/quick-order', 'none', null, 'quick_order'],
    ]);
  });

  it('declares the application page open to anyone, with no params', () => {
    const apply = (read() as BridgeEntry & { pages?: any[] }).pages!.find((p) => p.id === 'apply');
    expect(apply).toMatchObject({ requires: 'none', params: [], block: 'wholesale_application', data: [], index: true });
  });

  it('reads the shoppers\' words: every word kept, each with a note for merchants', () => {
    const text = (read() as BridgeEntry & { text?: any }).text;
    expect(warnings).toEqual([]);
    expect(text.label).toBe('Wholesale Desk');
    expect(text.default).toBe('en');
    expect(text.words).toEqual(swellJson.storefront.text.words);
    expect(Object.keys(text.notes)).toEqual(Object.keys(text.words));
  });

  it.skipIf(!loadEmbeds)('reads every embed block (one bad block or prop would drop them all)', () => {
    const { script, integrity, ...rest } = swellJson.storefront.embeds;
    expect(script).toBe('frontend://embed.js');
    expect(integrity).toBe('auto');
    const [entry] = embeds.readAppEmbeds([{ app: 'wholesale_desk', name: swellJson.name, script: 'https://example.com/embed.js', ...rest }]);
    expect(warnings).toEqual([]);
    expect(entry.blocks.map((b: Rec) => b.id)).toEqual(['wholesale_application', 'payment_terms', 'wholesale_info', 'wholesale_quotes', 'buyer_summary', 'your_company', 'quick_order', 'saved_lists', 'variant_grid', 'po_and_quote']);
    // one-click placement inside the account page's own section (terms, quotes, summary, company, quick order, lists: each goes last)
    // and inside the cart's summary; as a section of their own where the theme's section takes no app blocks
    const account = { page: 'account', section: 'account_view' };
    // (the application and Wholesale info are sections of their own, on any page; the grid goes after Add to cart)
    const product = { page: 'product', section: 'product_details', after: 'add_to_cart' };
    expect(entry.blocks.map((b: Rec) => b.position)).toEqual([undefined, account, undefined, account, account, account, account, account, product, { page: 'cart', section: 'cart_summary' }]);
    const inline = ['section', 'inline'];
    expect(entry.blocks.map((b: Rec) => b.placements)).toEqual([undefined, inline, undefined, inline, inline, inline, inline, inline, inline, inline]);
  });

  it.skipIf(!loadEmbeds)('every block has a sample for the editor: a data source\'s declared sample, or its own data', () => {
    const { script, integrity, ...rest } = swellJson.storefront.embeds;
    const [entry] = embeds.readAppEmbeds([{ app: 'wholesale_desk', name: swellJson.name, script: 'https://example.com/embed.js', ...rest }]);
    expect(warnings).toEqual([]);
    const sources = read().data.map((d) => d.id);
    for (const b of entry.blocks) {
      expect(b.sample, b.id).toBeTruthy();
      if ('source' in b.sample) expect(sources, b.id).toContain(b.sample.source);
      else expect(b.sample.data, b.id).toBeTruthy();
    }
    expect(entry.blocks.map((b: Rec) => b.sample.source ?? null)).toEqual([null, 'terms', 'options', 'quotes', null, 'company', null, null, null, null]);
  });

  it.skipIf(!loadEmbeds)('quick order\'s application link is a page prop: one of the app\'s own pages', () => {
    const { script, integrity, ...rest } = swellJson.storefront.embeds;
    const [entry] = embeds.readAppEmbeds([{ app: 'wholesale_desk', name: swellJson.name, script: 'https://example.com/embed.js', ...rest }]);
    const quick = entry.blocks.find((b: Rec) => b.id === 'quick_order');
    expect(quick.props.find((p: Rec) => p.id === 'apply_page')).toEqual({
      id: 'apply_page', type: 'page', label: 'Application page', description: expect.any(String), from: 'app',
    });
  });

  it.skipIf(!loadBlock)('a placed block\'s line under the heading is Store text\'s word: its prop has no default', () => {
    // Wave saves each prop's default into a new block's settings, and a saved line wins over the word
    for (const id of ['wholesale_application', 'quick_order']) {
      const block = swellJson.storefront.embeds.blocks.find((b: Rec) => b.id === id);
      expect(block.props.find((p: Rec) => p.id === 'text'), id).toBeTruthy();
      expect(blockLib.defaultSettings(block), id).not.toHaveProperty('text');
    }
  });

  it('samples read true to life: invoices by due date, overdue ones counted, quotes in order, links off any store', () => {
    const data = (id: string) => swellJson.storefront.data.find((d: Rec) => d.id === id).sample;
    const terms = data('terms');
    const due = terms.open_orders.map((o: Rec) => Date.parse(o.date_due));
    expect(due).toEqual([...due].sort((a, b) => a - b));
    const overdue = terms.open_orders.filter((o: Rec) => o.overdue);
    expect(terms.overdue_count).toBe(overdue.length);
    expect(terms.overdue_total.amount).toBe(overdue.reduce((n: number, o: Rec) => n + o.total.amount, 0));
    // an invoice link a merchant clicks in the editor goes to a reserved example domain, never a store's host
    for (const o of terms.open_orders) expect(new URL(o.invoice_url).hostname).toBe('example.com');
    const created = data('quotes').map((q: Rec) => Date.parse(q.date_created));
    expect(created).toEqual([...created].sort((a, b) => b - a)); // the source's sort: newest first
    for (const q of data('quotes')) {
      const times = [q.date_created, q.date_quoted, q.date_expires].filter(Boolean).map(Date.parse);
      expect(times, q.number).toEqual([...times].sort((a, b) => a - b));
    }
    // the account pages' samples give the same dates, in the same order
    const pages = JSON.stringify([data('quotes_page'), data('invoices_page')]);
    const day = (iso: string) => new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(iso));
    for (const iso of terms.open_orders.map((o: Rec) => o.date_due)) expect(pages).toContain(`Due ${day(iso)}`);
    for (const q of data('quotes')) expect(pages).toContain(day(q.date_created));
    expect(data('invoices_page').items.map((i: Rec) => i.title.split(' ')[0])).toEqual(terms.open_orders.map((o: Rec) => o.invoice_number));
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
    const db = buyerDb();
    const order = { id: 'o1', number: '1', payment_balance: -10, $app: { wholesale_desk: { terms: true, company_id: ids.company, date_due: '2026-12-01T00:00:00.000Z' } } };
    const data = termsData(db.accounts![0]!, db['apps/wholesale_desk/companies']![0]!, settings, [order], { currency: 'USD', locale: 'en-US' }, () => 'https://x');
    expect(Object.keys(data).sort()).toEqual(Object.keys(sample).sort());
    expect(Object.keys(data.open_orders![0]!).sort()).toEqual(Object.keys(sample.open_orders[0]).sort());
  });
});

describe.skipIf(!loadHost)('end to end through the host\'s checks', () => {
  const session = { account_id: ids.account };
  const store = () => fakeSwell({
    settings: settingsWith(),
    db: {
      ...buyerDb({ account: { email: 'b@harbor.com' } }),
      products: [{ id: 'p00000000000000000000001', sku: 'ESP-HOUSE-1K', name: 'House espresso', active: true, quantity_min: 6, quantity_inc: 6 }],
      carts: [{ id: ids.cart, account_id: ids.account, currency: 'USD', item_quantity: 6, items: [{ product_id: 'p00000000000000000000001', product_name: 'House espresso', quantity: 6, price: 21.5 }] }],
      'apps/wholesale_desk/quotes': [{ id: ids.quote, number: 'Q-1004', account_id: ids.account, status: 'quoted', currency: 'USD', items: [{ product_id: 'p00000000000000000000001', quantity: 6, price: 21.5, price_quoted: 19.9 }] }],
    },
  });
  // a form the host accepts → the function → the host's reading of the answer
  async function roundTrip(actionId: string, form: Record<string, string>, fn: (req: SwellRequest) => Promise<unknown>, fake = store()) {
    const action = actionOf(actionId);
    const checked = host.checkActionInput(action, new URLSearchParams({ ...form, extra_field: 'dropped by the host' }));
    if (!('input' in checked)) throw new Error(`the host refused the form: ${JSON.stringify(checked.errors)}`);
    const answer = await fn(requestFor(fake, bridgeBody('action', actionId, checked.input, { cart_id: null }), session));
    return host.readActionResult(action, answer);
  }

  it('apply', async () => {
    const result = await roundTrip('apply', { company: 'Harbor Street Café', first_name: 'Maya', last_name: 'Okafor', email: 'maya@harborstreetcafe.com', nickname: '' }, apply);
    expect(result).toEqual({ cartAdd: [], message: { text: 'Thanks, we\'ve received your application. We\'ll review it within two business days and email you at b@harbor.com.', tone: 'success' }, redirect: null, reload: false, errors: null });
  });

  it('quick_order: cart lines the host adds through Swell\'s cart; a refusal is shown on the form', async () => {
    expect(await roundTrip('quick_order', { sku_1: 'esp-house-1k', qty_1: '4' }, quickOrder)).toEqual({
      cartAdd: [{ product_id: 'p00000000000000000000001', quantity: 6 }],
      message: { text: 'Added 1 line to your cart. Rounded up: esp-house-1k 4 → 6 (minimum 6).', tone: 'success' },
      redirect: null, reload: false, errors: null,
    });
    expect((await roundTrip('quick_order', { sku_2: 'NOPE', lines: 'NADA 2' }, quickOrder))?.errors).toEqual({ sku_2: 'NOPE isn\'t in the catalog.', lines: 'NADA isn\'t in the catalog.' });
  });

  it('request_quote: a message and a redirect to the buyer\'s quotes', async () => {
    const fake = store();
    const result = await roundTrip('request_quote', { notes: 'Monthly', po_number: 'PO-1' }, requestQuote, fake);
    expect(result).toEqual({ cartAdd: [], message: { text: 'Quote Q-1002 requested. We\'ll email you when it\'s priced.', tone: 'success' }, redirect: '/wholesale/quotes', reload: false, errors: null });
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
