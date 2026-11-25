import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { changeLog, merged, ruleProblem } from '../../functions/lib/company-rules';
import companyGuard, { config as guardConfig } from '../../functions/company-guard';
import companyEvents from '../../functions/company-events';
import { COMPANIES, fakeSwell, ids, requestFor } from '../helpers/fake-swell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const NOW = Date.parse('2026-11-20T10:00:00.000Z');

describe('company rules', () => {
  it('terms need a credit limit; exemption needs a certificate', () => {
    expect(ruleProblem({ net_days: 30 })).toMatch(/need a credit limit/);
    expect(ruleProblem({ net_days: 30, credit_limit: 0 })).toBeNull();
    expect(ruleProblem({ net_days: 0 })).toBeNull();
    expect(ruleProblem({ tax_exempt: true })).toMatch(/certificate on file/);
    expect(ruleProblem({ tax_exempt: true, certificate: { permit: 'SR-1' } })).toBeNull();
    expect(ruleProblem({ tax_exempt: true, certificate: { file: { id: 'f1' } } })).toBeNull();
    // the stored record and the write together
    expect(ruleProblem(merged({ tax_exempt: true, $record: { certificate: { permit: 'SR-1' } } }))).toBeNull();
    expect(ruleProblem(merged({ net_days: 30, $record: { credit_limit: 500 } }))).toBeNull();
  });

  it('logs changed fields with who and when, and stamps terms the first time they\'re given', () => {
    const { log, granted } = changeLog({ net_days: 30, credit_limit: 5000, terms_hold: false, name: 'x', $record: { net_days: null, credit_limit: null, terms_hold: false } }, 'user1', NOW);
    expect(log).toEqual([
      { date: '2026-11-20T10:00:00.000Z', user: 'user1', change: 'Net days: none → 30' },
      { date: '2026-11-20T10:00:00.000Z', user: 'user1', change: 'Credit limit: none → 5000' },
    ]);
    expect(granted).toEqual({ terms_granted_at: '2026-11-20T10:00:00.000Z', terms_granted_by: 'user1' });
    expect(changeLog({ net_days: 45, $record: { net_days: 30 } }, 'u', NOW).granted).toEqual({});
  });
});

describe('company-guard', () => {
  it('runs before every company write', () => {
    expect(guardConfig.model?.events).toEqual(['apps/wholesale_desk/companies/before:company.created', 'apps/wholesale_desk/companies/before:company.updated']);
  });

  it('refuses a rule break; otherwise returns the stamps and the log, appended', async () => {
    const fake = fakeSwell();
    await expect(companyGuard(requestFor(fake, { net_days: 30, $record: { net_days: null } }))).rejects.toMatchObject({ code: 'wholesale_company_rule', status: 400 });
    const out = await companyGuard(requestFor(fake, { terms_hold: true, $user: 'user7', $record: { terms_hold: false, log: [{ change: 'old' }] } }));
    expect(out).toEqual({ log: [{ change: 'old' }, expect.objectContaining({ user: 'user7', change: 'Terms paused: off → on' })] });
    expect(await companyGuard(requestFor(fake, { notes: 'x', $record: {} }))).toBeUndefined();
  });
});

describe('company-events', () => {
  it('moves buyers who aren\'t in the company\'s group; writes nothing otherwise', async () => {
    const fake = fakeSwell({
      db: {
        [COMPANIES]: [{ id: ids.company, group: 'distributor', member_ids: [ids.account, ids.other] }],
        accounts: [{ id: ids.account, group: 'trade' }, { id: ids.other, group: 'distributor' }],
      },
    });
    await companyEvents(requestFor(fake, { id: ids.company }));
    expect(fake.writes().map((w) => [w.url, w.data])).toEqual([[`/accounts/${ids.account}`, { group: 'distributor' }]]);
    await companyEvents(requestFor(fake, { id: ids.company }));
    expect(fake.writes()).toHaveLength(1);
  });
});
