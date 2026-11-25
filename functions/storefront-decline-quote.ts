// Storefront action "decline_quote" (requires: account, approved buyers only): the buyer declines a quote (a priced one, or
// withdraws a request), with an optional reason for the store.
import { formError, message, NOT_AVAILABLE, readCall, type ActionAnswer } from './lib/bridge';
import { isRefusal, signedInBuyer } from './lib/companies';
import { readOwnQuote } from './lib/quotes';
import { QUOTES, multiLine } from './lib/util';
import { swellPut } from './lib/write';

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

  const quote = await readOwnQuote(req.swell, call.input.quote, buyer.accountId);
  if (!quote) return formError('We couldn\'t find that quote.');
  const number = `Quote ${quote.number ?? ''}`.trim();
  if (quote.status !== 'quoted' && quote.status !== 'requested') {
    return formError(`${number} can't be declined any more (it's ${String(quote.status ?? 'closed')}).`);
  }

  const reason = multiLine(call.input.reason, 1000);
  await swellPut(req.swell, `${QUOTES}/${quote.id}`, {
    status: 'declined',
    date_declined: new Date().toISOString(),
    ...(reason ? { decline_reason: reason } : {}),
  });
  return { message: message(`${number} declined. Thanks for letting us know.`), reload: true };
}
