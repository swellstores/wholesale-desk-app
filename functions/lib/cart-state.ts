// What the cart's PO number and quote block needs to know about the signed-in buyer and their cart.
import { buyerFor, isRefusal, termsOf } from './companies';
import { findShopperCart } from './quotes';
import type { StoreApi } from './store-api';
import { isObj, oneLine } from './util';

export type CartState =
  | { signed_in: boolean; approved: false }
  | { signed_in: true; approved: true; quotes: boolean; po_required: boolean; po_number: string };

// The PO number shown is the cart's own when the platform names the shopper's cart (cartId, a verified claim); without
// it, the account's latest open cart with items, which is the cart on screen unless the buyer is filling another one
// elsewhere. It is only shown: the PO is saved through the storefront's own cart, never written here.
export async function cartState(api: Pick<StoreApi, 'get' | 'settings'>, accountId: string | null, cartId: string | null): Promise<CartState> {
  const buyer = await buyerFor(api, accountId);
  if (isRefusal(buyer)) return { signed_in: Boolean(accountId), approved: false };
  const { settings, company } = buyer;
  const cart = await findShopperCart(api, buyer.accountId, cartId, null);
  return {
    signed_in: true,
    approved: true,
    quotes: settings.quotes.quotes_enabled,
    // the checkout guard asks for a PO only on orders paid on terms
    po_required: settings.terms.po_required && termsOf(company).eligible,
    po_number: cart && isObj(cart.metadata) ? oneLine(cart.metadata.po_number, 60) : '',
  };
}
