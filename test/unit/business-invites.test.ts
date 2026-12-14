import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { post as apply } from '../../functions/storefront-apply';
import applicationEvents from '../../functions/application-events';
import { acceptInvite, inviteState } from '../../functions/lib/members';
import { changeInvite, inviteBusinesses, listInvites } from '../../frontend/lib/admin';
import { bridgeBody, buyerDb, COMPANIES, fakeSwell, ids, requestFor, settingsWith, type Rec } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const NOW = Date.parse('2026-12-14T12:00:00.000Z');
const INVITES = 'apps/wholesale_desk/invites';
const APPS = 'apps/wholesale_desk/applications';
const INVITE_ID = 'e10000000000000000000001';
const LINK = `${INVITE_ID}.secret-token`;
const invite = (over: Rec = {}) => ({
  id: INVITE_ID, kind: 'business', email: 'jo@pineandrye.com', company_name: 'Pine & Rye Bakery', first_name: 'Jo', last_name: 'Rivera',
  group: 'wholesale-plus', token: 'secret-token', status: 'pending', date_created: '2026-12-10T00:00:00.000Z', date_expires: '2027-01-09T00:00:00.000Z', staff: 'user:staff1', ...over,
});
const form = (over: Rec = {}) => ({ company: 'Pine & Rye Bakery', first_name: 'Jo', last_name: 'Rivera', email: 'Jo@PineAndRye.com', invite: LINK, ...over });
const call = (input: Rec) => bridgeBody('action', 'apply', input);

describe('the store\'s invitation: the link\'s page', () => {
  it('a guest: the application form, prefilled for the invited email', async () => {
    const fake = fakeSwell({ db: { [INVITES]: [invite()] } });
    expect(await inviteState(fake.swell as never, null, LINK, NOW)).toEqual({
      kind: 'business', status: 'pending', signed_in: false, company: 'Pine & Rye Bakery', email: 'jo@pineandrye.com',
      first_name: 'Jo', last_name: 'Rivera', email_matches: false, approved: false, account_exists: false,
    });
  });

  it('a guest whose email has an account signs in first', async () => {
    const fake = fakeSwell({ db: { [INVITES]: [invite()], accounts: [{ id: ids.other, email: 'jo@pineandrye.com' }] } });
    expect((await inviteState(fake.swell as never, null, LINK, NOW)).account_exists).toBe(true);
  });

  it('a signed-in buyer who already orders wholesale sees their own state', async () => {
    const db = buyerDb({ account: { email: 'jo@pineandrye.com' } });
    const fake = fakeSwell({ db: { ...db, [INVITES]: [invite()] } });
    expect(await inviteState(fake.swell as never, ids.account, LINK, NOW)).toMatchObject({ status: 'pending', approved: true, email_matches: true });
  });

  it('expired, used, a wrong token', async () => {
    const fake = fakeSwell({ db: { [INVITES]: [invite({ date_expires: '2026-12-01T00:00:00.000Z' })] } });
    expect(await inviteState(fake.swell as never, null, LINK, NOW)).toMatchObject({ kind: 'business', status: 'expired' });
    const used = fakeSwell({ db: { [INVITES]: [invite({ status: 'accepted', account_id: ids.account })], accounts: [{ id: ids.account, email: 'jo@pineandrye.com' }] } });
    expect(await inviteState(used.swell as never, ids.account, LINK, NOW)).toMatchObject({ status: 'accepted', member: true });
    expect(await inviteState(fake.swell as never, null, `${INVITE_ID}.wrong`, NOW)).toEqual({ status: 'invalid', signed_in: false });
  });

  it('joining a company with it is refused: it\'s accepted by applying', async () => {
    const fake = fakeSwell({ db: { [INVITES]: [invite()], accounts: [{ id: ids.account, email: 'jo@pineandrye.com' }] } });
    expect(await acceptInvite(fake.swell as never, ids.account, LINK, NOW)).toEqual({ errors: { _form: 'Fill in the application to accept this invitation.' } });
  });
});

describe('the store\'s invitation: applying with it', () => {
  it('a guest: approved at once, into the invitation\'s group; the invitation is used', async () => {
    const fake = fakeSwell({ settings: settingsWith(), db: { [INVITES]: [invite()] } });
    const answer = await apply(requestFor(fake, call(form())));
    expect(answer).toEqual({ message: { text: 'We\'ve emailed jo@pineandrye.com how to set your password and sign in.', tone: 'success' } });
    const [application] = fake.db[APPS]!;
    expect(application).toMatchObject({ email: 'jo@pineandrye.com', company: 'Pine & Rye Bakery', group: 'wholesale-plus', invite_id: INVITE_ID, status: 'approved', reviewed_by: 'invite' });
    expect(fake.find(INVITES, INVITE_ID)).toMatchObject({ status: 'accepted', application_id: application!.id });
    // the link is used before the approval, so a second submit can't approve twice
    expect(await apply(requestFor(fake, call(form())))).toEqual({ errors: { _form: 'This invitation was already used.' } });
    expect(fake.db[APPS]).toHaveLength(1);
  });

  it('a signed-in applicant with the invited email: their account', async () => {
    const fake = fakeSwell({ settings: settingsWith(), db: { [INVITES]: [invite()], accounts: [{ id: ids.account, email: 'Jo@PineAndRye.com' }] } });
    const answer = await apply(requestFor(fake, call(form()), { account_id: ids.account }));
    expect(answer.message?.text).toBe('Your wholesale prices show across the store within a minute.');
    expect(fake.db[APPS]![0]).toMatchObject({ account_id: ids.account, status: 'approved' });
    expect(fake.find(INVITES, INVITE_ID)).toMatchObject({ status: 'accepted', account_id: ids.account });
  });

  it('an application already waiting for the email is the one approved', async () => {
    const waiting = { id: 'e20000000000000000000001', email: 'jo@pineandrye.com', company: 'Pine and Rye', first_name: 'Jo', last_name: 'R', status: 'new' };
    const fake = fakeSwell({ settings: settingsWith(), db: { [INVITES]: [invite()], [APPS]: [waiting] } });
    await apply(requestFor(fake, call(form())));
    expect(fake.db[APPS]).toHaveLength(1);
    expect(fake.db[APPS]![0]).toMatchObject({ id: waiting.id, status: 'approved', group: 'wholesale-plus', company: 'Pine & Rye Bakery' });
  });

  it('refusals: another email, a guest whose email has an account, signed in as someone else, expired, canceled, a member invitation', async () => {
    const refusal = async (db: Rec, input: Rec, session: Rec = {}) => {
      const fake = fakeSwell({ settings: settingsWith(), db: { [INVITES]: [invite()], ...db } });
      const answer = await apply(requestFor(fake, call(input), session));
      expect(fake.db[APPS] ?? []).toHaveLength(0);
      expect(fake.find(INVITES, INVITE_ID)?.status).toBe(db[INVITES]?.[0]?.status ?? 'pending');
      return answer;
    };
    expect(await refusal({}, form({ email: 'someone@else.com' }))).toEqual({ errors: { email: 'Use jo@pineandrye.com, the address the invitation was sent to.' } });
    expect(await refusal({ accounts: [{ id: ids.other, email: 'jo@pineandrye.com' }] }, form())).toEqual({ errors: { _form: 'There\'s already an account for jo@pineandrye.com. Sign in with it to accept the invitation.' } });
    expect(await refusal({ accounts: [{ id: ids.account, email: 'pat@harbor.com' }] }, form(), { account_id: ids.account })).toEqual({ errors: { _form: 'This invitation is for jo@pineandrye.com. Sign out, then sign in with that email address to accept it.' } });
    expect(await refusal({ [INVITES]: [invite({ date_expires: '2026-12-01T00:00:00.000Z' })] }, form())).toEqual({ errors: { _form: 'This invitation has expired. Ask the store for a new one, or apply without it.' } });
    expect(await refusal({ [INVITES]: [invite({ status: 'canceled' })] }, form())).toEqual({ errors: { _form: 'This invitation link isn\'t valid. Ask the store for a new one, or apply without it.' } });
    expect(await refusal({ [INVITES]: [invite({ kind: 'member', company_id: ids.company })] }, form())).toEqual({ errors: { _form: 'This invitation link isn\'t valid. Ask the store for a new one, or apply without it.' } });
  });

  it('the form\'s own checks still come first', async () => {
    const fake = fakeSwell({ settings: settingsWith(), db: { [INVITES]: [invite()] } });
    expect(await apply(requestFor(fake, call(form({ company: '' }))))).toEqual({ errors: { company: 'This is required.' } });
    expect(fake.find(INVITES, INVITE_ID)?.status).toBe('pending');
  });
});

describe('the store\'s invitation: approval', () => {
  it('a new company gets the invitation\'s terms, named as the store user who sent it', async () => {
    const application = { id: 'e30000000000000000000001', status: 'approved', email: 'jo@pineandrye.com', first_name: 'Jo', last_name: 'Rivera', company: 'Pine & Rye Bakery', group: 'wholesale-plus', invite_id: INVITE_ID };
    const fake = fakeSwell({ settings: settingsWith(), db: { [APPS]: [application], [INVITES]: [invite({ status: 'accepted', net_days: 30, credit_limit: 2500 })] } });
    await applicationEvents(requestFor(fake, application));
    const [company] = fake.db[COMPANIES]!;
    expect(company).toMatchObject({ group: 'wholesale-plus', net_days: 30, credit_limit: 2500 });
    expect(fake.writes(`/${COMPANIES}/${company!.id}`)[0]!.data).toMatchObject({ net_days: 30, credit_limit: 2500, $user: 'user:staff1' });
    expect(fake.find(INVITES, INVITE_ID)!.account_id).toBe(fake.db.accounts![0]!.id);
  });

  it('the inviting user\'s sales rep becomes the company\'s rep and hears the invitation was accepted', async () => {
    const rep = { id: 'e00000000000000000000009', name: 'Jordan Lee', email: 'jordan@harbor-roasters.com' };
    const application = { id: 'e30000000000000000000001', status: 'approved', email: 'jo@pineandrye.com', first_name: 'Jo', last_name: 'Rivera', company: 'Pine & Rye Bakery', group: 'wholesale-plus', invite_id: INVITE_ID };
    const fake = fakeSwell({ settings: settingsWith(), db: { [APPS]: [application], [INVITES]: [invite({ status: 'accepted', rep_id: rep.id })], 'apps/wholesale_desk/reps': [rep] } });
    await applicationEvents(requestFor(fake, application));
    const [company] = fake.db[COMPANIES]!;
    expect(company).toMatchObject({ rep_id: rep.id });
    expect(fake.writes(`/${COMPANIES}/${company!.id}`)[0]!.data).toMatchObject({ rep_id: rep.id, $user: 'user:staff1' });
    expect(fake.db['apps/wholesale_desk/rep-notices']).toEqual([expect.objectContaining({ kind: 'application', rep_email: 'jordan@harbor-roasters.com', company_name: 'Pine & Rye Bakery', buyer_name: 'Jo Rivera' })]);
  });

  it('without terms, or for an account already in a company, the company is left alone', async () => {
    const application = { id: 'e30000000000000000000001', status: 'approved', email: 'maya@harbor.com', company: 'Harbor', invite_id: INVITE_ID };
    const fake = fakeSwell({ settings: settingsWith(), db: { ...buyerDb({ company: { net_days: null, credit_limit: null } }), [APPS]: [application], [INVITES]: [invite({ status: 'accepted', net_days: 30, credit_limit: 2500 })] } });
    await applicationEvents(requestFor(fake, application));
    expect(fake.find(COMPANIES, ids.company)).toMatchObject({ net_days: null, credit_limit: null });
  });
});

describe('the store\'s invitation: the Wholesale admin', () => {
  const context = { appId: 'wholesale_desk' } as never;
  const groups = { settings: [{ id: 'accounts', groups: [{ id: 'trade', name: 'Trade' }, { id: 'wholesale-plus', name: 'Wholesale plus' }] }] };
  const backend = (db: Rec = {}, terms: Rec = {}) => fakeSwell({ settings: settingsWith({ terms }), db: { ...groups, ...db } });

  it('checks each row and names the problems; checking sends nothing', async () => {
    const fake = backend(buyerDb({ account: { email: 'maya@harbor.com' }, company: { name: 'Harbor', approved_at: '2026-01-01T00:00:00.000Z' } }));
    const rows = [
      { email: 'Jo@PineAndRye.com', company: 'Pine & Rye', group: '', net_days: '30', credit_limit: '$2,500' },
      { email: 'not an email' },
      { email: 'jo@pineandrye.com' },
      { email: 'sam@alder.com', group: 'vip' },
      { email: 'lee@tide.com', net_days: '30' },
      { email: 'kim@tide.com', credit_limit: '100' },
      { email: 'maya@harbor.com' },
      { email: '' },
    ];
    const r = await inviteBusinesses(fake.swell as never, context, { rows, check: true }, 'user:staff1');
    expect(r).toEqual({
      sent: 0,
      ready: 1,
      problems: [
        { row: 2, email: 'not an email', text: 'Isn\'t an email address.' },
        { row: 3, email: 'jo@pineandrye.com', text: 'Listed twice.' },
        { row: 4, email: 'sam@alder.com', text: 'No customer group "vip". Add it in Settings › Customers, or leave it empty for trade.' },
        { row: 5, email: 'lee@tide.com', text: 'Payment terms need a credit limit (0 for no credit).' },
        { row: 6, email: 'kim@tide.com', text: 'A credit limit goes with net days. Enter both, or neither.' },
        { row: 7, email: 'maya@harbor.com', text: 'Already orders wholesale, for Harbor.' },
        { row: 8, email: '', text: 'Enter an email address.' },
      ],
    });
    expect(fake.db[INVITES] ?? []).toHaveLength(0);
  });

  it('the sending user\'s linked sales rep goes on each invitation', async () => {
    const rep = { id: 'e00000000000000000000009', name: 'Jordan Lee', email: 'jordan@harbor-roasters.com', user_id: 'user:staff1' };
    const fake = backend({ 'apps/wholesale_desk/reps': [rep] });
    await inviteBusinesses(fake.swell as never, context, { rows: [{ email: 'jo@pineandrye.com' }] }, 'user:staff1');
    expect(fake.db[INVITES]![0]).toMatchObject({ email: 'jo@pineandrye.com', rep_id: rep.id });
    const other = backend({ 'apps/wholesale_desk/reps': [rep] });
    await inviteBusinesses(other.swell as never, context, { rows: [{ email: 'jo@pineandrye.com' }] }, 'user:staff2');
    expect(other.db[INVITES]![0]!.rep_id).toBeUndefined();
  });

  it('sends: one invitation a good row, with a token and 30 days; a pending one to the same email is replaced', async () => {
    const fake = backend({ [INVITES]: [invite({ email: 'jo@pineandrye.com' })] });
    const r = await inviteBusinesses(fake.swell as never, context, { rows: [{ email: 'jo@pineandrye.com', company: 'Pine & Rye', first_name: 'Jo', net_days: 30, credit_limit: 2500 }, { email: 'bad' }] }, 'user:staff1');
    expect(r).toMatchObject({ sent: 1, problems: [{ row: 2 }] });
    expect(fake.find(INVITES, INVITE_ID)!.status).toBe('canceled');
    const sent = fake.db[INVITES]!.find((i) => i.id !== INVITE_ID)!;
    expect(sent).toMatchObject({ kind: 'business', email: 'jo@pineandrye.com', company_name: 'Pine & Rye', first_name: 'Jo', group: 'trade', net_days: 30, credit_limit: 2500, staff: 'user:staff1', status: 'pending' });
    expect(sent.token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(Date.parse(sent.date_expires) - Date.now()).toBeGreaterThan(29 * 86_400_000);
  });

  it('terms need the terms payment method; at most 200 rows', async () => {
    const fake = backend({}, { terms_method: '' });
    const r = await inviteBusinesses(fake.swell as never, context, { rows: [{ email: 'jo@pineandrye.com', net_days: 30, credit_limit: 0 }], check: true }, 'admin');
    expect(r.problems[0]!.text).toBe('Choose the terms payment method in the app\'s settings before giving terms.');
    await expect(inviteBusinesses(fake.swell as never, context, { rows: Array.from({ length: 201 }, (_, i) => ({ email: `b${i}@x.com` })) }, 'admin')).rejects.toThrow('Invite at most 200 businesses at a time.');
  });

  it('lists them with expired ones marked, and cancels or resends', async () => {
    const fake = backend({ [INVITES]: [invite(), invite({ id: 'e10000000000000000000002', email: 'old@x.com', date_expires: '2020-01-01T00:00:00.000Z' }), { id: 'e10000000000000000000003', kind: 'member', email: 'pat@harbor.com', status: 'pending', company_id: ids.company }] });
    const list = await listInvites(fake.swell as never, context, new URLSearchParams());
    expect(list.results.map((i: Rec) => [i.email, i.status])).toEqual([['jo@pineandrye.com', 'pending'], ['old@x.com', 'expired']]);
    expect(list).toMatchObject({ waiting: 1, approval_group: 'trade', terms_ready: true, groups: [{ id: 'trade', name: 'Trade' }, { id: 'wholesale-plus', name: 'Wholesale plus' }] });

    await changeInvite(fake.swell as never, context, INVITE_ID, { action: 'cancel' }, 'admin');
    expect(fake.find(INVITES, INVITE_ID)!.status).toBe('canceled');
    await changeInvite(fake.swell as never, context, 'e10000000000000000000002', { action: 'resend' }, 'admin');
    expect(fake.db[INVITES]!.filter((i) => i.email === 'old@x.com' && i.status === 'pending' && Date.parse(i.date_expires) > Date.now())).toHaveLength(1);
    await expect(changeInvite(fake.swell as never, context, 'e10000000000000000000003', { action: 'cancel' }, 'admin')).rejects.toThrow('Unknown invitation');
  });
});
