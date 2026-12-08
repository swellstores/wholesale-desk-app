// Screenshots of the storefront blocks (frontend/public/embed.js) with stand-in data, for reviewing them without a
// storefront.
//
//   node scripts/embed-shots.mjs [--out /path/to/folder] [--only name]
//
// Mounts each block through its registry the way a storefront does, in a box the width of its place on a page, with
// a stand-in theme's --swell-* properties (light and dark), and answers the app proxy's calls from the fixtures below.
// Headless Chrome through playwright-core.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : null;
};
const OUT = resolve(arg('--out') ?? join(ROOT, 'frontend/.shots'));
const ONLY = arg('--only');
const { chromium } = createRequire(join(ROOT, 'x.js'))('playwright-core');
const script = readFileSync(join(ROOT, 'frontend/public/embed.js'), 'utf8');

const THEMES = {
  light: '--swell-color-text:#1d2433;--swell-color-muted:#5b6475;--swell-color-background:#ffffff;--swell-color-surface:#f5f3ef;--swell-color-accent:#1f3a5f;--swell-color-on-accent:#ffffff;--swell-color-border:#dedad2;--swell-font-body:Inter,system-ui,sans-serif;--swell-font-heading:Georgia,serif;--swell-radius:6px;--swell-space:8px',
  dark: '--swell-color-text:#ecebe8;--swell-color-muted:#a3a19b;--swell-color-background:#141414;--swell-color-surface:#1e1e1c;--swell-color-accent:#e8b04b;--swell-color-on-accent:#141414;--swell-color-border:#34332f;--swell-font-body:Inter,system-ui,sans-serif;--swell-font-heading:Georgia,serif;--swell-radius:6px;--swell-space:8px',
};

const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString();
const usd = (amount) => ({ amount, currency: 'USD', formatted: new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount) });
const guest = { signed_in: false, approved: false, company: null, account: null, application: null, review_time: 'within two business days' };
const customer = { ...guest, signed_in: true, account: { first_name: 'Maya', last_name: 'Chen', email: 'maya@harborstreetcafe.com' } };
const terms = {
  signed_in: true, approved: true, company: 'Harbor Street Café', group: 'trade', eligible: true, net_days: 30,
  credit_limit: usd(5000), credit_used: usd(4240), credit_available: usd(760), on_hold: false, minimum_order: usd(150),
  how_to_pay: 'ACH to Harbor Roasters, routing 000000000, account 000000000.\nOr mail a check to 12 Dock St, Portland OR.',
  open_orders: [
    { order_id: 'o1', number: '1037', invoice_number: 'INV-1037', total: usd(420), date_due: day(-9), overdue: true, invoice_url: '/.swell/apps/wholesale_desk/invoice/o1?t=x' },
    { order_id: 'o2', number: '1042', invoice_number: 'INV-1042', total: usd(820), date_due: day(14), overdue: false, invoice_url: '/.swell/apps/wholesale_desk/invoice/o2?t=x' },
    { order_id: 'o3', number: '1049', invoice_number: 'INV-1049', total: usd(3000), date_due: day(27), overdue: false, invoice_url: '/.swell/apps/wholesale_desk/invoice/o3?t=x' },
  ],
  overdue_count: 1, overdue_total: usd(420),
};
const lines = [
  { product_name: 'House espresso beans, 1 kg', variant_name: '', sku: 'ESP-HOUSE-1K', quantity: 24, price: 21.5, price_quoted: 19.9 },
  { product_name: 'Compostable cups, 12 oz', variant_name: 'Case of 1,000', sku: 'CUP-12-1000', quantity: 4, price: 96, price_quoted: 89 },
];
const quotes = {
  signed_in: true,
  results: [
    { id: 'q4', number: 'Q-1004', status: 'quoted', items: lines, item_count: 2, total_requested: 900, total: 833.6, currency: 'USD', po_number: 'PO-7781', reply: 'Volume pricing applied for 24+ bags.', date_created: day(-3), date_expires: day(27) },
    { id: 'q3', number: 'Q-1003', status: 'requested', items: [lines[1]], item_count: 1, total_requested: 384, total: null, currency: 'USD', date_created: day(-1) },
    { id: 'q2', number: 'Q-1002', status: 'accepted', items: lines, item_count: 2, total_requested: 900, total: 820, currency: 'USD', date_created: day(-12), checkout_url: 'https://shop.test/checkout/abc' },
    { id: 'q1', number: 'Q-1001', status: 'ordered', items: lines, item_count: 2, total_requested: 1190, total: 1100, currency: 'USD', date_created: day(-30), order_number: '1031' },
  ],
};
const refused = { errors: { company: 'This is required.', first_name: 'This is required.', email: 'Enter an email address.', permit_expires: 'Enter a date.' } };

const fill = async (page) => {
  for (const [name, value] of [['company', 'Harbor Street Café'], ['first_name', 'Maya'], ['last_name', 'Chen'], ['email', 'maya@harborstreetcafe.com']]) {
    await page.locator(`#b input[name=${name}]`).fill(value);
  }
};
const submit = (page) => page.locator('#b button[type=submit]').first().click();

const buyer = { ...customer, approved: true, company: 'Harbor Street Café' };
const checked = {
  entries: [
    { field: 'sku_1', sku: 'ESP-HOUSE-1K', quantity: 4, name: 'House espresso beans, 1 kg', to: 6 },
    { field: 'sku_2', sku: 'CUP-12-1000', quantity: 3, name: 'Compostable cups, 12 oz – Case of 1,000' },
    { field: 'sku_3', sku: 'OAT-B-12', quantity: 10, problem: 'OAT-B-12 is out of stock' },
  ],
  errors: { sku_3: 'OAT-B-12 is out of stock.' },
  lines: [{ product_id: 'p1', quantity: 6 }, { product_id: 'p2', quantity: 3 }],
  preview: [{ name: 'House espresso beans, 1 kg', quantity: 6 }, { name: 'Compostable cups, 12 oz – Case of 1,000', quantity: 3 }],
  rounded: ['ESP-HOUSE-1K 4 → 6 (minimum 6)'],
};
const allGood = { ...checked, entries: checked.entries.slice(0, 2), errors: {} };
const pasted = {
  entries: [
    { field: 'lines', sku: 'ESP-HOUSE-1K', quantity: 24, name: 'House espresso beans, 1 kg' },
    { field: 'lines', sku: 'CUP-12-1000', quantity: 4, name: 'Compostable cups, 12 oz – Case of 1,000' },
    { field: 'lines', sku: 'LID-12', quantity: 4, name: 'Lids, 12 oz' },
  ],
  errors: { lines: 'Line 4: "TEA 9 boxes" use a SKU and a quantity.' },
  lines: [{ product_id: 'p1', quantity: 24 }, { product_id: 'p2', quantity: 4 }, { product_id: 'p3', quantity: 4 }],
  preview: [], rounded: [],
};
const fillRows = async (page, rows) => {
  for (const [i, [sku, qty]] of rows.entries()) {
    await page.locator(`#b input[name=sku_${i + 1}]`).fill(sku);
    if (qty) await page.locator(`#b input[name=qty_${i + 1}]`).fill(qty);
  }
  await page.locator(`#b input[name=sku_${rows.length}]`).dispatchEvent('change');
};
const THREE = [['ESP-HOUSE-1K', '4'], ['CUP-12-1000', '3'], ['OAT-B-12', '10']];
const cartState = { signed_in: true, approved: true, quotes: true, po_required: false, po_number: 'PO-7781' };

// [name, block, page type, props, answers {'GET /path' | 'POST /path': body | [status, body] | 'never'}, width, act,
//  context (merged into the mount context; cart: 'ok' gives the block a storefront cart that adds everything)]
const SHOTS = [
  ['apply-guest', 'wholesale_application', 'content', {}, { 'GET /wholesale': guest }, 1100],
  ['apply-guest-phone', 'wholesale_application', 'content', {}, { 'GET /wholesale': guest }, 358],
  ['apply-short', 'wholesale_application', 'home', { show_steps: false, optional_fields: false, certificate: false, message: false, heading: 'Open a trade account', text: '' }, { 'GET /wholesale': guest }, 720],
  ['apply-refused', 'wholesale_application', 'content', {}, { 'GET /wholesale': guest, 'POST /apply': [422, refused] }, 760, async (page) => {
    await page.locator('#b summary').click();
    await page.locator('#b input[name=permit_expires]').evaluate((el) => { el.type = 'text'; el.value = 'soon'; });
    await submit(page);
  }],
  ['apply-signed-in', 'wholesale_application', 'account', {}, { 'GET /wholesale': customer }, 760],
  ['apply-sending', 'wholesale_application', 'content', { show_steps: false }, { 'GET /wholesale': guest, 'POST /apply': 'never' }, 760, async (page) => { await fill(page); await submit(page); }],
  ['apply-sent', 'wholesale_application', 'content', {}, { 'GET /wholesale': guest, 'POST /apply': { message: { text: "Thanks, we've received your application. We'll review it within two business days and email you at maya@harborstreetcafe.com.", tone: 'success' } } }, 1100, async (page) => { await fill(page); await submit(page); }],
  ['apply-review', 'wholesale_application', 'account', {}, { 'GET /wholesale': { ...customer, application: { status: 'new', company: 'Harbor Street Café' } } }, 760],
  ['apply-approved', 'wholesale_application', 'content', {}, { 'GET /wholesale': { ...customer, approved: true, company: 'Harbor Street Café' } }, 760],
  ['apply-loading', 'wholesale_application', 'content', {}, { 'GET /wholesale': 'never' }, 760],
  ['apply-error', 'wholesale_application', 'content', {}, { 'GET /wholesale': [500, { error: 'Something went wrong. Please try again.' }] }, 760],
  ['terms', 'payment_terms', 'account', {}, { 'GET /terms': terms }, 1100],
  ['terms-phone', 'payment_terms', 'account', {}, { 'GET /terms': terms }, 358],
  ['terms-hold', 'payment_terms', 'account', {}, { 'GET /terms': { ...terms, eligible: false, on_hold: true } }, 760],
  ['terms-none', 'payment_terms', 'account', {}, { 'GET /terms': { ...terms, eligible: false, net_days: null, credit_limit: null, credit_available: null, open_orders: [], minimum_order: null } }, 760],
  ['terms-clear', 'payment_terms', 'account', {}, { 'GET /terms': { ...terms, credit_used: usd(0), credit_available: usd(5000), open_orders: [] } }, 760],
  ['terms-not-buyer', 'payment_terms', 'account', {}, { 'GET /terms': { signed_in: true, approved: false } }, 760],
  ['quotes', 'wholesale_quotes', 'account', {}, { 'GET /quotes': quotes }, 900],
  ['quotes-phone', 'wholesale_quotes', 'account', {}, { 'GET /quotes': quotes }, 358, async (page) => {
    await page.locator('#b summary').first().click();
  }],
  ['quotes-decline', 'wholesale_quotes', 'account', {}, { 'GET /quotes': quotes }, 900, async (page) => {
    await page.locator('#b button[aria-label="Decline quote Q-1004"]').click();
  }],
  ['quotes-accepted', 'wholesale_quotes', 'account', {}, {
    'GET /quotes': quotes,
    'POST /quotes/accept': { message: { text: 'Q-1004 accepted. Continue to checkout from your quotes.', tone: 'success' }, reload: true },
  }, 900, async (page) => {
    await page.route('**/.swell/apps/wholesale_desk/quotes', (route) => route.fulfill({ json: { ...quotes, results: [{ ...quotes.results[0], status: 'accepted', checkout_url: 'https://shop.test/checkout/q4' }, ...quotes.results.slice(1)] } }));
    await page.locator('#b button[aria-label="Accept quote Q-1004"]').click();
  }],
  ['quotes-refused', 'wholesale_quotes', 'account', {}, {
    'GET /quotes': quotes,
    'POST /quotes/accept': [422, { errors: { _form: 'Q-1004 expired on Nov 20. Ask us for a new quote.' } }],
  }, 900, async (page) => { await page.locator('#b button[aria-label="Accept quote Q-1004"]').click(); }],
  ['quotes-empty', 'wholesale_quotes', 'account', {}, { 'GET /quotes': { signed_in: true, results: [] } }, 900],
  ['quotes-order-view', 'wholesale_quotes', 'account', {}, { 'GET /quotes': quotes }, 900, null, { page: { type: 'account', view: 'order' } }],
  ['qo-guest', 'quick_order', 'content', {}, { 'GET /wholesale': guest }, 760],
  ['qo-review', 'quick_order', 'content', {}, { 'GET /wholesale': { ...customer, application: { status: 'new' } } }, 760],
  ['qo-not-buyer-account', 'quick_order', 'account', {}, { 'GET /wholesale': customer }, 760],
  ['qo-form', 'quick_order', 'content', {}, { 'GET /wholesale': buyer }, 900],
  ['qo-loading', 'quick_order', 'content', {}, { 'GET /wholesale': 'never' }, 900],
  ['qo-checked', 'quick_order', 'content', {}, { 'GET /wholesale': buyer, 'POST /quick-order': checked }, 900, async (page) => { await fillRows(page, THREE); }],
  ['qo-some', 'quick_order', 'content', {}, { 'GET /wholesale': buyer, 'POST /quick-order': checked }, 900, async (page) => { await fillRows(page, THREE); await submit(page); }],
  ['qo-phone', 'quick_order', 'content', {}, { 'GET /wholesale': buyer, 'POST /quick-order': checked }, 358, async (page) => { await fillRows(page, THREE); await submit(page); }],
  ['qo-paste', 'quick_order', 'content', {}, { 'GET /wholesale': buyer, 'POST /quick-order': pasted }, 900, async (page) => {
    await page.locator('#b summary').click();
    await page.locator('#b textarea[name=lines]').fill('ESP-HOUSE-1K\t24\nCUP-12-1000\t4\nLID-12\t4\nTEA 9 boxes');
    await page.locator('#b textarea[name=lines]').dispatchEvent('change');
  }],
  ['qo-empty', 'quick_order', 'content', {}, { 'GET /wholesale': buyer }, 900, async (page) => { await submit(page); }],
  ['qo-added', 'quick_order', 'content', {}, { 'GET /wholesale': buyer, 'POST /quick-order': allGood }, 900, async (page) => { await fillRows(page, THREE.slice(0, 2)); await submit(page); }, { cart: 'ok' }],
  ['qo-page-body', 'quick_order', 'content', { text: '' }, { 'GET /wholesale': buyer }, 900, null, { page: { type: 'app', body: true } }],
  ['pq', 'po_and_quote', 'cart', {}, { 'GET /cart': cartState }, 640],
  ['pq-required', 'po_and_quote', 'cart', {}, { 'GET /cart': { ...cartState, po_required: true, po_number: '' } }, 640],
  ['pq-open', 'po_and_quote', 'cart', {}, { 'GET /cart': cartState }, 640, async (page) => { await page.locator('#b button[aria-expanded]').click(); }],
  ['pq-invalid', 'po_and_quote', 'cart', {}, { 'GET /cart': cartState }, 640, async (page) => {
    await page.locator('#b input[name=po_number]').fill('PO@7781!');
    await page.locator('#b form button[type=submit]').first().click();
  }],
  ['pq-no-quotes', 'po_and_quote', 'cart', {}, { 'GET /cart': { ...cartState, quotes: false, po_number: '' } }, 640],
  ['pq-phone', 'po_and_quote', 'cart', {}, { 'GET /cart': cartState }, 358, async (page) => { await page.locator('#b button[aria-expanded]').click(); }],
  ['pq-not-buyer', 'po_and_quote', 'cart', {}, { 'GET /cart': { signed_in: true, approved: false } }, 640],
];

mkdirSync(OUT, { recursive: true });
const exe = process.env.CHROME_PATH || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'].find(existsSync);
const browser = await chromium.launch({ headless: true, executablePath: exe });
let failed = false;
try {
  for (const [name, block, pageType, props, answers, width, act, extra] of SHOTS) {
    if (ONLY && !name.startsWith(ONLY)) continue;
    for (const scheme of ['light', 'dark']) {
      const context = await browser.newContext({ viewport: { width: width + 48, height: 700 }, colorScheme: scheme, deviceScaleFactor: 2 });
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', (e) => problems.push(String(e).split('\n')[0]));
      await page.route('http://shop.test/**', (route) => {
        const url = new URL(route.request().url());
        if (url.pathname === '/embed.js') return route.fulfill({ contentType: 'text/javascript', body: script });
        if (url.pathname.startsWith('/.swell/apps/wholesale_desk/')) {
          const key = `${route.request().method()} ${url.pathname.replace('/.swell/apps/wholesale_desk', '')}`;
          const answer = answers[key];
          if (answer === 'never') return; // left pending: the loading state
          const [status, body] = Array.isArray(answer) ? answer : answer ? [200, answer] : [404, { error: 'Not found' }];
          return route.fulfill({ status, json: body });
        }
        return route.fulfill({
          contentType: 'text/html',
          body: `<!doctype html><html><head><meta charset="utf-8"><style>:root{${THEMES[scheme]}}body{margin:0;padding:24px;background:var(--swell-color-background);color:var(--swell-color-text);font-family:var(--swell-font-body)}#root{width:${width}px}</style></head><body><div id="root"><div id="b"></div></div><script src="/embed.js"></script></body></html>`,
        });
      });
      await page.goto('http://shop.test/', { waitUntil: 'load' });
      await page.evaluate(([block, props, pageType, extra]) => {
        const entry = window.SwellAppBlocks.find((e) => e.app === 'wholesale_desk');
        const { cart, ...more } = extra || {};
        entry.blocks[block].mount(document.getElementById('b'), {
          props, app: 'wholesale_desk', block,
          storefront: { storeId: 'store', storefrontId: 'sf', mode: 'live' },
          page: { type: pageType }, proxy: '/.swell/apps/wholesale_desk', publicKey: 'pk',
          ...(cart === 'ok' ? { cart: { add: async () => ({ status: 'ok', count: 3, notice: null }), setPoNumber: async () => ({ status: 'ok', count: 3, notice: 'po_saved' }), open() {}, count: () => 3 } } : {}),
          ...more,
        });
      }, [block, props, pageType, extra]);
      await page.waitForTimeout(400);
      if (act) {
        await act(page);
        await page.waitForTimeout(500);
      }
      const overflow = await page.evaluate(() => document.getElementById('root').scrollWidth - document.getElementById('root').clientWidth);
      if (overflow > 1) problems.push(`content is ${overflow}px wider than its box`);
      await page.screenshot({ path: join(OUT, `embed-${name}-${scheme}.png`), fullPage: true });
      if (problems.length) {
        failed = true;
        console.error(`${name} ${scheme}: ${problems.join('; ')}`);
      }
      await context.close();
    }
  }
  console.log(`screenshots in ${OUT}`);
} finally {
  await browser.close();
}
if (failed) process.exit(1);
