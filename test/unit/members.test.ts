import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { post as companyFunction } from '../../functions/storefront-company';
import { buyerFor, isRefusal, type Buyer } from '../../functions/lib/companies';
import { acceptInvite, companyData, INVITES_PER_DAY, inviteMember, inviteState, MAX_LOCATIONS, removeMember, saveLocation, storeCountryOf } from '../../functions/lib/members';
import { COMPANIES, INVITES } from '../../functions/lib/util';
import { functionsApi } from '../../functions/lib/write';
import { bridgeBody, buyerDb, fakeSwell, ids, requestFor, settingsWith, type Fake, type Rec } from '../helpers/fake-swell';

const swellJson = Object.values(import.meta.glob('../../swell.json', { eager: true, import: 'default' }))[0] as Rec;

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const PAT = 'a00000000000000000000003';
const SAM = 'a00000000000000000000004';
const NOW = Date.parse('2026-12-14T12:00:00.000Z');
const DAY = 86_400_000;
const pat = { id: PAT, email: 'pat@harbor.com', first_name: 'Pat', last_name: 'Lee', group: 'trade', $app: { wholesale_desk: { company_id: ids.company } } };
const main = { id: 'loc_main', name: 'Main café', address1: '120 Harbor Street', city: 'Portland', state: 'ME', zip: '04101', country: 'US' };

// Harbor Street Café: Maya (admin, the signed-in account) and Pat (buyer)
function harbor(over: { company?: Rec; db?: Record<string, Rec[]> } = {}) {
  const db = buyerDb({
    account: { first_name: 'Maya', last_name: 'Okafor' },
    company: { members: [{ account_id: ids.account, role: 'admin' }, { account_id: PAT, role: 'buyer' }], member_ids: [ids.account, PAT], ...over.company },
  });
  db.accounts!.push(pat);
  return fakeSwell({ settings: settingsWith(), db: { ...db, ...over.db } });
}
async function buyerOf(fake: Fake, accountId = ids.account): Promise<Buyer> {
  const b = await buyerFor(fake.swell as never, accountId);
  if (isRefusal(b)) throw new Error('not a buyer');
  return b;
}
const api = (fake: Fake) => functionsApi(fake.swell);
const company = (fake: Fake) => fake.find(COMPANIES.slice(1), ids.company)!;
const invites = (fake: Fake) => fake.db[INVITES.slice(1)] ?? [];

describe('the company data', () => {
  it('names the company\'s sales rep for every buyer (never the rep\'s login)', async () => {
    const rep = { id: 'e00000000000000000000009', name: 'Jordan Lee', email: 'jordan@harbor-roasters.com', user_id: 'user:staff1' };
    const fake = harbor({ company: { rep_id: rep.id }, db: { 'apps/wholesale_desk/reps': [rep] } });
    expect((await companyData(fake.swell as never, await buyerOf(fake, PAT), null, NOW)).rep).toEqual({ name: 'Jordan Lee', email: 'jordan@harbor-roasters.com' });
    expect((await companyData(harbor().swell as never, await buyerOf(harbor()), null, NOW)).rep).toBeNull();
  });

  it('an admin sees every buyer\'s email and the open invitations; a buyer sees names only', async () => {
    const fake = harbor({ company: { locations: [main] }, db: { [INVITES.slice(1)]: [
      { id: 'e00000000000000000000001', company_id: ids.company, email: 'sam@harbor.com', role: 'buyer', status: 'pending', date_created: '2026-12-10T00:00:00.000Z', date_expires: '2026-12-24T00:00:00.000Z' },
      { id: 'e00000000000000000000002', company_id: ids.company, email: 'old@harbor.com', role: 'buyer', status: 'pending', date_expires: '2026-12-01T00:00:00.000Z' },
    ] } });
    const admin = await companyData(fake.swell as never, await buyerOf(fake), { locale: 'en-US' }, NOW);
    expect(admin).toMatchObject({ approved: true, company: 'Harbor Street Café', role: 'admin', can_manage: true, country: 'US' });
    expect(admin.members).toEqual([
      { id: ids.account, name: 'Maya Okafor', email: 'maya@harbor.com', role: 'admin', you: true },
      { id: PAT, name: 'Pat Lee', email: 'pat@harbor.com', role: 'buyer', you: false },
    ]);
    // an expired invitation isn't open
    expect(admin.invites.map((i) => i.email)).toEqual(['sam@harbor.com']);
    expect(admin.locations).toEqual([{ ...main, address2: '', phone: '' }]);

    const buyer = await companyData(fake.swell as never, await buyerOf(fake, PAT), null, NOW);
    expect(buyer).toMatchObject({ role: 'buyer', can_manage: false, invites: [], country: null });
    expect(buyer.members.map((m) => m.email)).toEqual([null, 'pat@harbor.com']);
  });

  it('answers the declared sample\'s shape', async () => {
    const sample = swellJson.storefront.data.find((d: Rec) => d.id === 'company').sample;
    const fake = harbor({ company: { locations: [main] }, db: { [INVITES.slice(1)]: [{ id: 'e00000000000000000000001', company_id: ids.company, email: 'sam@harbor.com', status: 'pending', date_created: '2026-12-10T00:00:00.000Z', date_expires: '2026-12-24T00:00:00.000Z' }] } });
    const data = await companyData(fake.swell as never, await buyerOf(fake), { locale: 'en-US' }, NOW);
    const keys = (o: object) => Object.keys(o).sort();
    expect(keys(data)).toEqual(keys(sample));
    expect(keys(data.members[0]!)).toEqual(keys(sample.members[0]));
    expect(keys(data.invites[0]!)).toEqual(keys(sample.invites[0]));
    expect(keys(data.locations[0]!)).toEqual(keys(sample.locations[0]));
  });

  it('the store\'s country: its settings, else its locale\'s region', () => {
    expect(storeCountryOf({ country: 'ca', locale: 'en-US' })).toBe('CA');
    expect(storeCountryOf({ locale: 'de_DE' })).toBe('DE');
    expect(storeCountryOf({ locale: 'en' })).toBeNull();
  });

  it('as a theme\'s data source: guests and customers who aren\'t buyers get approved: false', async () => {
    const fake = harbor();
    expect(await companyFunction(requestFor(fake, bridgeBody('data', 'company')))).toEqual({ approved: false });
    const data = await companyFunction(requestFor(fake, bridgeBody('data', 'company'), { account_id: PAT }));
    expect(data).toMatchObject({ approved: true, role: 'buyer' });
  });
});

describe('inviting a colleague', () => {
  it('only admins invite; the email must be an address and not a buyer already', async () => {
    const fake = harbor();
    expect((await inviteMember(api(fake), await buyerOf(fake, PAT), { email: 'sam@harbor.com' }, NOW)).errors?._form).toMatch(/Only your company's admins/);
    const maya = await buyerOf(fake);
    expect((await inviteMember(api(fake), maya, { email: '' }, NOW)).errors).toEqual({ email: 'Enter their email address.' });
    expect((await inviteMember(api(fake), maya, { email: 'sam at harbor' }, NOW)).errors?.email).toMatch(/Enter an email address/);
    expect((await inviteMember(api(fake), maya, { email: 'PAT@harbor.com' }, NOW)).errors).toEqual({ email: 'pat@harbor.com is already a buyer in your company.' });
    expect(invites(fake)).toEqual([]);
  });

  it('sends a link that works for 14 days; inviting again replaces the old link', async () => {
    const fake = harbor();
    const maya = await buyerOf(fake);
    const answer = await inviteMember(api(fake), maya, { email: ' Sam@Harbor.com ', role: 'admin' }, NOW);
    expect(answer).toEqual({ message: { text: 'Invitation sent to sam@harbor.com. The link works for 14 days.', tone: 'success' }, reload: true });
    const [first] = invites(fake);
    expect(first).toMatchObject({ company_id: ids.company, company_name: 'Harbor Street Café', email: 'sam@harbor.com', role: 'admin', invited_by: ids.account, invited_by_name: 'Maya Okafor', status: 'pending', date_expires: new Date(NOW + 14 * DAY).toISOString() });
    expect(first!.token).toMatch(/^[A-Za-z0-9_-]{32}$/);

    await inviteMember(api(fake), maya, { email: 'sam@harbor.com', role: 'anything' }, NOW + 1000);
    expect(invites(fake).map((i) => [i.status, i.role])).toEqual([['canceled', 'admin'], ['pending', 'buyer']]);
    expect(invites(fake)[1]!.token).not.toBe(first!.token);
  });

  it(`at most ${INVITES_PER_DAY} invitations a day per company`, async () => {
    const sent = Array.from({ length: INVITES_PER_DAY }, (_, i) => ({ id: `e${String(i).padStart(23, '0')}`, company_id: ids.company, email: `x${i}@harbor.com`, status: 'canceled', date_created: new Date(NOW - 3600_000).toISOString() }));
    const fake = harbor({ db: { [INVITES.slice(1)]: sent } });
    expect((await inviteMember(api(fake), await buyerOf(fake), { email: 'sam@harbor.com' }, NOW)).errors?._form).toMatch(/most invitations for today/);
  });
});

describe('accepting an invitation', () => {
  const pending = (over: Rec = {}) => ({ id: 'e00000000000000000000009', company_id: ids.company, company_name: 'Harbor Street Café', email: 'sam@harbor.com', role: 'buyer', invited_by_name: 'Maya Okafor', token: 'secret-token-1', status: 'pending', date_expires: new Date(NOW + DAY).toISOString(), ...over });
  const LINK = 'e00000000000000000000009.secret-token-1';
  const sam = (over: Rec = {}) => ({ id: SAM, email: 'sam@harbor.com', first_name: 'Sam', last_name: 'Ruiz', type: 'individual', ...over });
  function invited(invite: Rec = pending(), account: Rec | null = sam(), companyOver: Rec = {}) {
    const fake = harbor({ company: { locations: [{ ...main, copies: [{ account_id: ids.account, address_id: 'f00000000000000000000001' }] }], ...companyOver }, db: { [INVITES.slice(1)]: [invite] } });
    if (account) fake.db.accounts!.push(account);
    return fake;
  }

  it('the link\'s page: whose invitation, and whether the signed-in account has its email', async () => {
    const fake = invited();
    expect(await inviteState(fake.swell as never, null, LINK, NOW)).toEqual({ status: 'pending', company: 'Harbor Street Café', invited_by: 'Maya Okafor', email: 'sam@harbor.com', role: 'buyer', signed_in: false, email_matches: false });
    expect(await inviteState(fake.swell as never, SAM, LINK, NOW)).toMatchObject({ signed_in: true, email_matches: true });
    expect(await inviteState(fake.swell as never, PAT, LINK, NOW)).toMatchObject({ signed_in: true, email_matches: false });
    // a wrong token, a malformed link, an expired invitation
    expect(await inviteState(fake.swell as never, null, 'e00000000000000000000009.wrong-token-11', NOW)).toEqual({ status: 'invalid', signed_in: false });
    expect(await inviteState(fake.swell as never, null, '../companies', NOW)).toEqual({ status: 'invalid', signed_in: false });
    expect(await inviteState(fake.swell as never, null, LINK, NOW + 2 * DAY)).toEqual({ status: 'expired', signed_in: false, company: 'Harbor Street Café' });
  });

  it('joins the company with the invited email: membership, group, company, invitation and addresses', async () => {
    const fake = invited();
    const answer = await acceptInvite(api(fake), SAM, LINK, NOW);
    expect(answer).toEqual({ message: { text: 'You\'ve joined Harbor Street Café. You can order with your company\'s prices and terms now.', tone: 'success' }, reload: true });
    const c = company(fake);
    expect(c.member_ids).toEqual([ids.account, PAT, SAM]);
    expect(c.members[2]).toEqual({ account_id: SAM, role: 'buyer', date_added: new Date(NOW).toISOString() });
    expect(c.log.at(-1)).toMatchObject({ user: 'Sam Ruiz (storefront)', change: 'Buyer joined by invitation: Sam Ruiz (sam@harbor.com), buyer' });
    expect(fake.find('accounts', SAM)).toMatchObject({ group: 'trade', type: 'business', name: 'Harbor Street Café', $app: { wholesale_desk: { company_id: ids.company } } });
    expect(invites(fake)[0]).toMatchObject({ status: 'accepted', account_id: SAM, date_accepted: new Date(NOW).toISOString() });
    // the company's location is in Sam's address book, and the company knows the copy
    const book = fake.db[`accounts/${SAM}/addresses`]!;
    expect(book).toHaveLength(1);
    expect(book[0]).toMatchObject({ name: 'Harbor Street Café, Main café', address1: '120 Harbor Street', city: 'Portland', country: 'US' });
    expect(c.locations[0].copies).toEqual([{ account_id: ids.account, address_id: 'f00000000000000000000001' }, { account_id: SAM, address_id: book[0]!.id }]);
    // Sam is a buyer now
    expect(isRefusal(await buyerFor(fake.swell as never, SAM))).toBe(false);

    // accepting again finds Sam in the company and adds nobody twice
    expect((await acceptInvite(api(fake), SAM, LINK, NOW + 1000)).message?.tone).toBe('success');
    expect(company(fake).member_ids).toEqual([ids.account, PAT, SAM]);
  });

  it('refuses a guest, another email, a used, canceled or expired link, and a buyer of another business', async () => {
    expect((await acceptInvite(api(invited()), null, LINK, NOW)).errors?._form).toMatch(/Sign in first/);
    expect((await acceptInvite(api(invited(pending(), sam({ email: 'sam@elsewhere.com' }))), SAM, LINK, NOW)).errors?._form)
      .toBe('This invitation is for sam@harbor.com. Sign in with that email address to accept it.');
    expect((await acceptInvite(api(invited(pending({ status: 'accepted', account_id: PAT }))), SAM, LINK, NOW)).errors?._form).toMatch(/already used/);
    expect((await acceptInvite(api(invited(pending({ status: 'canceled' }))), SAM, LINK, NOW)).errors?._form).toMatch(/isn't valid/);
    expect((await acceptInvite(api(invited()), SAM, LINK, NOW + 2 * DAY)).errors?._form).toMatch(/expired/);

    const other = 'd00000000000000000000002';
    const fake = invited(pending(), sam({ group: 'trade', $app: { wholesale_desk: { company_id: other } } }));
    fake.db[COMPANIES.slice(1)]!.push({ id: other, name: 'Pier Kiosk', group: 'trade', approved_at: '2026-11-01T00:00:00.000Z', members: [{ account_id: SAM, role: 'admin' }], member_ids: [SAM] });
    expect((await acceptInvite(api(fake), SAM, LINK, NOW)).errors?._form).toBe('Your account already orders for Pier Kiosk. Please contact the store to move it.');
    expect(company(fake).member_ids).toEqual([ids.account, PAT]);
  });
});

describe('removing a buyer', () => {
  it('only admins, never themselves; the buyer loses the company, its group and its addresses', async () => {
    const copies = [{ account_id: ids.account, address_id: 'f00000000000000000000001' }, { account_id: PAT, address_id: 'f00000000000000000000002' }];
    const fake = harbor({ company: { locations: [{ ...main, copies }] }, db: { [`accounts/${PAT}/addresses`]: [{ id: 'f00000000000000000000002', address1: '120 Harbor Street' }] } });
    expect((await removeMember(api(fake), await buyerOf(fake, PAT), { member: ids.account }, NOW)).errors?._form).toMatch(/Only your company's admins/);
    const maya = await buyerOf(fake);
    expect((await removeMember(api(fake), maya, { member: ids.account }, NOW)).errors?._form).toMatch(/can't remove yourself/);
    expect((await removeMember(api(fake), maya, { member: SAM }, NOW)).errors?._form).toMatch(/isn't a buyer in your company/);

    const answer = await removeMember(api(fake), maya, { member: PAT }, NOW);
    expect(answer.message?.text).toBe('Pat Lee can no longer order for Harbor Street Café.');
    const c = company(fake);
    expect(c.member_ids).toEqual([ids.account]);
    expect(c.members).toEqual([{ account_id: ids.account, role: 'admin' }]);
    expect(c.locations[0].copies).toEqual([copies[0]]);
    expect(c.log.at(-1)).toMatchObject({ user: 'Maya Okafor (storefront)', change: 'Buyer removed: Pat Lee (pat@harbor.com)' });
    expect(fake.find('accounts', PAT)).toMatchObject({ group: null, $app: { wholesale_desk: { company_id: null } } });
    expect(fake.db[`accounts/${PAT}/addresses`]).toEqual([]);
    expect(isRefusal(await buyerFor(fake.swell as never, PAT))).toBe(true);
  });

  it('cancels an open invitation of the company, and only its own', async () => {
    const fake = harbor({ db: { [INVITES.slice(1)]: [
      { id: 'e00000000000000000000001', company_id: ids.company, email: 'sam@harbor.com', status: 'pending' },
      { id: 'e00000000000000000000002', company_id: 'd00000000000000000000002', email: 'x@pier.com', status: 'pending' },
    ] } });
    const maya = await buyerOf(fake);
    expect((await removeMember(api(fake), maya, { invite: 'e00000000000000000000002' }, NOW)).errors?._form).toMatch(/already used or canceled/);
    expect((await removeMember(api(fake), maya, { invite: 'e00000000000000000000001', member: '' }, NOW)).message?.text).toBe('The invitation to sam@harbor.com is canceled.');
    expect(invites(fake).map((i) => i.status)).toEqual(['canceled', 'pending']);
  });
});

describe('locations', () => {
  const input = { name: 'Pier kiosk', address1: '2 Commercial Wharf', address2: 'Unit 4', city: 'Portland', state: 'ME', zip: '04101', country: 'us', phone: '' };

  it('checks the address: a name, street, city and a country code', async () => {
    const fake = harbor();
    const maya = await buyerOf(fake);
    expect((await saveLocation(api(fake), await buyerOf(fake, PAT), input, NOW)).errors?._form).toMatch(/Only your company's admins/);
    expect((await saveLocation(api(fake), maya, { country: 'United States' }, NOW)).errors).toEqual({
      name: 'Enter a name for this location, like "Main store".', address1: 'Enter the street address.', city: 'Enter the city.', country: 'Choose a country.',
    });
    expect((await saveLocation(api(fake), maya, { ...input, zip: '1'.repeat(21) }, NOW)).errors).toEqual({ zip: 'Use at most 20 characters.' });
    expect((await saveLocation(api(fake), maya, { ...input, id: 'loc_gone' }, NOW)).errors?._form).toMatch(/That location was removed/);
    expect(company(fake).locations).toBeUndefined();
  });

  it('adds a location to the company and every buyer\'s address book; a change reaches each copy; removing removes them', async () => {
    const fake = harbor();
    const answer = await saveLocation(api(fake), await buyerOf(fake), input, NOW);
    expect(answer.message?.text).toBe('Pier kiosk is saved. Your company\'s buyers can choose it at checkout.');
    let [loc] = company(fake).locations;
    expect(loc).toMatchObject({ name: 'Pier kiosk', address1: '2 Commercial Wharf', country: 'US' });
    expect(loc.id).toMatch(/^loc_/);
    const mayaBook = () => fake.db[`accounts/${ids.account}/addresses`]!;
    const patBook = () => fake.db[`accounts/${PAT}/addresses`]!;
    expect(mayaBook()[0]).toMatchObject({ name: 'Harbor Street Café, Pier kiosk', address1: '2 Commercial Wharf', address2: 'Unit 4', phone: null });
    expect(loc.copies).toEqual([{ account_id: ids.account, address_id: mayaBook()[0]!.id }, { account_id: PAT, address_id: patBook()[0]!.id }]);
    expect(company(fake).log.at(-1)).toMatchObject({ change: 'Location added: Pier kiosk' });

    await saveLocation(api(fake), await buyerOf(fake), { ...input, id: loc.id, address2: 'Unit 5' }, NOW);
    [loc] = company(fake).locations;
    expect(mayaBook()).toHaveLength(1);
    expect(patBook()[0]).toMatchObject({ address2: 'Unit 5' });
    expect(loc.copies).toHaveLength(2);

    // a buyer who deleted their copy gets a new one on the next change
    fake.db[`accounts/${PAT}/addresses`] = [];
    await saveLocation(api(fake), await buyerOf(fake), { ...input, id: loc.id }, NOW);
    expect(patBook()).toHaveLength(1);
    expect(company(fake).locations[0].copies.find((c: Rec) => c.account_id === PAT).address_id).toBe(patBook()[0]!.id);

    const removed = await saveLocation(api(fake), await buyerOf(fake), { id: loc.id, delete: true }, NOW);
    expect(removed.message?.text).toBe('Pier kiosk is removed from your company\'s locations.');
    expect(company(fake).locations).toEqual([]);
    expect(mayaBook()).toEqual([]);
    expect(patBook()).toEqual([]);
  });

  it(`at most ${MAX_LOCATIONS} locations`, async () => {
    const fake = harbor({ company: { locations: Array.from({ length: MAX_LOCATIONS }, (_, i) => ({ ...main, id: `loc_${i}` })) } });
    expect((await saveLocation(api(fake), await buyerOf(fake), input, NOW)).errors?._form).toMatch(/at most 20 locations/);
  });

  it('as a theme\'s form: the bridge action goes to the signed-in admin\'s company', async () => {
    const fake = harbor();
    const guest = await companyFunction(requestFor(fake, bridgeBody('action', 'save_location', input)));
    expect(guest).toMatchObject({ errors: { _form: 'Sign in to your account first.' } });
    const answer = await companyFunction(requestFor(fake, bridgeBody('action', 'save_location', input), { account_id: ids.account }));
    expect(answer).toMatchObject({ reload: true });
    expect(company(fake).locations).toHaveLength(1);
    expect(await companyFunction(requestFor(fake, bridgeBody('action', 'something_else', {}), { account_id: ids.account }))).toMatchObject({ errors: { _form: 'This form isn\'t available.' } });
  });
});
