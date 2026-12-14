// The account pages /wholesale/quotes and /wholesale/invoices: their answers in the app page layout's shape
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { invoicesPage, quotesPage } from '../../functions/lib/pages';
import { post as quotesSource, config as quotesConfig } from '../../functions/storefront-quotes-page';
import { post as invoicesSource, config as invoicesConfig } from '../../functions/storefront-invoices-page';
import { bridgeBody, buyerDb, fakeSwell, ids, requestFor, settingsWith, type Rec } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const usd = { currency: 'USD', locale: 'en-US' };
const QUOTES = 'apps/wholesale_desk/quotes';
const quote = (over: Rec = {}) => ({
  id: 'q1', account_id: ids.account, number: 'Q-1004', status: 'quoted', currency: 'USD', item_count: 2, total_requested: 900, total: 833.6,
  po_number: 'PO-7781', reply: 'Volume pricing applied.', date_created: '2026-11-10T15:00:00.000Z', date_expires: '2026-12-11T10:00:00.000Z', ...over,
});
const termsOrder = (number: string, owed: number, due: string) => ({
  id: `0${number.padStart(23, '0')}`, number, account_id: ids.account, grand_total: owed, payment_balance: -owed,
  $app: { wholesale_desk: { terms: true, company_id: ids.company, date_due: due } },
});

describe('quotesPage', () => {
  it('lists each quote with its status in words, total, expiry and the store\'s note', () => {
    expect(quotesPage([quote()], usd)).toEqual({
      title: 'Your quotes',
      items: [{
        title: 'Quote Q-1004 · Ready to accept',
        text: 'Nov 10, 2026 · 2 lines · $833.60 · PO number: PO-7781 · Valid until Dec 11, 2026 · Note from us: Volume pricing applied.',
      }],
    });
  });

  it('links an accepted quote to its checkout on this storefront and an ordered one to its order', () => {
    const [accepted, ordered, requested] = quotesPage([
      quote({ status: 'accepted', checkout_url: 'https://shop.example/checkout/abc?x=1' }),
      quote({ status: 'ordered', order_number: '1050' }),
      quote({ status: 'requested', total: null, item_count: 1, reply: '', po_number: '' }),
    ], usd).items!;
    expect(accepted!.url).toBe('/checkout/abc?x=1');
    expect(ordered!.url).toBe('/account/orders/1050');
    expect(requested).toEqual({ title: 'Quote Q-1004 · Requested', text: 'Nov 10, 2026 · 1 line · $900.00 · We\'re pricing it and will email you.' });
  });

  it('says so when there are none', () => {
    expect(quotesPage([], usd)).toEqual({ title: 'Your quotes', body: '<p>No quotes yet. Request one from your cart: we&#39;ll price it and email you.</p>', items: [] });
  });
});

describe('invoicesPage', () => {
  const money = (amount: number, formatted: string) => ({ amount, currency: 'USD', formatted });
  const terms = {
    approved: true, company: 'Harbor & Co', eligible: true, net_days: 30, credit_limit: money(5000, '$5,000.00'), credit_available: money(4180, '$4,180.00'),
    on_hold: false, minimum_order: null, how_to_pay: 'ACH to <Harbor>\nOr mail a check.',
    open_orders: [
      { order_id: 'o1', number: '1042', invoice_number: 'INV-1042', total: money(820, '$820.00'), date_due: '2026-12-04T00:00:00.000Z', due_after_shipping: null, overdue: false, invoice_url: '/.swell/apps/wholesale_desk/invoice/o1?t=x' },
      { order_id: 'o2', number: '1037', invoice_number: '', total: money(420, '$420.00'), date_due: '2026-11-20T00:00:00.000Z', due_after_shipping: null, overdue: true, invoice_url: null },
    ],
  };

  it('shows the terms, escaped, and each open invoice with its link', () => {
    expect(invoicesPage(terms, 'en-US')).toEqual({
      title: 'Open invoices',
      body: '<p>Harbor &#38; Co</p><p>Terms: Net 30 · Credit limit: $5,000.00 · Available: $4,180.00</p>'
        + '<p><strong>How to pay</strong></p><p>ACH to &#60;Harbor&#62;<br>Or mail a check.</p>',
      items: [
        { title: 'INV-1042 · $820.00', text: 'Due Dec 4, 2026', url: '/.swell/apps/wholesale_desk/invoice/o1?t=x' },
        { title: '1037 · $420.00', text: 'Due Nov 20, 2026 · Overdue', url: '/account/orders/1037' },
      ],
    });
  });

  it('says when nothing is owed or terms are on hold, and is the 404 page for anyone but a buyer', () => {
    const page = invoicesPage({ ...terms, on_hold: true, open_orders: [] }, 'en-US') as { body: string };
    expect(page.body).toContain('<p>New orders on terms are on hold until overdue invoices are paid.</p><p>No open invoices.</p>');
    expect(invoicesPage({ approved: false }, 'en-US')).toEqual({ status: 'forbidden' });
  });
});

describe('the page sources', () => {
  it('are public POST routes', () => {
    expect(quotesConfig.route).toEqual({ methods: ['post'], public: true });
    expect(invoicesConfig.route).toEqual({ methods: ['post'], public: true });
  });

  it('quotes_page reads only the signed-in customer\'s quotes', async () => {
    const fake = fakeSwell({ db: { [QUOTES]: [quote(), quote({ id: 'q2', number: 'Q-9', account_id: 'someone-else' })] } });
    const call = bridgeBody('data', 'quotes_page');
    const page = await quotesSource(requestFor(fake, call, { account_id: ids.account }));
    expect(page).toMatchObject({ title: 'Your quotes', items: [{ title: 'Quote Q-1004 · Ready to accept' }] });
    expect((page as { items: unknown[] }).items).toHaveLength(1);
    expect(await quotesSource(requestFor(fake, call))).toEqual({ status: 'forbidden' });
    await expect(quotesSource(requestFor(fake, bridgeBody('data', 'quotes'), { account_id: ids.account }))).rejects.toMatchObject({ status: 400 });
  });

  it('invoices_page links each invoice on this storefront; a customer outside a company gets the 404 page', async () => {
    const fake = fakeSwell({ settings: settingsWith(), db: { ...buyerDb(), orders: [termsOrder('1042', 820, '2026-12-04T00:00:00.000Z')] } });
    const call = bridgeBody('data', 'invoices_page', undefined, { locale: 'en-US' });
    const page = await invoicesSource(requestFor(fake, call, { account_id: ids.account })) as { items: Rec[] };
    expect(page.items).toHaveLength(1);
    expect(page.items[0]!.url).toMatch(/^\/\.swell\/apps\/wholesale_desk\/invoice\/0+1042\?t=\d+\./);
    const outsider = fakeSwell({ settings: settingsWith(), db: { accounts: [{ id: ids.account, email: 'x@y.z' }] } });
    expect(await invoicesSource(requestFor(outsider, call, { account_id: ids.account }))).toEqual({ status: 'forbidden' });
    expect(await invoicesSource(requestFor(outsider, call))).toEqual({ status: 'forbidden' });
  });
});
