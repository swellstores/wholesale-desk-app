// Screenshots of the dashboard components (components/*.tsx) with stand-in data, for reviewing them without a store.
//
//   node scripts/component-shots.mjs [--out /path/to/folder]
//
// Bundles the three components with Swell UI and Preact (esbuild), mounts each in a box the size of its place in the
// dashboard (a tab, or the order sidebar), in the dashboard's standard look (scripts/dashboard-look/), and answers its
// calls from the fixtures below. Headless Chrome through playwright-core. Light and dark, every state.
import { existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const i = process.argv.indexOf('--out');
const OUT = resolve(i > 0 ? process.argv[i + 1] : join(ROOT, 'frontend/.shots'));
const { chromium } = createRequire(join(ROOT, 'x.js'))('playwright-core');
const { build } = createRequire(join(ROOT, 'x.js'))('esbuild');

const entry = `
import { configure } from '@swell/swell-ui';
import { h, render } from 'preact';
import look from './scripts/dashboard-look/dashboard.js';
import CustomerWholesale from './components/CustomerWholesale.tsx';
import OrderWholesale from './components/OrderWholesale.tsx';
import ProductTradePrices from './components/ProductTradePrices.tsx';
const all = { CustomerWholesale, OrderWholesale, ProductTradePrices };
window.mount = (name, id, api, theme) => {
  configure({ ...look, theme });
  document.documentElement.dataset.theme = theme;
  const fetchFn = async (url, init) => {
    const key = String(url).replace('/app-api/admin', '');
    const body = api[(init?.method === 'POST' ? 'POST ' : '') + key];
    if (body === 'never') return new Promise(() => {});
    return new Response(JSON.stringify(body ?? { error: "Couldn't reach the store. Please try again." }), { status: body ? 200 : 500, headers: { 'content-type': 'application/json' } });
  };
  render(h(all[name], { context: { record: id ? { id } : {} }, fetch: fetchFn }), document.getElementById('root'));
};
`;
const out = await build({
  stdin: { contents: entry, resolveDir: ROOT, loader: 'tsx' },
  bundle: true, write: false, format: 'esm', jsx: 'automatic', jsxImportSource: 'preact',
  nodePaths: [join(ROOT, 'components/node_modules')], logLevel: 'error',
});
const js = out.outputFiles[0].text;

const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString();
const company = {
  company: { id: 'd1', name: 'Harbor Street Café', group: 'trade', terms_hold: false, tax_exempt: true },
  terms: { eligible: true, netDays: 30, limit: 5000, used: 1240, available: 3760 },
  invoices: [
    { id: 'o1', invoice_number: 'INV-1037', owed: 420, currency: 'USD', date_due: day(-9), days_late: 9 },
    { id: 'o2', invoice_number: 'INV-1042', owed: 820, currency: 'USD', date_due: day(14), days_late: 0 },
  ],
  quotes: [{ id: 'b1', number: 'Q-1006', status: 'requested', total: null, currency: 'USD' }, { id: 'b9', number: 'Q-1001', status: 'ordered', total: 1190, currency: 'USD' }],
  members: [{ id: 'a1', email: 'maya@harborstreetcafe.com', role: 'admin' }, { id: 'a2', email: 'theo@harborstreetcafe.com', role: 'buyer' }],
};
const order = { wholesale: true, order: { id: 'o2', number: '1042', currency: 'USD', paid: false }, company: { id: 'd1', name: 'Harbor Street Café' }, po_number: 'PO-7781', quote: { id: 'b9', number: 'Q-1001' }, terms: true, net_days: 30, date_due: day(14), days_late: 0, owed: 820, invoice_number: 'INV-1042' };
const product = {
  product: { id: 'p1', name: 'House espresso beans, 1 kg', sku: 'ESP-HOUSE-1K', price: 21.5, quantity_min: 6, quantity_inc: 6, who_can_buy: [], can_limit: true },
  prices: [{ group: 'trade', from_quantity: 1, price: 17.2 }, { group: 'trade', from_quantity: 24, price: 16.5 }, { group: 'distributor', from_quantity: 1, price: 14.62 }, { group: null, from_quantity: 48, price: 19.9 }],
  price_lists: [{ id: 'l1', name: 'Trade', group: 'trade', discount_percent: 20, status: 'applied' }, { id: 'l2', name: 'Distributor', group: 'distributor', discount_percent: 32, status: 'not_applied' }],
  customer_groups: [{ id: 'trade', name: 'Trade' }, { id: 'distributor', name: 'Distributor' }, { id: 'vip', name: 'VIP retail' }],
};
const limitedProduct = { ...product, product: { ...product.product, who_can_buy: ['trade', 'distributor'] } };
// name, component, record id, stand-in answers, box width, steps before the picture
const SHOTS = [
  ['customer', 'CustomerWholesale', 'a1', { '/customers/a1': { company } }, 760],
  ['customer-paused', 'CustomerWholesale', 'a1', { '/customers/a1': { company: { ...company, company: { ...company.company, terms_hold: true, tax_exempt: false }, terms: { ...company.terms, eligible: false, used: 4600, available: 400 }, quotes: [] } } }, 760],
  ['customer-applied', 'CustomerWholesale', 'a1', { '/customers/a1': { company: null, application: { id: 'e1', company: 'Pine & Rye Bakery', status: 'new', date_created: day(-4) } } }, 760],
  ['customer-none', 'CustomerWholesale', 'a1', { '/customers/a1': { company: null, application: null } }, 760],
  ['customer-loading', 'CustomerWholesale', 'a1', { '/customers/a1': 'never' }, 760],
  ['customer-error', 'CustomerWholesale', 'a1', {}, 760],
  ['customer-phone', 'CustomerWholesale', 'a1', { '/customers/a1': { company } }, 342],
  ['order', 'OrderWholesale', 'o2', { '/orders/o2': order }, 320],
  ['order-overdue', 'OrderWholesale', 'o2', { '/orders/o2': { ...order, date_due: day(-9), days_late: 9, owed: 420 } }, 320],
  ['order-paid', 'OrderWholesale', 'o2', { '/orders/o2': { ...order, owed: 0, order: { ...order.order, paid: true } } }, 320],
  ['order-paying', 'OrderWholesale', 'o2', { '/orders/o2': order }, 320, async (page) => { await page.locator('swell-button', { hasText: 'Record payment' }).click(); await page.waitForSelector('swell-input'); }],
  ['order-no-terms', 'OrderWholesale', 'o2', { '/orders/o2': { wholesale: true, order: order.order, company: order.company, po_number: 'PO-7781', quote: null, terms: false } }, 320],
  ['order-retail', 'OrderWholesale', 'o2', { '/orders/o2': { wholesale: false } }, 320],
  ['product', 'ProductTradePrices', 'p1', { '/products/p1': product }, 760],
  ['product-none', 'ProductTradePrices', 'p1', { '/products/p1': { product: { ...product.product, quantity_min: null, quantity_inc: null, can_limit: false }, prices: [], price_lists: [], customer_groups: [] } }, 760],
  ['product-limited', 'ProductTradePrices', 'p1', { '/products/p1': limitedProduct }, 760],
  ['product-limiting', 'ProductTradePrices', 'p1', { '/products/p1': product, 'POST /products/p1': { who_can_buy: ['trade'] } }, 760, async (page) => {
    await page.locator('swell-radio-option[value=only]').click();
    await page.locator('swell-checkbox', { hasText: 'Trade' }).first().locator('label').click();
    await page.locator('swell-button', { hasText: 'Save' }).click();
    await page.waitForSelector('swell-status[type=success]');
  }],
  ['product-limit-empty', 'ProductTradePrices', 'p1', { '/products/p1': product }, 760, async (page) => {
    await page.locator('swell-radio-option[value=only]').click();
    await page.locator('swell-button', { hasText: 'Save' }).click();
    await page.waitForSelector('swell-status[type=danger]');
  }],
  ['product-no-groups', 'ProductTradePrices', 'p1', { '/products/p1': { ...product, customer_groups: [] } }, 760],
  ['product-limited-phone', 'ProductTradePrices', 'p1', { '/products/p1': limitedProduct }, 342],
  ['product-phone', 'ProductTradePrices', 'p1', { '/products/p1': product }, 342],
];

mkdirSync(OUT, { recursive: true });
const exe = process.env.CHROME_PATH || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'].find(existsSync);
const browser = await chromium.launch({ headless: true, executablePath: exe });
let failed = false;
try {
  for (const [name, component, id, api, width, act] of SHOTS) {
    for (const scheme of ['light', 'dark']) {
      const context = await browser.newContext({ viewport: { width: width + 48, height: 600 }, colorScheme: scheme, deviceScaleFactor: 2 });
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', (e) => problems.push(String(e).split('\n')[0]));
            // the box stands for the dashboard's tab body or sidebar card, in the kit's colors
      await page.route('http://components.test/**', (route) =>
        route.request().url().endsWith('/bundle.js')
          ? route.fulfill({ contentType: 'text/javascript', body: js })
          : route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:24px;background:var(--swell-color-background,#fff)}#root{width:${width}px}</style></head><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>` }));
      await page.goto('http://components.test/', { waitUntil: 'load' });
      await page.waitForFunction(() => typeof window.mount === 'function', null, { timeout: 10_000 }).catch(() => problems.push('the bundle did not load'));
      if (problems.length) throw new Error(problems.join('; '));
      await page.evaluate(([c, r, a, t]) => window.mount(c, r, a, t), [component, id, api, scheme]);
      await page.waitForTimeout(700);
      if (act) {
        await act(page);
        await page.waitForTimeout(400);
      }
      const overflow = await page.evaluate(() => document.getElementById('root').scrollWidth - document.getElementById('root').clientWidth);
      if (overflow > 1) problems.push(`content is ${overflow}px wider than its box`);
      await page.screenshot({ path: join(OUT, `component-${name}-${scheme}.png`), fullPage: true });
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
process.exit(failed ? 1 : 0);
