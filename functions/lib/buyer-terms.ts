// The signed-in buyer's payment terms and open invoices (the "terms" data source and the /wholesale/invoices page),
// with a signed link to each open invoice built by `link` (none if the app's invoice key can't be read).
import { companyOfAccount, firstOrderPending, openTermsOrders, readAccount, termsData, type TermsData } from './companies';
import { invoiceKey, invoiceToken } from './invoice-links';
import { storeLocaleOf } from './money';
import { loadSettings } from './settings';
import { errorText, type Obj } from './util';

export async function buyerTerms(swell: SwellAPI, accountId: string, link: (orderId: string, token: string) => string | null): Promise<TermsData> {
  const [settings, account, store] = await Promise.all([
    loadSettings(swell),
    readAccount(swell, accountId),
    // GET /settings/store holds the base currency and locale; USD and en-US without it
    swell.get('/settings/store').catch((err: unknown) => {
      console.warn(`wholesale: terms: store settings not read: ${errorText(err)}`);
      return null;
    }),
  ]);
  const company = await companyOfAccount(swell, account);
  if (!company) return { approved: false };
  const [orders, first] = await Promise.all([
    openTermsOrders(swell, String(company.id)),
    firstOrderPending(swell, company, settings.terms).catch((err: unknown) => {
      console.warn(`wholesale: terms: first order not known, the minimum order shown: ${errorText(err)}`);
      return false;
    }),
  ]);

  const key = orders.length ? await invoiceKey(swell).catch((err: unknown) => {
    console.warn(`wholesale: terms: invoice links off: ${errorText(err)}`);
    return null;
  }) : null;
  const tokens = new Map<string, string>();
  if (key) for (const o of orders) tokens.set(String(o.id), await invoiceToken(key, String(o.id)));
  const linkOf = (o: Obj) => {
    const t = tokens.get(String(o.id));
    return t ? link(String(o.id), t) : null;
  };
  return termsData(account, company, settings, orders, storeLocaleOf(store), linkOf, undefined, first);
}
