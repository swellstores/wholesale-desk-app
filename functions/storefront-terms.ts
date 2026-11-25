// Storefront data source "terms" (scope: account, cached per account by the host): the signed-in customer's
// company, net terms, credit limit, credit used and available, account credit and open invoices on terms, in the
// store's base currency. At most 4 reads, in parallel. A guest, a non-member while the gate is on and an account
// that isn't approved get {approved: false}.
import { readCall, storefrontAccountId } from './lib/bridge';
import { openTermsOrders, readAccount, termsData, type TermsData } from './lib/accounts';
import { storeLocaleOf } from './lib/money';
import { loadSettings } from './lib/settings';
import { errorText } from './lib/util';

export const config: SwellConfig = {
  description: 'Storefront data: payment terms and open invoices of the signed-in customer',
  route: {
    methods: ['post'],
    public: true,
  },
};

export async function post(req: SwellRequest): Promise<TermsData> {
  if (!readCall(req, 'data', 'terms')) throw new SwellError('Not a call for the terms data source', { status: 400 });
  const accountId = storefrontAccountId(req as SwellRequest & { swellContext?: unknown });
  if (!accountId) return { approved: false };

  const [settings, account, store, orders] = await Promise.all([
    loadSettings(req.swell),
    readAccount(req.swell, accountId),
    // GET /settings/store holds the base currency and locale; USD and en-US without it
    req.swell.get('/settings/store').catch((err: unknown) => {
      console.warn(`wholesale: terms: store settings not read: ${errorText(err)}`);
      return null;
    }),
    openTermsOrders(req.swell, accountId),
  ]);
  return termsData(account, settings, orders, storeLocaleOf(store));
}
