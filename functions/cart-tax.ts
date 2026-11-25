// Tax exemption at checkout (before:cart.created / before:cart.updated, carts of signed-in customers): a cart of an
// approved buyer whose company is tax exempt (with a certificate on file, which the company rules require) gets
// Swell's taxes_fixed with no taxes, so neither Swell's tax rules nor a tax integration taxes it. The app marks the
// carts it exempts ($app.wholesale_desk.tax_exempt) so it only ever undoes its own exemption: a company that stops
// being exempt, or a buyer who leaves it, is taxed again on the next cart change.
// Reads: the account (1), and its company only for an account that names one (1 more).
import { companyOfAccount, isApprovedBuyer, readAccount, wholesaleOf } from './lib/companies';
import { errorText, isRecordId } from './lib/util';

export const config: SwellConfig = {
  description: 'Tax exemption: an exempt company\'s carts aren\'t taxed',
  model: {
    events: ['before:cart.created', 'before:cart.updated'],
    conditions: { account_id: { $ne: null } },
  },
};

export default async function (req: SwellRequest) {
  const cart = req.data;
  const accountId = cart.account_id ?? cart.$record?.account_id;
  if (!isRecordId(accountId)) return;
  const ours = wholesaleOf(cart.$record ?? cart).tax_exempt === true;
  try {
    const account = await readAccount(req.swell, accountId);
    const company = wholesaleOf(account).company_id ? await companyOfAccount(req.swell, account) : null;
    const exempt = Boolean(company && isApprovedBuyer(account, company) && company.tax_exempt === true);
    if (exempt && !ours) return { taxes_fixed: true, taxes: [], ...req.appValues({ tax_exempt: true }) };
    if (exempt && ours && cart.taxes_fixed !== true) return { taxes_fixed: true, taxes: [] };
    if (!exempt && ours) return { taxes_fixed: false, ...req.appValues({ tax_exempt: false }) };
  } catch (err) {
    // an unreadable account leaves the cart as it is (taxed unless it was already exempted)
    console.error(`wholesale: cart-tax: account ${accountId} not read: ${errorText(err)}`);
  }
}
