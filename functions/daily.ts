// Every day at 06:00 UTC: expire quotes past their expiry date, create payment-terms reminders and hold notices (the
// Terms reminder notification emails them), refresh companies' credit_used snapshots, create monthly statements in the
// first days of a month (when they're on), and delete declined applications past the retention setting. Within an 8 s budget of the 10 s timeout; a step that runs out of time
// carries on the next day.
import { budgetOf, deleteDeclined, expireQuotes, refreshCreditUsed, sendReminders, sendStatements } from './lib/daily';
import { invoiceKey, invoiceToken, invoiceUrl, statementToken, statementUrl } from './lib/invoice-links';
import { storeLocaleOf } from './lib/money';
import { loadSettings, readSettings } from './lib/settings';
import { errorText } from './lib/util';

export const config: SwellConfig = {
  description: 'Daily: expire quotes, payment terms reminders, credit used, monthly statements, delete old declined applications',
  cron: {
    schedule: '0 6 * * *',
  },
  timeout: 10000,
};

const BUDGET_MS = 8000;

export default async function (req: SwellRequest) {
  const budget = budgetOf(BUDGET_MS);
  const now = Date.now();
  const settings = await loadSettings(req.swell).catch((err) => {
    console.error(`wholesale: daily: settings not read, defaults used: ${errorText(err)}`);
    return readSettings({});
  });
  const step = async <T>(name: string, run: () => Promise<T>): Promise<T | string> => {
    if (budget.left() <= 0) return 'not run (time budget)';
    try {
      return await run();
    } catch (err) {
      console.error(`wholesale: daily: ${name} failed: ${errorText(err)}`);
      return 'failed';
    }
  };

  let key: string | null | undefined;
  const keyOf = async () => {
    if (key === undefined) key = await invoiceKey(req.swell).catch(() => null);
    return key;
  };
  const link = async (orderId: string) => {
    const k = await keyOf();
    return k ? invoiceUrl(req.store?.url, orderId, await invoiceToken(k, orderId, now)) : null;
  };
  const statementLink = async (companyId: string) => {
    const k = await keyOf();
    return k ? statementUrl(req.store?.url, companyId, await statementToken(k, companyId, now)) : null;
  };

  const expired = await step('expiring quotes', () => expireQuotes(req.swell, budget, now));
  const reminders = await step('reminders', () => sendReminders(req.swell, { appValues: (v) => req.appValues(v), budget, now, terms: settings.terms, invoiceUrl: link }));
  const credit = await step('credit used', () => refreshCreditUsed(req.swell, budget));
  const statements = await step('statements', async () => {
    if (!settings.terms.statements) return 0;
    const store = await req.swell.get('/settings/store').catch(() => null);
    return sendStatements(req.swell, { budget, now, terms: settings.terms, currency: storeLocaleOf(store).currency, statementUrl: statementLink });
  });
  const deleted = await step('declined applications', () => deleteDeclined(req.swell, budget, now, settings.approval.delete_declined_months));
  console.log(`wholesale: daily: quotes expired ${expired}; reminders ${reminders}; credit snapshots ${credit ?? 'not finished (time budget)'}; statements ${statements}; declined applications deleted ${deleted}`);
}
