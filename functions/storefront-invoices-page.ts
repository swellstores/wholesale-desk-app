// Storefront data source "invoices_page" (scope: account): the account page /wholesale/invoices, an approved buyer's
// terms and open invoices (each a signed link to its printable invoice on this storefront). Anyone else gets the
// 404 page.
import { readCall, storefrontAccountId } from './lib/bridge';
import { buyerTerms } from './lib/buyer-terms';
import { invoicePath } from './lib/invoice-links';
import { invoicesPage } from './lib/pages';

export const config: SwellConfig = {
  description: 'Storefront page: the signed-in buyer\'s open invoices',
  route: {
    methods: ['post'],
    public: true,
  },
};

export async function post(req: SwellRequest) {
  if (!readCall(req, 'data', 'invoices_page')) throw new SwellError('Not a call for the invoices page', { status: 400 });
  const accountId = storefrontAccountId(req as SwellRequest & { swellContext?: unknown });
  if (!accountId) return { status: 'forbidden' };
  const terms = await buyerTerms(req.swell, accountId, invoicePath);
  const body = req.body as { locale?: unknown } | undefined;
  return invoicesPage(terms, typeof body?.locale === 'string' && body.locale ? body.locale : 'en-US');
}
