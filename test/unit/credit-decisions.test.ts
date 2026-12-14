// Credit decision notices (US, Regulation B): reasons and the ECOA notice when terms are removed, a credit limit is
// lowered or an application is declined, and each decision kept.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DEFAULT_AGENCY, adverseChange, decisionRecord, ecoaNotice } from '../../functions/lib/credit-decisions';
import { readSettings } from '../../functions/lib/settings';
import reviewApplication from '../../functions/review-application';
import { reviewApplications, updateCompany } from '../../frontend/lib/admin';
import { COMPANIES, buyerDb, fakeSwell, ids, requestFor, settingsWith, type Rec } from '../helpers/fake-swell';

beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

const APPS = 'apps/wholesale_desk/applications';
const DECISIONS = 'apps/wholesale_desk/credit-decisions';
const APP_ID = 'e00000000000000000000001';
const on = settingsWith({ terms: { credit_notices: true, credit_notice_agency: 'Federal Trade Commission\nWashington, DC 20580' } });
const context = { appId: 'wholesale_desk' } as never;
const companyDb = (over: Rec = {}) => buyerDb({ company: { net_days: 30, credit_limit: 5000, contact_email: 'maya@harbor.example', name: 'Harbor Street Café', ...over } });

describe('the rules', () => {
  it('adverse: terms removed, or a lower limit while there are terms; not granting, raising or other changes', () => {
    const had = { net_days: 30, credit_limit: 5000 };
    expect(adverseChange(had, { net_days: null })).toBe('terms_removed');
    expect(adverseChange(had, { net_days: 0 })).toBe('terms_removed');
    expect(adverseChange(had, { net_days: 30, credit_limit: 2000 })).toBe('limit_reduced');
    expect(adverseChange(had, { net_days: 45, credit_limit: 5000 })).toBeNull();
    expect(adverseChange(had, { credit_limit: 8000 })).toBeNull();
    expect(adverseChange(had, { terms_hold: true })).toBeNull();
    expect(adverseChange({ net_days: null, credit_limit: 5000 }, { credit_limit: 0 })).toBeNull();
  });

  it('the notice: Regulation B\'s wording, then the agency (the FTC by default); off unless turned on', () => {
    expect(ecoaNotice('')).toMatch(/^The federal Equal Credit Opportunity Act prohibits creditors from discriminating/);
    expect(ecoaNotice('')).toContain(`is:\n\n${DEFAULT_AGENCY}`);
    expect(DEFAULT_AGENCY).toContain('600 Pennsylvania Avenue NW');
    expect(readSettings(settingsWith()).terms).toMatchObject({ credit_notices: false, credit_notice_agency: '' });
    expect(decisionRecord({ kind: 'terms_removed', company_id: 'c1', business: 'B', email: 'e@x', reasons: 'R', before: { net_days: 30, credit_limit: 5000 }, after: { net_days: null, credit_limit: 5000 }, user: 'u', agency: '' }))
      .toEqual({ kind: 'terms_removed', company_id: 'c1', business: 'B', email: 'e@x', reasons: 'R', net_days_before: 30, credit_limit_before: 5000, credit_limit: 5000, notice: true, notice_text: ecoaNotice(''), user: 'u' });
  });
});

describe('removing terms and lowering limits in the admin', () => {
  it('needs reasons, then saves and keeps the decision, whose notice event emails the business', async () => {
    const fake = fakeSwell({ settings: on, db: companyDb() });
    await expect(updateCompany(fake.swell as never, context, ids.company, { net_days: 30, credit_limit: 2000 }, 'user:staff1')).rejects.toThrow('Give your reasons');
    expect(fake.find(COMPANIES, ids.company)!.credit_limit).toBe(5000);
    await updateCompany(fake.swell as never, context, ids.company, { net_days: 30, credit_limit: 2000, reason: 'Paid late twice.' }, 'user:staff1');
    expect(fake.find(COMPANIES, ids.company)!.credit_limit).toBe(2000);
    expect(fake.db[DECISIONS]).toEqual([expect.objectContaining({
      kind: 'limit_reduced', company_id: ids.company, business: 'Harbor Street Café', email: 'maya@harbor.example', reasons: 'Paid late twice.',
      credit_limit_before: 5000, credit_limit: 2000, notice: true, user: 'user:staff1',
    })]);
    expect(fake.db[DECISIONS]![0]!.notice_text).toContain('Federal Trade Commission\nWashington, DC 20580');
    await updateCompany(fake.swell as never, context, ids.company, { net_days: null, reason: 'Account closed.' }, 'user:staff1');
    expect(fake.db[DECISIONS]![1]).toMatchObject({ kind: 'terms_removed', net_days_before: 30, reasons: 'Account closed.' });
    // raising the limit isn't a decision against the business
    await updateCompany(fake.swell as never, context, ids.company, { net_days: 30, credit_limit: 9000 }, 'user:staff1');
    expect(fake.db[DECISIONS]).toHaveLength(2);
  });

  it('a notice needs the company\'s contact email; with notices off nothing changes', async () => {
    const none = fakeSwell({ settings: on, db: companyDb({ contact_email: '' }) });
    await expect(updateCompany(none.swell as never, context, ids.company, { net_days: null, reason: 'R' }, 'u')).rejects.toThrow('no contact email');
    const off = fakeSwell({ settings: settingsWith(), db: companyDb() });
    await updateCompany(off.swell as never, context, ids.company, { net_days: null }, 'u');
    expect(off.find(COMPANIES, ids.company)!.net_days).toBeNull();
    expect(off.db[DECISIONS] ?? []).toHaveLength(0);
  });
});

describe('declining applications', () => {
  const app = (over: Rec = {}) => ({ id: APP_ID, status: 'new', email: 'dan@kiosk.example', first_name: 'Dan', company: 'Corner Kiosk', ...over });
  const action = (extra: Rec = {}) => ({ $action: { id: 'decline', source: 'record', collection: APPS, record_id: APP_ID, user_id: 'user1' }, ...extra });

  it('the dashboard action: reasons required; the declined email carries the notice; the decision is kept', async () => {
    const fake = fakeSwell({ settings: on, db: { [APPS]: [app()] } });
    await expect(reviewApplication(requestFor(fake, action()))).rejects.toMatchObject({ status: 400, message: expect.stringContaining('Give your reasons for declining') });
    await reviewApplication(requestFor(fake, action({ decline_reason: 'We sell to cafés only.' })));
    expect(fake.find(APPS, APP_ID)).toMatchObject({ status: 'declined', decline_reason: 'We sell to cafés only.', credit_notice: expect.stringContaining('Equal Credit Opportunity Act') });
    expect(fake.db[DECISIONS]).toEqual([expect.objectContaining({ kind: 'application_declined', application_id: APP_ID, business: 'Corner Kiosk', email: 'dan@kiosk.example', reasons: 'We sell to cafés only.', user: 'user1' })]);
  });

  it('the Wholesale admin: the same, for each application declined', async () => {
    const fake = fakeSwell({ settings: on, db: { [APPS]: [app()] } });
    await expect(reviewApplications(fake.swell as never, context, { ids: [APP_ID], action: 'decline' }, 'user:staff1')).rejects.toThrow('Give your reasons for declining');
    await reviewApplications(fake.swell as never, context, { ids: [APP_ID], action: 'decline', reason: 'Cafés only.' }, 'user:staff1');
    expect(fake.find(APPS, APP_ID)!.credit_notice).toContain('Federal Trade Commission');
    expect(fake.db[DECISIONS]).toEqual([expect.objectContaining({ kind: 'application_declined', reasons: 'Cafés only.', user: 'user:staff1' })]);
    const off = fakeSwell({ settings: settingsWith(), db: { [APPS]: [app()] } });
    await reviewApplications(off.swell as never, context, { ids: [APP_ID], action: 'decline' }, 'u');
    expect(off.find(APPS, APP_ID)).not.toHaveProperty('credit_notice');
    expect(off.db[DECISIONS] ?? []).toHaveLength(0);
  });
});
