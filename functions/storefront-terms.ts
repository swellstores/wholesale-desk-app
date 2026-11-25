// Storefront data source "terms" (scope: account, cached per account by the host): the signed-in buyer's company,
// net terms, credit limit, credit used and available, whether new terms orders are on hold, the store's How to pay
// text and open invoices on terms with signed links to each printable invoice, in the store's base currency. A
// guest and a customer who isn't an approved buyer get {approved: false}.
import { readCall, storefrontAccountId } from './lib/bridge';
import { companyOfAccount, openTermsOrders, readAccount, termsData, type TermsData } from './lib/companies';
import { invoiceKey, invoiceToken, invoiceUrl } from './lib/invoice-links';
import { storeLocaleOf } from './lib/money';
import { loadSettings } from './lib/settings';
import { errorText } from './lib/util';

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

  const [settings, account, store] = await Promise.all([
    loadSettings(req.swell),
    readAccount(req.swell, accountId),
    // GET /settings/store holds the base currency and locale; USD and en-US without it
    req.swell.get('/settings/store').catch((err: unknown) => {
      console.warn(`wholesale: terms: store settings not read: ${errorText(err)}`);
      return null;
    }),
  ]);
  const company = await companyOfAccount(req.swell, account);
  if (!company) return { approved: false };
  const orders = await openTermsOrders(req.swell, String(company.id));

  // signed links to each open invoice (none if the key can't be read)
  const key = orders.length ? await invoiceKey(req.swell).catch((err: unknown) => {
    console.warn(`wholesale: terms: invoice links off: ${errorText(err)}`);
    return null;
  }) : null;
  const tokens = new Map<string, string>();
  if (key) for (const o of orders) tokens.set(String(o.id), await invoiceToken(key, String(o.id)));
  const link = (o: Record<string, unknown>) => {
    const t = tokens.get(String(o.id));
    return t ? invoiceUrl(req.store?.url, String(o.id), t) : null;
  };
  return termsData(account, company, settings, orders, storeLocaleOf(store), link);
}
