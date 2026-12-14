// The app's account pages (swell.json storefront.pages), answered in the shape every theme's app page layout shows:
// {title, body (HTML), items [{title, text, url}]}. The layout draws no buttons, so accepting or declining a quote
// stays with the Your quotes block.
import type { TermsData } from './companies';
import { formatMoney, type StoreLocale } from './money';
import type { Obj } from './util';

export interface PageItem { title: string; text?: string; url?: string }
export interface AppPage { title: string; body?: string; items?: PageItem[] }

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const para = (s: string) => `<p>${esc(s).replace(/\n/g, '<br>')}</p>`;

// A date in the store's locale; `utc` for a due date, stored as midnight UTC
function day(iso: unknown, locale: string, utc = false): string {
  if (typeof iso !== 'string' || !Number.isFinite(Date.parse(iso))) return '';
  for (const loc of [locale, 'en-US']) {
    try {
      return new Intl.DateTimeFormat(loc, { dateStyle: 'medium', ...(utc ? { timeZone: 'UTC' } : {}) }).format(new Date(iso));
    } catch {
      // an unknown locale: try the next
    }
  }
  return iso.slice(0, 10);
}

// A storefront path from a link on the store's own host (a cart's checkout_url), else nothing
function storefrontPath(url: unknown): string | undefined {
  if (typeof url !== 'string' || !url) return undefined;
  if (url.startsWith('/') && !url.startsWith('//')) return url;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' ? `${u.pathname}${u.search}` : undefined;
  } catch {
    return undefined;
  }
}

const STATUS: Record<string, string> = {
  requested: 'Requested', quoted: 'Ready to accept', accepted: 'Accepted', ordered: 'Ordered', declined: 'Declined', expired: 'Expired',
};

// /wholesale/quotes: the signed-in customer's quotes, newest first
export function quotesPage(quotes: readonly Obj[], store: StoreLocale): AppPage {
  const items = quotes.map((q): PageItem => {
    const status = typeof q.status === 'string' ? STATUS[q.status] ?? '' : '';
    const total = typeof q.total === 'number' ? q.total : typeof q.total_requested === 'number' ? q.total_requested : null;
    const count = typeof q.item_count === 'number' ? q.item_count : Array.isArray(q.items) ? q.items.length : 0;
    const currency = typeof q.currency === 'string' && q.currency ? q.currency : store.currency;
    const reply = typeof q.reply === 'string' ? q.reply.trim() : '';
    const text = [
      day(q.date_created, store.locale),
      `${count} ${count === 1 ? 'line' : 'lines'}`,
      total === null ? '' : formatMoney(total, currency, store.locale),
      typeof q.po_number === 'string' && q.po_number ? `PO number: ${q.po_number}` : '',
      q.status === 'quoted' && q.date_expires ? `Valid until ${day(q.date_expires, store.locale)}` : '',
      q.status === 'requested' ? 'We\'re pricing it and will email you.' : '',
      reply ? `Note from us: ${reply}` : '',
    ].filter(Boolean).join(' · ');
    const url = q.status === 'accepted' ? storefrontPath(q.checkout_url)
      : q.status === 'ordered' && q.order_number ? `/account/orders/${encodeURIComponent(String(q.order_number))}` : undefined;
    return { title: `Quote ${String(q.number ?? '')}${status ? ` · ${status}` : ''}`, text, ...(url ? { url } : {}) };
  });
  return {
    title: 'Your quotes',
    ...(items.length ? {} : { body: para('No quotes yet. Request one from your cart: we\'ll price it and email you.') }),
    items,
  };
}

// /wholesale/invoices: an approved buyer's terms and open invoices; anyone else gets the 404 page
export function invoicesPage(terms: TermsData, locale: string): AppPage | { status: 'forbidden' } {
  if (!terms.approved) return { status: 'forbidden' };
  const hasTerms = typeof terms.net_days === 'number' && terms.net_days > 0 && (terms.eligible === true || terms.on_hold === true);
  const facts = [
    hasTerms ? `Terms: Net ${terms.net_days}` : 'No payment terms yet. You pay at checkout.',
    hasTerms && terms.credit_limit ? `Credit limit: ${terms.credit_limit.formatted}` : '',
    hasTerms && terms.credit_available ? `Available: ${terms.credit_available.formatted}` : '',
    terms.minimum_order ? `${terms.minimum_first_order ? 'Minimum first order' : 'Minimum order'}: ${terms.minimum_order.formatted}` : '',
  ].filter(Boolean).join(' · ');
  const open = terms.open_orders ?? [];
  const howToPay = terms.how_to_pay?.trim() ?? '';
  const body = [
    terms.company ? para(terms.company) : '',
    para(facts),
    terms.on_hold ? para('New orders on terms are on hold until overdue invoices are paid.') : '',
    open.length ? '' : para('No open invoices.'),
    howToPay && (hasTerms || open.length) ? `<p><strong>How to pay</strong></p>${para(howToPay)}` : '',
  ].join('');
  return {
    title: 'Open invoices',
    body,
    items: open.map((o) => ({
      title: `${o.invoice_number || o.number} · ${o.total.formatted}`,
      text: [o.date_due ? `Due ${day(o.date_due, locale, true)}` : o.due_after_shipping ? `Due ${o.due_after_shipping} ${o.due_after_shipping === 1 ? 'day' : 'days'} after shipping` : '', o.overdue ? 'Overdue' : ''].filter(Boolean).join(' · '),
      url: storefrontPath(o.invoice_url) ?? `/account/orders/${encodeURIComponent(o.number)}`,
    })),
  };
}
