// Credit decision notices (Payment terms › Send credit decision notices): US stores giving businesses credit tell a
// business why its terms were removed, its credit limit lowered or its application declined, with the Equal Credit
// Opportunity Act notice (Regulation B, 12 CFR 1002.9), and keep each decision. A credit-decisions record keeps it;
// creating one for removed terms or a lower limit fires its `notice` event, which the Credit decision notice emails.
// A declined application's notice goes in the declined email instead.
import { isNum, type Obj } from './util';

export type DecisionKind = 'application_declined' | 'terms_removed' | 'limit_reduced';

// Regulation B's notice (12 CFR 1002.9(b)(1)), then the agency the store names (Appendix A)
const ECOA =
  "The federal Equal Credit Opportunity Act prohibits creditors from discriminating against credit applicants on the basis of race, color, religion, national origin, sex, marital status, age (provided the applicant has the capacity to enter into a binding contract); because all or part of the applicant's income derives from any public assistance program; or because the applicant has in good faith exercised any right under the Consumer Credit Protection Act. The federal agency that administers compliance with this law concerning this creditor is:";
export const DEFAULT_AGENCY = 'Federal Trade Commission\nConsumer Response Center\n600 Pennsylvania Avenue NW\nWashington, DC 20580';
export const ecoaNotice = (agency: string): string => `${ECOA}\n\n${agency.trim() || DEFAULT_AGENCY}`;

// A change to a company's terms that goes against it: terms taken away, or a lower credit limit while it has terms
export function adverseChange(before: Obj, update: Obj): 'terms_removed' | 'limit_reduced' | null {
  const had = isNum(before.net_days) && before.net_days > 0;
  if (!had) return null;
  if ('net_days' in update && !(isNum(update.net_days) && update.net_days > 0)) return 'terms_removed';
  if ('credit_limit' in update && isNum(update.credit_limit) && isNum(before.credit_limit) && update.credit_limit < before.credit_limit) return 'limit_reduced';
  return null;
}

export const REASONS_NEEDED = 'Give your reasons: the business gets them in an email with the Equal Credit Opportunity Act notice.';

export const DECLINE_REASONS_NEEDED = 'Give your reasons for declining: the business gets them in an email with the Equal Credit Opportunity Act notice.';

// The decision record (models/credit-decisions.json) for a company's terms or an application
export function decisionRecord(d: {
  kind: DecisionKind; company_id?: string; application_id?: string; business: string; email: string; reasons: string;
  before?: Obj; after?: Obj; user: string; agency: string;
}): Obj {
  const num = (v: unknown) => (isNum(v) ? v : undefined);
  const terms = d.kind === 'application_declined' ? {} : {
    net_days_before: num(d.before?.net_days), net_days: num(d.after?.net_days),
    credit_limit_before: num(d.before?.credit_limit), credit_limit: num(d.after?.credit_limit),
  };
  return Object.fromEntries(Object.entries({
    kind: d.kind, company_id: d.company_id, application_id: d.application_id, business: d.business, email: d.email,
    reasons: d.reasons, ...terms, notice: true, notice_text: ecoaNotice(d.agency), user: d.user,
  }).filter(([, v]) => v !== undefined));
}
