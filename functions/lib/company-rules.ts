// The rules every write to a company follows, whoever makes it (the Wholesale admin, the dashboard's record page, or
// the API): terms need a credit limit, tax exemption needs a certificate on file, and changes to terms, credit,
// holds, reminders, exemption and group are logged with who and when.
import { isNum, isObj, type Obj } from './util';

export const LOGGED: [string, string][] = [
  ['net_days', 'Net days'],
  ['credit_limit', 'Credit limit'],
  ['terms_hold', 'Terms paused'],
  ['reminders_paused', 'Reminders paused'],
  ['tax_exempt', 'Tax exempt'],
  ['group', 'Customer group'],
  ['vat_number', 'VAT number'],
];

const shown = (v: unknown): string => (v === undefined || v === null || v === '' ? 'none' : typeof v === 'boolean' ? (v ? 'on' : 'off') : String(v));

// The company as it will be after this write (before:update gives the write's fields and $record, the stored record)
export function merged(data: Obj): Obj {
  const before = isObj(data.$record) ? data.$record : {};
  const after: Obj = { ...before };
  for (const [k, v] of Object.entries(data)) if (k !== '$record') after[k] = v;
  if (isObj(before.certificate) && isObj(data.certificate)) after.certificate = { ...before.certificate, ...data.certificate };
  return after;
}

export const hasCertificate = (company: Obj): boolean =>
  isObj(company.certificate) && Boolean(company.certificate.file || (typeof company.certificate.permit === 'string' && company.certificate.permit.trim()));

// Why this write breaks a rule, or null
export function ruleProblem(after: Obj): string | null {
  const netDays = isNum(after.net_days) ? after.net_days : 0;
  if (netDays > 0 && !(isNum(after.credit_limit) && after.credit_limit >= 0)) return 'Payment terms need a credit limit. Enter one (0 for no credit).';
  if (after.tax_exempt === true && !hasCertificate(after)) return 'Tax exemption needs a resale or exemption certificate on file: add its file or number first.';
  return null;
}

// What this write adds: the log lines for logged fields that change, and when terms are first given, who and when
export function changeLog(data: Obj, user: string, now = Date.now()): { log: Obj[]; granted: Obj } {
  const before = isObj(data.$record) ? data.$record : {};
  const date = new Date(now).toISOString();
  const log: Obj[] = [];
  for (const [field, label] of LOGGED) {
    if (!(field in data)) continue;
    if (shown(before[field]) === shown(data[field])) continue;
    log.push({ date, user, change: `${label}: ${shown(before[field])} → ${shown(data[field])}` });
  }
  const had = isNum(before.net_days) && before.net_days > 0;
  const has = isNum(data.net_days) && data.net_days > 0;
  return { log, granted: !had && has ? { terms_granted_at: date, terms_granted_by: user } : {} };
}
