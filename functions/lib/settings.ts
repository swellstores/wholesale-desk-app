// The app's settings, read with their defaults. req.swell.settings() answers per settings file:
// settings/approval.json → `approval`, settings/terms.json → `terms`, settings/quotes.json → `quotes`.
// Swell writes a setting's declared default the first time the settings are read, so an unsaved setting reads as its
// default; restricting settings (members_only) default off.
import { isNum, isObj, round2, type Obj } from './util';
import { vatNumberOf, type VatNumber } from './vat';

export type AutoApprove = 'off' | 'all' | 'domains';

export interface ApprovalSettings {
  approval_group: string;
  auto_approve: AutoApprove;
  auto_approve_domains: string[]; // never a free email domain (FREE_MAIL)
  review_time: string;
  members_only: boolean;
  delete_declined_months: number; // 0: keep
  lead_time: string; // shown in the Wholesale info block
  contact_email: string; // an email address, or ''
}
export interface Minimum { group: string; amount: number }
export interface TermsSettings {
  terms_method: string | null; // null: payment terms off
  default_net_days: number;
  due_from: 'order' | 'shipment'; // what net days count from: the order date, or the order's first shipment
  overdue_hold_days: number | null; // null: no overdue hold
  due_soon_days: number;
  po_required: boolean;
  statements: boolean; // monthly statement emails
  credit_notices: boolean; // credit decision notices (lib/credit-decisions)
  credit_notice_agency: string;
  how_to_pay: string;
  invoice_prefix: string;
  remit_to: string;
  minimums: Minimum[];
  first_order_minimums: Minimum[]; // a company's first order, instead of its group's minimum
}
export interface QuoteSettings {
  quotes_enabled: boolean;
  valid_days: number;
  max_lines: number;
}
export interface VatSettings {
  vat_number: VatNumber | null; // the store's own EU (or UK) VAT number
  reverse_charge: boolean; // no VAT for verified businesses in other EU countries
}
export interface AppSettings { approval: ApprovalSettings; terms: TermsSettings; quotes: QuoteSettings; vat: VatSettings }

// Free email domains: anyone can have an address there, so they never approve an application automatically
export const FREE_MAIL = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'ymail.com', 'hotmail.com', 'outlook.com', 'live.com', 'msn.com',
  'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'gmx.de', 'gmx.net',
  'web.de', 'mail.com', 'yandex.com', 'yandex.ru', 'zoho.com', 'hey.com', 'fastmail.com', 'qq.com', '163.com',
]);

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
const longText = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max) : '';
const int = (v: unknown, fallback: number, min: number): number =>
  isNum(v) && Number.isInteger(v) && v >= min ? v : typeof v === 'string' && /^\d+$/.test(v.trim()) && Number(v) >= min ? Number(v) : fallback;

// A list setting: an array, or one comma-separated string
export function listOf(v: unknown): string[] {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : [];
  return list.filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter((x) => x && x.length <= 100);
}

// Pure: the settings answer → typed settings with defaults
export function readSettings(raw: unknown): AppSettings {
  const all: Obj = isObj(raw) ? raw : {};
  const a: Obj = isObj(all.approval) ? all.approval : {};
  const t: Obj = isObj(all.terms) ? all.terms : {};
  const q: Obj = isObj(all.quotes) ? all.quotes : {};
  const v: Obj = isObj(all.vat) ? all.vat : {};
  const auto = a.auto_approve;
  return {
    approval: {
      approval_group: text(a.approval_group) || 'trade',
      auto_approve: auto === 'all' || auto === 'domains' ? auto : 'off',
      auto_approve_domains: listOf(a.auto_approve_domains).map((d) => d.toLowerCase().replace(/^@/, '')).filter((d) => !FREE_MAIL.has(d)),
      review_time: text(a.review_time).slice(0, 80) || 'within two business days',
      members_only: a.members_only === true,
      delete_declined_months: int(a.delete_declined_months, 12, 0),
      lead_time: text(a.lead_time).slice(0, 120),
      contact_email: EMAIL_RE.test(text(a.contact_email)) ? text(a.contact_email).slice(0, 200) : '',
    },
    terms: {
      terms_method: text(t.terms_method) || null,
      default_net_days: int(t.default_net_days, 30, 1),
      due_from: t.due_from === 'shipment' ? 'shipment' : 'order',
      overdue_hold_days: t.overdue_hold === false ? null : int(t.overdue_hold_days, 15, 0),
      due_soon_days: int(t.due_soon_days, 5, 0),
      po_required: t.po_required === true,
      statements: t.statements === true,
      credit_notices: t.credit_notices === true,
      credit_notice_agency: longText(t.credit_notice_agency, 500),
      how_to_pay: longText(t.how_to_pay, 2000),
      invoice_prefix: text(t.invoice_prefix).slice(0, 20) || (t.invoice_prefix === '' ? '' : 'INV-'),
      remit_to: longText(t.remit_to, 1000),
      minimums: minimumsOf(t.minimums, 'amount'),
      first_order_minimums: minimumsOf(t.minimums, 'first_amount'),
    },
    quotes: {
      quotes_enabled: q.quotes_enabled !== false,
      valid_days: int(q.valid_days, 30, 1),
      max_lines: int(q.max_lines, 100, 1),
    },
    vat: {
      vat_number: vatNumberOf(v.vat_number),
      reverse_charge: v.reverse_charge === true,
    },
  };
}

export async function loadSettings(swell: Pick<SwellAPI, 'settings'>): Promise<AppSettings> {
  return readSettings(await swell.settings());
}

// The rows of "Minimum order by customer group" that set this amount
const minimumsOf = (rows: unknown, field: 'amount' | 'first_amount'): Minimum[] =>
  (Array.isArray(rows) ? rows : [])
    .filter(isObj)
    .map((m) => ({ group: text(m.group), amount: isNum(m[field]) ? round2(m[field]) : NaN }))
    .filter((m) => m.group && m.amount > 0);

// The minimum order (store currency) for a customer group, or null: its first order minimum for a company's first
// order when it has one, else its minimum order
export function minimumFor(group: unknown, terms: TermsSettings, firstOrder = false): number | null {
  if (typeof group !== 'string' || !group) return null;
  const first = firstOrder ? terms.first_order_minimums.find((m) => m.group === group)?.amount : undefined;
  return first ?? terms.minimums.find((m) => m.group === group)?.amount ?? null;
}
export const hasFirstOrderMinimum = (group: unknown, terms: TermsSettings): boolean =>
  typeof group === 'string' && terms.first_order_minimums.some((m) => m.group === group);
