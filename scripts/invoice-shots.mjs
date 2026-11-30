// Screenshots of the printable invoice with stand-in data, for reviewing it without a store.
//
//   node scripts/invoice-shots.mjs [--out /path/to/folder]
//
// Builds the page's HTML from frontend/lib/invoice-page.ts and opens it in headless Chrome (playwright-core, found in
// WAVE_NODE_MODULES or ../wave/node_modules): open, overdue and paid, at 1280 and 390 wide, and as printed (a PDF).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const i = process.argv.indexOf('--out');
const OUT = resolve(i > 0 ? process.argv[i + 1] : join(ROOT, 'frontend/.shots'));
const mods = process.env.WAVE_NODE_MODULES || resolve(ROOT, '../wave/node_modules');
const { chromium } = createRequire(join(mods, 'x.js'))('playwright-core');
const { transformSync } = createRequire(join(ROOT, 'frontend/node_modules/x.js'))('esbuild');

mkdirSync(OUT, { recursive: true });
const built = join(OUT, 'invoice-page.mjs');
writeFileSync(built, transformSync(readFileSync(join(ROOT, 'frontend/lib/invoice-page.ts'), 'utf8'), { loader: 'ts', format: 'esm' }).code);
const { invoiceHtml } = await import(`${pathToFileURL(built).href}?${Date.now()}`);

const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString();
const order = {
  number: '1042', currency: 'USD', date_created: day(-16), sub_total: 900, discount_total: 48, shipment_total: 24, tax_total: 0, grand_total: 876, payment_total: 0,
  billing: { name: 'Maya Okafor', address1: '418 Harbor Street', city: 'Portland', state: 'OR', zip: '97209', country: 'US' },
  items: [
    { product_name: 'House espresso beans, 1 kg', sku: 'ESP-HOUSE-1K', quantity: 24, price: 21.5, price_total: 516 },
    { product_name: 'Compostable cups, 12 oz', variant_name: 'Case of 1,000', sku: 'CUP-12-1000', quantity: 4, price: 96, price_total: 384 },
  ],
};
const store = { name: 'Northwind Coffee Supply', remit_to: 'Northwind Coffee Supply\n2200 Mill Road\nPortland, OR 97210', how_to_pay: 'Bank transfer (ACH): routing 000000000, account 000000000.\nOr mail a check to the address on this invoice.' };
const base = { store, invoice_number: 'INV-1042', order, company: 'Harbor Street Café', po_number: 'PO-7781', quote_number: 'Q-1001' };
const VIEWS = {
  open: { ...base, date_due: day(14), owed: 876, paid: false },
  overdue: { ...base, date_due: day(-9), owed: 476, paid: false, order: { ...order, payment_total: 400 } },
  paid: { ...base, date_due: day(-2), owed: 0, paid: true, order: { ...order, payment_total: 876 } },
  bare: { store: { name: 'Northwind Coffee Supply', remit_to: '', how_to_pay: '' }, invoice_number: '1050', order: { ...order, billing: {}, discount_total: 0, shipment_total: 0, sub_total: 900, grand_total: 900 }, company: 'Pike Grocers', po_number: null, quote_number: null, date_due: day(20), owed: 900, paid: false },
};

const exe = process.env.CHROME_PATH || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'].find(existsSync);
const browser = await chromium.launch({ headless: true, executablePath: exe });
try {
  for (const [name, view] of Object.entries(VIEWS)) {
    for (const width of [1280, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: width > 600 ? 1 : 2 });
      const page = await context.newPage();
      await page.setContent(invoiceHtml(view), { waitUntil: 'load' });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 1) console.error(`invoice-${name} ${width}: page is ${overflow}px wider than the window`);
      await page.screenshot({ path: join(OUT, `invoice-${name}-${width}.png`), fullPage: true });
      if (width === 1280 && name === 'open') await page.pdf({ path: join(OUT, 'invoice-open.pdf'), format: 'Letter' });
      await context.close();
    }
  }
  console.log(`screenshots in ${OUT}`);
} finally {
  await browser.close();
}
