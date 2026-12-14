import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { notifyRep, repContact, repOf } from '../../functions/lib/reps';
import { functionsApi } from '../../functions/lib/write';
import { deleteRep, getCompany, listCompanies, listReps, saveRep, updateCompany } from '../../frontend/lib/admin';
import { COMPANIES, fakeSwell, ids, settingsWith, type Rec } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const REPS = 'apps/wholesale_desk/reps';
const NOTICES = 'apps/wholesale_desk/rep-notices';
const INVITES = 'apps/wholesale_desk/invites';
const JORDAN = { id: 'e00000000000000000000001', name: 'Jordan Lee', email: 'jordan@harbor-roasters.com', phone: '+1 503 555 0170', user_id: 'user:staff1' };
const PRIYA = { id: 'e00000000000000000000002', name: 'Priya Shah', email: 'priya@harbor-roasters.com' };
const context = { appId: 'wholesale_desk' } as never;
const company = (id: string, over: Rec = {}) => ({ id, name: `Company ${id.slice(-1)}`, group: 'trade', member_ids: [], ...over });

describe('the sales rep notice', () => {
  it('posts a rep-notices record for the company\'s rep, with the rep\'s and company\'s names', async () => {
    const fake = fakeSwell({ db: { [REPS]: [JORDAN] } });
    await notifyRep(functionsApi(fake.swell), { id: ids.company, name: 'Harbor Street Café', rep_id: JORDAN.id }, { kind: 'quote', buyer_name: 'Maya Okafor', number: 'Q-1001', amount: 900, currency: 'USD' });
    expect(fake.db[NOTICES]).toEqual([expect.objectContaining({
      kind: 'quote', rep_id: JORDAN.id, rep_email: JORDAN.email, rep_name: 'Jordan Lee', company_id: ids.company, company_name: 'Harbor Street Café',
      buyer_name: 'Maya Okafor', number: 'Q-1001', amount: 900, currency: 'USD',
    })]);
  });

  it('nothing without a rep, for a deleted rep or one without an email; a failed post never fails the caller', async () => {
    const fake = fakeSwell({ db: { [REPS]: [{ ...PRIYA, email: '' }] } });
    const api = functionsApi(fake.swell);
    await notifyRep(api, { id: ids.company, name: 'Harbor' }, { kind: 'quote' });
    await notifyRep(api, { id: ids.company, name: 'Harbor', rep_id: JORDAN.id }, { kind: 'quote' });
    await notifyRep(api, { id: ids.company, name: 'Harbor', rep_id: PRIYA.id }, { kind: 'quote' });
    await notifyRep(api, null, { kind: 'quote' });
    expect(fake.db[NOTICES]).toBeUndefined();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failing = { get: async () => JORDAN, post: async () => { throw new Error('down'); } };
    await expect(notifyRep(failing as never, { id: ids.company, rep_id: JORDAN.id }, { kind: 'overdue' })).resolves.toBeUndefined();
    expect(errors).toHaveBeenCalledWith(expect.stringContaining('rep notice (overdue)'));
  });

  it('what buyers see: name, email and phone only when there is one', async () => {
    const fake = fakeSwell({ db: { [REPS]: [JORDAN, PRIYA] } });
    expect(repContact(await repOf(functionsApi(fake.swell), JORDAN.id))).toEqual({ name: 'Jordan Lee', email: JORDAN.email, phone: '+1 503 555 0170' });
    expect(repContact(await repOf(functionsApi(fake.swell), PRIYA.id))).toEqual({ name: 'Priya Shah', email: PRIYA.email });
    expect(await repOf(functionsApi(fake.swell), 'nope')).toBeNull();
  });
});

describe('the Sales reps page', () => {
  it('lists reps by name with their company counts; You is the signed-in user\'s linked rep', async () => {
    const fake = fakeSwell({ db: { [REPS]: [PRIYA, JORDAN], [COMPANIES]: [company('d00000000000000000000001', { rep_id: JORDAN.id }), company('d00000000000000000000002', { rep_id: JORDAN.id }), company('d00000000000000000000003', { rep_id: PRIYA.id }), company('d00000000000000000000004')] } });
    const list = await listReps(fake.swell as never, context, 'user:staff1');
    expect(list.results).toEqual([
      { id: JORDAN.id, name: 'Jordan Lee', email: JORDAN.email, phone: '+1 503 555 0170', companies: 2, me: true, linked: true },
      { id: PRIYA.id, name: 'Priya Shah', email: PRIYA.email, phone: '', companies: 1, me: false, linked: false },
    ]);
    expect(list.can_link).toBe(true);
    // a login that couldn't be read can't link
    expect((await listReps(fake.swell as never, context, 'admin')).can_link).toBe(false);
  });

  it('adds and edits a rep: name and email required, emails unique', async () => {
    const fake = fakeSwell({ db: { [REPS]: [JORDAN] } });
    const save = (id: string | null, body: Rec) => saveRep(fake.swell as never, context, id, body, 'user:staff1');
    await expect(save(null, { name: '', email: 'sam@harbor-roasters.com' })).rejects.toThrow('Enter the rep\'s name.');
    await expect(save(null, { name: 'Sam', email: 'sam@' })).rejects.toThrow('Enter the rep\'s email address');
    await expect(save(null, { name: 'Sam', email: 'Jordan@Harbor-Roasters.com' })).rejects.toThrow('jordan@harbor-roasters.com is already a sales rep.');
    await save(null, { name: ' Sam Ortiz ', email: 'Sam@Harbor-Roasters.com', phone: '' });
    expect(fake.db[REPS]![1]).toMatchObject({ name: 'Sam Ortiz', email: 'sam@harbor-roasters.com' });
    expect(fake.db[REPS]![1]!.phone).toBeUndefined();
    // editing keeps its own email and clears a removed phone
    await save(JORDAN.id, { name: 'Jordan Lee-Park', email: JORDAN.email, phone: '' });
    expect(fake.find(REPS, JORDAN.id)).toMatchObject({ name: 'Jordan Lee-Park', phone: null, user_id: 'user:staff1' });
    await expect(save('e00000000000000000000009', { name: 'X', email: 'x@x.com' })).rejects.toThrow('That sales rep was deleted.');
  });

  it('This is me links the signed-in login to one rep only; Not me unlinks it', async () => {
    const fake = fakeSwell({ db: { [REPS]: [JORDAN, PRIYA] } });
    const list = await saveRep(fake.swell as never, context, PRIYA.id, { me: true }, 'user:staff1');
    expect(fake.find(REPS, PRIYA.id)!.user_id).toBe('user:staff1');
    expect(fake.find(REPS, JORDAN.id)!.user_id).toBeNull();
    expect(list.results.find((r) => r.me)!.id).toBe(PRIYA.id);
    await saveRep(fake.swell as never, context, PRIYA.id, { me: false }, 'user:staff1');
    expect(fake.find(REPS, PRIYA.id)!.user_id).toBeNull();
    await expect(saveRep(fake.swell as never, context, PRIYA.id, { me: true }, 'admin')).rejects.toThrow('Your dashboard login couldn\'t be read.');
  });

  it('deleting a rep leaves its companies and pending invitations without one', async () => {
    const fake = fakeSwell({ db: {
      [REPS]: [JORDAN, PRIYA],
      [COMPANIES]: [company('d00000000000000000000001', { rep_id: JORDAN.id }), company('d00000000000000000000002', { rep_id: PRIYA.id })],
      [INVITES]: [{ id: 'e10000000000000000000001', status: 'pending', rep_id: JORDAN.id }, { id: 'e10000000000000000000002', status: 'accepted', rep_id: JORDAN.id }],
    } });
    const list = await deleteRep(fake.swell as never, context, JORDAN.id, 'user:staff1');
    expect(fake.db[REPS]!.map((r) => r.id)).toEqual([PRIYA.id]);
    expect(fake.db[COMPANIES]!.map((c) => c.rep_id)).toEqual([null, PRIYA.id]);
    expect(fake.db[INVITES]!.map((i) => i.rep_id)).toEqual([null, JORDAN.id]);
    expect(list.results.map((r) => r.id)).toEqual([PRIYA.id]);
  });
});

describe('reps on the Companies pages', () => {
  const db = () => ({
    [REPS]: [JORDAN, PRIYA],
    [COMPANIES]: [company('d00000000000000000000001', { name: 'Alder', rep_id: JORDAN.id }), company('d00000000000000000000002', { name: 'Birch', rep_id: PRIYA.id }), company('d00000000000000000000003', { name: 'Cedar' })],
  });
  const list = (fake: ReturnType<typeof fakeSwell>, query: string, user = 'user:staff1') => listCompanies(fake.swell as never, context, new URLSearchParams(query), user);

  it('each company names its rep; My accounts lists the linked rep\'s companies', async () => {
    const fake = fakeSwell({ db: db() });
    const all = await list(fake, '');
    expect(all.results.map((c: Rec) => [c.name, c.rep])).toEqual([['Alder', 'Jordan Lee'], ['Birch', 'Priya Shah'], ['Cedar', null]]);
    expect(all.my_rep).toEqual({ id: JORDAN.id, name: 'Jordan Lee' });
    const mine = await list(fake, 'tab=mine');
    expect(mine.results.map((c: Rec) => c.name)).toEqual(['Alder']);
  });

  it('without a linked rep, My accounts is empty (never the companies without a rep)', async () => {
    const fake = fakeSwell({ db: db() });
    const mine = await list(fake, 'tab=mine', 'user:someone-else');
    expect(mine).toMatchObject({ results: [], count: 0, my_rep: null });
    expect((await list(fake, 'tab=mine', 'admin')).results).toEqual([]);
  });

  it('?rep= shows one rep\'s companies; an unknown rep shows all', async () => {
    const fake = fakeSwell({ db: db() });
    const one = await list(fake, `rep=${PRIYA.id}`);
    expect(one.results.map((c: Rec) => c.name)).toEqual(['Birch']);
    expect(one.rep).toEqual({ id: PRIYA.id, name: 'Priya Shah' });
    expect((await list(fake, 'rep=e00000000000000000000009')).results).toHaveLength(3);
  });

  it('a company\'s page offers the reps; saving sets, clears or refuses a deleted rep', async () => {
    const fake = fakeSwell({ settings: settingsWith(), db: db() });
    expect((await getCompany(fake.swell as never, context, 'd00000000000000000000001')).reps).toEqual([
      { id: JORDAN.id, name: 'Jordan Lee', email: JORDAN.email },
      { id: PRIYA.id, name: 'Priya Shah', email: PRIYA.email },
    ]);
    const id = 'd00000000000000000000003';
    fake.db[COMPANIES]!.push(company(id, { name: 'Dogwood' }));
    await updateCompany(fake.swell as never, context, id, { rep_id: PRIYA.id }, 'user:staff1');
    expect(fake.find(COMPANIES, id)!.rep_id).toBe(PRIYA.id);
    await updateCompany(fake.swell as never, context, id, { rep_id: null }, 'user:staff1');
    expect(fake.find(COMPANIES, id)!.rep_id).toBeNull();
    await expect(updateCompany(fake.swell as never, context, id, { rep_id: 'e00000000000000000000009' }, 'user:staff1')).rejects.toThrow('That sales rep was deleted.');
  });
});
