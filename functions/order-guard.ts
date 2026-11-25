// Checkout guard (before:order.created, storefront checkouts only: an order converted from a cart, not a draft).
// The storefront gate never covers Swell's checkout or API (bridge-spec §4.6), so the app checks here, in order:
// 1. the gate: while it's on, only a signed-in member may order (a guest checkout under a member's email is a guest:
//    Swell sets guest when the buyer wasn't signed in);
// 2. the minimum order of the account's group (before shipping and tax);
// 3. payment terms, when the buyer chose the terms payment method: an eligible account, within its credit limit;
//    then the order gets $app.wholesale {terms, net_days, date_due};
// and copies the buyer's PO number, and the quote the cart came from, to the order's app fields.
//
// Reads that fail (decided per read; a thrown error in a hook doesn't stop the order, only req.reject() does):
// - settings: the gate, the minimums and the terms method are unknown, so nothing is checked and nothing is granted:
//   the order goes through as an ordinary order (one placed with the terms method stays unpaid, without terms, for
//   the store to review). A settings outage must not stop every checkout in the store.
// - the account: while the gate is on the order is refused (a member can't be proven: fail closed); otherwise the
//   minimum is skipped and terms aren't granted, as for settings.
// - the cart's totals or the open orders, when paying on terms with a credit limit: refused with "try again in a
//   minute". Credit is only extended against a known balance, and this stops only that one checkout on terms.
// - the cart's totals for the minimum: the minimum is skipped (fail open).
// - the quote named in the cart's metadata: not copied.
import { creditUsed, dueDate, openTermsOrders, readAccount, termsOf } from './lib/accounts';
import { baseAmount, formatMoney } from './lib/money';
import { isMember, loadSettings, minimumFor, type AppSettings } from './lib/settings';
import { QUOTES, errorText, isNum, isObj, isRecordId, oneLine, type Obj } from './lib/util';

export const config: SwellConfig = {
  description: 'Checkout: members only while the gate is on, group minimums, payment terms within credit, PO and quote',
  model: {
    events: ['before:order.created'],
    // `$ne: null` rather than `$exists: true`: Swell's condition matcher treats a null cart_id as existing
    conditions: { draft: { $ne: true }, cart_id: { $ne: null } },
  },
};

const NOT_APPROVED_TEXT = 'This store sells to approved business customers only. Sign in with your approved account, or apply for a wholesale account.';
const TRY_AGAIN_TEXT = 'We couldn\'t check your credit for payment terms just now. Please try again in a minute, or choose another payment method.';

export default async function (req: SwellRequest) {
  const order = req.data;
  if (order.draft === true || !order.cart_id) return; // the conditions say so too

  const currency = typeof order.currency_base === 'string' ? order.currency_base : typeof order.currency === 'string' ? order.currency : 'USD';
  const locale = typeof order.display_locale === 'string' && order.display_locale ? order.display_locale : 'en-US';
  const fmt = (amount: number) => formatMoney(amount, currency, locale);
  const signedIn = order.guest !== true;
  const app: Obj = {};

  let settings: AppSettings | null = null;
  try {
    settings = await loadSettings(req.swell);
  } catch (err) {
    console.error(`wholesale: order-guard: settings not read, no checks for this order: ${errorText(err)}`);
  }

  if (settings) {
    const { access, terms } = settings;
    const method = isObj(order.billing) && typeof order.billing.method === 'string' ? order.billing.method : null;
    const onTerms = terms.terms_method !== null && method === terms.terms_method;
    const gateOn = access.gate_mode !== 'off';

    let account: Obj | null = null;
    let accountFailed = false;
    if ((gateOn || terms.minimums.length || onTerms) && isRecordId(order.account_id)) {
      try {
        account = await readAccount(req.swell, order.account_id);
      } catch (err) {
        accountFailed = true;
        console.error(`wholesale: order-guard: account ${order.account_id} not read: ${errorText(err)}`);
      }
    }

    // 1. the gate
    if (gateOn && (accountFailed || !account || !signedIn || !isMember(account.group, access))) {
      throw req.reject('wholesale_not_approved', NOT_APPROVED_TEXT, { status: 403 });
    }

    // the cart's totals when the order doesn't carry them yet
    let totals: { sub_total: number | null; grand_total: number | null } | null = null;
    const totalsOf = async () => {
      if (totals) return totals;
      if (isNum(order.sub_total) && isNum(order.grand_total)) return (totals = { sub_total: order.sub_total, grand_total: order.grand_total });
      try {
        const cart = isRecordId(order.cart_id) ? await req.swell.get(`/carts/${order.cart_id}`, { fields: 'sub_total,grand_total' }) : null;
        totals = {
          sub_total: isNum(order.sub_total) ? order.sub_total : isObj(cart) && isNum(cart.sub_total) ? cart.sub_total : null,
          grand_total: isNum(order.grand_total) ? order.grand_total : isObj(cart) && isNum(cart.grand_total) ? cart.grand_total : null,
        };
      } catch (err) {
        console.error(`wholesale: order-guard: cart ${order.cart_id} not read: ${errorText(err)}`);
        totals = { sub_total: null, grand_total: null };
      }
      return totals;
    };

    // 2. the group's minimum order
    const minimum = account ? minimumFor(account.group, terms) : null;
    if (minimum !== null) {
      const { sub_total } = await totalsOf();
      if (sub_total !== null) {
        const subTotal = baseAmount(order, sub_total);
        if (subTotal + 0.005 < minimum) {
          throw req.reject(
            'wholesale_minimum_order',
            `Orders for your account start at ${fmt(minimum)} before shipping and tax. Add ${fmt(minimum - subTotal)} more to check out.`,
            { status: 422 },
          );
        }
      }
    }

    // 3. payment terms
    if (onTerms && account) {
      const t = termsOf(account, access);
      if (!signedIn) throw req.reject('wholesale_terms_unavailable', 'Sign in to your account to pay on terms.', { status: 422 });
      if (!t.eligible) {
        throw req.reject(
          'wholesale_terms_unavailable',
          t.hold
            ? 'Payment terms are paused for your account. Please choose another payment method, or contact us.'
            : 'Your account doesn\'t have payment terms. Please choose another payment method.',
          { status: 422 },
        );
      }
      if (t.limit !== null) {
        if (t.limit <= 0) {
          throw req.reject('wholesale_credit_limit', 'Your account has no credit for payment terms. Please choose another payment method.', { status: 422 });
        }
        const { grand_total } = await totalsOf();
        if (grand_total === null) throw req.reject('wholesale_credit_unknown', TRY_AGAIN_TEXT, { status: 422 });
        let orders: Obj[];
        try {
          orders = await openTermsOrders(req.swell, String(account.id));
        } catch (err) {
          console.error(`wholesale: order-guard: open orders of ${account.id} not read: ${errorText(err)}`);
          throw req.reject('wholesale_credit_unknown', TRY_AGAIN_TEXT, { status: 422 });
        }
        const used = creditUsed(orders);
        if (used + baseAmount(order, grand_total) > t.limit + 0.005) {
          throw req.reject(
            'wholesale_credit_limit',
            `This order is over your credit limit: ${fmt(Math.max(0, t.limit - used))} of ${fmt(t.limit)} is available. Please choose another payment method, or pay open invoices first.`,
            { status: 422 },
          );
        }
      }
      const netDays = t.netDays as number; // eligible: > 0
      Object.assign(app, { terms: true, net_days: netDays, date_due: dueDate(netDays) });
    } else if (onTerms) {
      console.warn(`wholesale: order-guard: order on the terms method without a readable account ${order.account_id}: terms not granted`);
    }
  }

  // The buyer's PO number and quote, from the cart's metadata (shopper input: the PO is cleaned and capped; the
  // quote is copied only when it is this account's and this cart is its checkout cart)
  const meta = isObj(order.metadata) ? order.metadata : {};
  const po = oneLine(meta.po_number, 60);
  if (po) app.po_number = po;
  if (isRecordId(meta.quote_id)) {
    try {
      const quote = await req.swell.get(`${QUOTES}/${meta.quote_id}`);
      if (isObj(quote) && quote.id && String(quote.account_id) === String(order.account_id) && String(quote.cart_id ?? '') === String(order.cart_id)) {
        app.quote_id = String(quote.id);
        if (quote.number) app.quote_number = String(quote.number);
      } else {
        console.warn(`wholesale: order-guard: quote ${meta.quote_id} in the cart's metadata isn't this cart's: not copied`);
      }
    } catch (err) {
      console.error(`wholesale: order-guard: quote ${meta.quote_id} not read: ${errorText(err)}`);
    }
  }

  return Object.keys(app).length ? req.appValues(app) : undefined;
}
