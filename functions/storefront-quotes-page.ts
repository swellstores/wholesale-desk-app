// Storefront data source "quotes_page" (scope: account): the account page /wholesale/quotes, the signed-in customer's
// quotes in the app page layout's shape. A guest never reaches it (the page requires an account).
import { readCall, storefrontAccountId } from './lib/bridge';
import { storeLocaleOf } from './lib/money';
import { quotesPage } from './lib/pages';
import { QUOTES, errorText, resultsOf } from './lib/util';

export const config: SwellConfig = {
  description: 'Storefront page: the signed-in customer\'s quotes',
  route: {
    methods: ['post'],
    public: true,
  },
};

export async function post(req: SwellRequest) {
  if (!readCall(req, 'data', 'quotes_page')) throw new SwellError('Not a call for the quotes page', { status: 400 });
  const accountId = storefrontAccountId(req as SwellRequest & { swellContext?: unknown });
  if (!accountId) return { status: 'forbidden' };
  const [page, store] = await Promise.all([
    req.swell.get(QUOTES, {
      where: { account_id: accountId },
      fields: 'number,status,items,item_count,total_requested,total,currency,po_number,reply,date_created,date_expires,checkout_url,order_number',
      sort: 'date_created desc',
      limit: 50,
    }),
    req.swell.get('/settings/store').catch((err: unknown) => {
      console.warn(`wholesale: quotes page: store settings not read: ${errorText(err)}`);
      return null;
    }),
  ]);
  return quotesPage(resultsOf(page), storeLocaleOf(store));
}
