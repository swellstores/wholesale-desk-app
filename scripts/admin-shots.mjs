// Screenshots of the admin pages with stand-in data, for reviewing the UI without a store.
//
//   node scripts/admin-shots.mjs [--out /path/to/folder] [--only overview,company-pay] [--widths 1280] [--schemes light]
//
// Starts the frontend's dev server (frontend/, vite), opens each page in headless Chrome (playwright-core) and answers
// every /app-api/admin/* call in the browser from the fixtures below, so nothing reaches a store. The dashboard's
// standard look comes from scripts/dashboard-look/, a copy of what Swell serves at /.swell/ui/v1/ on the app's address.
// Writes <shot>-<width>-<scheme>.png at 1280 and 390 wide, light and dark: every page, its empty state, its dialogs, and
// the loading and error states. Exits 1 when a page throws or scrolls sideways.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const OUT = resolve(arg('out', join(ROOT, 'frontend/.shots')));
const only = arg('only', '').split(',').filter(Boolean);
const PORT = Number(arg('port', 4317));
const { chromium } = createRequire(join(ROOT, 'x.js'))('playwright-core');

const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString();
const COMPANY = {
  id: 'd00000000000000000000001', name: 'Harbor Street Café', contact_email: 'maya@harborstreetcafe.com', group: 'trade', approved_at: day(-40), net_days: 30, credit_limit: 5000,
  credit_used: 1240, terms_hold: false, reminders_paused: false, tax_exempt: true, terms_granted_at: day(-38), terms_granted_by: 'user:6735c0a1e1b2c3d4e5f60a01', notes: 'Two sites. Ships Tuesdays.',
  certificate: { permit: 'SR-229104', states: 'OR, WA', expires: day(210) }, member_ids: ['a1', 'a2'], rep_id: 'e00000000000000000000001',
  locations: [
    { id: 'loc_main', name: 'Main café', address1: '120 Harbor Street', city: 'Portland', state: 'ME', zip: '04101', country: 'US' },
    { id: 'loc_pier', name: 'Pier kiosk', address1: '2 Commercial Wharf', address2: 'Unit 4', city: 'Portland', state: 'ME', zip: '04101', country: 'US' },
  ],
  log: [
    { date: day(-3), user: 'user:6735c0a1e1b2c3d4e5f60a01', change: 'Credit limit: 2500 → 5000' },
    { date: day(-38), user: 'user:6735c0a1e1b2c3d4e5f60a01', change: 'Net days: none → 30' },
    { date: day(-38), user: 'user:6735c0a1e1b2c3d4e5f60a01', change: 'Credit limit: none → 2500' },
  ],
};
const INVOICES = [
  { id: 'o1', number: '1037', invoice_number: 'INV-1037', owed: 420, total: 420, currency: 'USD', date_due: day(-9), days_late: 9, po_number: 'PO-7702' },
  { id: 'o2', number: '1042', invoice_number: 'INV-1042', owed: 820, total: 820, currency: 'USD', date_due: day(14), days_late: 0, po_number: 'PO-7781' },
];
const QUOTE = {
  id: 'b1', number: 'Q-1006', status: 'requested', currency: 'USD', po_number: 'PO-7781', notes: 'Monthly order for two sites. Can you do better on the beans at 24+?', date_created: day(-1), total_requested: 900, total: null,
  customer: { name: 'Maya Okafor', email: 'maya@harborstreetcafe.com' }, company_id: COMPANY.id,
  items: [
    { product_name: 'House espresso beans, 1 kg', sku: 'ESP-HOUSE-1K', quantity: 24, price: 21.5, price_quoted: null },
    { product_name: 'Compostable cups, 12 oz', variant_name: 'Case of 1,000', sku: 'CUP-12-1000', quantity: 4, price: 96, price_quoted: null },
  ],
};
const app = (i, company, status, extra = {}) => ({ id: `e${i}`, company, first_name: ['Maya', 'Jon', 'Priya', 'Sam'][i % 4], last_name: ['Okafor', 'Reyes', 'Shah', 'Lind'][i % 4], email: `buyer${i}@example.com`, business_type: ['Café', 'Grocer', 'Restaurant', 'Hotel'][i % 4], city: ['Portland', 'Seattle', 'Boise', 'Eugene'][i % 4], country: 'United States', status, date_created: day(-i - 1), ...extra });
const API = {
  '/overview': {
    applications: { waiting: 3, oldest: { company: 'Pine & Rye Bakery', date: day(-4) } }, quotes: { to_price: 2 },
    aging: { current: 3180, d1_30: 420, d31_60: 0, d60: 0, total: 3600, overdue: 420, overdue_count: 1 },
    revenue: { this_month: 18420, last_month: 15310 },
    top: [{ id: COMPANY.id, name: 'Harbor Street Café', credit_used: 1240, credit_limit: 5000 }, { id: 'd2', name: 'Pike Grocers', credit_used: 980, credit_limit: 2500 }, { id: 'd3', name: 'North Fork Hotel', credit_used: 0, credit_limit: null }],
  },
  '/applications': { results: [app(1, 'Pine & Rye Bakery', 'new', { permit: 'SR-1' }), app(2, 'Tidewater Grocers', 'new'), app(3, 'Alder Kitchen', 'new')], count: 3, page: 1, pages: 1, counts: { new: 3, approved: 12, declined: 2 } },
  '/applications/e1': { application: { ...app(1, 'Pine & Rye Bakery', 'new', { permit: 'SR-1', permit_states: 'OR', permit_expires: day(300) }), phone: '+1 503 555 0142', website: 'pineandrye.example', tax_id: '93-1234567', message: 'We run two bakeries in Portland and want to carry your beans and cups.\nHappy to send references.' }, account: { date_created: day(-400), order_count: 3 }, orders: [] },
  '/invites': {
    results: [
      { id: 'f1', email: 'jo@pineandrye.com', company_name: 'Pine & Rye Bakery', first_name: 'Jo', last_name: 'Rivera', group: 'trade', net_days: 30, credit_limit: 2500, status: 'pending', date_created: day(-2), date_expires: day(28) },
      { id: 'f2', email: 'orders@tidewater.coffee', company_name: 'Tidewater Coffee', group: 'trade', status: 'accepted', date_created: day(-9), date_expires: day(21), date_accepted: day(-6) },
      { id: 'f3', email: 'sam@alderkitchen.com', group: 'wholesale-plus', status: 'expired', date_created: day(-40), date_expires: day(-10) },
    ],
    count: 3, page: 1, pages: 1, waiting: 1,
    groups: [{ id: 'trade', name: 'Trade' }, { id: 'wholesale-plus', name: 'Wholesale plus' }], approval_group: 'trade', terms_ready: true, max: 200, days: 30,
  },
  'POST /invites': { sent: 0, ready: 2, problems: [{ row: 3, email: 'hello@alder', text: "Isn't an email address." }, { row: 4, email: 'maya@harborstreetcafe.com', text: 'Already orders wholesale, for Harbor Street Café.' }] },
  '/quotes': {
    results: [
      { id: 'b1', number: 'Q-1006', status: 'requested', customer: 'Maya Okafor', item_count: 2, total_requested: 900, total: null, currency: 'USD', po_number: 'PO-7781', date_created: day(-1) },
      { id: 'b2', number: 'Q-1005', status: 'requested', customer: 'Jon Reyes', item_count: 6, total_requested: 2140, total: null, currency: 'USD', date_created: day(-2) },
    ], count: 2, page: 1, pages: 1, counts: { requested: 2, quoted: 1, accepted: 1, ordered: 9, closed: 3 },
  },
  '/quotes/b1': { quote: QUOTE, company: { id: COMPANY.id, name: COMPANY.name, group: 'trade' } },
  '/companies': {
    results: [
      { ...COMPANY, buyers: 2, overdue: 420, terms: { eligible: true }, rep: 'Jordan Lee' },
      { id: 'd2', name: 'Pike Grocers', group: 'trade', net_days: 15, credit_limit: 2500, credit_used: 980, buyers: 1, overdue: 0, terms: { eligible: true }, rep: 'Priya Shah' },
      { id: 'd3', name: 'North Fork Hotel', group: 'trade', net_days: null, credit_limit: null, credit_used: 0, buyers: 3, overdue: 0, terms: { eligible: false }, rep: 'Jordan Lee' },
      { id: 'd4', name: 'Alder Kitchen', group: 'distributor', net_days: 30, credit_limit: 10000, credit_used: 0, terms_hold: true, buyers: 1, overdue: 0, terms: { eligible: false }, rep: null },
    ], count: 4, page: 1, pages: 1, my_rep: { id: 'e00000000000000000000001', name: 'Jordan Lee' }, rep: null, without_company: 2,
  },
  '/reps': {
    results: [
      { id: 'e00000000000000000000001', name: 'Jordan Lee', email: 'jordan@harborroasters.com', phone: '+1 503 555 0170', companies: 2, me: true, linked: true },
      { id: 'e00000000000000000000002', name: 'Priya Shah', email: 'priya@harborroasters.com', phone: '', companies: 1, me: false, linked: true },
      { id: 'e00000000000000000000003', name: 'Sam Ortiz', email: 'sam.ortiz@harborroasters.com', phone: '+1 503 555 0193', companies: 0, me: false, linked: false },
    ],
    can_link: true, max: 100,
  },
  [`/companies/${COMPANY.id}`]: {
    company: COMPANY, terms: { eligible: true, netDays: 30, limit: 5000, hold: false, used: 1240, available: 3760 },
    members: [{ id: 'a1', first_name: 'Maya', last_name: 'Okafor', email: 'maya@harborstreetcafe.com', role: 'admin' }, { id: 'a2', first_name: 'Theo', last_name: 'Blake', email: 'theo@harborstreetcafe.com', role: 'buyer' }],
    invoices: INVOICES, quotes: [{ id: 'b1', number: 'Q-1006', status: 'requested', total: null, currency: 'USD', date_created: day(-1) }, { id: 'b9', number: 'Q-1001', status: 'ordered', total: 1190, currency: 'USD', date_created: day(-28) }],
    defaults: { net_days: 30, terms_method: 'net_terms' }, vat: { enabled: false },
    reps: [{ id: 'e00000000000000000000001', name: 'Jordan Lee', email: 'jordan@harborroasters.com' }, { id: 'e00000000000000000000002', name: 'Priya Shah', email: 'priya@harborroasters.com' }],
  },
  '/invoices': {
    results: [
      { ...INVOICES[0], company_id: COMPANY.id, company: 'Harbor Street Café', date_created: day(-39), reminder_sent: 'overdue' },
      { ...INVOICES[1], company_id: COMPANY.id, company: 'Harbor Street Café', date_created: day(-16), reminder_sent: null },
      { id: 'o3', number: '1044', invoice_number: 'INV-1044', company_id: 'd2', company: 'Pike Grocers', owed: 980, currency: 'USD', date_created: day(-6), date_due: day(9), days_late: 0, po_number: null, reminder_sent: null },
      { id: 'o4', number: '1045', invoice_number: 'INV-1045', company_id: 'd5', company: 'Tidewater Grocers', owed: 1380, currency: 'USD', date_created: day(-3), date_due: day(27), days_late: 0, po_number: 'TG-88', reminder_sent: null },
    ],
    aging: { current: 3180, d1_30: 420, d31_60: 0, d60: 0, total: 3600, overdue: 420 },
  },
  '/prices': {
    results: [
      { id: 'p1', name: 'Trade', group: 'trade', discount_percent: 20, status: 'done', applied_count: 148, date_applied: day(-6), sku_count: 3 },
      { id: 'p2', name: 'Distributor', group: 'distributor', discount_percent: 32, status: 'idle', sku_count: 0 },
    ],
  },
  '/prices/p1': {
    list: {
      id: 'p1', name: 'Trade', group: 'trade', discount_percent: 20, rounding: 'cents_99', status: 'done', applied_count: 148, date_applied: day(-6), date_updated: day(-6), error: null,
      overrides: [{ sku: 'ESP-HOUSE-1K', price: 17.2, quantity_min: null }, { sku: 'ESP-HOUSE-1K', price: 16.5, quantity_min: 24 }, { sku: 'CUP-12-1000', price: 89, quantity_min: null }],
    },
    groups: [{ id: 'trade', name: 'Trade' }, { id: 'distributor', name: 'Distributor' }, { id: 'vip', name: 'VIP' }],
    taken: ['distributor'],
  },
  '/prices/new': { list: null, groups: [{ id: 'trade', name: 'Trade' }, { id: 'distributor', name: 'Distributor' }, { id: 'vip', name: 'VIP' }], taken: ['trade', 'distributor'] },
};
// A shot: a page, optionally with other stand-in data (`api`), a failing or slow API, and steps to run before the
// picture (`act`), such as opening a dialog.
const empty = { results: [], count: 0, page: 1, pages: 1 };
// customers in a wholesale group without a company (the Companies page's No company tab)
const NO_COMPANY = {
  results: [], count: 2, page: 1, pages: 1, my_rep: null, rep: null, without_company: 2,
  customers: [
    { id: 'a00000000000000000000002', first_name: 'Leo', last_name: 'Grant', email: 'leo@pinecrestdeli.com', type: 'individual', group: 'trade', order_count: 3, date_last_order: day(-12), date_created: day(-90) },
    { id: 'a00000000000000000000003', name: 'Dockside Provisions', email: 'buying@docksideprovisions.com', type: 'business', group: 'distributor', order_count: 0, date_created: day(-3) },
  ],
};
// many rows, long names, and a price list while it's applied and after it stopped
const MANY_QUOTES = {
  results: Array.from({ length: 25 }, (_, i) => ({ id: `q${i}`, number: `Q-${980 - i}`, status: i % 3 ? 'expired' : 'declined', customer: ['Maya Okafor', 'Jon Reyes', 'Priya Shah', 'The Northwest Independent Grocers and Provisioners Cooperative'][i % 4], item_count: 1 + (i % 9), total_requested: 340 + i * 97, total: i % 3 ? 310 + i * 90 : null, currency: 'USD', date_created: day(-60 - i * 3) })),
  count: 63, page: 2, pages: 3, counts: { requested: 2, quoted: 1, accepted: 1, ordered: 1249, closed: 63 },
};
const LONG = 'The Northwest Independent Grocers, Bakers and Provisioners Cooperative Association of Greater Portland';
const LONG_COMPANY = {
  ...API[`/companies/${COMPANY.id}`],
  company: { ...COMPANY, name: LONG, terms_hold: true, certificate: { ...COMPANY.certificate, expires: day(-3) }, locations: [{ ...COMPANY.locations[0], name: 'Central distribution warehouse and returns desk', address2: 'Building 14, Loading dock B, second entrance on the left' }] },
  members: [{ id: 'a1', first_name: 'Maximiliana', last_name: 'Featherstonehaugh-Okafor', email: 'maximiliana.featherstonehaugh-okafor@northwest-independent-grocers.example', role: 'admin' }],
};
const priceList = (changes) => ({ ...API['/prices/p1'], list: { ...API['/prices/p1'].list, ...changes } });

const PAGES = [
  { name: 'overview', path: '/' },
  { name: 'overview-empty', path: '/', api: { '/overview': { applications: { waiting: 0, oldest: null }, quotes: { to_price: 0 }, aging: { current: 0, d1_30: 0, d31_60: 0, d60: 0, total: 0, overdue: 0, overdue_count: 0 }, revenue: { this_month: 0, last_month: 0 }, top: [] } } },
  { name: 'overview-clear', path: '/', api: { '/overview': { ...API['/overview'], applications: { waiting: 0, oldest: null }, quotes: { to_price: 0 }, aging: { current: 3180, d1_30: 0, d31_60: 0, d60: 0, total: 3180, overdue: 0, overdue_count: 0 } } } },
  { name: 'overview-loading', path: '/', slow: true },
  { name: 'overview-error', path: '/', fail: true },
  { name: 'applications', path: '/applications' },
  { name: 'applications-empty', path: '/applications', api: { '/applications': { ...empty, counts: { new: 0, approved: 0, declined: 0 } } } },
  { name: 'applications-approved', path: '/applications?tab=approved', api: { '/applications': { ...API['/applications'], results: [app(1, 'Pine & Rye Bakery', 'approved', { company_id: 'd2' }), app(2, 'Tidewater Grocers', 'approved', { company_id: 'd3' })], count: 12 } } },
  { name: 'applications-nomatch', path: '/applications?search=zebra' },
  { name: 'applications-error', path: '/applications', fail: true },
  { name: 'applications-loading', path: '/applications', slow: true },
  { name: 'applications-selected', path: '/applications', act: async (page) => { await page.locator('table.data tbody input[type=checkbox]').nth(0).check(); await page.locator('table.data tbody input[type=checkbox]').nth(1).check(); } },
  { name: 'application-dialog', path: '/applications', act: async (page) => { await page.locator('table.data a.rowlink').first().click(); await page.waitForSelector('dialog[open] dl.facts'); } },
  { name: 'application-vat', path: '/applications', api: { '/applications/e1': { ...API['/applications/e1'], application: { ...API['/applications/e1'].application, company: 'Hafen Kaffee', city: 'Lyon', country: 'France', tax_id: '', vat_number: 'FR12345678901', vat_status: 'valid', vat_name: 'HAFEN KAFFEE SARL', vat_checked_at: day(-1), vat_consultation: 'WAPIAAAA1B2C3' } } }, act: async (page) => { await page.locator('table.data a.rowlink').first().click(); await page.waitForSelector('dialog[open] dl.facts'); } },
  { name: 'application-decline-notice', path: '/applications', api: { '/applications': { ...API['/applications'], credit_notices: true } }, act: async (page) => { await page.locator('table.data a.rowlink').first().click(); await page.waitForSelector('dialog[open] dl.facts'); await page.locator('dialog[open] swell-button', { hasText: 'Decline' }).click(); await page.waitForSelector('dialog[open] swell-textarea'); } },
  { name: 'application-decline', path: '/applications', act: async (page) => { await page.locator('table.data a.rowlink').first().click(); await page.waitForSelector('dialog[open] dl.facts'); await page.locator('dialog[open] swell-button', { hasText: 'Decline' }).click(); await page.waitForSelector('dialog[open] swell-textarea'); } },
  { name: 'applications-invited', path: '/applications?tab=invited' },
  { name: 'applications-invited-empty', path: '/applications?tab=invited', api: { '/invites': { ...API['/invites'], results: [], count: 0, waiting: 0 } } },
  { name: 'invite-one', path: '/applications', act: async (page) => { await page.locator('.page-head swell-button').click(); await page.waitForSelector('dialog[open] swell-select'); await page.locator('dialog[open] swell-input input').first().fill('jo@pineandrye.com'); } },
  { name: 'invite-no-terms', path: '/applications', api: { '/invites': { ...API['/invites'], terms_ready: false } }, act: async (page) => { await page.locator('.page-head swell-button').click(); await page.waitForSelector('dialog[open] swell-select'); } },
  { name: 'invite-csv', path: '/applications', act: async (page) => {
    await page.locator('.page-head swell-button').click();
    await page.locator('dialog[open] swell-radio-option', { hasText: 'Paste CSV' }).click();
    await page.locator('dialog[open] swell-textarea textarea').fill('email,company,first_name,last_name,group,net_days,credit_limit\njo@pineandrye.com,Pine & Rye Bakery,Jo,Rivera,trade,30,2500\norders@tidewater.coffee,Tidewater Coffee,,,,,\nhello@alder,Alder Kitchen,,,,,\nmaya@harborstreetcafe.com,Harbor Street Café,,,,,');
    await page.locator('dialog[open] swell-button', { hasText: 'Check' }).click();
    await page.waitForSelector('dialog[open] ul.problems');
  } },
  { name: 'quotes', path: '/quotes' },
  { name: 'quotes-empty', path: '/quotes', api: { '/quotes': { ...empty, counts: { requested: 0, quoted: 0, accepted: 0, ordered: 0, closed: 0 } } } },
  { name: 'quotes-many', path: '/quotes?tab=closed&page=2', api: { '/quotes': MANY_QUOTES } },
  { name: 'quote-new', path: '/quotes', act: async (page) => { await page.locator('.page-head swell-button').click(); await page.waitForSelector('dialog[open] swell-lookup'); await page.locator('dialog[open] swell-lookup input').pressSequentially('gro', { delay: 60 }); await page.waitForTimeout(500); } },
  { name: 'quote-new-chosen', path: '/quotes', act: async (page) => { await page.locator('.page-head swell-button').click(); await page.waitForSelector('dialog[open] swell-lookup'); await page.locator('dialog[open] swell-lookup input').pressSequentially('gro', { delay: 60 }); await page.waitForTimeout(500); await page.locator('dialog[open] swell-lookup-option').first().click(); await page.locator('dialog[open] swell-textarea textarea').fill('ESP-HOUSE-1K 24\nCUP-12-1000 4'); } },
  { name: 'quote', path: '/quotes/b1' },
  { name: 'quote-loading', path: '/quotes/b1', slow: true },
  { name: 'quote-error', path: '/quotes/b1', fail: true },
  { name: 'quote-saved', path: '/quotes/b1', api: { 'POST /quotes/b1': { id: 'b1' } }, act: async (page) => { await page.locator('swell-button', { hasText: 'Save draft' }).click(); await page.waitForSelector('.toast'); } },
  { name: 'quote-sent', path: '/quotes/b1', api: { '/quotes/b1': { quote: { ...QUOTE, status: 'accepted', total: 852, reply: 'Happy to do $19.50 on the beans at 24 and up.', date_quoted: day(-1), date_expires: day(13), items: QUOTE.items.map((it, i) => ({ ...it, price_quoted: i ? 96 : 19.5 })) }, company: { id: COMPANY.id, name: COMPANY.name, group: 'trade' } } } },
  { name: 'companies', path: '/companies' },
  { name: 'companies-empty', path: '/companies', api: { '/companies': empty } },
  { name: 'companies-no-company', path: '/companies?tab=no_company', api: { '/companies': NO_COMPANY } },
  { name: 'companies-no-company-empty', path: '/companies?tab=no_company', api: { '/companies': { ...NO_COMPANY, customers: [], count: 0, without_company: 0 } } },
  { name: 'companies-make', path: '/companies?tab=no_company', api: { '/companies': NO_COMPANY }, act: async (page) => { await page.locator('swell-button', { hasText: 'Make a company' }).first().click(); await page.waitForSelector('dialog[open] swell-input'); } },
  { name: 'companies-make-business', path: '/companies?tab=no_company', api: { '/companies': NO_COMPANY }, act: async (page) => { await page.locator('swell-button', { hasText: 'Make a company' }).nth(1).click(); await page.waitForSelector('dialog[open] swell-input'); } },
  { name: 'companies-mine', path: '/companies?tab=mine', api: { '/companies': { ...API['/companies'], results: API['/companies'].results.filter((c) => c.rep === 'Jordan Lee'), count: 2 } } },
  { name: 'companies-mine-unlinked', path: '/companies?tab=mine', api: { '/companies': { ...empty, my_rep: null, rep: null } } },
  { name: 'companies-rep', path: '/companies?rep=e00000000000000000000002', api: { '/companies': { ...API['/companies'], results: API['/companies'].results.filter((c) => c.rep === 'Priya Shah'), count: 1, rep: { id: 'e00000000000000000000002', name: 'Priya Shah' } } } },
  { name: 'company', path: `/companies/${COMPANY.id}` },
  { name: 'company-long', path: `/companies/${COMPANY.id}`, api: { [`/companies/${COMPANY.id}`]: LONG_COMPANY } },
  { name: 'company-remove', path: `/companies/${COMPANY.id}`, act: async (page) => { await page.locator('swell-button', { hasText: 'Remove terms' }).click(); await page.waitForSelector('dialog[open]'); } },
  { name: 'company-remove-notice', path: `/companies/${COMPANY.id}`, api: { [`/companies/${COMPANY.id}`]: { ...API[`/companies/${COMPANY.id}`], credit_notices: true } }, act: async (page) => { await page.locator('.card', { hasText: 'Payment terms' }).locator('swell-button', { hasText: 'Remove terms' }).click(); await page.waitForSelector('dialog[open] swell-textarea'); await page.locator('dialog[open] swell-textarea textarea').fill('Two invoices were paid more than 60 days late this year.'); } },
  { name: 'company-lower-limit', path: `/companies/${COMPANY.id}`, api: { [`/companies/${COMPANY.id}`]: { ...API[`/companies/${COMPANY.id}`], credit_notices: true } }, act: async (page) => { await page.locator('.card', { hasText: 'Payment terms' }).locator('swell-button', { hasText: 'Change terms' }).click(); await page.waitForSelector('dialog[open] swell-input'); await page.locator('dialog[open] swell-input input').nth(1).fill('2000'); await page.waitForSelector('dialog[open] swell-textarea'); } },
  { name: 'company-vat', path: `/companies/${COMPANY.id}`, api: { [`/companies/${COMPANY.id}`]: { ...API[`/companies/${COMPANY.id}`], company: { ...COMPANY, log: [], vat_number: 'FR12345678901', vat_status: 'valid', vat_name: 'HAFEN KAFFEE SARL', vat_checked_at: day(-1), vat_consultation: 'WAPIAAAA1B2C3' }, vat: { enabled: true } } }, act: async (page) => { await page.locator('.card', { hasText: 'VAT number' }).scrollIntoViewIfNeeded(); } },
  { name: 'company-vat-down', path: `/companies/${COMPANY.id}`, api: { [`/companies/${COMPANY.id}`]: { ...API[`/companies/${COMPANY.id}`], company: { ...COMPANY, log: [], vat_number: 'FR12345678901', vat_status: 'unavailable', vat_checked_at: day(0) }, vat: { enabled: true } } }, act: async (page) => { await page.locator('.card', { hasText: 'VAT number' }).scrollIntoViewIfNeeded(); } },
  { name: 'company-vat-new', path: `/companies/${COMPANY.id}`, api: { [`/companies/${COMPANY.id}`]: { ...API[`/companies/${COMPANY.id}`], company: { ...COMPANY, log: [] }, vat: { enabled: true } } }, act: async (page) => { await page.locator('.card', { hasText: 'VAT number' }).scrollIntoViewIfNeeded(); await page.locator('.card', { hasText: 'VAT number' }).locator('swell-input input').fill('fr 123 456 789 01'); } },
  { name: 'company-no-terms', path: `/companies/${COMPANY.id}`, api: { [`/companies/${COMPANY.id}`]: { company: { ...COMPANY, net_days: null, credit_limit: null, credit_used: 0, tax_exempt: false, certificate: null, terms_granted_at: null, notes: '', log: [] }, terms: { eligible: false, netDays: null, limit: null, hold: false, used: 0, available: null }, members: [{ id: 'a1', first_name: 'Maya', last_name: 'Okafor', email: 'maya@harborstreetcafe.com', role: 'admin' }], invoices: [], quotes: [], defaults: { net_days: 30, terms_method: null }, reps: [], vat: { enabled: false } } } },
  { name: 'company-terms', path: `/companies/${COMPANY.id}`, act: async (page) => { await page.locator('swell-button', { hasText: 'Change terms' }).click(); await page.waitForSelector('dialog[open] swell-input'); } },
  { name: 'company-pay', path: `/companies/${COMPANY.id}#pay`, act: async (page) => { await page.waitForSelector('dialog[open] .cell-input'); await page.locator('dialog[open] button.link').first().click(); } },
  { name: 'reps', path: '/reps' },
  { name: 'reps-empty', path: '/reps', api: { '/reps': { results: [], can_link: true, max: 100 } } },
  { name: 'reps-add', path: '/reps', act: async (page) => { await page.locator('.page-head swell-button').click(); await page.waitForSelector('dialog[open] swell-input'); } },
  { name: 'reps-edit', path: '/reps', act: async (page) => { await page.locator('table.data swell-button', { hasText: 'Edit' }).first().click(); await page.waitForSelector('dialog[open] swell-input'); } },
  { name: 'reps-delete', path: '/reps', act: async (page) => { await page.locator('table.data swell-button', { hasText: 'Delete' }).first().click(); await page.waitForSelector('dialog[open] swell-button'); } },
  { name: 'reps-loading', path: '/reps', slow: true },
  { name: 'invoices', path: '/invoices' },
  { name: 'invoices-shipping', path: '/invoices', api: { '/invoices': { ...API['/invoices'], results: [...API['/invoices'].results.slice(0, 3), { ...API['/invoices'].results[3], date_due: null, due_after_shipping: 30 }] } } },
  { name: 'invoices-accounting', path: '/invoices', api: { '/invoices': { ...API['/invoices'], accounting: { installed: ['xero'], method: 'net_terms' } } }, act: async (page) => { await page.locator('.card', { hasText: 'Accounting' }).scrollIntoViewIfNeeded(); } },
  { name: 'invoices-no-accounting', path: '/invoices', api: { '/invoices': { ...API['/invoices'], accounting: { installed: [], method: 'net_terms' } } }, act: async (page) => { await page.locator('.card', { hasText: 'Accounting' }).scrollIntoViewIfNeeded(); } },
  { name: 'invoices-empty', path: '/invoices', api: { '/invoices': { results: [], aging: { current: 0, d1_30: 0, d31_60: 0, d60: 0, total: 0, overdue: 0 } } } },
  { name: 'prices', path: '/prices' },
  { name: 'prices-empty', path: '/prices', api: { '/prices': { results: [] } } },
  { name: 'price', path: '/prices/p1' },
  { name: 'price-running', path: '/prices/p1', api: { '/prices/p1': priceList({ status: 'running', applied_count: 100 }) } },
  { name: 'price-failed', path: '/prices/p1', api: { '/prices/p1': priceList({ status: 'failed', applied_count: 50, error: 'Stopped after 50 products: a product could not be saved. Apply prices again to go on.' }) } },
  { name: 'price-delete', path: '/prices/p1', act: async (page) => { await page.locator('swell-button', { hasText: 'Delete price list' }).click(); await page.waitForSelector('dialog[open]'); } },
  { name: 'price-new', path: '/prices/new' },
  { name: 'price-paste', path: '/prices/p1', act: async (page) => { await page.locator('swell-button', { hasText: 'Paste CSV' }).click(); await page.waitForSelector('dialog[open] swell-textarea'); await page.locator('dialog[open] swell-textarea textarea').fill('sku,price,min_qty\nCUP-12-1000,86,10\nLID-12-1000,24.50\nnot a line'); } },
].filter((p) => !only.length || only.includes(p.name) || only.includes(p.name.split('-')[0]));
const widths = arg('widths', '1280,390').split(',').map(Number);
const schemes = arg('schemes', 'light,dark').split(',');

mkdirSync(OUT, { recursive: true });
const server = spawn('npx', ['vite', 'dev', '--port', String(PORT), '--strictPort'], { cwd: join(ROOT, 'frontend'), stdio: 'ignore', detached: true });
const stop = () => { try { process.kill(-server.pid, 'SIGTERM'); } catch {} };
process.on('exit', stop);
const base = `http://localhost:${PORT}`;
for (let i = 0; i < 120; i++) {
  try { if ((await fetch(base)).ok) break; } catch {}
  await new Promise((r) => setTimeout(r, 500));
}
const exe = process.env.CHROME_PATH || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'].find(existsSync);
const browser = await chromium.launch({ headless: true, executablePath: exe });
let failed = false;
try {
  for (const shot of PAGES) {
    const { name, path } = shot;
    for (const width of widths) {
      for (const scheme of schemes) {
        const context = await browser.newContext({ viewport: { width, height: width > 600 ? 900 : 844 }, colorScheme: scheme, deviceScaleFactor: width > 600 ? 1 : 2 });
        await context.route('**/app-api/admin/**', async (route) => {
          const url = new URL(route.request().url());
          const key = url.pathname.replace('/app-api/admin', '');
          if (shot.slow) return; // never answered: the page stays in its loading state
          if (shot.fail) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: "Couldn't reach the store. Please try again." }) });
          const method = route.request().method();
          let body = shot.api?.[`${method} ${key}`] ?? API[`${method} ${key}`] ?? shot.api?.[key] ?? API[key];
          const search = url.searchParams.get('search')?.toLowerCase();
          if (body?.results && search) body = { ...body, results: body.results.filter((r) => JSON.stringify(r).toLowerCase().includes(search)) };
          return route.fulfill(body ? { status: 200, contentType: 'application/json', body: JSON.stringify(body) } : { status: 404, contentType: 'application/json', body: JSON.stringify({ error: `No stand-in data for ${key}` }) });
        });
        await context.route('**/.swell/ui/v1/*', (route) => route.fulfill({ path: join(ROOT, 'scripts/dashboard-look', new URL(route.request().url()).pathname.split('/').pop()) }));
        const page = await context.newPage();
        const problems = [];
        page.on('pageerror', (e) => problems.push(String(e).split('\n')[0]));
        try {
          await page.goto(`${base}${path}`, { waitUntil: shot.slow ? 'load' : 'networkidle', timeout: 60_000 });
          await page.waitForSelector(shot.slow ? 'main.page .shape' : shot.fail ? 'main.page [role=alert]' : 'main.page :is(table.data, .empty, dl)', { timeout: 30_000 });
          await page.waitForTimeout(600);
          if (shot.act) {
            await shot.act(page);
            await page.waitForTimeout(400);
          }
          // a page wider than its window scrolls sideways: a layout bug on a phone
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          if (overflow > 1) problems.push(`page is ${overflow}px wider than the window`);
          await page.screenshot({ path: join(OUT, `${name}-${width}-${scheme}.png`), fullPage: !shot.act });
          if (problems.length) {
            failed = true;
            console.error(`${name} ${width} ${scheme}: ${problems.join('; ')}`);
          }
        } catch (e) {
          failed = true;
          console.error(`${name} ${width} ${scheme}: ${String(e).split('\n')[0]}`);
          await page.screenshot({ path: join(OUT, `FAILED-${name}-${width}-${scheme}.png`), fullPage: true }).catch(() => {});
        }
        await context.close();
      }
    }
  }
  console.log(`screenshots in ${OUT}`);
} finally {
  await browser.close();
  stop();
}
process.exit(failed ? 1 : 0);
