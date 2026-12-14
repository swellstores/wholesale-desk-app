// Storefront data source "options" (scope: store, cached 300 s by the host): which of the app's features are on, so
// sections can hide what's switched off (Request a quote when quotes are off, payment terms when there's no terms
// method), and the wholesale terms summary the Wholesale info block shows. Nothing about any shopper.
import { readCall } from './lib/bridge';
import { storeLocaleOf } from './lib/money';
import { optionsData, type OptionsData } from './lib/options';
import { loadSettings } from './lib/settings';
import { errorText } from './lib/util';

export const config: SwellConfig = {
  description: 'Storefront data: which Wholesale Desk features are on, and the wholesale terms summary',
  route: {
    methods: ['post'],
    public: true,
  },
};

export async function post(req: SwellRequest): Promise<OptionsData> {
  if (!readCall(req, 'data', 'options')) throw new SwellError('Not a call for the options data source', { status: 400 });
  const [settings, store] = await Promise.all([
    loadSettings(req.swell),
    req.swell.get('/settings/store').catch((err: unknown) => {
      console.warn(`wholesale: options: store settings not read: ${errorText(err)}`);
      return null;
    }),
  ]);
  return optionsData(settings, storeLocaleOf(store));
}
