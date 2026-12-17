// An in-memory stand-in for req.swell: collections by API path, a small Mongo-like `where` (with top-level filters
// copied into it, as Swell does), sort, limit/page, writes with $set and deep-merged objects, and settings. Writes
// with non-ASCII bodies go through lib/write.ts's own fetch: a fetch stub routes them here too, and keeps what was
// sent for assertions. No network.
import { vi } from 'vitest';
import { createMockRequest } from './mock-request';

export type Rec = Record<string, any>;
export interface Call { method: 'GET' | 'POST' | 'PUT' | 'DELETE'; url: string; data?: any; via?: 'fetch'; body?: string; headers?: Record<string, string> }
export interface FakeOptions {
  settings?: Rec;
  db?: Record<string, Rec[]>;
  store?: Rec;
  // throw for some calls: return an error to throw, or null
  fail?: (method: string, url: string, data?: any) => Error | null;
}

const RESERVED = new Set(['where', 'sort', 'limit', 'page', 'fields', 'expand', 'search', 'include', 'window', 'skip', '$pricing']);
const isPlain = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
let seq = 0;
export const newId = () => (0x6735c0a1 + seq++).toString(16).padStart(8, '0') + 'e1b2c3d4e5f60000'.slice(0, 16);

export function route(url: string): { coll: string; id?: string } {
  const parts = url.replace(/^\//, '').split('?')[0]!.split('/');
  if (parts[0] === 'apps') return { coll: parts.slice(0, 3).join('/'), id: parts[3] };
  // a record's child collection (/accounts/<id>/addresses[/<id>]) is a collection of its own here
  if (parts.length >= 3) return { coll: parts.slice(0, 3).join('/'), id: parts[3] };
  return { coll: parts[0]!, id: parts[1] };
}

// value(s) at a dotted path; arrays along the way give every element's value
function valuesAt(rec: unknown, path: string): unknown[] {
  let values: unknown[] = [rec];
  for (const key of path.split('.')) {
    values = values.flatMap((v) => {
      if (Array.isArray(v)) return v.map((x) => (isPlain(x) ? x[key] : undefined));
      return isPlain(v) ? [v[key]] : [undefined];
    });
  }
  return values.flatMap((v) => (Array.isArray(v) ? [v, ...v] : [v]));
}

function matchOne(values: unknown[], cond: unknown): boolean {
  const present = values.filter((v) => v !== undefined && v !== null);
  if (isPlain(cond) && Object.keys(cond).some((k) => k.startsWith('$'))) {
    return Object.entries(cond).every(([op, arg]) => {
      switch (op) {
        case '$in': return (arg as unknown[]).some((a) => (a === null ? !present.length : present.some((v) => v === a)));
        case '$nin': return !(arg as unknown[]).some((a) => present.some((v) => v === a));
        case '$ne': return arg === null ? present.length > 0 : !present.some((v) => v === arg);
        case '$gt': return present.some((v) => (v as any) > (arg as any));
        case '$gte': return present.some((v) => (v as any) >= (arg as any));
        case '$lt': return present.some((v) => (v as any) < (arg as any));
        case '$lte': return present.some((v) => (v as any) <= (arg as any));
        case '$exists': return arg ? values.some((v) => v !== undefined) : values.every((v) => v === undefined);
        case '$regex': return present.some((v) => typeof v === 'string' && new RegExp(arg as string, String((cond as Rec).$options ?? '')).test(v));
        case '$options': return true; // read with $regex
        default: throw new Error(`fake swell: unsupported operator ${op}`);
      }
    });
  }
  if (cond === null) return present.length === 0;
  return present.some((v) => v === cond);
}

export function matches(rec: Rec, where: Rec): boolean {
  return Object.entries(where).every(([k, cond]) => {
    if (k === '$or') return (cond as Rec[]).some((c) => matches(rec, c));
    if (k === '$and') return (cond as Rec[]).every((c) => matches(rec, c));
    return matchOne(valuesAt(rec, k), cond);
  });
}

// objects merge, arrays and scalars replace (Swell's $app writes merge arrays too; this app always $sets arrays)
function deepMerge(target: Rec, source: Rec) {
  for (const [k, v] of Object.entries(source)) {
    if (v === undefined) continue;
    if (isPlain(v) && isPlain(target[k])) deepMerge(target[k], v);
    else target[k] = clone(v);
  }
}

export function fakeSwell(options: FakeOptions = {}) {
  const db: Record<string, Rec[]> = clone(options.db ?? {});
  const calls: Call[] = [];
  let settings = clone(options.settings ?? {});
  const store = options.store ?? { currency: 'USD', locale: 'en-US' };
  const now = () => new Date().toISOString();
  const coll = (name: string) => (db[name] ??= []);
  const check = (method: string, url: string, data?: any) => {
    const err = options.fail?.(method, url, data);
    if (err) throw err;
  };

  const get = async (url: string, query: Rec = {}) => {
    calls.push({ method: 'GET', url, data: clone(query) });
    check('GET', url, query);
    if (url === '/settings/store') return clone(store);
    const { coll: name, id } = route(url);
    if (id) return clone(coll(name).find((r) => String(r.id) === decodeURIComponent(id)) ?? null);
    const where = { ...(query.where ?? {}) };
    for (const [k, v] of Object.entries(query)) if (!RESERVED.has(k)) where[k] = v;
    let rows = coll(name).filter((r) => matches(r, where));
    if (typeof query.sort === 'string') {
      const [field, dir] = query.sort.split(' ') as [string, string?];
      rows = [...rows].sort((a, b) => {
        const x = valuesAt(a, field)[0] as any;
        const y = valuesAt(b, field)[0] as any;
        return (x > y ? 1 : x < y ? -1 : 0) * (dir === 'desc' ? -1 : 1);
      });
    }
    const limit = typeof query.limit === 'number' ? query.limit : 15;
    const page = typeof query.page === 'number' ? query.page : 1;
    return { count: rows.length, page, results: clone(rows.slice((page - 1) * limit, page * limit)) };
  };

  const create = (name: string, data: Rec) => {
    const rec: Rec = { id: newId(), date_created: now(), date_updated: now(), ...clone(data) };
    if (name === 'apps/wholesale_desk/quotes' && !rec.number) rec.number = `Q-${1001 + coll(name).length}`;
    if (name === 'apps/wholesale_desk/applications' && !rec.status) rec.status = 'new';
    if (name === 'carts' && !rec.checkout_url) rec.checkout_url = `https://store.example/checkout/${rec.id}`;
    coll(name).push(rec);
    return rec;
  };

  const update = (name: string, id: string, data: Rec) => {
    const rec = coll(name).find((r) => String(r.id) === id);
    if (!rec) throw Object.assign(new Error(`fake swell: ${name}/${id} not found`), { status: 404 });
    const { $set, variants, ...rest } = data;
    deepMerge(rec, rest);
    // a dotted key sets that path, as Swell's $set does
    if (isPlain($set)) {
      for (const [k, v] of Object.entries($set)) {
        const path = k.split('.');
        let at: Rec = rec;
        for (const part of path.slice(0, -1)) at = isPlain(at[part]) ? at[part] : (at[part] = {});
        at[path[path.length - 1]] = clone(v);
      }
    }
    if (name === 'products' && Array.isArray(variants)) {
      for (const v of variants) update('products:variants', String(v.id), v);
    }
    rec.date_updated = now();
    return rec;
  };

  const write = (method: 'POST' | 'PUT', url: string, data: Rec) => {
    check(method, url, data);
    const { coll: name, id } = route(url);
    return clone(method === 'POST' ? create(name, data) : update(name, String(id), data));
  };

  const swell = {
    baseUrl: 'https://fake.swell.test/api',
    basicAuth: 'store:token',
    toBase64: (s: string) => btoa(s),
    request: { id: 'req-test' },
    get,
    post: async (url: string, data: Rec) => {
      calls.push({ method: 'POST', url, data: clone(data) });
      return write('POST', url, data);
    },
    put: async (url: string, data: Rec) => {
      calls.push({ method: 'PUT', url, data: clone(data) });
      return write('PUT', url, data);
    },
    delete: async (url: string) => {
      calls.push({ method: 'DELETE', url });
      check('DELETE', url);
      const { coll: name, id } = route(url);
      const list = coll(name);
      const i = list.findIndex((r) => String(r.id) === String(id));
      if (i < 0) return null;
      return clone(list.splice(i, 1)[0]);
    },
    settings: async () => {
      check('GET', '/settings/wholesale_desk');
      return clone(settings);
    },
  };

  // lib/write.ts sends non-ASCII bodies itself, with fetch
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init: any = {}) => {
    const href = String(input instanceof Request ? input.url : input);
    if (!href.startsWith(swell.baseUrl)) throw new Error(`fake swell: unexpected fetch ${href}`);
    const url = href.slice(swell.baseUrl.length);
    const method = String(init.method ?? 'GET').toUpperCase() as 'POST' | 'PUT';
    const body = String(init.body ?? '');
    const data = JSON.parse(body);
    calls.push({ method, url, data: clone(data), via: 'fetch', body, headers: { ...(init.headers ?? {}) } });
    try {
      return new Response(JSON.stringify(write(method, url, data)), { status: 200 });
    } catch (err) {
      return new Response(JSON.stringify({ error: { message: (err as Error).message } }), { status: (err as any).status ?? 500 });
    }
  });

  return {
    swell: swell as unknown as SwellAPI,
    db,
    calls,
    setSettings(next: Rec) {
      settings = clone(next);
    },
    // writes (POST/PUT) to a URL prefix
    writes(prefix = '') {
      return calls.filter((c) => c.method !== 'GET' && c.url.startsWith(prefix));
    },
    reads(prefix = '') {
      return calls.filter((c) => c.method === 'GET' && c.url.startsWith(prefix));
    },
    find(name: string, id: unknown) {
      return db[name]?.find((r) => String(r.id) === String(id)) ?? null;
    },
  };
}

export type Fake = ReturnType<typeof fakeSwell>;

// A storefront bridge call's body (bridge-spec §3.1)
export const bridgeBody = (kind: 'data' | 'action', id: string, input?: Rec, extra: Rec = {}) => ({
  bridge: 1, kind, id, ...(input ? { input } : {}), locale: 'en-US', currency: 'USD', ...extra,
});

// A request for a function, with the fake as req.swell
export function requestFor(fake: Fake, data: Rec, session: Rec = {}) {
  return createMockRequest({ data, session, swell: fake.swell as any, appId: 'wholesale_desk' });
}

// Settings as req.swell.settings() answers them: per settings file
export const settingsWith = (over: { approval?: Rec; terms?: Rec; quotes?: Rec } = {}) => ({
  approval: { approval_group: 'trade', auto_approve: 'off', review_time: 'within two business days', members_only: false, delete_declined_months: 12, ...over.approval },
  terms: { terms_method: 'net_terms', default_net_days: 30, overdue_hold: true, overdue_hold_days: 15, due_soon_days: 5, po_required: false, how_to_pay: '', invoice_prefix: 'INV-', remit_to: '', minimums: [], ...over.terms },
  quotes: { quotes_enabled: true, valid_days: 30, max_lines: 100, ...over.quotes },
});

export const ids = {
  account: 'a00000000000000000000001',
  other: 'a00000000000000000000002',
  cart: 'c00000000000000000000001',
  quote: 'b00000000000000000000001',
  company: 'd00000000000000000000001',
};

export const COMPANIES = 'apps/wholesale_desk/companies';

// An approved buyer's account and company (terms by default: Net 30, $5,000 limit), for a fake's db
export function buyerDb(over: { account?: Rec; company?: Rec } = {}): Record<string, Rec[]> {
  return {
    accounts: [{ id: ids.account, email: 'maya@harbor.com', group: 'trade', type: 'business', name: 'Harbor', $app: { wholesale_desk: { company_id: ids.company } }, ...over.account }],
    [COMPANIES]: [{
      id: ids.company, name: 'Harbor Street Café', group: 'trade', approved_at: '2026-11-01T00:00:00.000Z',
      members: [{ account_id: ids.account, role: 'admin' }], member_ids: [ids.account],
      net_days: 30, credit_limit: 5000, ...over.company,
    }],
  };
}
