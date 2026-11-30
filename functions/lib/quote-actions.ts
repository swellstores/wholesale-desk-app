// A buyer accepts or declines a quote: the storefront's "accept_quote" and "decline_quote" actions and the quotes
// block's routes (frontend /app-api/storefront/quotes/*) both end here. The buyer is an approved buyer the caller
// looked up from the platform's signed-in account (companies.ts buyerFor); the quote id is untrusted input.
//
// Accepting creates a separate cart for the buyer at the quoted prices (an app token may set items[].price; Swell keeps
// a price that differs from orig_price) and stores its checkout_url on the quote. The shopper's own cart is never touched.
import { formError, message, type ActionAnswer } from './bridge';
import type { Buyer } from './companies';
import { isExpired, readOwnQuote } from './quotes';
import type { StoreApi } from './store-api';
import { QUOTES, errorText, isNum, isObj, multiLine, oneLine } from './util';

const STATUS_TEXT: Record<string, string> = {
  requested: 'isn\'t priced yet. We\'ll email you when it is.',
  ordered: 'is already ordered.',
  declined: 'was declined.',
  expired: 'has expired. Ask us for a new one.',
};

export async function acceptQuote(api: StoreApi, buyer: Buyer, quoteId: unknown): Promise<ActionAnswer> {
  const quote = await readOwnQuote(api, quoteId, buyer.accountId);
  if (!quote) return formError('We couldn\'t find that quote.');
  const number = `Quote ${quote.number ?? ''}`.trim();

  // accepted before, with its checkout ready: no second cart
  if (quote.status === 'accepted' && quote.checkout_url) {
    return { message: message(`${number} is already accepted. Continue to checkout from your quotes.`, 'info'), reload: true };
  }
  // quoted, or accepted earlier without a checkout link (its cart failed): accept (again)
  if (quote.status !== 'quoted' && quote.status !== 'accepted') {
    return formError(`${number} ${STATUS_TEXT[String(quote.status)] ?? 'can\'t be accepted.'}`);
  }
  if (isExpired(quote)) return formError(`${number} ${STATUS_TEXT.expired}`);

  const items = (Array.isArray(quote.items) ? quote.items : []).filter((it: unknown) => isObj(it) && it.product_id);
  if (!items.length) return formError(`${number} has no lines to order. Please contact us.`);
  const po = oneLine(quote.po_number, 60);

  let cart: unknown;
  try {
    cart = await api.post('/carts', {
      account_id: buyer.accountId,
      // the buyer signed in to accept: without this, Swell marks a cart created for an account with a password as a
      // guest's (account_logged_in false), and order-guard refuses guests while the gate is on
      account_logged_in: true,
      ...(typeof quote.currency === 'string' && quote.currency ? { currency: quote.currency } : {}),
      items: items.map((it: Record<string, any>) => {
        const price = isNum(it.price_quoted) ? it.price_quoted : isNum(it.price) ? it.price : undefined;
        return {
          product_id: String(it.product_id),
          ...(it.variant_id ? { variant_id: String(it.variant_id) } : {}),
          quantity: isNum(it.quantity) && it.quantity >= 1 ? Math.floor(it.quantity) : 1,
          ...(price !== undefined ? { price } : {}),
        };
      }),
      metadata: { quote_id: String(quote.id), quote_number: String(quote.number ?? ''), ...(po ? { po_number: po } : {}) },
    });
  } catch (err) {
    console.error(`wholesale: accept ${quote.id}: cart not created: ${errorText(err)}`);
    return formError(`We couldn't prepare a checkout for ${number}. Please contact us.`);
  }
  if (!isObj(cart) || !cart.id) return formError(`We couldn't prepare a checkout for ${number}. Please contact us.`);

  await api.put(`${QUOTES}/${quote.id}`, {
    cart_id: cart.id,
    checkout_url: typeof cart.checkout_url === 'string' ? cart.checkout_url : null,
    status: 'accepted',
    date_accepted: new Date().toISOString(),
  });
  return { message: message(`${number} accepted. Continue to checkout from your quotes.`), reload: true };
}

export async function declineQuote(api: StoreApi, buyer: Buyer, quoteId: unknown, reasonInput: unknown): Promise<ActionAnswer> {
  const quote = await readOwnQuote(api, quoteId, buyer.accountId);
  if (!quote) return formError('We couldn\'t find that quote.');
  const number = `Quote ${quote.number ?? ''}`.trim();
  if (quote.status !== 'quoted' && quote.status !== 'requested') {
    return formError(`${number} can't be declined any more (it's ${String(quote.status ?? 'closed')}).`);
  }

  const reason = multiLine(reasonInput, 1000);
  await api.put(`${QUOTES}/${quote.id}`, {
    status: 'declined',
    date_declined: new Date().toISOString(),
    ...(reason ? { decline_reason: reason } : {}),
  });
  return { message: message(`${number} declined. Thanks for letting us know.`), reload: true };
}
