// Storefront data source "options" (scope: store, cached 300 s by the host): which of the app's features are on, so
// sections can hide what's switched off (Request a quote when quotes are off, payment terms when there's no terms
// method), and the summary a Wholesale info section shows. Nothing about any shopper.
import { readCall } from './lib/bridge';
import { storeLocaleOf, money, type Money } from './lib/money';
import { loadSettings } from './lib/settings';
import { errorText } from './lib/util';

export const config: SwellConfig = {
  description: 'Storefront data: which Wholesale Desk features are on, and the wholesale terms summary',
  route: {
    methods: ['post'],
    public: true,
  },
};

export interface OptionsData {
  quotes: boolean;
  terms: boolean;
  members_only: boolean;
  po_required: boolean;
  review_time: string;
  minimums: { group: string; amount: Money }[];
  first_order_minimums: { group: string; amount: Money }[]; // a company's first order, instead of its group's minimum
}

export async function post(req: SwellRequest): Promise<OptionsData> {
  if (!readCall(req, 'data', 'options')) throw new SwellError('Not a call for the options data source', { status: 400 });
  const [settings, store] = await Promise.all([
    loadSettings(req.swell),
    req.swell.get('/settings/store').catch((err: unknown) => {
      console.warn(`wholesale: options: store settings not read: ${errorText(err)}`);
      return null;
    }),
  ]);
  const locale = storeLocaleOf(store);
  return {
    quotes: settings.quotes.quotes_enabled,
    terms: settings.terms.terms_method !== null,
    members_only: settings.approval.members_only,
    po_required: settings.terms.po_required,
    review_time: settings.approval.review_time,
    minimums: settings.terms.minimums.map((m) => ({ group: m.group, amount: money(m.amount, locale) })),
    first_order_minimums: settings.terms.first_order_minimums.map((m) => ({ group: m.group, amount: money(m.amount, locale) })),
  };
}
