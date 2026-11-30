// Storefront action "decline_quote" (requires: account, approved buyers only): the buyer declines a quote (a priced one, or
// withdraws a request), with an optional reason for the store.
import { NOT_AVAILABLE, readCall, type ActionAnswer } from './lib/bridge';
import { isRefusal, signedInBuyer } from './lib/companies';
import { declineQuote } from './lib/quote-actions';
import { functionsApi } from './lib/write';

export const config: SwellConfig = {
  description: 'Storefront action: decline a quote',
  route: {
    methods: ['post'],
    public: true,
  },
};

export async function post(req: SwellRequest): Promise<ActionAnswer> {
  const call = readCall(req, 'action', 'decline_quote');
  if (!call) return NOT_AVAILABLE;
  const buyer = await signedInBuyer(req);
  if (isRefusal(buyer)) return buyer;
  return declineQuote(functionsApi(req.swell), buyer, call.input.quote, call.input.reason);
}
