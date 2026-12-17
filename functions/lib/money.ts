// Money for the storefront: amounts in the store's base currency, formatted for its locale.
import { isNum, isObj, round2, type Obj } from './util';

export interface Money { amount: number; currency: string; formatted: string }
export interface StoreLocale { currency: string; locale: string }

export const DEFAULT_LOCALE: StoreLocale = { currency: 'USD', locale: 'en-US' };

export function formatMoney(amount: number, currency: string, locale: string): string {
  for (const loc of [locale, 'en-US']) {
    try {
      return new Intl.NumberFormat(loc, { style: 'currency', currency }).format(amount);
    } catch {
      // an unknown locale or currency: try the next
    }
  }
  return `${amount.toFixed(2)} ${currency}`;
}

// A quantity break: from `min` units, `price` each
export interface PriceBreak { min: number; price: number }

// A record priced with Swell's $pricing: its quantity breaks, the rules for more than one, lowest quantity first
export function breaksOf(record: Obj): PriceBreak[] {
  const rules = (Array.isArray(record.prices) ? record.prices : []).filter((r: unknown): r is Obj => isObj(r) && isNum(r.price) && Number.isInteger(r.quantity_min) && (r.quantity_min as number) > 1);
  return rules.map((r: Obj) => ({ min: r.quantity_min as number, price: round2(r.price) })).sort((a: PriceBreak, b: PriceBreak) => a.min - b.min || a.price - b.price);
}

// The price for one at a quantity: the lowest break it reaches, else the price for one
export function priceAt(price: number, breaks: readonly PriceBreak[], quantity: number): number {
  let out = price;
  for (const b of breaks) if (b.min <= quantity && b.price < out) out = b.price;
  return out;
}

export function money(amount: number, store: StoreLocale): Money {
  const a = round2(amount);
  return { amount: a, currency: store.currency, formatted: formatMoney(a, store.currency, store.locale) };
}

// The store's base currency and locale from its settings (GET /settings/store answers {currency, locale, ...};
// an answer nested as {store: {...}}, as GET /settings is, is read too). Defaults: USD, en-US.
export function storeLocaleOf(raw: unknown): StoreLocale {
  const s: Obj = isObj(raw) ? (isObj(raw.store) ? raw.store : raw) : {};
  const currency = typeof s.currency === 'string' && /^[A-Za-z]{3}$/.test(s.currency) ? s.currency.toUpperCase() : DEFAULT_LOCALE.currency;
  const locale = typeof s.locale === 'string' && /^[A-Za-z]{2,3}([-_][A-Za-z0-9]{2,8})*$/.test(s.locale) ? s.locale.replace(/_/g, '-') : DEFAULT_LOCALE.locale;
  return { currency, locale };
}

// An order amount in the store's base currency: an order placed in another currency carries currency_base and
// currency_rate (base → order currency, SAS Admin.getCurrencyRate: amount × rate), so base = amount / rate.
export function baseAmount(order: Obj, amount: number): number {
  const rate = order.currency_rate;
  if (
    typeof order.currency === 'string' && typeof order.currency_base === 'string'
    && order.currency !== order.currency_base && isNum(rate) && rate > 0
  ) return amount / rate;
  return amount;
}

// What an order still owes in its own currency: -payment_balance when negative, else 0
export function owed(order: Obj): number {
  const balance = order.payment_balance;
  return isNum(balance) && balance < 0 ? round2(-balance) : 0;
}
