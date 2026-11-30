// Storefront action "accept_quote" (requires: account, approved buyers only): accepts a priced quote. The app creates a
// separate cart for the buyer at the quoted prices (an app token may set items[].price; Swell keeps a price that
// differs from orig_price) and stores its checkout_url on the quote, which the account-scope `quotes` source shows.
// The shopper's own cart is never touched (bridge-spec §3.3, B4).
import { NOT_AVAILABLE, readCall, type ActionAnswer } from './lib/bridge';
import { isRefusal, signedInBuyer } from './lib/companies';
import { acceptQuote } from './lib/quote-actions';
import { functionsApi } from './lib/write';

export const config: SwellConfig = {
  description: 'Storefront action: accept a quote into a checkout at the quoted prices',
  route: {
    methods: ['post'],
    public: true,
  },
};

export async function post(req: SwellRequest): Promise<ActionAnswer> {
  const call = readCall(req, 'action', 'accept_quote');
  if (!call) return NOT_AVAILABLE;
  const buyer = await signedInBuyer(req);
  if (isRefusal(buyer)) return buyer;
  return acceptQuote(functionsApi(req.swell), buyer, call.input.quote);
}
