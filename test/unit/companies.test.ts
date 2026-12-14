import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { FREE_MAIL, listOf, minimumFor, readSettings } from '../../functions/lib/settings';
import { storefrontAccountId, readCall } from '../../functions/lib/bridge';
import { accountOnApproval, isApprovedBuyer, isRefusal, newCompany, overdueBeyond, signedInBuyer, termsOf } from '../../functions/lib/companies';
import { buyerDb, COMPANIES, fakeSwell, ids, requestFor, settingsWith } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('settings', () => {
  it('reads each settings file\'s namespace, with the declared defaults', () => {
    const s = readSettings({});
    expect(s.approval).toEqual({ approval_group: 'trade', auto_approve: 'off', auto_approve_domains: [], review_time: 'within two business days', members_only: false, delete_declined_months: 12, lead_time: '', contact_email: '' });
    expect(s.terms).toEqual({ terms_method: null, default_net_days: 30, due_from: 'order', overdue_hold_days: 15, due_soon_days: 5, po_required: false, statements: false, credit_notices: false, credit_notice_agency: '', how_to_pay: '', invoice_prefix: 'INV-', remit_to: '', minimums: [], first_order_minimums: [] });
    expect(s.quotes).toEqual({ quotes_enabled: true, valid_days: 30, max_lines: 100 });
  });

  it('members only defaults off and reads only a real true', () => {
    expect(readSettings({ approval: { members_only: true } }).approval.members_only).toBe(true);
    expect(readSettings({ approval: { members_only: 'yes' } }).approval.members_only).toBe(false);
    // flat names are not read: Swell keeps settings per file
    expect(readSettings({ members_only: true }).approval.members_only).toBe(false);
  });

  it('reads the full settings answer; free email domains never auto-approve', () => {
    const s = readSettings({
      approval: { approval_group: 'wholesale', auto_approve: 'domains', auto_approve_domains: '@Harbor.com, gmail.com, example.org', review_time: ' within a day ', members_only: true, delete_declined_months: 0, lead_time: ' Ships in 3 days ', contact_email: ' trade@harbor.com ' },
      terms: { terms_method: ' net_terms ', default_net_days: 45, due_from: 'shipment', overdue_hold: false, overdue_hold_days: 9, due_soon_days: 3, po_required: true, how_to_pay: 'Wire to\r\nBank 1', invoice_prefix: 'H-', remit_to: 'Harbor Roasters', minimums: [{ group: 'trade', amount: 150, first_amount: 400 }, { group: '', amount: 5 }, { group: 'x', amount: 0 }, { group: 'new', first_amount: 250.555 }] },
      quotes: { quotes_enabled: false, valid_days: 14, max_lines: 50 },
    });
    expect(s.approval).toEqual({ approval_group: 'wholesale', auto_approve: 'domains', auto_approve_domains: ['harbor.com', 'example.org'], review_time: 'within a day', members_only: true, delete_declined_months: 0, lead_time: 'Ships in 3 days', contact_email: 'trade@harbor.com' });
    // a contact that isn't an email address is left out
    expect(readSettings({ approval: { contact_email: 'call us' } }).approval.contact_email).toBe('');
    expect(s.terms).toEqual({ terms_method: 'net_terms', default_net_days: 45, due_from: 'shipment', overdue_hold_days: null, due_soon_days: 3, po_required: true, statements: false, credit_notices: false, credit_notice_agency: '', how_to_pay: 'Wire to\nBank 1', invoice_prefix: 'H-', remit_to: 'Harbor Roasters', minimums: [{ group: 'trade', amount: 150 }], first_order_minimums: [{ group: 'trade', amount: 400 }, { group: 'new', amount: 250.56 }] });
    expect(s.quotes).toEqual({ quotes_enabled: false, valid_days: 14, max_lines: 50 });
    expect(minimumFor('trade', s.terms)).toBe(150);
    expect(minimumFor('retail', s.terms)).toBeNull();
    expect(minimumFor(undefined, s.terms)).toBeNull();
    // a company's first order: the group's first order minimum when it has one, else its minimum order
    expect(minimumFor('trade', s.terms, true)).toBe(400);
    expect(minimumFor('new', s.terms, true)).toBe(250.56);
    expect(minimumFor('new', s.terms)).toBeNull();
    expect(minimumFor('retail', s.terms, true)).toBeNull();
    expect(FREE_MAIL.has('gmail.com')).toBe(true);
    // an emptied invoice prefix stays empty
    expect(readSettings({ terms: { invoice_prefix: '' } }).terms.invoice_prefix).toBe('');
  });

  it('lists values from a comma-separated string or an array', () => {
    expect(listOf('trade, distributor')).toEqual(['trade', 'distributor']);
    expect(listOf(['trade', 3, ' vip '])).toEqual(['trade', 'vip']);
    expect(listOf('')).toEqual([]);
    expect(listOf(undefined)).toEqual([]);
  });
});

describe('companies', () => {
  const company = (over: Record<string, unknown> = {}) => ({ id: ids.company, name: 'Harbor', group: 'trade', approved_at: '2026-11-01', member_ids: [ids.account], ...over });
  const account = (over: Record<string, unknown> = {}) => ({ id: ids.account, $app: { wholesale_desk: { company_id: ids.company } }, ...over });

  it('an approved buyer: the account names an approved company that lists it', () => {
    expect(isApprovedBuyer(account(), company())).toBe(true);
    expect(isApprovedBuyer(account(), company({ approved_at: null }))).toBe(false);
    expect(isApprovedBuyer(account(), company({ member_ids: [ids.other] }))).toBe(false); // the company doesn't list it
    expect(isApprovedBuyer(account({ $app: {} }), company())).toBe(false); // the account doesn't name it
    expect(isApprovedBuyer(null, company())).toBe(false);
  });

  it('terms: eligible with net days, a credit limit and no hold', () => {
    expect(termsOf(company({ net_days: 30, credit_limit: 500 }))).toEqual({ eligible: true, netDays: 30, limit: 500, hold: false });
    expect(termsOf(company({ net_days: 30, credit_limit: 500, terms_hold: true })).eligible).toBe(false);
    expect(termsOf(company({ net_days: 30 })).eligible).toBe(false); // no limit: terms need one
    expect(termsOf(company({ net_days: 0, credit_limit: 500 })).eligible).toBe(false);
    expect(termsOf(company({ approved_at: null, net_days: 30, credit_limit: 500 })).eligible).toBe(false);
    expect(termsOf(null)).toEqual({ eligible: false, netDays: null, limit: null, hold: false });
  });

  it('overdue beyond the hold: only open orders past their due date by more than the days', () => {
    const now = Date.parse('2026-12-01T00:00:00.000Z');
    const order = (due: string, owed = 100) => ({ id: due, payment_balance: -owed, $app: { wholesale_desk: { terms: true, date_due: due } } });
    const orders = [order('2026-11-10T00:00:00.000Z'), order('2026-11-20T00:00:00.000Z'), order('2026-11-01T00:00:00.000Z', 0)];
    expect(overdueBeyond(orders, 15, now).map((o) => o.id)).toEqual(['2026-11-10T00:00:00.000Z']);
    expect(overdueBeyond(orders, 0, now)).toHaveLength(2);
  });

  it('approval makes a company with the applicant as admin, and no terms', () => {
    const c = newCompany({ id: ids.account, email: 'Maya@Harbor.com' }, { id: 'app1', company: ' Harbor Street Café ' }, 'trade', Date.parse('2026-11-12T00:00:00.000Z'));
    expect(c).toEqual({
      name: 'Harbor Street Café', contact_email: 'maya@harbor.com', group: 'trade',
      members: [{ account_id: ids.account, role: 'admin', date_added: '2026-11-12T00:00:00.000Z' }], member_ids: [ids.account],
      application_id: 'app1', approved_at: '2026-11-12T00:00:00.000Z',
    });
    expect(c).not.toHaveProperty('net_days');
    expect(c).not.toHaveProperty('credit_limit');
    const { fields, app } = accountOnApproval({ id: ids.account, type: 'individual' }, { ...c, id: ids.company }, { id: 'app1' });
    expect(fields).toEqual({ group: 'trade', type: 'business', name: 'Harbor Street Café' });
    expect(app).toEqual({ company_id: ids.company, application_id: 'app1' });
    // a business account with a name keeps it
    expect(accountOnApproval({ id: ids.account, type: 'business', name: 'Harbor LLC' }, { ...c, id: ids.company }, {}).fields).toEqual({ group: 'trade', type: 'business' });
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

  it('signedInBuyer: a guest, a customer without a company, and an approved buyer, whatever members only says', async () => {
    const fake = fakeSwell({ settings: settingsWith(), db: { accounts: [{ id: ids.account, group: 'retail' }] } });
    expect(await signedInBuyer(requestFor(fake, {}))).toEqual({ errors: { _form: 'Sign in to your account first.' } });
    const refused = await signedInBuyer(requestFor(fake, {}, { account_id: ids.account }));
    expect(isRefusal(refused) && refused.errors?._form).toMatch(/isn't approved/);

    const approved = fakeSwell({ settings: settingsWith(), db: buyerDb() });
    const buyer = await signedInBuyer(requestFor(approved, {}, { account_id: ids.account }));
    expect(isRefusal(buyer)).toBe(false);
    expect(buyer).toMatchObject({ accountId: ids.account, company: { id: ids.company } });

    // a company that no longer lists the account
    approved.db[COMPANIES]![0]!.member_ids = [];
    expect(isRefusal(await signedInBuyer(requestFor(approved, {}, { account_id: ids.account })))).toBe(true);
  });
});
