// What the cart's PO number and quote block needs to know about the signed-in buyer and their cart.
import { buyerFor, firstOrderPending, isRefusal, termsOf } from './companies';
import { baseAmount, money, storeLocaleOf, type Money } from './money';
import { findShopperCart } from './quotes';
import { minimumFor } from './settings';
import type { StoreApi } from './store-api';
import { errorText, isNum, isObj, oneLine } from './util';

// The cart's line about payment terms (when the buyer can pay on them) and the minimum order (when the buyer's group
// has one): the minimum, and what's still to add while the cart is under it.
export interface CartTerms { net_days: number; from_shipment: boolean }
export interface CartMinimum { amount: Money; first: boolean; short: Money | null }

export type CartState =
  | { signed_in: boolean; approved: false }
  | {
    signed_in: true; approved: true; quotes: boolean; po_required: boolean; po_number: string;
    terms: CartTerms | null; minimum: CartMinimum | null;
  };

// The PO number shown is the cart's own when the platform names the shopper's cart (cartId, a verified claim); without
// it, the account's latest open cart with items, which is the cart on screen unless the buyer is filling another one
// elsewhere. It is only shown: the PO is saved through the storefront's own cart, never written here.
// The minimum is the checkout guard's (order-guard.ts): the group's, or its first order minimum for the company's first
// order, against the cart's subtotal after discounts in the store's currency. It is only shown: the guard decides.
export async function cartState(api: Pick<StoreApi, 'get' | 'settings'>, accountId: string | null, cartId: string | null): Promise<CartState> {
  const buyer = await buyerFor(api, accountId);
  if (isRefusal(buyer)) return { signed_in: Boolean(accountId), approved: false };
  const { settings, company } = buyer;
  const group = company.group;
  const hasMinimum = minimumFor(group, settings.terms) !== null || minimumFor(group, settings.terms, true) !== null;
  const [cart, first, store] = await Promise.all([
    findShopperCart(api, buyer.accountId, cartId, null),
    hasMinimum ? firstOrderPending(api, company, settings.terms).catch((err: unknown) => {
      console.warn(`wholesale: cart: first order not known, the minimum order shown: ${errorText(err)}`);
      return false;
    }) : false,
    hasMinimum ? api.get('/settings/store').catch(() => null) : null,
  ]);
  const terms = termsOf(company);

  let minimum: CartMinimum | null = null;
  const least = minimumFor(group, settings.terms, first);
  if (least !== null) {
    const locale = storeLocaleOf(store);
    let short: Money | null = null;
    if (cart && isNum(cart.sub_total)) {
      const discount = isNum(cart.discount_total) ? Math.max(0, cart.discount_total) : 0;
      const left = least - baseAmount(cart, cart.sub_total - discount);
      if (left > 0.005) short = money(left, locale);
    }
    minimum = { amount: money(least, locale), first, short };
  }

  return {
    signed_in: true,
    approved: true,
    quotes: settings.quotes.quotes_enabled,
    // the checkout guard asks for a PO only on orders paid on terms
    po_required: settings.terms.po_required && terms.eligible,
    po_number: cart && isObj(cart.metadata) ? oneLine(cart.metadata.po_number, 60) : '',
    terms: settings.terms.terms_method !== null && terms.eligible && terms.netDays !== null
      ? { net_days: terms.netDays, from_shipment: settings.terms.due_from === 'shipment' }
      : null,
    minimum,
  };
}
