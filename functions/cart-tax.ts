// Tax exemption at checkout (before:cart.created / before:cart.updated, carts of signed-in customers): a cart of an
// approved buyer whose company is tax exempt (with a certificate on file, which the company rules require) gets
// Swell's taxes_fixed with no taxes, so neither Swell's tax rules nor a tax integration taxes it. The app marks the
// carts it exempts ($app.wholesale_desk.tax_exempt) so it only ever undoes its own exemption: a company that stops
// being exempt, or a buyer who leaves it, is taxed again.
//
// Shoppers wait for this hook on every cart write, so it reads only when the answer can change. Exemption follows the
// account alone, so each cart records which account it last checked and when (tax_account, tax_checked), and an
// update that keeps that account skips the check (add to cart, quantities, coupons), except:
// - at the checkout steps (shipping or billing written), so an order is placed on a fresh answer;
// - when the last check is over CHECK_MS old, so an open cart follows a company's change;
// - when something else turned off the app's own exemption.
// A check reads the account (1) and its company only for an account that names one (1 more), and keeps the answer
// per account for CACHE_MS in this isolate.
import { companyOfAccount, isApprovedBuyer, readAccount, wholesaleOf } from './lib/companies';
import { errorText, isRecordId } from './lib/util';

export const config: SwellConfig = {
  description: 'Tax exemption: an exempt company\'s carts aren\'t taxed',
  model: {
    events: ['before:cart.created', 'before:cart.updated'],
    conditions: { account_id: { $ne: null } },
  },
};

const CHECK_MS = 10 * 60_000;
const CACHE_MS = 60_000;
const answers = new Map<string, { exempt: boolean; at: number }>();
export const forgetAnswers = () => answers.clear();

async function exemptAccount(req: SwellRequest, accountId: string, now: number): Promise<boolean> {
  const key = `${req.store?.id ?? ''}:${accountId}`;
  const kept = answers.get(key);
  if (kept && kept.at > now - CACHE_MS) return kept.exempt;
  const account = await readAccount(req.swell, accountId);
  const company = wholesaleOf(account).company_id ? await companyOfAccount(req.swell, account) : null;
  const exempt = Boolean(company && isApprovedBuyer(account, company) && company.tax_exempt === true);
  if (answers.size > 1000) answers.clear();
  answers.set(key, { exempt, at: now });
  return exempt;
}

export default async function (req: SwellRequest) {
  const cart = req.data;
  const before = cart.$record;
  const accountId = cart.account_id ?? before?.account_id;
  if (!isRecordId(accountId)) return;
  const mine = wholesaleOf(before ?? cart);
  const ours = mine.tax_exempt === true;
  const now = Date.now();

  const checkedAt = typeof mine.tax_checked === 'string' ? Date.parse(mine.tax_checked) : NaN;
  const fresh = Boolean(before) && mine.tax_account === accountId && checkedAt > now - CHECK_MS;
  const checkout = cart.shipping !== undefined || cart.billing !== undefined;
  const undone = ours && cart.taxes_fixed === false;
  if (fresh && !checkout && !undone) return;

  try {
    const exempt = await exemptAccount(req, accountId, now);
    const checked = { tax_account: accountId, tax_checked: new Date(now).toISOString() };
    if (exempt) return { taxes_fixed: true, taxes: [], ...req.appValues({ tax_exempt: true, ...checked }) };
    if (ours) return { taxes_fixed: false, ...req.appValues({ tax_exempt: false, ...checked }) };
    return req.appValues(checked);
  } catch (err) {
    // an unreadable account leaves the cart as it is (taxed unless it was already exempted)
    console.error(`wholesale: cart-tax: account ${accountId} not read: ${errorText(err)}`);
  }
}
