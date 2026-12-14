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
//
// EU VAT: with the store's EU VAT setting on, a business whose VAT number from another EU country is valid in VIES
// gets no VAT on a cart shipped to another EU country (an intra-Community supply), the same way, marked
// $app.wholesale_desk.reverse_charge too. It follows the shipping country, which the checkout writes, so it's checked
// again there. Settings are read (1 more) only for a company with a valid VAT number.
import { companyOfAccount, isApprovedBuyer, readAccount, wholesaleOf } from './lib/companies';
import { loadSettings } from './lib/settings';
import { errorText, isObj, isRecordId, type Obj } from './lib/util';
import { reverseChargeApplies, type VatNumber } from './lib/vat';

export const config: SwellConfig = {
  description: 'Tax exemption: an exempt company\'s carts aren\'t taxed',
  model: {
    events: ['before:cart.created', 'before:cart.updated'],
    conditions: { account_id: { $ne: null } },
  },
};

const CHECK_MS = 10 * 60_000;
const CACHE_MS = 60_000;
interface Answer {
  exempt: boolean;
  vat: { company: Obj; seller: VatNumber | null; on: boolean } | null; // a buyer's company with a valid VAT number
  at: number;
}
const answers = new Map<string, Answer>();
export const forgetAnswers = () => answers.clear();

async function answerFor(req: SwellRequest, accountId: string, now: number): Promise<Answer> {
  const key = `${req.store?.id ?? ''}:${accountId}`;
  const kept = answers.get(key);
  if (kept && kept.at > now - CACHE_MS) return kept;
  const account = await readAccount(req.swell, accountId);
  const company = wholesaleOf(account).company_id ? await companyOfAccount(req.swell, account) : null;
  const buyer = Boolean(company && isApprovedBuyer(account, company));
  const exempt = buyer && company!.tax_exempt === true;
  let vat: Answer['vat'] = null;
  if (buyer && !exempt && company!.vat_status === 'valid') {
    // settings that can't be read give no VAT exemption
    const settings = await loadSettings(req.swell).catch((err) => {
      console.error(`wholesale: cart-tax: settings not read: ${errorText(err)}`);
      return null;
    });
    if (settings) vat = { company: company!, seller: settings.vat.vat_number, on: settings.vat.reverse_charge };
  }
  const answer = { exempt, vat, at: now };
  if (answers.size > 1000) answers.clear();
  answers.set(key, answer);
  return answer;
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
    const answer = await answerFor(req, accountId, now);
    const shipping = isObj(cart.shipping) ? cart.shipping : isObj(before?.shipping) ? before.shipping : {};
    const reverse = Boolean(answer.vat && reverseChargeApplies(answer.vat.company, answer.vat.seller, answer.vat.on, shipping.country));
    // the reverse charge mark is written when it's on, or to turn it off
    const marked = reverse || mine.reverse_charge === true ? { reverse_charge: reverse } : {};
    const checked = { tax_account: accountId, tax_checked: new Date(now).toISOString() };
    if (answer.exempt || reverse) return { taxes_fixed: true, taxes: [], ...req.appValues({ tax_exempt: true, ...marked, ...checked }) };
    if (ours) return { taxes_fixed: false, ...req.appValues({ tax_exempt: false, ...marked, ...checked }) };
    return req.appValues(checked);
  } catch (err) {
    // an unreadable account leaves the cart as it is (taxed unless it was already exempted)
    console.error(`wholesale: cart-tax: account ${accountId} not read: ${errorText(err)}`);
  }
}
