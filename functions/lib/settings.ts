// The app's settings, read with their defaults. req.swell.settings() answers per settings file:
// settings/access.json → `access`, settings/terms.json → `terms`, settings/quotes.json → `quotes`.
import { isNum, isObj, round2, type Obj } from './util';

export type GateMode = 'off' | 'site' | 'prices';
export type AutoApprove = 'off' | 'all' | 'domains';

export interface AccessSettings {
  gate_mode: GateMode;
  allowed_groups: string[]; // empty: any signed-in customer
  approval_group: string;
  auto_approve: AutoApprove;
  auto_approve_domains: string[];
}
export interface Minimum { group: string; amount: number }
export interface TermsSettings {
  terms_method: string | null; // null: payment terms off
  default_net_days: number;
  default_credit_limit: number | null; // null: no limit
  due_soon_days: number;
  minimums: Minimum[];
}
export interface QuoteSettings {
  quotes_enabled: boolean;
  valid_days: number;
  max_lines: number;
}
export interface AppSettings { access: AccessSettings; terms: TermsSettings; quotes: QuoteSettings }

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const int = (v: unknown, fallback: number, min: number): number =>
  isNum(v) && Number.isInteger(v) && v >= min ? v : typeof v === 'string' && /^\d+$/.test(v.trim()) && Number(v) >= min ? Number(v) : fallback;

// A list setting: an array, or one comma-separated string (the gate's groups may be either, bridge-spec §1.4)
export function listOf(v: unknown): string[] {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : [];
  return list.filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter((x) => x && x.length <= 100);
}

// Pure: the settings answer → typed settings with defaults.
// The declared defaults (settings/*.json) apply to unset values, except for the gate's two settings: they are read
// exactly as the storefront host reads them (wave app-bridge.ts gateState: an unset or unknown mode is off, an
// unset list allows any signed-in account), so this app's own checks never disagree with the host's gate. Swell
// fills in the declared defaults (site, trade) when the merchant hasn't saved the settings.
export function readSettings(raw: unknown): AppSettings {
  const all: Obj = isObj(raw) ? raw : {};
  const a: Obj = isObj(all.access) ? all.access : {};
  const t: Obj = isObj(all.terms) ? all.terms : {};
  const q: Obj = isObj(all.quotes) ? all.quotes : {};
  const mode = a.gate_mode;
  const auto = a.auto_approve;
  const limit = t.default_credit_limit;
  return {
    access: {
      gate_mode: mode === 'site' || mode === 'prices' ? mode : mode === true ? 'site' : 'off',
      allowed_groups: listOf(a.allowed_groups),
      approval_group: text(a.approval_group) || 'trade',
      auto_approve: auto === 'all' || auto === 'domains' ? auto : 'off',
      auto_approve_domains: listOf(a.auto_approve_domains).map((d) => d.toLowerCase().replace(/^@/, '')),
    },
    terms: {
      terms_method: text(t.terms_method) || null,
      default_net_days: int(t.default_net_days, 30, 0),
      default_credit_limit: isNum(limit) && limit >= 0 ? round2(limit) : null,
      due_soon_days: int(t.due_soon_days, 5, 0),
      minimums: (Array.isArray(t.minimums) ? t.minimums : [])
        .filter(isObj)
        .map((m) => ({ group: text(m.group), amount: isNum(m.amount) ? round2(m.amount) : NaN }))
        .filter((m) => m.group && m.amount > 0),
    },
    quotes: {
      quotes_enabled: q.quotes_enabled !== false,
      valid_days: int(q.valid_days, 30, 1),
      max_lines: int(q.max_lines, 100, 1),
    },
  };
}

export async function loadSettings(swell: Pick<SwellAPI, 'settings'>): Promise<AppSettings> {
  return readSettings(await swell.settings());
}

// Whether an account with this group may use members-only features. Membership: the gate is off, or the allowed
// groups list is empty (any signed-in account), or the account's group is in the list. Callers pass a signed-in
// account's group; a guest is never a member while the gate is on.
export function isMember(group: unknown, access: AccessSettings): boolean {
  if (access.gate_mode === 'off') return true;
  if (!access.allowed_groups.length) return true;
  return typeof group === 'string' && access.allowed_groups.includes(group);
}

// The minimum order (store currency) for a customer group, or null
export function minimumFor(group: unknown, terms: TermsSettings): number | null {
  if (typeof group !== 'string' || !group) return null;
  return terms.minimums.find((m) => m.group === group)?.amount ?? null;
}
