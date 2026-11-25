import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { isMember, listOf, minimumFor, readSettings } from '../../functions/lib/settings';
import { storefrontAccountId, readCall } from '../../functions/lib/bridge';
import { isApproved, isRefusal, signedInMember, termsOf } from '../../functions/lib/accounts';
import { fakeSwell, ids, requestFor, settingsWith } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('settings', () => {
  it('reads each settings file\'s namespace, with the declared defaults', () => {
    const s = readSettings({});
    expect(s.access).toEqual({ gate_mode: 'off', allowed_groups: [], approval_group: 'trade', auto_approve: 'off', auto_approve_domains: [] });
    expect(s.terms).toEqual({ terms_method: null, default_net_days: 30, default_credit_limit: null, due_soon_days: 5, minimums: [] });
    expect(s.quotes).toEqual({ quotes_enabled: true, valid_days: 30, max_lines: 100 });
  });

  it('reads the gate as the storefront host does: unset or unknown is off', () => {
    expect(readSettings({ access: { gate_mode: 'site' } }).access.gate_mode).toBe('site');
    expect(readSettings({ access: { gate_mode: 'prices' } }).access.gate_mode).toBe('prices');
    expect(readSettings({ access: { gate_mode: true } }).access.gate_mode).toBe('site');
    expect(readSettings({ access: { gate_mode: 'yes' } }).access.gate_mode).toBe('off');
    // flat names are not read: Swell keeps settings per file
    expect(readSettings({ gate_mode: 'site' }).access.gate_mode).toBe('off');
  });

  it('reads the full settings answer', () => {
    const s = readSettings({
      access: { gate_mode: 'site', allowed_groups: ' trade, ,distributor ', approval_group: 'wholesale', auto_approve: 'domains', auto_approve_domains: '@Harbor.com, example.org' },
      terms: { terms_method: ' net_terms ', default_net_days: 45, default_credit_limit: 2500, due_soon_days: 3, minimums: [{ group: 'trade', amount: 150 }, { group: '', amount: 5 }, { group: 'x', amount: 0 }] },
      quotes: { quotes_enabled: false, valid_days: 14, max_lines: 50 },
    });
    expect(s.access).toEqual({ gate_mode: 'site', allowed_groups: ['trade', 'distributor'], approval_group: 'wholesale', auto_approve: 'domains', auto_approve_domains: ['harbor.com', 'example.org'] });
    expect(s.terms).toEqual({ terms_method: 'net_terms', default_net_days: 45, default_credit_limit: 2500, due_soon_days: 3, minimums: [{ group: 'trade', amount: 150 }] });
    expect(s.quotes).toEqual({ quotes_enabled: false, valid_days: 14, max_lines: 50 });
    expect(minimumFor('trade', s.terms)).toBe(150);
    expect(minimumFor('retail', s.terms)).toBeNull();
    expect(minimumFor(undefined, s.terms)).toBeNull();
  });

  it('lists groups from a comma-separated string or an array', () => {
    expect(listOf('trade, distributor')).toEqual(['trade', 'distributor']);
    expect(listOf(['trade', 3, ' vip '])).toEqual(['trade', 'vip']);
    expect(listOf('')).toEqual([]);
    expect(listOf(undefined)).toEqual([]);
  });
});

describe('membership', () => {
  const access = (gate_mode: string, allowed_groups: unknown) => readSettings({ access: { gate_mode, allowed_groups } }).access;

  it('gate off: everyone is a member', () => {
    expect(isMember('retail', access('off', 'trade'))).toBe(true);
    expect(isMember(undefined, access('off', 'trade'))).toBe(true);
  });

  it('gate on: the account\'s group must be in the list (string or array)', () => {
    expect(isMember('trade', access('site', 'trade, distributor'))).toBe(true);
    expect(isMember('distributor', access('prices', ['trade', 'distributor']))).toBe(true);
    expect(isMember('retail', access('site', 'trade, distributor'))).toBe(false);
    expect(isMember(null, access('site', ['trade']))).toBe(false);
  });

  it('gate on with an empty list: any signed-in account', () => {
    expect(isMember(undefined, access('site', ''))).toBe(true);
    expect(isMember('retail', access('site', []))).toBe(true);
  });

  it('approved: a member in a wholesale group, or approved by the app', () => {
    const a = access('site', 'trade');
    expect(isApproved({ id: 'x', group: 'trade' }, a)).toBe(true);
    expect(isApproved({ id: 'x', group: 'retail', $app: { wholesale: { approved_at: '2026-11-01' } } }, a)).toBe(false); // not a member
    const off = readSettings({ access: { gate_mode: 'off', allowed_groups: 'trade' } }).access;
    expect(isApproved({ id: 'x', group: 'retail' }, off)).toBe(false);
    expect(isApproved({ id: 'x', $app: { wholesale: { approved_at: '2026-11-01' } } }, off)).toBe(true);
    expect(isApproved(null, off)).toBe(false);
  });

  it('terms: eligible when approved with net days and not on hold', () => {
    const a = access('site', 'trade');
    expect(termsOf({ id: 'x', group: 'trade', $app: { wholesale: { net_days: 30, credit_limit: 500 } } }, a)).toEqual({ approved: true, eligible: true, netDays: 30, limit: 500, hold: false });
    expect(termsOf({ id: 'x', group: 'trade', $app: { wholesale: { net_days: 30, terms_hold: true } } }, a).eligible).toBe(false);
    expect(termsOf({ id: 'x', group: 'trade', $app: { wholesale: { net_days: 0 } } }, a).eligible).toBe(false);
    expect(termsOf({ id: 'x', group: 'trade' }, a)).toMatchObject({ eligible: false, netDays: null, limit: null });
  });
});

describe('identity and the bridge call', () => {
  it('the platform\'s storefront context first, else the gateway session; never the body', () => {
    expect(storefrontAccountId({ swellContext: { surface: 'storefront', account_id: 'ctx1' }, session: { account_id: 's1' } })).toBe('ctx1');
    expect(storefrontAccountId({ swellContext: { surface: 'storefront', account_id: null }, session: { account_id: 's1' } })).toBeNull();
    expect(storefrontAccountId({ swellContext: { surface: 'admin', account_id: 'x' }, session: { account_id: 's1' } })).toBe('s1');
    expect(storefrontAccountId({ session: {} })).toBeNull();
    expect(storefrontAccountId({ session: undefined })).toBeNull();
    const req = { session: {}, body: { account_id: 'evil', input: { account_id: 'evil' } } };
    expect(storefrontAccountId(req)).toBeNull();
  });

  it('reads only a bridge call of the expected kind and id', () => {
    expect(readCall({ body: { bridge: 1, kind: 'action', id: 'apply', input: { a: 1 }, cart_id: 'c1' } }, 'action', 'apply')).toEqual({ input: { a: 1 }, cartId: 'c1' });
    expect(readCall({ body: { bridge: 1, kind: 'action', id: 'apply' } }, 'action', 'apply')).toEqual({ input: {}, cartId: null });
    expect(readCall({ body: { bridge: 1, kind: 'data', id: 'apply' } }, 'action', 'apply')).toBeNull();
    expect(readCall({ body: { bridge: 2, kind: 'action', id: 'apply' } }, 'action', 'apply')).toBeNull();
    expect(readCall({ body: 'text' }, 'action', 'apply')).toBeNull();
  });

  it('signedInMember: a guest, a non-member while the gate is on, and no account read with the gate off', async () => {
    const fake = fakeSwell({ settings: settingsWith(), db: { accounts: [{ id: ids.account, group: 'retail' }] } });
    expect(await signedInMember(requestFor(fake, {}))).toEqual({ errors: { _form: 'Sign in to your account first.' } });
    const refused = await signedInMember(requestFor(fake, {}, { account_id: ids.account }));
    expect(isRefusal(refused) && refused.errors?._form).toMatch(/isn't approved/);

    fake.db.accounts![0]!.group = 'trade';
    const member = await signedInMember(requestFor(fake, {}, { account_id: ids.account }));
    expect(isRefusal(member)).toBe(false);

    const open = fakeSwell({ settings: settingsWith({ access: { gate_mode: 'off' } }) });
    const anyone = await signedInMember(requestFor(open, {}, { account_id: ids.account }));
    expect(anyone).toMatchObject({ accountId: ids.account, account: null });
    expect(open.reads('/accounts')).toHaveLength(0);
  });
});
