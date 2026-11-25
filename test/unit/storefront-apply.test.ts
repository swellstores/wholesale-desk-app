import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { post as apply, config } from '../../functions/storefront-apply';
import { bridgeBody, fakeSwell, ids, requestFor, settingsWith, type Rec } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const form = (over: Rec = {}) => ({
  company: 'Harbor Street Café', first_name: 'Maya', last_name: 'Okafor', email: '  Maya@HarborStreetCafe.com ',
  phone: '+1 503 555 0142', business_type: 'Café', city: 'Portland', country: 'United States',
  message: 'Two cafés.\nAbout 40 kg a month.', ...over,
});
const call = (input: Rec) => bridgeBody('action', 'apply', input);
const APPS = 'apps/wholesale_desk/applications';

describe('storefront-apply', () => {
  it('is a public POST route', () => {
    expect(config.route).toEqual({ methods: ['post'], public: true });
  });

  it('stores the application with the email lower-cased and trimmed, and says when we\'ll answer', async () => {
    const fake = fakeSwell({ settings: settingsWith() });
    const answer = await apply(requestFor(fake, call(form())));
    expect(answer).toEqual({
      message: { text: 'Thanks, we\'ve received your application. We\'ll review it within two business days and email you at maya@harborstreetcafe.com.', tone: 'success' },
    });
    expect(fake.db[APPS]).toHaveLength(1);
    expect(fake.db[APPS]![0]).toMatchObject({
      company: 'Harbor Street Café', first_name: 'Maya', last_name: 'Okafor', email: 'maya@harborstreetcafe.com',
      phone: '+1 503 555 0142', business_type: 'Café', city: 'Portland', country: 'United States',
      message: 'Two cafés.\nAbout 40 kg a month.', status: 'new',
    });
    expect(fake.db[APPS]![0]!.account_id).toBeUndefined();
  });

  it('sends a non-ASCII body itself, escaped to ASCII and without Content-Length (lib/write.ts)', async () => {
    const fake = fakeSwell({ settings: settingsWith() });
    await apply(requestFor(fake, call(form())));
    const [write] = fake.writes(`/${APPS}`);
    expect(write).toMatchObject({ method: 'POST', via: 'fetch' });
    expect(write!.body).toMatch(/Harbor Street Caf\\u00e9/);
    expect(/^[\x00-\x7f]*$/.test(write!.body!)).toBe(true);
    expect(Object.keys(write!.headers!).map((h) => h.toLowerCase())).not.toContain('content-length');
    expect(write!.data.company).toBe('Harbor Street Café'); // the same JSON value
  });

  it('honeypot: answers as usual and stores nothing', async () => {
    const fake = fakeSwell({ settings: settingsWith() });
    const answer = await apply(requestFor(fake, call(form({ nickname: 'bot' }))));
    expect(answer.message?.text).toMatch(/^Thanks, we've received your application/);
    expect(fake.writes()).toEqual([]);
    expect(fake.reads()).toEqual([]);
  });

  it('a signed-in applicant: linked to the account, under the account\'s email', async () => {
    const fake = fakeSwell({ settings: settingsWith(), db: { accounts: [{ id: ids.account, email: 'Buyer@Harbor.com' }] } });
    const answer = await apply(requestFor(fake, call(form({ email: 'typed@other.com' })), { account_id: ids.account }));
    expect(answer.message?.text).toMatch(/email you at buyer@harbor\.com/);
    expect(fake.db[APPS]![0]).toMatchObject({ account_id: ids.account, email: 'buyer@harbor.com' });
  });

  it('refuses a second open application for the same email or account', async () => {
    const fake = fakeSwell({
      settings: settingsWith(),
      db: { [APPS]: [{ id: 'x1', email: 'maya@harborstreetcafe.com', status: 'new' }, { id: 'x2', account_id: ids.account, email: 'old@harbor.com', status: 'new' }] },
    });
    expect(await apply(requestFor(fake, call(form())))).toEqual({
      errors: { _form: 'We already have an application from maya@harborstreetcafe.com under review. We\'ll email you once it\'s reviewed.' },
    });
    const byAccount = await apply(requestFor(fake, call(form({ email: 'new@harbor.com' })), { account_id: ids.account }));
    expect(byAccount.errors?._form).toMatch(/already have an application/);
    // a declined one doesn't block applying again
    fake.db[APPS]!.forEach((a) => (a.status = 'declined'));
    expect((await apply(requestFor(fake, call(form())))).message?.tone).toBe('success');
  });

  it('auto-approves applications from the listed domains (status approved, reviewed by auto), with a sign-in message', async () => {
    const settings = settingsWith({ approval: { auto_approve: 'domains', auto_approve_domains: 'harborstreetcafe.com, @example.org' } });
    const fake = fakeSwell({ settings });
    const answer = await apply(requestFor(fake, call(form())));
    expect(answer.message?.text).toBe('Your wholesale account is approved. We\'ve emailed maya@harborstreetcafe.com how to set your password and sign in.');
    expect(fake.db[APPS]![0]).toMatchObject({ status: 'approved', reviewed_by: 'auto' });
    expect(fake.db[APPS]![0]!.date_reviewed).toBeTruthy();
    // created first (the admin's "received" email), then approved (provisioning and the approval email)
    expect(fake.writes(`/${APPS}`).map((w) => w.method)).toEqual(['POST', 'PUT']);

    const other = fakeSwell({ settings });
    await apply(requestFor(other, call(form({ email: 'dan@kiosk.example' }))));
    expect(other.db[APPS]![0]!.status).toBe('new');
  });

  it('domain approval never applies to an email that already has an account, or to a signed-in applicant (emails aren\'t verified)', async () => {
    const settings = settingsWith({ approval: { auto_approve: 'domains', auto_approve_domains: 'harborstreetcafe.com' } });
    // someone made an account as maya@… (no verification at sign-up), then applies as a guest with that email
    const existing = fakeSwell({ settings, db: { accounts: [{ id: ids.account, email: 'maya@harborstreetcafe.com' }] } });
    const guest = await apply(requestFor(existing, call(form())));
    expect(guest.message?.text).toMatch(/^Thanks, we've received your application/);
    expect(existing.db[APPS]![0]!.status).toBe('new');
    // signed in as maya@… and applying
    const signedIn = fakeSwell({ settings, db: { accounts: [{ id: ids.account, email: 'maya@harborstreetcafe.com' }] } });
    await apply(requestFor(signedIn, call(form()), { account_id: ids.account }));
    expect(signedIn.db[APPS]![0]!.status).toBe('new');
  });

  it('auto-approves everyone with "all"; a signed-in applicant is told it opens within a minute', async () => {
    const fake = fakeSwell({ settings: settingsWith({ approval: { auto_approve: 'all' } }), db: { accounts: [{ id: ids.account, email: 'b@x.com' }] } });
    const answer = await apply(requestFor(fake, call(form()), { account_id: ids.account }));
    expect(answer.message?.text).toBe('Your wholesale account is approved. Wholesale prices open for you within a minute.');
    expect(fake.db[APPS]![0]!.status).toBe('approved');
  });

  it('checks the fields again (the route is public): required, lengths, the email', async () => {
    const fake = fakeSwell({ settings: settingsWith() });
    expect(await apply(requestFor(fake, call(form({ company: ' ', email: 'nope', last_name: 'x'.repeat(61) }))))).toEqual({
      errors: { company: 'This is required.', email: 'Enter an email address.', last_name: 'Use at most 60 characters.' },
    });
    expect(await apply(requestFor(fake, { input: form() }))).toEqual({ errors: { _form: 'This form isn\'t available.' } });
    expect(fake.writes()).toEqual([]);
  });
  it('free email domains never approve automatically; certificate details are stored; a bad expiry is refused', async () => {
    const settings = settingsWith({ approval: { auto_approve: 'domains', auto_approve_domains: 'gmail.com' } });
    const fake = fakeSwell({ settings });
    const input = { company: 'Harbor', first_name: 'M', last_name: 'O', email: 'maya@gmail.com', permit: 'SR-123', permit_states: 'OR, WA', permit_expires: '2027-06-30' };
    const answer = await apply(requestFor(fake, bridgeBody('action', 'apply', input)));
    expect(answer.message?.text).toMatch(/^Thanks, we've received your application/);
    expect(fake.db['apps/wholesale_desk/applications']![0]).toMatchObject({ status: 'new', permit: 'SR-123', permit_states: 'OR, WA', permit_expires: '2027-06-30T00:00:00.000Z' });
    expect(await apply(requestFor(fake, bridgeBody('action', 'apply', { ...input, email: 'x@harbor.com', permit_expires: 'next year' })))).toEqual({ errors: { permit_expires: 'Enter a date.' } });
  });
});
