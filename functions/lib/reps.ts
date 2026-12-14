// Sales reps: the people at the store who look after companies. A company's rep (rep_id) is its buyers' contact and
// gets a Sales rep notice email (a rep-notices record) when the company requests a quote, an invoice of its goes
// overdue, or a business the rep invited applies.
import type { StoreApi } from './store-api';
import { REP_NOTICES, REPS, errorText, isObj, isRecordId, oneLine, type Obj } from './util';

export interface RepContact { name: string; email: string; phone?: string }
export interface RepNotice {
  kind: 'quote' | 'overdue' | 'application';
  buyer_name?: string;
  number?: string;
  amount?: number;
  currency?: string;
  date_due?: string;
}

export async function repOf(api: Pick<StoreApi, 'get'>, repId: unknown): Promise<Obj | null> {
  if (!isRecordId(repId)) return null;
  const rep = await api.get(`${REPS}/${repId}`);
  return isObj(rep) && rep.id && typeof rep.email === 'string' && rep.email ? rep : null;
}

// What buyers see of their rep
export function repContact(rep: Obj | null): RepContact | null {
  if (!rep) return null;
  const phone = oneLine(rep.phone, 40);
  return { name: oneLine(rep.name, 100), email: oneLine(rep.email, 200), ...(phone ? { phone } : {}) };
}

// Emails the company's rep, if it has one. Never fails the caller: the notice matters less than what it's about.
export async function notifyRep(api: Pick<StoreApi, 'get' | 'post'>, company: Obj | null, notice: RepNotice): Promise<void> {
  if (!company || !isRecordId(company.rep_id)) return;
  try {
    const rep = await repOf(api, company.rep_id);
    if (!rep) return;
    await api.post(REP_NOTICES, {
      ...notice,
      rep_id: String(rep.id),
      rep_email: rep.email,
      rep_name: oneLine(rep.name, 100),
      company_id: String(company.id),
      company_name: oneLine(company.name, 200),
    });
  } catch (err) {
    console.error(`wholesale: rep notice (${notice.kind}) for company ${String(company.id)}: ${errorText(err)}`);
  }
}
