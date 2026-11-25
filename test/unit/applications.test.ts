import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import applicationEvents, { config as eventsConfig } from '../../functions/application-events';
import reviewApplication, { config as reviewConfig } from '../../functions/review-application';
import { COMPANIES, fakeSwell, ids, requestFor, settingsWith, type Rec } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const APPS = 'apps/wholesale_desk/applications';
const APP_ID = 'e00000000000000000000001';
const application = (over: Rec = {}) => ({
  id: APP_ID, status: 'approved', email: 'maya@harborstreetcafe.com', first_name: 'Maya', last_name: 'Okafor', company: 'Harbor Street Cafe', ...over,
});
const settings = settingsWith();

describe('application-events (application.approved)', () => {
  it('runs on the application\'s approved event', () => {
    expect(eventsConfig.model?.events).toEqual(['apps/wholesale_desk/applications/application.approved']);
  });

  it('an existing account found by email: a new company with it as admin, prices only; written back', async () => {
    const fake = fakeSwell({ settings, db: { accounts: [{ id: ids.account, email: 'maya@harborstreetcafe.com', type: 'individual', name: 'Maya Okafor' }], [APPS]: [application()] } });
    await applicationEvents(requestFor(fake, application()));
    const [company] = fake.db[COMPANIES]!;
    expect(company).toMatchObject({ name: 'Harbor Street Cafe', contact_email: 'maya@harborstreetcafe.com', group: 'trade', member_ids: [ids.account], application_id: APP_ID });
    expect(company!.members).toEqual([expect.objectContaining({ account_id: ids.account, role: 'admin' })]);
    expect(company).not.toHaveProperty('net_days'); // no terms on approval
    expect(fake.find('accounts', ids.account)).toMatchObject({
      group: 'trade', type: 'business', name: 'Harbor Street Cafe',
      $app: { wholesale_desk: { company_id: company!.id, application_id: APP_ID } },
    });
    expect(fake.find(APPS, APP_ID)).toMatchObject({ account_id: ids.account, group: 'trade', company_id: company!.id });
    expect(fake.writes('/accounts').filter((w) => w.method === 'POST')).toHaveLength(0); // no new account
  });

  it('no account: one is created (no password), as a business named after the company', async () => {
    const fake = fakeSwell({ settings, db: { [APPS]: [application({ group: 'distributor' })] } });
    await applicationEvents(requestFor(fake, application({ group: 'distributor' })));
    const [created] = fake.db.accounts!;
    expect(created).toMatchObject({ email: 'maya@harborstreetcafe.com', first_name: 'Maya', last_name: 'Okafor', type: 'business', name: 'Harbor Street Cafe', group: 'distributor' });
    expect(created).not.toHaveProperty('password');
    expect(fake.db[COMPANIES]![0]).toMatchObject({ group: 'distributor', member_ids: [created!.id] });
    expect(fake.find(APPS, APP_ID)).toMatchObject({ account_id: created!.id, group: 'distributor' });
  });

  it('an account already in a company keeps it; no write-back when nothing changes (no loop)', async () => {
    const company = { id: ids.company, name: 'Harbor', group: 'trade', approved_at: '2026-01-01', member_ids: [ids.account], members: [{ account_id: ids.account, role: 'admin' }] };
    const account = { id: ids.account, email: 'other@harbor.com', type: 'business', name: 'H', group: 'trade', $app: { wholesale_desk: { company_id: ids.company } } };
    const fake = fakeSwell({ settings, db: { accounts: [account], [COMPANIES]: [company], [APPS]: [application({ account_id: ids.account, group: 'trade', company_id: ids.company })] } });
    await applicationEvents(requestFor(fake, application({ account_id: ids.account, group: 'trade', company_id: ids.company })));
    expect(fake.writes().map((w) => w.url)).toEqual([`/accounts/${ids.account}`]);
    expect(fake.db[COMPANIES]).toHaveLength(1);
  });

  it('does nothing for an application that isn\'t approved (any more)', async () => {
    const fake = fakeSwell({ settings });
    await applicationEvents(requestFor(fake, application({ status: 'declined' })));
    expect(fake.calls).toEqual([]);
  });
});

describe('review-application (Approve / Decline)', () => {
  const action = (id: string, extra: Rec = {}, record_id: unknown = APP_ID) => ({ $action: { id, source: 'record', collection: APPS, record_id, user_id: 'user1' }, ...extra });

  it('is an action function', () => {
    expect(reviewConfig.action).toBe(true);
  });

  it('approve: the modal\'s group, else the approval group; reviewed by the admin user', async () => {
    const fake = fakeSwell({ settings: settingsWith({ approval: { approval_group: 'wholesale' } }), db: { [APPS]: [application({ status: 'new' })] } });
    expect(await reviewApplication(requestFor(fake, action('approve')))).toEqual({
      message: 'Approved Harbor Street Cafe. They join the wholesale group with its prices and get an email with how to sign in. Give them payment terms in Customers › Wholesale.',
    });
    expect(fake.find(APPS, APP_ID)).toMatchObject({ status: 'approved', group: 'wholesale', reviewed_by: 'user1' });
    expect(fake.find(APPS, APP_ID)!.date_reviewed).toBeTruthy();

    const chosen = fakeSwell({ settings, db: { [APPS]: [application({ status: 'new' })] } });
    await reviewApplication(requestFor(chosen, action('approve', { group: 'distributor' })));
    expect(chosen.find(APPS, APP_ID)).toMatchObject({ group: 'distributor' });
  });

  it('decline: with the reason from the modal', async () => {
    const fake = fakeSwell({ settings, db: { [APPS]: [application({ status: 'new' })] } });
    expect(await reviewApplication(requestFor(fake, action('decline', { decline_reason: 'Cafés and restaurants only.' })))).toEqual({
      message: 'Declined Harbor Street Cafe. They\'ll get an email with your reason.',
    });
    expect(fake.find(APPS, APP_ID)).toMatchObject({ status: 'declined', decline_reason: 'Cafés and restaurants only.', reviewed_by: 'user1' });
  });

  it('refuses a bad record id, an application already reviewed, a bad group and an unknown action', async () => {
    const fake = fakeSwell({ settings, db: { [APPS]: [application({ status: 'approved' })] } });
    await expect(reviewApplication(requestFor(fake, action('approve', {}, '../accounts')))).rejects.toMatchObject({ status: 400 });
    await expect(reviewApplication(requestFor(fake, action('approve')))).rejects.toMatchObject({ status: 400, message: 'This application was already approved.' });
    const fresh = fakeSwell({ settings, db: { [APPS]: [application({ status: 'new' })] } });
    await expect(reviewApplication(requestFor(fresh, action('approve', { group: 'not a group!' })))).rejects.toMatchObject({ status: 400 });
    await expect(reviewApplication(requestFor(fresh, action('delete')))).rejects.toMatchObject({ status: 400 });
    expect(fake.writes()).toEqual([]);
    expect(fresh.writes()).toEqual([]);
  });
});
