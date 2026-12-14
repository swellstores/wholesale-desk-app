// Screenshots of the storefront blocks (frontend/public/embed.js) with stand-in data, for reviewing them without a
// storefront.
//
//   node scripts/embed-shots.mjs [--out /path/to/folder] [--only name]
//
// Mounts each block through its registry the way a storefront does, in a box the width of its place on a page, with
// a stand-in theme's --swell-* properties (light and dark), and answers the app proxy's calls from the fixtures below.
// Also: blocks inside a section (the account section's column, the cart summary), the editor's sample (swell.json's
// declared samples; the block must not call the app), and the storefront's words in another language (context.text and
// context.t, as Wave gives them). Some shots check what they show too (check below). Headless Chrome through
// playwright-core.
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
const storefront = JSON.parse(readFileSync(join(ROOT, 'swell.json'), 'utf8')).storefront;
// a block's editor sample as Wave gives it: its data, or its source's declared sample
const sampleOf = (id) => {
  const s = storefront.embeds.blocks.find((b) => b.id === id).sample;
  return 'data' in s ? s.data : storefront.data.find((d) => d.id === s.source).sample;
};
// a newly placed block's settings as Wave saves them: each declared prop's default (Wave's defaultSettings)
const placed = (id) => Object.fromEntries(storefront.embeds.blocks.find((b) => b.id === id).props.filter((p) => p.default !== undefined).map((p) => [p.id, p.default]));
// Spanish for the shots of translated blocks: the storefront's words for a Spanish page (the declared English, with the
// merchant's translations of these)
const SPANISH = {
  ...storefront.text.words,
  terms_title: 'Condiciones de pago', terms_terms: 'Condiciones', terms_net: 'Neto {days}', terms_limit: 'Límite de crédito',
  terms_available: 'Disponible', terms_minimum: 'Pedido mínimo', terms_used_of: '{used} usados de {limit}', terms_open: 'Facturas abiertas',
  terms_invoice: 'Factura', terms_due: 'Vence', terms_amount: 'Importe', terms_overdue: 'Vencida', terms_view_invoice: 'Ver factura {number}',
  terms_how_to_pay: 'Cómo pagar', quotes_title: 'Tus cotizaciones', quote: 'Cotización {number}',
  quote_lines: { one: '{count} línea', many: '{count} de líneas', other: '{count} líneas' }, quote_po: 'N.º de OC: {po}',
  quote_requested: 'Solicitada', quote_quoted: 'Lista para aceptar', quote_accepted: 'Aceptada', quote_ordered: 'Pedida',
  quote_valid_until: 'Válida hasta el {date}', quote_awaiting: 'La estamos cotizando y te escribiremos.', quote_accept: 'Aceptar',
  quote_decline: 'Rechazar', quote_accept_named: 'Aceptar la cotización {number}', quote_decline_named: 'Rechazar la cotización {number}',
  quote_checkout: 'Pagar esta cotización', quote_checkout_note: 'Abre un pago aparte a tus precios cotizados. Tu carrito no cambia.',
  quote_order: 'Pedido {number}', quote_show_lines: 'Ver líneas', quote_reply: 'Nota nuestra',
  po_label: 'Número de orden de compra', po_hint: 'Aparece en tu pedido y tu factura.', po_save: 'Guardar', po_saved: 'Guardado',
  rq_text: '¿Necesitas precio para un pedido grande?', rq_open: 'Pedir una cotización',
  qo_title: 'Pedido rápido', qo_text: 'Escribe SKU y cantidades, o pega una lista de una hoja de cálculo.', qo_sku: 'SKU', qo_qty: 'Cantidad',
  qo_add_row: 'Agregar una fila', qo_paste: 'Pegar una lista', qo_submit: 'Agregar al carrito',
  qo_added: { one: 'Se agregó {count} línea a tu carrito.', other: 'Se agregaron {count} líneas a tu carrito.' },
  qo_some: 'Algunas líneas no se pueden agregar. Cada una dice por qué.', qo_add_rest: { one: 'Agregar la otra línea', other: 'Agregar las otras {count} líneas' },
  qo_out_of_stock: '{sku} está agotado', qo_not_found: '{sku} no está en el catálogo', qo_line_unreadable: 'Línea {line}: escribe un SKU y una cantidad',
  qo_round_min: '{sku} {from} → {to} (mínimo {min})', qo_round_case: '{sku} {from} → {to} (en cajas de {inc})', qo_rounded_list: 'Redondeado: {list}.',
  qo_and_more: { one: 'y {count} más', other: 'y {count} más' },
  qo_rounded: 'redondeado a {to}', qo_paste_label: 'SKU y cantidades',
  qo_paste_hint: 'Un SKU y una cantidad por línea, como CUP-12 24. También sirven columnas copiadas de una hoja de cálculo.',
  apply_title: 'Solicita una cuenta mayorista', apply_text: 'Cuéntanos sobre tu negocio. Revisamos cada solicitud y respondemos por correo.',
  terms_minimum_first: 'Primer pedido mínimo', info_title: 'Venta mayorista', info_text: '¿Compras para tu negocio? Abre una cuenta mayorista para ver precios de mayoreo.',
  info_terms: 'Condiciones de pago', info_terms_value: 'Neto {days} para cuentas aprobadas', info_lead_time: 'Plazo de envío', info_quotes: 'Pedidos grandes',
  info_quotes_value: 'Pide un presupuesto desde tu carrito', info_apply: 'Solicitar una cuenta', info_review: 'Revisamos las solicitudes {time}.', info_contact: '¿Preguntas?',
  co_title: 'Tu empresa', co_buyers: 'Compradores', co_admin: 'Administrador', co_buyer: 'Comprador', co_you: 'Tú', co_invited: 'Invitado',
  co_invite_dates: 'Invitado el {date} · El enlace vence el {expires}', co_remove: 'Quitar', co_cancel_invite: 'Cancelar invitación',
  co_invite: 'Invitar a un colega', co_locations: 'Ubicaciones', co_location_edit: 'Editar', co_location_add: 'Agregar una ubicación',
  co_locations_note: 'Cada ubicación está en la libreta de direcciones de cada comprador, para elegirla al pagar.',
};

const THEMES = {
  light: '--swell-color-text:#1d2433;--swell-color-muted:#5b6475;--swell-color-background:#ffffff;--swell-color-surface:#f5f3ef;--swell-color-accent:#1f3a5f;--swell-color-on-accent:#ffffff;--swell-color-border:#dedad2;--swell-font-body:Inter,system-ui,sans-serif;--swell-font-heading:Georgia,serif;--swell-radius:6px;--swell-space:8px',
  dark: '--swell-color-text:#ecebe8;--swell-color-muted:#a3a19b;--swell-color-background:#141414;--swell-color-surface:#1e1e1c;--swell-color-accent:#e8b04b;--swell-color-on-accent:#141414;--swell-color-border:#34332f;--swell-font-body:Inter,system-ui,sans-serif;--swell-font-heading:Georgia,serif;--swell-radius:6px;--swell-space:8px',
};

const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString();
const usd = (amount) => ({ amount, currency: 'USD', formatted: new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount) });
const guest = { signed_in: false, approved: false, company: null, account: null, application: null, review_time: 'within two business days' };
const customer = { ...guest, signed_in: true, account: { first_name: 'Maya', last_name: 'Chen', email: 'maya@harborstreetcafe.com' } };
const info = {
  quotes: true, terms: true, members_only: false, po_required: false, review_time: 'within two business days',
  minimums: [{ group: 'trade', amount: usd(150) }, { group: 'distributor', amount: usd(1000) }], first_order_minimums: [{ group: 'trade', amount: usd(300) }],
  approval_group: 'trade', net_days: 30, lead_time: 'Ships within 3 business days', contact_email: 'wholesale@harborroasters.com',
  signed_in: false, approved: false, under_review: false,
};
const company = storefront.data.find((d) => d.id === 'company').sample;
const companyBuyer = { ...company, role: 'buyer', can_manage: false, invites: [], members: company.members.map((m) => ({ ...m, you: !m.you, email: m.you ? null : m.email })) };
const companyNew = { ...company, members: [company.members[0]], invites: [], locations: [] };
const invitation = { status: 'pending', company: 'Harbor Street Café', invited_by: 'Maya Okafor', email: 'sam@harborstreetcafe.com', role: 'buyer', signed_in: false, email_matches: false };
const INVITE_URL = 'wholesale/apply?invite=6735c0a1e1b2c3d4e5f60811.sample-token';
const storeInvite = { kind: 'business', status: 'pending', company: 'Pine & Rye Bakery', email: 'jo@pineandrye.com', first_name: 'Jo', last_name: 'Rivera', signed_in: false, email_matches: false, approved: false, account_exists: false };
const lists = sampleOf('saved_lists');
const weekly = lists.lists.find((l) => l.name === 'Weekly café order');
const listCheck = {
  entries: weekly.lines.map((l) => ({ field: 'lines', sku: l.sku, quantity: l.quantity, name: l.name })),
  errors: { lines: 'OAT-B-12 is out of stock.' },
  problems: [{ field: 'lines', code: 'qo_out_of_stock', values: { sku: 'OAT-B-12' }, text: 'OAT-B-12 is out of stock' }],
  lines: [{ product_id: 'p1', quantity: 24 }, { product_id: 'p3', quantity: 4 }, { product_id: 'p4', quantity: 4 }],
  preview: [], rounded: [], rounding: [], name: weekly.name,
};
const listRefused = { errors: { lines: "ESP-HOUS-1K isn't in the catalog." }, problems: [{ field: 'lines', code: 'qo_not_found', values: { sku: 'ESP-HOUS-1K' }, text: "ESP-HOUS-1K isn't in the catalog" }] };
const listSaved = { message: { text: 'Saved', tone: 'success' }, reload: true, rounding: [{ code: 'qo_round_case', values: { sku: 'CUP-12-1000', from: 3, to: 4, inc: 2 }, text: 'CUP-12-1000 3 → 4 (sold in cases of 2)' }] };
const onOrder = { type: 'account', view: 'order', id: 'e00000000000000000000001', number: '1042' };
const orderSaved = {
  message: { text: 'Saved', tone: 'info' }, reload: true,
  rounding: [{ code: 'qo_round_min', values: { sku: 'ESP-HOUSE-1K', from: 4, to: 6, min: 6 }, text: 'ESP-HOUSE-1K 4 → 6 (minimum 6)' }],
  left_out: [{ code: 'qo_discontinued', values: { sku: 'DISC-1' }, text: 'DISC-1 is discontinued' }, { code: 'qo_no_sku', values: { name: 'Gift wrap' }, text: 'Gift wrap has no SKU' }],
};
const fillList = async (page) => {
  await page.locator('#b input[name=name]').fill('Saturday market');
  await page.locator('#b textarea[name=lines]').fill('ESP-HOUS-1K 12\nCUP-12-1000 3');
  await page.locator('#b form button[type=submit]').click();
};
const grid = sampleOf('variant_grid');
const onProduct = { page: { id: grid.product.id } };
const fillGrid = async (page, cells) => {
  for (const [label, qty] of cells) await page.locator(`#b input[aria-label="Quantity of ${label}"]`).fill(qty);
};
const openWith = (label) => async (page) => { await page.locator('#b button', { hasText: label }).first().click(); };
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
  problems: [{ field: 'sku_3', code: 'qo_out_of_stock', values: { sku: 'OAT-B-12' }, text: 'OAT-B-12 is out of stock' }],
  lines: [{ product_id: 'p1', quantity: 6 }, { product_id: 'p2', quantity: 3 }],
  preview: [{ name: 'House espresso beans, 1 kg', quantity: 6 }, { name: 'Compostable cups, 12 oz – Case of 1,000', quantity: 3 }],
  rounded: ['ESP-HOUSE-1K 4 → 6 (minimum 6)'],
  rounding: [{ code: 'qo_round_min', values: { sku: 'ESP-HOUSE-1K', from: 4, to: 6, min: 6 }, text: 'ESP-HOUSE-1K 4 → 6 (minimum 6)' }],
};
const allGood = { ...checked, entries: checked.entries.slice(0, 2), errors: {}, problems: [] };
// an older app's check: its problems and roundings in English only
const { problems: _p, rounding: _r, ...olderCheck } = checked;
// five problems on the pasted list: three by name, then how many more
const lineProblem = (line) => ({ field: 'lines', code: 'qo_line_unreadable', values: { line }, text: `Line ${line}: use a SKU and a quantity` });
const manyProblems = {
  entries: [], lines: [], preview: [], rounded: [], rounding: [],
  errors: { lines: 'Line 1: use a SKU and a quantity; Line 2: use a SKU and a quantity; Line 3: use a SKU and a quantity; and 2 more.' },
  problems: [1, 2, 3, 4, 5].map(lineProblem),
};
const pasted = {
  entries: [
    { field: 'lines', sku: 'ESP-HOUSE-1K', quantity: 24, name: 'House espresso beans, 1 kg' },
    { field: 'lines', sku: 'CUP-12-1000', quantity: 4, name: 'Compostable cups, 12 oz – Case of 1,000' },
    { field: 'lines', sku: 'LID-12', quantity: 4, name: 'Lids, 12 oz' },
  ],
  errors: { lines: 'Line 4: use a SKU and a quantity.' },
  problems: [lineProblem(4)],
  lines: [{ product_id: 'p1', quantity: 24 }, { product_id: 'p2', quantity: 4 }, { product_id: 'p3', quantity: 4 }],
  preview: [], rounded: [], rounding: [],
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
const editor = (block) => ({ sample: sampleOf(block), storefront: { mode: 'editor' }, page: { sample: true } });
const spanish = { text: SPANISH, storefront: { locale: 'es' } };

// Checks of a shot (context.check): each returns what's wrong, if anything
const shown = async (page) => (await page.evaluate(() => document.getElementById('b').shadowRoot?.textContent ?? '')).replace(/[\u00a0\u202f]/g, ' ');
const says = (...words) => async (page) => {
  const text = await shown(page);
  return words.filter((w) => !text.includes(w)).map((w) => `doesn't say "${w}"`);
};
const saysNot = (...words) => async (page) => {
  const text = await shown(page);
  return words.filter((w) => text.includes(w)).map((w) => `says "${w}"`);
};
const disabled = (selector) => async (page) => (await page.locator(`#b ${selector}`).first().isDisabled() ? [] : [`${selector} isn't disabled`]);
const all = (...checks) => async (page) => (await Promise.all(checks.map((c) => c(page)))).flat();
const PO_INVALID = storefront.text.words.po_invalid;
// PO number: the buyer saves one and the storefront draws the block again before setPoNumber answers (the old mount
// stops), then refuses it
const poSaved = async (page) => {
  await page.locator('#b input[name=po_number]').fill('PO 7781/B');
  await page.locator('#b form button[type=submit]').first().click();
  await page.evaluate(() => window.__stop());
};
const poRefused = (page) => page.evaluate(() => window.__po({ status: 'refused', notice: 'po_invalid' }));

// [name, block, page type, props, answers {'GET /path' | 'POST /path': body | [status, body] | 'never'}, width, act,
//  context (merged into the mount context; cart: 'ok' gives the block a storefront cart that adds everything, 'refuses'
//  one that refuses everything, 'late' one whose setPoNumber answers when the shot calls window.__po(result); in:
//  'account' or 'cart' places the block inside a stand-in account section's column or cart summary; sample: the block
//  must not call the app; text: gives the block t() as Wave does; check(page): what's wrong with the shot, if anything)]
const SHOTS = [
  ['apply-guest', 'wholesale_application', 'content', {}, { 'GET /wholesale': guest }, 1100],
  ['apply-guest-phone', 'wholesale_application', 'content', {}, { 'GET /wholesale': guest }, 358],
  ['apply-short', 'wholesale_application', 'home', { show_steps: false, optional_fields: false, certificate: false, message: false, heading: 'Open a trade account', text: '' }, { 'GET /wholesale': guest }, 720],
  ['apply-refused', 'wholesale_application', 'content', {}, { 'GET /wholesale': guest, 'POST /apply': [422, refused] }, 760, async (page) => {
    await page.locator('#b summary').click();
    await page.locator('#b input[name=permit_expires]').evaluate((el) => { el.type = 'text'; el.value = 'soon'; });
    await submit(page);
  }],
  ['apply-vat', 'wholesale_application', 'content', {}, { 'GET /wholesale': { ...guest, vat: true }, 'POST /apply': [422, { errors: { tax_id: 'VIES, the EU\'s VAT register, says this VAT number isn\'t valid. Check it, with its country code, or leave it empty.' } }] }, 900, async (page) => {
    await page.locator('#b input[name=tax_id]').fill('FR 1234567890');
    await submit(page);
  }, { check: all(says('VAT number', 'With its country code'), saysNot('EIN or resale permit')) }],
  ['apply-signed-in', 'wholesale_application', 'account', {}, { 'GET /wholesale': customer }, 760],
  ['apply-sending', 'wholesale_application', 'content', { show_steps: false }, { 'GET /wholesale': guest, 'POST /apply': 'never' }, 760, async (page) => { await fill(page); await submit(page); }],
  ['apply-sent', 'wholesale_application', 'content', {}, { 'GET /wholesale': guest, 'POST /apply': { message: { text: "Thanks, we've received your application. We'll review it within two business days and email you at maya@harborstreetcafe.com.", tone: 'success' } } }, 1100, async (page) => { await fill(page); await submit(page); }],
  ['apply-review', 'wholesale_application', 'account', {}, { 'GET /wholesale': { ...customer, application: { status: 'new', company: 'Harbor Street Café' } } }, 760],
  ['apply-approved', 'wholesale_application', 'content', {}, { 'GET /wholesale': { ...customer, approved: true, company: 'Harbor Street Café' } }, 760],
  ['apply-loading', 'wholesale_application', 'content', {}, { 'GET /wholesale': 'never' }, 760],
  ['apply-error', 'wholesale_application', 'content', {}, { 'GET /wholesale': [500, { error: 'Something went wrong. Please try again.' }] }, 760],
  ['info', 'wholesale_info', 'home', {}, { 'GET /info': info }, 1100],
  ['info-phone', 'wholesale_info', 'home', {}, { 'GET /info': info }, 358],
  ['info-column', 'wholesale_info', 'content', { heading: 'Selling our coffee', text: 'Cafés, grocers and offices buy from us at trade prices.' }, { 'GET /info': info }, 560],
  ['info-approved', 'wholesale_info', 'content', {}, { 'GET /info': { ...info, signed_in: true, approved: true } }, 900, null, { check: says('Download price list', 'as a spreadsheet (CSV)') }],
  ['info-rep', 'wholesale_info', 'content', {}, { 'GET /info': { ...info, signed_in: true, approved: true, rep: company.rep } }, 900, null, { check: all(says('Your sales rep:', 'Jordan Lee', '+1 503 555 0170'), saysNot('wholesale@harborroasters.com')) }],
  ['info-prices-phone', 'wholesale_info', 'content', {}, { 'GET /info': { ...info, signed_in: true, approved: true } }, 358],
  ['info-prices-busy', 'wholesale_info', 'content', {}, { 'GET /info': { ...info, signed_in: true, approved: true }, 'GET /price-list': 'never' }, 900, async (page) => { await page.locator('#b button', { hasText: 'Download price list' }).click(); }, { check: says('Preparing…') }],
  ['info-prices-refused', 'wholesale_info', 'content', {}, { 'GET /info': { ...info, signed_in: true, approved: true }, 'GET /price-list': [403, { error: "Your account isn't approved for wholesale ordering yet." }] }, 900, async (page) => { await page.locator('#b button', { hasText: 'Download price list' }).click(); await page.waitForTimeout(300); }, { check: says("Your account isn't approved for wholesale ordering yet.") }],
  ['info-review', 'wholesale_info', 'content', {}, { 'GET /info': { ...info, signed_in: true, under_review: true } }, 900],
  ['info-bare', 'wholesale_info', 'content', {}, { 'GET /info': { ...info, quotes: false, terms: false, net_days: null, minimums: [], first_order_minimums: [], lead_time: '', contact_email: '', review_time: '' } }, 900],
  ['info-loading', 'wholesale_info', 'content', {}, { 'GET /info': 'never' }, 900],
  ['info-error', 'wholesale_info', 'content', {}, { 'GET /info': [500, { error: 'Something went wrong. Please try again.' }] }, 900],
  ['co-admin', 'your_company', 'account', {}, { 'GET /company': company }, 1100, null, { in: 'account', check: says('Your sales rep:', 'jordan@harborroasters.com') }],
  ['co-phone', 'your_company', 'account', {}, { 'GET /company': company }, 358, null, { in: 'account' }],
  ['co-buyer', 'your_company', 'account', {}, { 'GET /company': companyBuyer }, 1100, null, { in: 'account', check: all(says('Ask an admin'), saysNot('Remove', 'Invite a colleague', 'sam@')) }],
  ['co-new', 'your_company', 'content', { heading: 'Your team' }, { 'GET /company': companyNew }, 760],
  ['co-invite', 'your_company', 'content', {}, { 'GET /company': company }, 900, openWith('Invite a colleague')],
  ['co-invite-refused', 'your_company', 'content', {}, { 'GET /company': company, 'POST /company/invite': [422, { errors: { email: 'pat@harborstreetcafe.com is already a buyer in your company.' } }] }, 900, async (page) => {
    await openWith('Invite a colleague')(page);
    await page.locator('#b input[name=email]').fill('pat@harborstreetcafe.com');
    await page.locator('#b form button[type=submit]').click();
  }, { check: says('is already a buyer') }],
  ['co-invite-sent', 'your_company', 'content', {}, { 'GET /company': company, 'POST /company/invite': { message: { text: 'Invitation sent to lee@harborstreetcafe.com. The link works for 14 days.', tone: 'success' }, reload: true } }, 900, async (page) => {
    await openWith('Invite a colleague')(page);
    await page.locator('#b input[name=email]').fill('lee@harborstreetcafe.com');
    await page.locator('#b form button[type=submit]').click();
  }, { check: all(says('Invitation sent'), saysNot('Send invitation')) }],
  ['co-location', 'your_company', 'content', {}, { 'GET /company': company }, 900, openWith('Add a location'), { check: says('United States') }],
  ['co-location-edit', 'your_company', 'account', {}, { 'GET /company': company }, 1100, openWith('Edit'), { in: 'account' }],
  ['co-location-refused', 'your_company', 'content', {}, { 'GET /company': companyNew, 'POST /company/location': [422, { errors: { address1: 'Enter the street address.', city: 'Enter the city.' } }] }, 760, async (page) => {
    await openWith('Add a location')(page);
    await page.locator('#b input[name=name]').fill('Pier kiosk');
    await page.locator('#b form button[type=submit]').click();
  }],
  ['co-remove', 'your_company', 'content', {}, { 'GET /company': company }, 900, async (page) => { await page.locator('#b button[aria-label="Remove Pat Lee"]').click(); }, { check: says('Remove Pat Lee? They can no longer order for Harbor Street Café.') }],
  ['co-loading', 'your_company', 'content', {}, { 'GET /company': 'never' }, 760],
  ['co-guest', 'your_company', 'content', {}, { 'GET /company': { approved: false, signed_in: false } }, 760, null, { check: async (page) => ((await shown(page)) ? ['a guest sees the block'] : []) }],
  ['inv-guest', 'wholesale_application', 'content', {}, { 'GET /invite': invitation }, 900, null, { url: INVITE_URL, check: says('Join Harbor Street Café', 'Sign in or create an account with sam@harborstreetcafe.com to accept.') }],
  ['inv-phone', 'wholesale_application', 'content', {}, { 'GET /invite': invitation }, 358, null, { url: INVITE_URL }],
  ['inv-ready', 'wholesale_application', 'content', {}, { 'GET /invite': { ...invitation, signed_in: true, email_matches: true, role: 'admin' } }, 900, null, { url: INVITE_URL, check: says('Accept invitation', "You'll join as an admin") }],
  ['inv-other', 'wholesale_application', 'content', {}, { 'GET /invite': { ...invitation, signed_in: true, email_matches: false } }, 900, null, { url: INVITE_URL }],
  ['inv-joined', 'wholesale_application', 'content', {}, { 'GET /invite': { ...invitation, signed_in: true, email_matches: true }, 'POST /invite': { message: { text: 'Joined', tone: 'success' }, reload: true } }, 900, async (page) => { await page.locator('#b button', { hasText: 'Accept invitation' }).click(); }, { url: INVITE_URL, check: says("You've joined Harbor Street Café") }],
  ['inv-refused', 'wholesale_application', 'content', {}, { 'GET /invite': { ...invitation, signed_in: true, email_matches: true }, 'POST /invite': [422, { errors: { _form: 'This invitation has expired. Ask your company\'s admin to invite you again.' } }] }, 900, async (page) => { await page.locator('#b button', { hasText: 'Accept invitation' }).click(); }, { url: INVITE_URL, check: says('has expired') }],
  ['binv-form', 'wholesale_application', 'content', {}, { 'GET /invite': storeInvite }, 1100, null, { url: INVITE_URL, check: all(says("You're invited. Your wholesale account opens as soon as you send this form.", 'The address your invitation was sent to.'), async (page) => ((await page.locator('#b input[name=company]').inputValue()) === 'Pine & Rye Bakery' ? [] : ['company not prefilled'])) }],
  ['binv-phone', 'wholesale_application', 'content', {}, { 'GET /invite': storeInvite }, 358, null, { url: INVITE_URL }],
  ['binv-sent', 'wholesale_application', 'content', {}, { 'GET /invite': storeInvite, 'POST /apply': { message: { text: "We've emailed jo@pineandrye.com how to set your password and sign in.", tone: 'success' } } }, 900, async (page) => { await submit(page); }, { url: INVITE_URL, check: says('Your wholesale account is open') }],
  ['binv-sign-in', 'wholesale_application', 'content', {}, { 'GET /invite': { ...storeInvite, account_exists: true } }, 900, null, { url: INVITE_URL, check: says("There's already an account for jo@pineandrye.com.") }],
  ['binv-other', 'wholesale_application', 'content', {}, { 'GET /invite': { ...storeInvite, signed_in: true } }, 900, null, { url: INVITE_URL, check: says('This invitation is for jo@pineandrye.com.') }],
  ['binv-approved', 'wholesale_application', 'content', {}, { 'GET /invite': { ...storeInvite, signed_in: true, email_matches: true, approved: true }, 'GET /wholesale': { ...customer, approved: true, company: 'Pine & Rye Bakery' } }, 900, null, { url: INVITE_URL, check: saysNot('invited') }],
  ['binv-used', 'wholesale_application', 'content', {}, { 'GET /invite': { kind: 'business', status: 'accepted', company: 'Pine & Rye Bakery', signed_in: false } }, 900, null, { url: INVITE_URL, check: says('check your email') }],
  ['binv-expired', 'wholesale_application', 'content', {}, { 'GET /invite': { kind: 'business', status: 'expired', company: 'Pine & Rye Bakery', signed_in: false } }, 900, null, { url: INVITE_URL, check: says('Ask the store for a new invitation') }],
  ['inv-expired', 'wholesale_application', 'content', {}, { 'GET /invite': { status: 'expired', company: 'Harbor Street Café', signed_in: false } }, 900, null, { url: INVITE_URL }],
  ['inv-invalid', 'wholesale_application', 'content', {}, { 'GET /invite': { status: 'invalid', signed_in: true } }, 900, null, { url: INVITE_URL }],
  ['terms', 'payment_terms', 'account', {}, { 'GET /terms': terms }, 1100],
  ['terms-phone', 'payment_terms', 'account', {}, { 'GET /terms': terms }, 358],
  ['terms-shipping', 'payment_terms', 'account', {}, { 'GET /terms': { ...terms, open_orders: [...terms.open_orders.slice(0, 2), { ...terms.open_orders[2], date_due: null, due_after_shipping: 30 }] } }, 1100, null, { check: says('30 days after shipping') }],
  ['terms-shipping-phone', 'payment_terms', 'account', {}, { 'GET /terms': { ...terms, open_orders: [...terms.open_orders.slice(0, 2), { ...terms.open_orders[2], date_due: null, due_after_shipping: 30 }] } }, 358],
  ['terms-hold', 'payment_terms', 'account', {}, { 'GET /terms': { ...terms, eligible: false, on_hold: true } }, 760],
  ['terms-none', 'payment_terms', 'account', {}, { 'GET /terms': { ...terms, eligible: false, net_days: null, credit_limit: null, credit_available: null, open_orders: [], minimum_order: null } }, 760],
  ['terms-clear', 'payment_terms', 'account', {}, { 'GET /terms': { ...terms, credit_used: usd(0), credit_available: usd(5000), open_orders: [] } }, 760],
  ['terms-first-order', 'payment_terms', 'account', {}, { 'GET /terms': { ...terms, credit_used: usd(0), credit_available: usd(5000), open_orders: [], minimum_order: usd(400), minimum_first_order: true } }, 760],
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
  ['qo-some', 'quick_order', 'content', {}, { 'GET /wholesale': buyer, 'POST /quick-order': checked }, 900, async (page) => { await fillRows(page, THREE); await submit(page); }, { check: says('OAT-B-12 is out of stock.') }],
  ['qo-some-older-app', 'quick_order', 'content', {}, { 'GET /wholesale': buyer, 'POST /quick-order': olderCheck }, 900, async (page) => { await fillRows(page, THREE); await submit(page); }, { check: says('OAT-B-12 is out of stock.') }],
  ['qo-phone', 'quick_order', 'content', {}, { 'GET /wholesale': buyer, 'POST /quick-order': checked }, 358, async (page) => { await fillRows(page, THREE); await submit(page); }],
  ['qo-paste', 'quick_order', 'content', {}, { 'GET /wholesale': buyer, 'POST /quick-order': pasted }, 900, async (page) => {
    await page.locator('#b summary').click();
    await page.locator('#b textarea[name=lines]').fill('ESP-HOUSE-1K\t24\nCUP-12-1000\t4\nLID-12\t4\nTEA 9 boxes');
    await page.locator('#b textarea[name=lines]').dispatchEvent('change');
  }, { check: says('Line 4: use a SKU and a quantity.') }],
  ['qo-paste-many', 'quick_order', 'content', {}, { 'GET /wholesale': buyer, 'POST /quick-order': manyProblems }, 900, async (page) => {
    await page.locator('#b summary').click();
    await page.locator('#b textarea[name=lines]').fill('a b c\nd e f\ng h i\nj k l\nm n o');
    await page.locator('#b textarea[name=lines]').dispatchEvent('change');
  }, { check: says('Line 3: use a SKU and a quantity; and 2 more.') }],
  ['qo-empty', 'quick_order', 'content', {}, { 'GET /wholesale': buyer }, 900, async (page) => { await submit(page); }],
  ['qo-added', 'quick_order', 'content', {}, { 'GET /wholesale': buyer, 'POST /quick-order': allGood }, 900, async (page) => { await fillRows(page, THREE.slice(0, 2)); await submit(page); }, { cart: 'ok' }],
  ['qo-save', 'quick_order', 'content', {}, { 'GET /wholesale': buyer, 'POST /quick-order': allGood }, 900, async (page) => { await fillRows(page, THREE.slice(0, 2)); await openWith('Save as list')(page); }, { check: says('Save these lines as a list') }],
  ['qo-saved', 'quick_order', 'content', {}, { 'GET /wholesale': buyer, 'POST /quick-order': allGood, 'POST /lists/save': listSaved }, 900, async (page) => {
    await fillRows(page, THREE.slice(0, 2));
    await openWith('Save as list')(page);
    await page.locator('#b input[name=name]').fill('Saturday market');
    await page.locator('#b button', { hasText: 'Save list' }).click();
  }, { check: all(says('Saved as "Saturday market". Find it under Saved lists in your account. Rounded up: CUP-12-1000 3 → 4 (sold in cases of 2).'), async (page) => ((await page.locator('#b form.panel').isVisible()) ? ['the save form is still open'] : [])) }],
  ['qo-save-refused', 'quick_order', 'content', {}, { 'GET /wholesale': buyer, 'POST /quick-order': allGood, 'POST /lists/save': [422, listRefused] }, 900, async (page) => {
    await fillRows(page, [['ESP-HOUS-1K', '12']]);
    await openWith('Save as list')(page);
    await page.locator('#b input[name=name]').fill('Saturday market');
    await page.locator('#b button', { hasText: 'Save list' }).click();
  }, { check: says("The list wasn't saved: ESP-HOUS-1K isn't in the catalog.") }],
  ['vg', 'variant_grid', 'product', {}, { 'GET /grid': grid }, 900, async (page) => { await fillGrid(page, [['Navy / M', '12'], ['Navy / L', '6']]); }, { ...onProduct, check: says('Total: 18 units', 'Sold out') }],
  ['vg-phone', 'variant_grid', 'product', {}, { 'GET /grid': grid }, 358, null, onProduct],
  ['vg-column', 'variant_grid', 'product', {}, { 'GET /grid': grid }, 480, null, onProduct],
  ['vg-cases', 'variant_grid', 'product', {}, { 'GET /grid': { ...grid, min: 6, inc: 6 } }, 900, async (page) => { await fillGrid(page, [['Oat / S', '4'], ['Oat / M', '12']]); await submit(page); }, { ...onProduct, cart: 'ok', check: says('Sold in cases of 6 for each option.', 'Added 2 lines to your cart. Rounded up: Oat / S 4 → 6.') }],
  ['vg-one-option', 'variant_grid', 'product', {}, { 'GET /grid': { ...grid, options: [grid.options[1]], variants: grid.variants.slice(0, 4).map((x) => ({ ...x, values: [x.values[1]] })), inc: 12 } }, 900, null, { ...onProduct, check: says('Sold in cases of 12 for each option.') }],
  ['vg-empty', 'variant_grid', 'product', {}, { 'GET /grid': grid }, 900, async (page) => { await submit(page); }, { ...onProduct, check: says('Enter a quantity for at least one option.') }],
  ['vg-refused', 'variant_grid', 'product', {}, { 'GET /grid': grid }, 900, async (page) => { await fillGrid(page, [['Black / L', '40']]); await submit(page); }, { ...onProduct, cart: 'refuses', check: says("A product isn't available right now") }],
  ['vg-not-buyer', 'variant_grid', 'product', {}, { 'GET /grid': { ...grid, approved: false } }, 900, null, { ...onProduct, check: async (page) => ((await shown(page)) ? ['shown to a shopper who isn\'t a buyer'] : []) }],
  ['vg-everyone', 'variant_grid', 'product', { show_to: 'everyone', heading: 'Order several sizes' }, { 'GET /grid': { ...grid, approved: false, signed_in: false } }, 900, null, { ...onProduct, check: says('Order several sizes') }],
  ['vg-no-variants', 'variant_grid', 'product', { show_to: 'everyone' }, { 'GET /grid': { available: false, approved: true, signed_in: true } }, 900, null, { ...onProduct, check: async (page) => ((await shown(page)) ? ['shown for a product without variants'] : []) }],
  ['sl-lists', 'saved_lists', 'account', {}, { 'GET /lists': lists }, 1100, null, { in: 'account', check: says('Shared with everyone who orders for Harbor Street Café.', '4 items · 42 units · Updated Dec 10, 2026 by Maya') }],
  ['sl-phone', 'saved_lists', 'account', {}, { 'GET /lists': lists }, 358, null, { in: 'account' }],
  ['sl-items', 'saved_lists', 'content', {}, { 'GET /lists': lists }, 900, async (page) => { await page.locator('#b summary').nth(1).click(); }, { check: says('Oat milk, barista edition') }],
  ['sl-items-phone', 'saved_lists', 'content', {}, { 'GET /lists': lists }, 358, async (page) => { await page.locator('#b summary').nth(1).click(); }],
  ['sl-new', 'saved_lists', 'content', {}, { 'GET /lists': lists }, 900, openWith('New list')],
  ['sl-edit', 'saved_lists', 'content', {}, { 'GET /lists': lists }, 900, async (page) => { await page.locator('#b button[aria-label="Edit Weekly café order"]').click(); }, { check: async (page) => ((await page.locator('#b textarea[name=lines]').inputValue()).startsWith('ESP-HOUSE-1K 24\nOAT-B-12 10') ? [] : ['lines not prefilled']) }],
  ['sl-refused', 'saved_lists', 'content', {}, { 'GET /lists': lists, 'POST /lists/save': [422, listRefused] }, 900, async (page) => { await openWith('New list')(page); await fillList(page); }, { check: says("ESP-HOUS-1K isn't in the catalog.") }],
  ['sl-empty-fields', 'saved_lists', 'content', {}, { 'GET /lists': lists }, 900, async (page) => { await openWith('New list')(page); await page.locator('#b form button[type=submit]').click(); }, { check: says('Enter a name for the list.', 'Enter at least one SKU.') }],
  ['sl-saved', 'saved_lists', 'content', {}, { 'GET /lists': lists, 'POST /lists/save': listSaved }, 900, async (page) => { await openWith('New list')(page); await fillList(page); }, { check: all(says('Saved "Saturday market". Rounded up: CUP-12-1000 3 → 4 (sold in cases of 2).'), saysNot('List name')) }],
  ['sl-delete', 'saved_lists', 'content', {}, { 'GET /lists': lists }, 900, async (page) => { await page.locator('#b button[aria-label="Delete Weekly café order"]').click(); }, { check: says('Delete "Weekly café order"? It\'s gone for everyone at Harbor Street Café.') }],
  ['sl-added', 'saved_lists', 'content', {}, { 'GET /lists': lists, 'POST /lists/check': listCheck }, 900, async (page) => { await page.locator('#b button[aria-label="Add Weekly café order to your cart"]').click(); }, { cart: 'ok', check: says('Added 3 lines from "Weekly café order" to your cart. Not added: OAT-B-12 is out of stock.') }],
  ['sl-none-added', 'saved_lists', 'content', {}, { 'GET /lists': lists, 'POST /lists/check': { ...listCheck, lines: [] } }, 900, async (page) => { await page.locator('#b button[aria-label="Add Weekly café order to your cart"]').click(); }, { cart: 'ok', check: says('Nothing on "Weekly café order" can be added to your cart: OAT-B-12 is out of stock.') }],
  ['sl-empty', 'saved_lists', 'account', {}, { 'GET /lists': { ...lists, lists: [] } }, 1100, null, { in: 'account', check: says('No saved lists yet.') }],
  ['sl-full', 'saved_lists', 'content', {}, { 'GET /lists': { ...lists, max_lists: 2 } }, 900, null, { check: all(says('Your company keeps 2 lists'), saysNot('New list')) }],
  ['sl-order', 'saved_lists', 'account', {}, { 'GET /lists': lists }, 1100, null, { in: 'account', page: onOrder, check: all(says('Save this order as a list', 'Everyone who orders for your company'), async (page) => ((await page.locator('#b input[name=name]').inputValue()) === 'Order 1042' ? [] : ['name not prefilled'])) }],
  ['sl-order-phone', 'saved_lists', 'account', {}, { 'GET /lists': lists }, 358, null, { in: 'account', page: onOrder }],
  ['sl-order-saved', 'saved_lists', 'account', {}, { 'GET /lists': lists, 'POST /lists/save': orderSaved }, 1100, async (page) => { await page.locator('#b form button[type=submit]').click(); }, { in: 'account', page: onOrder, check: all(says('Saved as "Order 1042". Find it under Saved lists in your account. Rounded up: ESP-HOUSE-1K 4 → 6 (minimum 6). Left out: DISC-1 is discontinued; Gift wrap has no SKU.'), saysNot('List name')) }],
  ['sl-order-taken', 'saved_lists', 'account', {}, { 'GET /lists': lists, 'POST /lists/save': [422, { errors: { name: 'Your company already has a list named "Order 1042".' } }] }, 1100, async (page) => { await page.locator('#b form button[type=submit]').click(); }, { in: 'account', page: onOrder, check: says('Your company already has a list named "Order 1042".') }],
  ['sl-order-not-buyer', 'saved_lists', 'account', {}, { 'GET /lists': { approved: false, signed_in: true } }, 760, null, { in: 'account', page: onOrder, check: saysNot('Save this order', 'Something went wrong') }],
  ['sl-order-overview', 'saved_lists', 'account', {}, { 'GET /lists': lists }, 900, null, { in: 'account', page: { type: 'account', view: 'orders' }, check: saysNot('Save this order', 'Saved lists') }],
  ['sl-loading', 'saved_lists', 'content', {}, { 'GET /lists': 'never' }, 760],
  ['sl-error', 'saved_lists', 'content', {}, { 'GET /lists': [500, { error: 'Something went wrong. Please try again.' }] }, 760],
  ['sl-guest', 'saved_lists', 'content', {}, { 'GET /lists': { approved: false, signed_in: false } }, 760, null, { check: async (page) => ((await shown(page)) ? ['a guest sees the block'] : []) }],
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
  ['qo-not-buyer-apply', 'quick_order', 'content', { apply_page: '/wholesale/trade' }, { 'GET /wholesale': customer }, 760],
  ['qo-refused', 'quick_order', 'content', {}, { 'GET /wholesale': buyer, 'POST /quick-order': allGood }, 900, async (page) => { await fillRows(page, THREE.slice(0, 2)); await submit(page); }, { cart: 'refuses' }],
  ['apply-page-body', 'wholesale_application', 'content', {}, { 'GET /wholesale': guest }, 1100, null, { page: { type: 'app', app: 'wholesale_desk', page: 'apply', params: {}, body: true }, check: async (page) => {
    const font = await page.evaluate(() => getComputedStyle(document.getElementById('b').shadowRoot.querySelector('h1')).fontFamily);
    return font.includes('Georgia') ? [] : [`the page's h1 is in ${font}, not the theme's heading font`];
  } }],
  // inside a section: the account section's main column, the cart summary (page and drawer)
  ['in-account-terms', 'payment_terms', 'account', {}, { 'GET /terms': terms }, 1100, null, { in: 'account', page: { type: 'account', view: 'overview' } }],
  ['in-account-quotes', 'wholesale_quotes', 'account', {}, { 'GET /quotes': quotes }, 1100, null, { in: 'account', page: { type: 'account', view: 'overview' } }],
  ['in-account-quick-order', 'quick_order', 'account', {}, { 'GET /wholesale': buyer, 'POST /quick-order': checked }, 1100, async (page) => { await fillRows(page, THREE); }, { in: 'account', page: { type: 'account', view: 'overview' } }],
  ['in-account-phone', 'payment_terms', 'account', {}, { 'GET /terms': terms }, 358, null, { in: 'account', page: { type: 'account', view: 'overview' } }],
  ['in-cart', 'po_and_quote', 'cart', {}, { 'GET /cart': cartState }, 1100, null, { in: 'cart', cart: 'ok' }],
  ['in-cart-open', 'po_and_quote', 'cart', {}, { 'GET /cart': cartState }, 1100, async (page) => { await page.locator('#b button[aria-expanded]').click(); }, { in: 'cart', cart: 'ok' }],
  ['in-drawer', 'po_and_quote', 'cart', {}, { 'GET /cart': cartState }, 400, null, { in: 'drawer', cart: 'ok', page: { type: 'cart', drawer: true } }],
  // the editor's samples: swell.json's own, with no app to call
  ['sample-apply', 'wholesale_application', 'content', {}, {}, 1100, null, editor('wholesale_application')],
  ['sample-terms', 'payment_terms', 'account', {}, {}, 1100, null, { ...editor('payment_terms'), in: 'account', page: { type: 'account', view: 'overview', sample: true } }],
  ['sample-company', 'your_company', 'account', {}, {}, 1100, null, { ...editor('your_company'), in: 'account', page: { type: 'account', view: 'overview', sample: true } }],
  ['sample-lists', 'saved_lists', 'account', {}, {}, 1100, null, { ...editor('saved_lists'), in: 'account', page: { type: 'account', view: 'overview', sample: true } }],
  ['sample-grid', 'variant_grid', 'product', {}, {}, 1100, null, { ...editor('variant_grid'), page: { type: 'product', sample: true } }],
  ['sample-info', 'wholesale_info', 'home', {}, {}, 1100, null, editor('wholesale_info')],
  ['sample-quotes', 'wholesale_quotes', 'account', {}, {}, 1100, null, { ...editor('wholesale_quotes'), in: 'account', page: { type: 'account', view: 'overview', sample: true } }],
  ['sample-quick-order', 'quick_order', 'account', {}, {}, 1100, null, { ...editor('quick_order'), in: 'account', page: { type: 'account', view: 'overview', sample: true }, check: disabled('button[type=submit]') }],
  ['sample-po', 'po_and_quote', 'cart', {}, {}, 1100, null, { ...editor('po_and_quote'), in: 'cart', check: disabled('form button[type=submit]') }],
  // the storefront's words for a Spanish page
  ['es-terms', 'payment_terms', 'account', {}, { 'GET /terms': terms }, 1100, null, { ...spanish, in: 'account', check: says('5000,00 US$', '420,00 US$') }],
  ['es-quotes', 'wholesale_quotes', 'account', {}, { 'GET /quotes': quotes }, 1100, null, { ...spanish, in: 'account' }],
  ['es-info', 'wholesale_info', 'home', {}, { 'GET /info': info }, 1100, null, { ...spanish, check: says('Neto 30 para cuentas aprobadas', '300,00 US$') }],
  ['es-quick-order-added', 'quick_order', 'content', {}, { 'GET /wholesale': buyer, 'POST /quick-order': allGood }, 900, async (page) => { await fillRows(page, THREE.slice(0, 2)); await submit(page); }, { ...spanish, cart: 'ok', check: says('Se agregaron 2 líneas a tu carrito. Redondeado: ESP-HOUSE-1K 4 → 6 (mínimo 6).') }],
  ['es-quick-order-some', 'quick_order', 'content', {}, { 'GET /wholesale': buyer, 'POST /quick-order': checked }, 900, async (page) => { await fillRows(page, THREE); await submit(page); }, { ...spanish, check: all(says('OAT-B-12 está agotado.', SPANISH.qo_some, 'Agregar las otras 2 líneas'), saysNot('out of stock')) }],
  ['es-quick-order-many', 'quick_order', 'content', {}, { 'GET /wholesale': buyer, 'POST /quick-order': manyProblems }, 900, async (page) => {
    await page.locator('#b summary').click();
    await page.locator('#b textarea[name=lines]').fill('a b c\nd e f\ng h i\nj k l\nm n o');
    await page.locator('#b textarea[name=lines]').dispatchEvent('change');
  }, { ...spanish, check: says('Línea 3: escribe un SKU y una cantidad; y 2 más.') }],
  ['es-po', 'po_and_quote', 'cart', {}, { 'GET /cart': cartState }, 1100, null, { ...spanish, in: 'cart', cart: 'ok' }],
  // a newly placed block (its settings as Wave saves them): the storefront's words
  ['es-apply', 'wholesale_application', 'content', placed('wholesale_application'), { 'GET /wholesale': guest }, 1100, null, { ...spanish, check: says(SPANISH.apply_title, SPANISH.apply_text) }],
  ['es-company', 'your_company', 'account', placed('your_company'), { 'GET /company': company }, 1100, null, { ...spanish, in: 'account', check: all(says(SPANISH.co_title, 'Invitado el 10 dic 2026', 'Estados Unidos'), saysNot('Your company', 'United States')) }],
  ['es-quick-order', 'quick_order', 'account', placed('quick_order'), { 'GET /wholesale': buyer }, 1100, null, { ...spanish, in: 'account', check: says(SPANISH.qo_title, SPANISH.qo_text) }],
  // a refused PO number reaches the block's mount that's there when the refusal comes, or the next one
  ['pq-refused-redrawn', 'po_and_quote', 'cart', {}, { 'GET /cart': cartState }, 1100, async (page) => {
    await poSaved(page);
    await page.evaluate(() => { window.__stop = window.__mount(); });
    await page.waitForTimeout(300);
    await poRefused(page);
  }, { in: 'cart', cart: 'late', check: says(PO_INVALID) }],
  ['pq-refused-next', 'po_and_quote', 'cart', {}, { 'GET /cart': cartState }, 1100, async (page) => {
    await poSaved(page);
    await poRefused(page);
    await page.evaluate(() => { window.__stop = window.__mount(); });
  }, { in: 'cart', cart: 'late', check: says(PO_INVALID) }],
  // and is dropped by any mount in between (here an emptied cart's), never shown later
  ['pq-refused-dropped', 'po_and_quote', 'cart', {}, { 'GET /cart': cartState }, 1100, async (page) => {
    await poSaved(page);
    await poRefused(page);
    await page.evaluate(() => { window.__count = 0; window.__mount(); window.__count = 3; window.__stop = window.__mount(); });
  }, { in: 'cart', cart: 'late', check: saysNot(PO_INVALID) }],
];

// The stand-in sections around an inline block (theme-core's account_view column and cart_summary, roughly): what
// comes before the block and after it
const SECTIONS = {
  account: [
    '<div class="sec acct"><nav><b>Account</b><span>Orders</span><span>Addresses</span><span>Sign out</span></nav><div class="col"><h1>Hi Maya</h1><p class="m">Harbor Street Café · maya@harborstreetcafe.com</p><div class="orders"><b>Recent orders</b><span>#1049 · Dec 2 · $3,000.00</span><span>#1042 · Nov 4 · $820.00</span></div><div class="blocks">',
    '</div></div></div>',
  ],
  cart: [
    '<div class="sec cart"><div class="sum"><h2>Order summary</h2><p class="row"><span>Subtotal</span><span>$833.60</span></p><p class="row"><span>Shipping</span><span>Calculated at checkout</span></p><p class="row tot"><span>Total</span><span>$833.60</span></p><input class="coupon" placeholder="Coupon code">',
    '<a class="checkout">Checkout</a></div></div>',
  ],
  drawer: [
    '<div class="sec drawer"><p class="row"><span>Subtotal</span><span>$833.60</span></p>',
    '<a class="checkout">Checkout</a></div>',
  ],
};
const NONE = ['', ''];
const SECTION_CSS = `.sec{border-radius:8px}.acct{display:grid;grid-template-columns:200px minmax(0,1fr);gap:40px}.acct nav{display:grid;gap:10px;align-content:start}
.acct h1{font-family:var(--swell-font-heading);font-size:32px;margin:0 0 4px}.m{color:var(--swell-color-muted);margin:0 0 24px}
.orders{display:grid;gap:6px;padding:16px 0;border-top:1px solid var(--swell-color-border);border-bottom:1px solid var(--swell-color-border)}
.blocks{display:grid;gap:24px;margin-top:24px}.cart{display:flex;justify-content:flex-end}.sum{display:grid;gap:16px;width:420px}
.sum h2{margin:0;font-size:20px}.row{display:flex;justify-content:space-between;margin:0}.tot{font-weight:700;font-size:18px}
.coupon{padding:10px;border:1px solid var(--swell-color-border);border-radius:6px;background:transparent;color:inherit;font:inherit}
.checkout{display:block;text-align:center;padding:14px;border-radius:6px;background:var(--swell-color-accent);color:var(--swell-color-on-accent);font-weight:600}
.drawer{display:grid;gap:16px;padding:16px;border-top:1px solid var(--swell-color-border)}
@media (max-width:700px){.acct{grid-template-columns:1fr}}`;

mkdirSync(OUT, { recursive: true });
const exe = process.env.CHROME_PATH || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'].find(existsSync);
const browser = await chromium.launch({ headless: true, executablePath: exe });
let failed = false;
try {
  for (const [name, block, pageType, props, answers, width, act, shotExtra] of SHOTS) {
    const { check, url = '', ...extra } = shotExtra || {};
    if (ONLY && !name.startsWith(ONLY)) continue;
    const section = SECTIONS[extra.in] || NONE;
    for (const scheme of ['light', 'dark']) {
      const context = await browser.newContext({ viewport: { width: width + 48, height: 700 }, colorScheme: scheme, deviceScaleFactor: 2 });
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', (e) => problems.push(String(e).split('\n')[0]));
      await page.route('http://shop.test/**', (route) => {
        const url = new URL(route.request().url());
        if (url.pathname === '/embed.js') return route.fulfill({ contentType: 'text/javascript', body: script });
        if (url.pathname.startsWith('/.swell/apps/wholesale_desk/')) {
          if (extra.sample !== undefined) problems.push(`a sample called the app: ${url.pathname}`);
          const key = `${route.request().method()} ${url.pathname.replace('/.swell/apps/wholesale_desk', '')}`;
          const answer = answers[key];
          if (answer === 'never') return; // left pending: the loading state
          const [status, body] = Array.isArray(answer) ? answer : answer ? [200, answer] : [404, { error: 'Not found' }];
          return route.fulfill({ status, json: body });
        }
        return route.fulfill({
          contentType: 'text/html',
          body: `<!doctype html><html><head><meta charset="utf-8"><style>:root{${THEMES[scheme]}}body{margin:0;padding:24px;background:var(--swell-color-background);color:var(--swell-color-text);font-family:var(--swell-font-body)}#root{width:${width}px}${SECTION_CSS}</style></head><body><div id="root">${section[0]}${section === NONE ? '<div id="b"></div>' : '<div data-block-type="app_block"><div id="b" class="swell-app-block"></div></div>'}${section[1]}</div><script src="/embed.js"></script></body></html>`,
        });
      });
      await page.goto(`http://shop.test/${url}`, { waitUntil: 'load' });
      await page.evaluate(([block, props, pageType, extra]) => {
        const entry = window.SwellAppBlocks.find((e) => e.app === 'wholesale_desk');
        const { cart, in: _in, storefront, page: where, text, ...more } = extra || {};
        // context.t as Wave's registry gives it: {name} filled, a plural form by Intl.PluralRules for the page's locale
        const locale = storefront && storefront.locale;
        const rules = new Intl.PluralRules(locale);
        const t = text && ((key, v) => {
          let s = Object.hasOwn(text, key) ? text[key] : null;
          v = v && typeof v === 'object' ? v : {};
          if (s && typeof s === 'object') s = s[typeof v.count === 'number' ? rules.select(v.count) : 'other'] ?? s.other;
          return typeof s !== 'string' ? key : s.replace(/\{([a-z_][a-z0-9_]*)\}/g, (a, n) => (Object.hasOwn(v, n) ? String(v[n]) : a));
        });
        const answer = (status) => async () => ({ status, count: 3, notice: status === 'ok' ? null : 'item_unavailable' });
        // 'late': setPoNumber answers when the shot calls window.__po(result)
        const setPoNumber = cart === 'late' ? () => new Promise((resolve) => { window.__po = resolve; }) : async () => ({ status: 'ok', count: 3, notice: 'po_saved' });
        window.__count = 3;
        const context = {
          props, app: 'wholesale_desk', block,
          storefront: { storeId: 'store', storefrontId: 'sf', mode: 'live', ...storefront },
          page: { type: pageType, ...where }, proxy: '/.swell/apps/wholesale_desk', publicKey: 'pk',
          href: (path) => `${locale && locale !== 'en' ? `/${locale}` : ''}${path}`,
          ...(cart ? { cart: { add: answer(cart === 'refuses' ? 'refused' : 'ok'), setPoNumber, open() {}, count: () => window.__count } } : {}),
          ...(text ? { text, t } : {}),
          ...more,
        };
        // the storefront mounting the block again (as when it draws the block's section again), and the mount's stop
        window.__mount = () => entry.blocks[block].mount(document.getElementById('b'), context);
        window.__stop = window.__mount();
      }, [block, props, pageType, extra]);
      await page.waitForTimeout(400);
      if (act) {
        await act(page);
        await page.waitForTimeout(500);
      }
      if (check) problems.push(...(await check(page)));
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
