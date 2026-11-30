// Storefront data source "terms" (scope: account, cached per account by the host): the signed-in buyer's company,
// net terms, credit limit, credit used and available, whether new terms orders are on hold, the store's How to pay
// text and open invoices on terms with signed links to each printable invoice, in the store's base currency. A
// guest and a customer who isn't an approved buyer get {approved: false}.
import { readCall, storefrontAccountId } from './lib/bridge';
import { buyerTerms } from './lib/buyer-terms';
import type { TermsData } from './lib/companies';
import { invoiceUrl } from './lib/invoice-links';

export const config: SwellConfig = {
  description: 'Storefront data: payment terms and open invoices of the signed-in buyer\'s company',
  route: {
    methods: ['post'],
    public: true,
  },
};

export async function post(req: SwellRequest): Promise<TermsData> {
  if (!readCall(req, 'data', 'terms')) throw new SwellError('Not a call for the terms data source', { status: 400 });
  const accountId = storefrontAccountId(req as SwellRequest & { swellContext?: unknown });
  if (!accountId) return { approved: false };
  return buyerTerms(req.swell, accountId, (orderId, token) => invoiceUrl(req.store?.url, orderId, token));
}
