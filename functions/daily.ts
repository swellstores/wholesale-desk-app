// Every day at 06:00 UTC: expire quotes past their expiry date, create payment-terms reminders (the Terms reminder
// notification emails them), and refresh accounts' credit_used snapshots. Within an 8 s budget of the 10 s timeout;
// a step that runs out of time carries on the next day.
import { budgetOf, expireQuotes, refreshCreditUsed, sendReminders } from './lib/daily';
import { loadSettings, readSettings } from './lib/settings';
import { errorText } from './lib/util';

export const config: SwellConfig = {
  description: 'Daily: expire quotes, payment terms reminders, credit used',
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
  const appValues = (values: object) => req.appValues(values);
  const step = async <T>(name: string, run: () => Promise<T>): Promise<T | string> => {
    if (budget.left() <= 0) return 'not run (time budget)';
    try {
      return await run();
    } catch (err) {
      console.error(`wholesale: daily: ${name} failed: ${errorText(err)}`);
      return 'failed';
    }
  };

  const expired = await step('expiring quotes', () => expireQuotes(req.swell, budget, now));
  const reminders = await step('reminders', () => sendReminders(req.swell, appValues, budget, now, settings.terms.due_soon_days));
  const credit = await step('credit used', () => refreshCreditUsed(req.swell, appValues, budget));
  console.log(`wholesale: daily: quotes expired ${expired}; reminders ${reminders}; credit snapshots ${credit ?? 'not finished (time budget)'}`);
}
