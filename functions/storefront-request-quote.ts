// Storefront action "request_quote" (requires: account, approved buyers only, quotes enabled): turns the signed-in
// customer's cart into a quote request for the store to price. The shopper's cart is read, never changed.
import { formError, message, NOT_AVAILABLE, readCall, type ActionAnswer } from './lib/bridge';
import { isRefusal, signedInBuyer } from './lib/companies';
import { cartItems, findShopperCart, quoteItemsOf, quoteTotals } from './lib/quotes';
import { notifyRep } from './lib/reps';
import { QUOTES, isObj, multiLine, oneLine } from './lib/util';

const QUOTES_PAGE = '/wholesale/quotes'; // swell.json storefront.pages quotes
import { functionsApi, swellPost } from './lib/write';

export const config: SwellConfig = {
  description: 'Storefront action: request a quote for the cart',
  route: {
    methods: ['post'],
    public: true,
  },
};

export async function post(req: SwellRequest): Promise<ActionAnswer> {
  const call = readCall(req, 'action', 'request_quote');
  if (!call) return NOT_AVAILABLE;
  const buyer = await signedInBuyer(req);
  if (isRefusal(buyer)) return buyer;
  const { accountId, account, settings, company } = buyer;
  if (!settings.quotes.quotes_enabled) return formError('Quote requests aren\'t available at the moment.');

  // the session's cart, else the host's cart_id (an unverified hint), else the account's latest cart with items
  const cart = await findShopperCart(req.swell, accountId, req.session?.cart_id, call.cartId);
  const items = cart ? cartItems(cart) : [];
  if (!cart || !items.length) return formError('Your cart is empty. Add the products you want priced, then request a quote.');
  const max = settings.quotes.max_lines;
  if (items.length > max) {
    return formError(`A quote can have up to ${max} ${max === 1 ? 'line' : 'lines'} and your cart has ${items.length}. Remove some, then request a quote.`);
  }

  const lines = await quoteItemsOf(req.swell, items);
  const notes = multiLine(call.input.notes, 2000);
  // the PO typed with the request, else the one saved on the cart (its PO number box)
  const po = oneLine(call.input.po_number, 60) || oneLine(isObj(cart.metadata) ? cart.metadata.po_number : '', 60);
  const quote = await swellPost(req.swell, QUOTES, {
    account_id: accountId,
    company_id: String(company.id),
    status: 'requested',
    items: lines,
    ...quoteTotals(lines), // quote-totals computes these again on save
    ...(typeof cart.currency === 'string' && cart.currency ? { currency: cart.currency } : {}),
    ...(notes ? { notes } : {}),
    ...(po ? { po_number: po } : {}),
  });

  await notifyRep(functionsApi(req.swell), company, {
    kind: 'quote',
    buyer_name: oneLine([account.first_name, account.last_name].filter(Boolean).join(' ') || account.name || account.email, 100),
    ...(isObj(quote) && quote.number ? { number: String(quote.number) } : {}),
    ...(isObj(quote) && typeof quote.total_requested === 'number' ? { amount: quote.total_requested } : {}),
    ...(isObj(quote) && typeof quote.currency === 'string' ? { currency: quote.currency } : {}),
  });

  const number = isObj(quote) && quote.number ? `Quote ${quote.number}` : 'Your quote';
  // to the buyer's quotes (this app's account page), where the new quote shows as requested
  return { message: message(`${number} requested. We'll email you when it's priced.`), redirect: QUOTES_PAGE };
}
