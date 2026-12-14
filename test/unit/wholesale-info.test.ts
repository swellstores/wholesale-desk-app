import { describe, it, expect } from 'vitest';
import { wholesaleInfo } from '../../frontend/lib/storefront';
import { buyerDb, fakeSwell, ids, settingsWith } from '../helpers/fake-swell';

const APPLICATIONS = 'apps/wholesale_desk/applications';
const settings = settingsWith({
  approval: { lead_time: 'Ships within 3 business days', contact_email: 'trade@harbor.com' },
  terms: { minimums: [{ group: 'trade', amount: 150, first_amount: 300 }, { group: 'distributor', amount: 1000 }] },
});
const context = (accountId?: string) => ({ appId: 'wholesale_desk', ...(accountId ? { accountId } : {}) }) as never;

describe('Wholesale info', () => {
  it('a guest: the store\'s wholesale terms, without reading any account', async () => {
    const fake = fakeSwell({ settings });
    expect(await wholesaleInfo(fake.swell as never, context())).toEqual({
      quotes: true, terms: true, members_only: false, po_required: false, review_time: 'within two business days',
      minimums: [{ group: 'trade', amount: { amount: 150, currency: 'USD', formatted: '$150.00' } }, { group: 'distributor', amount: { amount: 1000, currency: 'USD', formatted: '$1,000.00' } }],
      first_order_minimums: [{ group: 'trade', amount: { amount: 300, currency: 'USD', formatted: '$300.00' } }],
      approval_group: 'trade', net_days: 30, lead_time: 'Ships within 3 business days', contact_email: 'trade@harbor.com',
      signed_in: false, approved: false, under_review: false, rep: null,
    });
    expect(fake.reads('/accounts')).toEqual([]);
    expect(fake.reads(APPLICATIONS)).toEqual([]);
  });

  it('an approved buyer\'s sales rep, their contact; nothing for a deleted rep', async () => {
    const rep = { id: 'e00000000000000000000001', name: 'Jordan Lee', email: 'jordan@harbor-roasters.com', phone: '+1 503 555 0170', user_id: 'user:staff1' };
    const fake = fakeSwell({ settings, db: { ...buyerDb({ company: { rep_id: rep.id } }), 'apps/wholesale_desk/reps': [rep] } });
    expect((await wholesaleInfo(fake.swell as never, context(ids.account))).rep).toEqual({ name: 'Jordan Lee', email: 'jordan@harbor-roasters.com', phone: '+1 503 555 0170' });
    const deleted = fakeSwell({ settings, db: buyerDb({ company: { rep_id: rep.id } }) });
    expect((await wholesaleInfo(deleted.swell as never, context(ids.account))).rep).toBeNull();
  });

  it('an approved buyer; an applicant under review; a declined applicant may apply again', async () => {
    expect(await wholesaleInfo(fakeSwell({ settings, db: buyerDb() }).swell as never, context(ids.account))).toMatchObject({ signed_in: true, approved: true, under_review: false });
    const customer = { accounts: [{ id: ids.other, email: 'pat@example.com' }] };
    const applied = fakeSwell({ settings, db: { ...customer, [APPLICATIONS]: [{ id: 'e1', account_id: ids.other, status: 'new', date_created: '2026-12-01' }] } });
    expect(await wholesaleInfo(applied.swell as never, context(ids.other))).toMatchObject({ signed_in: true, approved: false, under_review: true });
    const declined = fakeSwell({ settings, db: { ...customer, [APPLICATIONS]: [{ id: 'e1', account_id: ids.other, status: 'declined', date_created: '2026-12-01' }] } });
    expect(await wholesaleInfo(declined.swell as never, context(ids.other))).toMatchObject({ approved: false, under_review: false });
  });

  it('no terms method: no net days', async () => {
    const fake = fakeSwell({ settings: settingsWith({ terms: { terms_method: '' } }) });
    expect(await wholesaleInfo(fake.swell as never, context())).toMatchObject({ terms: false, net_days: null });
  });
});
