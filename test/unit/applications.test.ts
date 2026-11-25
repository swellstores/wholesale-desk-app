import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { approvalUpdate } from '../../functions/lib/accounts';
import { readSettings } from '../../functions/lib/settings';
import applicationEvents, { config as eventsConfig } from '../../functions/application-events';
import reviewApplication, { config as reviewConfig } from '../../functions/review-application';
import { fakeSwell, ids, requestFor, settingsWith, type Rec } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const APPS = 'apps/wholesale/applications';
const APP_ID = 'd00000000000000000000001';
const application = (over: Rec = {}) => ({
  id: APP_ID, status: 'approved', email: 'maya@harborstreetcafe.com', first_name: 'Maya', last_name: 'Okafor', company: 'Harbor Street Cafe', ...over,
});
const settings = settingsWith({ terms: { default_net_days: 30, default_credit_limit: 2500 } });

describe('approval: what the account gets', () => {
  it('group, business type with the company as name, and the app fields not set yet', () => {
    const s = readSettings(settings);
    expect(approvalUpdate({ id: ids.account, type: 'individual', name: 'Maya Okafor' }, application(), 'trade', s, Date.parse('2026-11-12T14:00:00.000Z'))).toEqual({
      fields: { group: 'trade', type: 'business', name: 'Harbor Street Cafe' },
      app: { company: 'Harbor Street Cafe', approved_at: '2026-11-12T14:00:00.000Z', application_id: APP_ID, net_days: 30, credit_limit: 2500 },
    });
    // already a business with a name, terms already set: kept
    expect(approvalUpdate(
      { id: ids.account, type: 'business', name: 'Harbor LLC', $app: { wholesale: { company: 'Harbor', approved_at: '2026-01-01', application_id: 'x', net_days: 60, credit_limit: 0 } } },
      application(), 'trade', s,
    )).toEqual({ fields: { group: 'trade', type: 'business' }, app: {} });
    // no default credit limit: none set (no limit)
    expect(approvalUpdate({ id: ids.account }, application(), 'trade', readSettings(settingsWith())).app).not.toHaveProperty('credit_limit');
  });
});

describe('application-events (application.approved)', () => {
  it('runs on the application\'s approved event', () => {
    expect(eventsConfig.model?.events).toEqual(['apps/wholesale/applications/application.approved']);
  });

  it('an existing account found by email joins the group; account_id and group are written back', async () => {
    const fake = fakeSwell({ settings, db: { accounts: [{ id: ids.account, email: 'maya@harborstreetcafe.com', type: 'individual', name: 'Maya Okafor' }], [APPS]: [application()] } });
    await applicationEvents(requestFor(fake, application()));
    expect(fake.find('accounts', ids.account)).toMatchObject({
      group: 'trade', type: 'business', name: 'Harbor Street Cafe',
      $app: { wholesale: { company: 'Harbor Street Cafe', application_id: APP_ID, net_days: 30, credit_limit: 2500 } },
    });
    expect(fake.find(APPS, APP_ID)).toMatchObject({ account_id: ids.account, group: 'trade' });
    expect(fake.writes('/accounts')).toHaveLength(1); // no new account
  });

  it('no account: one is created (no password), as a business named after the company', async () => {
    const fake = fakeSwell({ settings, db: { [APPS]: [application({ group: 'distributor' })] } });
    await applicationEvents(requestFor(fake, application({ group: 'distributor' })));
    const [created] = fake.db.accounts!;
    expect(created).toMatchObject({ email: 'maya@harborstreetcafe.com', first_name: 'Maya', last_name: 'Okafor', type: 'business', name: 'Harbor Street Cafe', group: 'distributor' });
    expect(created).not.toHaveProperty('password');
    expect(fake.find(APPS, APP_ID)).toMatchObject({ account_id: created!.id, group: 'distributor' });
  });

  it('the application\'s own account first; no write-back when nothing changes (no loop)', async () => {
    const fake = fakeSwell({ settings, db: { accounts: [{ id: ids.account, email: 'other@harbor.com', type: 'business', name: 'H' }], [APPS]: [application({ account_id: ids.account, group: 'trade' })] } });
    await applicationEvents(requestFor(fake, application({ account_id: ids.account, group: 'trade' })));
    expect(fake.writes().map((w) => w.url)).toEqual([`/accounts/${ids.account}`]);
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
    const fake = fakeSwell({ settings: settingsWith({ access: { approval_group: 'wholesale' } }), db: { [APPS]: [application({ status: 'new' })] } });
    expect(await reviewApplication(requestFor(fake, action('approve')))).toEqual({
      message: 'Approved Harbor Street Cafe. Their account joins the wholesale group, and they\'ll get an email with how to sign in.',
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
