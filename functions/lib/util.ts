// Small shared helpers for Wholesale Desk functions (no Swell calls here).

export type Obj = Record<string, any>;

export const APP_ID = 'wholesale_desk';
// The app's own collections, by their API path
export const APPLICATIONS = `/apps/${APP_ID}/applications`;
export const QUOTES = `/apps/${APP_ID}/quotes`;
export const REMINDERS = `/apps/${APP_ID}/reminders`;
export const STATEMENTS = `/apps/${APP_ID}/statements`;
export const CREDIT_DECISIONS = `/apps/${APP_ID}/credit-decisions`;
export const PRICE_LISTS = `/apps/${APP_ID}/price-lists`;
export const COMPANIES = `/apps/${APP_ID}/companies`;
export const INVITES = `/apps/${APP_ID}/invites`;
export const LISTS = `/apps/${APP_ID}/lists`;
export const REPS = `/apps/${APP_ID}/reps`;
export const REP_NOTICES = `/apps/${APP_ID}/rep-notices`;

export const DAY_MS = 24 * 60 * 60 * 1000;

export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

// A Swell record id (24 hex characters): check before putting an id from a request in a URL path
export const isRecordId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{24}$/i.test(v);

// A SKU as quick order and CSV import accept it: no spaces, commas or semicolons (they separate SKU and quantity)
export const SKU_RE = /^[A-Za-z0-9][A-Za-z0-9._\-/#+]{0,63}$/;

// One line of untrusted text: control characters become spaces, runs of space collapse, trimmed, at most `max`
export function oneLine(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

// Multi-line untrusted text: newlines kept (\r\n → \n), other control characters dropped, trimmed, at most `max`
export function multiLine(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  return v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max);
}

// Money to the cent, without float noise (19.9 × 24 = 477.6, not 477.59999999999997)
export const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

// A Swell list answer's results, or [] for anything else
export const resultsOf = (page: unknown): Obj[] =>
  isObj(page) && Array.isArray(page.results) ? page.results.filter(isObj) : [];

export function chunk<T>(list: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

// Runs `fn` over `items` with at most `limit` calls in flight; results keep the items' order
export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i] as T, i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// The message of an error from req.swell (SwellError.body may hold the API's structured errors)
export function errorText(err: unknown): string {
  const e = err as { message?: unknown; status?: unknown } | null;
  const message = typeof e?.message === 'string' ? e.message : String(err);
  return (typeof e?.status === 'number' ? `${e.status} ` : '') + message.slice(0, 300);
}
