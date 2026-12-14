// Screenshots of the printable invoice and statement with stand-in data, for reviewing them without a store.
//
//   node scripts/invoice-shots.mjs [--out /path/to/folder]
//
// Builds the pages' HTML from frontend/lib/invoice-page.ts and statement-page.ts and opens them in headless Chrome
// (playwright-core): invoices open, overdue and paid, statements with and without anything owed, at 1280 and 390 wide,
// and as printed (PDFs).
import { existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const i = process.argv.indexOf('--out');
const OUT = resolve(i > 0 ? process.argv[i + 1] : join(ROOT, 'frontend/.shots'));
const { chromium } = createRequire(join(ROOT, 'x.js'))('playwright-core');
const { buildSync } = createRequire(join(ROOT, 'x.js'))('esbuild');

mkdirSync(OUT, { recursive: true });
const load = async (file) => {
  const built = join(OUT, file.replace(/\.ts$/, '.mjs'));
  buildSync({ entryPoints: [join(ROOT, 'frontend/lib', file)], bundle: true, format: 'esm', platform: 'neutral', outfile: built, logLevel: 'error' });
  return import(`${pathToFileURL(built).href}?${Date.now()}`);
};
const { invoiceHtml } = await load('invoice-page.ts');
const { statementHtml } = await load('statement-page.ts');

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

const line = (n, owed, total, due, late = 0, extra = {}) => ({ order_id: `o${n}`, number: String(n), invoice_number: `INV-${n}`, date: day(-(late + 30)), date_due: due, due_after_shipping: null, days_late: late, total, owed, ...extra });
const statement = {
  as_of: day(0), total: 4240, overdue: 420, payments_since: day(-90), received: 1820,
  aging: { current: 3820, d1_30: 420, d31_60: 0, d60: 0 },
  open: [line(1037, 420, 420, day(-9), 9), line(1042, 820, 876, day(14)), line(1049, 3000, 3000, null, 0, { due_after_shipping: 30, date: day(-2) })],
  payments: [
    { date: day(-12), invoice_number: 'INV-1042', reference: 'ACH: 88213045', amount: 56 },
    { date: day(-40), invoice_number: 'INV-1031', reference: 'Check: 4412', amount: 1764 },
  ],
};
const sview = { store, company: 'Harbor Street Café', vat_number: null, currency: 'USD', statement, invoiceUrl: (id) => `/.swell/apps/wholesale_desk/invoice/${id}?t=x` };
const SVIEWS = {
  open: sview,
  clear: { ...sview, statement: { ...statement, total: 0, overdue: 0, received: 4240, aging: { current: 0, d1_30: 0, d31_60: 0, d60: 0 }, open: [] } },
  quiet: { ...sview, store: { name: 'Northwind Coffee Supply', remit_to: '', how_to_pay: '' }, statement: { ...statement, overdue: 0, total: 3820, aging: { current: 3820, d1_30: 0, d31_60: 0, d60: 0 }, open: statement.open.slice(1), payments: [], received: 0 } },
};
const PAGES = [
  ...Object.entries(VIEWS).map(([name, view]) => [`invoice-${name}`, () => invoiceHtml(view)]),
  ...Object.entries(SVIEWS).map(([name, view]) => [`statement-${name}`, () => statementHtml(view)]),
];

const exe = process.env.CHROME_PATH || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'].find(existsSync);
const browser = await chromium.launch({ headless: true, executablePath: exe });
try {
  const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1].split(',') : null;
  for (const [name, html] of PAGES) {
    if (only && !only.some((o) => name.startsWith(o))) continue;
    for (const width of [1280, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: width > 600 ? 1 : 2 });
      const page = await context.newPage();
      await page.setContent(html(), { waitUntil: 'load' });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 1) console.error(`${name} ${width}: page is ${overflow}px wider than the window`);
      await page.screenshot({ path: join(OUT, `${name}-${width}.png`), fullPage: true });
      if (width === 1280 && name.endsWith('-open')) await page.pdf({ path: join(OUT, `${name}.pdf`), format: 'Letter' });
      await context.close();
    }
  }
  console.log(`screenshots in ${OUT}`);
} finally {
  await browser.close();
}
