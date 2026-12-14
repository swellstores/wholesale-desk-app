// What the "options" data source answers and the Wholesale info block shows: which of the app's features are on and
// the store's wholesale terms summary. Nothing about any shopper.
import { money, type Money, type StoreLocale } from './money';
import type { AppSettings } from './settings';

export interface OptionsData {
  quotes: boolean;
  terms: boolean;
  members_only: boolean;
  po_required: boolean;
  review_time: string;
  minimums: { group: string; amount: Money }[];
  first_order_minimums: { group: string; amount: Money }[]; // a company's first order, instead of its group's minimum
  approval_group: string; // the customer group an approved business joins
  net_days: number | null; // the suggested net days, when the store has a terms method
  lead_time: string;
  contact_email: string;
}

export function optionsData(settings: AppSettings, locale: StoreLocale): OptionsData {
  const terms = settings.terms.terms_method !== null;
  return {
    quotes: settings.quotes.quotes_enabled,
    terms,
    members_only: settings.approval.members_only,
    po_required: settings.terms.po_required,
    review_time: settings.approval.review_time,
    minimums: settings.terms.minimums.map((m) => ({ group: m.group, amount: money(m.amount, locale) })),
    first_order_minimums: settings.terms.first_order_minimums.map((m) => ({ group: m.group, amount: money(m.amount, locale) })),
    approval_group: settings.approval.approval_group,
    net_days: terms ? settings.terms.default_net_days : null,
    lead_time: settings.approval.lead_time,
    contact_email: settings.approval.contact_email,
  };
}
