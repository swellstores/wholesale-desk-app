import { describe, it, expect } from 'vitest';
import { listInvoices } from '../../frontend/lib/admin';
import { buyerDb, fakeSwell, settingsWith } from '../helpers/fake-swell';

const APPS = ':clients/:self/apps';
const list = (fake: ReturnType<typeof fakeSwell>) =>
  listInvoices(fake.swell as never, { appId: 'wholesale_desk' } as never, new URLSearchParams()) as Promise<{ accounting: unknown }>;

describe('Accounting panel data', () => {
  it('names the installed, active accounting apps, with the terms method', async () => {
    const fake = fakeSwell({
      settings: settingsWith(),
      db: {
        ...buyerDb(),
        [APPS]: [
          { app_public_id: 'xero', app_private_id: '_xero', active: true },
          { app_public_id: 'sevdesk', active: false },
          { app_private_id: '_moneybird', uninstalled: true },
          { app_public_id: 'wholesale_desk', active: true },
        ],
      },
    });
    expect((await list(fake)).accounting).toEqual({ installed: ['xero'], method: 'net_terms' });
    // only the installations' ids and state are read, never their tokens
    expect(fake.calls.find((c) => c.url === `/${APPS}`)?.data).toMatchObject({ fields: 'app_public_id,app_private_id,active,uninstalled' });
  });

  it('none installed: an empty list; the apps unreadable: null, and the invoices still load', async () => {
    expect((await list(fakeSwell({ settings: settingsWith(), db: buyerDb() }))).accounting).toMatchObject({ installed: [] });
    const failing = fakeSwell({ settings: settingsWith(), db: buyerDb(), fail: (_m, url) => (url.includes(':clients') ? new Error('Forbidden') : null) });
    expect((await list(failing)).accounting).toMatchObject({ installed: null });
  });
});
