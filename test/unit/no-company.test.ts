import { describe, it, expect } from 'vitest';
import { listCompanies, makeCompany } from '../../frontend/lib/admin';
import { COMPANIES, fakeSwell, settingsWith, type Rec } from '../helpers/fake-swell';

const context = { appId: 'wholesale_desk' } as never;
const PRICE_LISTS = 'apps/wholesale_desk/price-lists';
const app = (companyId: string) => ({ $app: { wholesale_desk: { company_id: companyId } } });
const HARBOR = { id: 'd00000000000000000000001', name: 'Harbor Street Café', group: 'trade', member_ids: ['a00000000000000000000001'], approved_at: '2026-11-01T00:00:00.000Z' };
const MAYA = { id: 'a00000000000000000000001', email: 'maya@harborstreetcafe.com', first_name: 'Maya', last_name: 'Okafor', group: 'trade', ...app(HARBOR.id) };
// put in trade by hand: trade prices, no company
const LEO = { id: 'a00000000000000000000002', email: 'leo@pinecrestdeli.com', first_name: 'Leo', last_name: 'Grant', group: 'trade', type: 'individual', order_count: 3, date_created: '2026-12-01T00:00:00.000Z' };
// a business account in the gold group, which only a price list names
const DOCK = { id: 'a00000000000000000000003', email: 'buying@dockside.com', name: 'Dockside Provisions', type: 'business', group: 'gold', date_created: '2026-12-02T00:00:00.000Z' };
// a retail customer, and one whose company_id names a company that doesn't list them
const RETAIL = { id: 'a00000000000000000000004', email: 'sam@example.com', group: 'vip' };
const STALE = { id: 'a00000000000000000000005', email: 'old@harborstreetcafe.com', group: 'trade', ...app(HARBOR.id) };

const store = (over: Record<string, Rec[]> = {}) =>
  fakeSwell({ settings: settingsWith(), db: { [COMPANIES]: [HARBOR], [PRICE_LISTS]: [{ id: 'f00000000000000000000001', group: 'gold' }], accounts: [MAYA, LEO, DOCK, RETAIL, STALE], ...over } });

describe('customers in a wholesale group without a company', () => {
  it('counts them on every Companies tab, from the approval group and its companies\' and price lists\' groups', async () => {
    const fake = store();
    const all = await listCompanies(fake.swell as never, context, new URLSearchParams(''));
    expect(all.without_company).toBe(2);
    expect(all.results.map((c: Rec) => c.id)).toEqual([HARBOR.id]);
    expect((await listCompanies(fake.swell as never, context, new URLSearchParams('tab=terms'))).without_company).toBe(2);
    // My accounts without a linked rep answers early, with the count too
    expect((await listCompanies(fake.swell as never, context, new URLSearchParams('tab=mine'), 'user:nobody')).without_company).toBe(2);
  });

  it('the No company tab lists them newest first, and searches names and emails', async () => {
    const fake = store();
    const list = await listCompanies(fake.swell as never, context, new URLSearchParams('tab=no_company'));
    expect(list.results).toEqual([]);
    expect(list.customers!.map((c: Rec) => c.id)).toEqual([DOCK.id, LEO.id]);
    expect(list).toMatchObject({ count: 2, page: 1, pages: 1, without_company: 2 });
    const found = await listCompanies(fake.swell as never, context, new URLSearchParams('tab=no_company&search=grant'));
    expect(found.customers!.map((c: Rec) => c.id)).toEqual([LEO.id]);
  });

  it('none: a store whose wholesale customers all order for a company', async () => {
    const fake = store({ accounts: [MAYA, RETAIL] });
    expect((await listCompanies(fake.swell as never, context, new URLSearchParams(''))).without_company).toBe(0);
  });
});

describe('Make a company', () => {
  it('makes a company in the customer\'s group with them as its first buyer and admin, and the account orders for it', async () => {
    const fake = store();
    const { id } = await makeCompany(fake.swell as never, context, { account_id: LEO.id, name: '  Pinecrest Deli ' }, 'user:staff1');
    const company = fake.db[COMPANIES]!.find((c) => c.id === id)!;
    expect(company).toMatchObject({
      name: 'Pinecrest Deli', group: 'trade', contact_email: LEO.email, member_ids: [LEO.id],
      members: [expect.objectContaining({ account_id: LEO.id, role: 'admin' })], approved_at: expect.any(String), $user: 'user:staff1',
    });
    expect(company.net_days).toBeUndefined();
    const account = fake.db.accounts!.find((a) => a.id === LEO.id)!;
    expect(account).toMatchObject({ group: 'trade', type: 'business', name: 'Pinecrest Deli', $app: { wholesale_desk: { company_id: id } } });
    // and they leave the list
    expect((await listCompanies(fake.swell as never, context, new URLSearchParams(''))).without_company).toBe(1);
  });

  it('a business account keeps its own name', async () => {
    const fake = store();
    const { id } = await makeCompany(fake.swell as never, context, { account_id: DOCK.id, name: 'Dockside' }, 'admin');
    expect(fake.db[COMPANIES]!.find((c) => c.id === id)).toMatchObject({ name: 'Dockside', group: 'gold' });
    expect(fake.db.accounts!.find((a) => a.id === DOCK.id)!.name).toBe('Dockside Provisions');
  });

  it('refuses a customer outside the wholesale groups, one already in a company, no name, or an unknown customer', async () => {
    const fake = store();
    const make = (body: Rec) => makeCompany(fake.swell as never, context, body, 'admin');
    await expect(make({ account_id: RETAIL.id, name: 'Sam Co' })).rejects.toThrow("isn't in a wholesale customer group");
    await expect(make({ account_id: MAYA.id, name: 'Another' })).rejects.toThrow('already orders for Harbor Street Café');
    await expect(make({ account_id: LEO.id, name: '   ' })).rejects.toThrow("Enter the company's name.");
    await expect(make({ account_id: 'nope', name: 'X' })).rejects.toThrow('Unknown customer');
    await expect(make({ account_id: 'a0000000000000000000000f', name: 'X' })).rejects.toThrow('Unknown customer');
    expect(fake.db[COMPANIES]).toHaveLength(1);
    // a company_id the company doesn't confirm isn't a company: they can have one made
    await expect(make({ account_id: STALE.id, name: 'Old Harbor' })).resolves.toMatchObject({ id: expect.any(String) });
  });
});
