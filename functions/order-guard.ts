// Checkout guard (before:order.created, storefront checkouts only: an order converted from a cart, not a draft).
// Store access in the storefront never covers Swell's checkout or API, so the app checks here, in order:
// 1. members only: with "Only approved customers can order" on, only a signed-in approved buyer may order (a guest
//    checkout under a buyer's email is a guest: its cart says who signed in, since Swell marks every order `guest`);
// 2. a quote's checkout: the cart must still be the accepted quote's own cart, with its lines, quantities and
//    prices, for the quote's company, before the quote expires, once;
// 3. the minimum order of the company's group (before shipping and tax), or its first order minimum for the
//    company's first order; a quote's checkout is exempt (the store priced that order itself);
// 3b. products limited to customer groups (Who can buy): Swell's catalog hides them from other shoppers, but its
//    checkout doesn't refuse a line of one, so the app does; a quote's checkout is exempt (the store quoted it);
// 4. payment terms, when the buyer chose the terms payment method: a signed-in buyer of a company with terms, not on
//    hold (paused by the store, or an invoice past the overdue hold), within its credit limit, with a PO number when
//    the store requires one; then the order gets $app.wholesale_desk {terms, net_days, date_due}, or with net days
//    counted from the first shipment (and something to ship) {terms, net_days, due_from: 'shipment'}: the shipment
//    hook (functions/shipment-terms.ts) sets date_due;
// and copies the buyer's company, PO number and quote to the order's app fields, and marks an order sold without VAT
// to a business in another EU country (functions/lib/vat.ts) for its invoice.
//
// Reads that fail (decided per read; a thrown error in a hook doesn't stop the order, only req.reject() does):
// - settings: members only, the minimums and the terms method are unknown, so nothing is checked and nothing is
//   granted: the order goes through as an ordinary order (one placed with the terms method stays unpaid, without
//   terms, for the store to review). A settings outage must not stop every checkout in the store.
// - the account or company: with members only on, refused (an approved buyer can't be proven: fail closed);
//   otherwise the minimum is skipped and terms aren't granted, as for settings.
// - the cart's totals or the open orders, when paying on terms: refused with "try again in a minute". Credit is
//   only extended against a known balance, and this stops only that one checkout on terms.
// - the cart's totals for the minimum: the minimum is skipped (fail open).
// - the quote named in the cart's metadata: refused (a quote's prices are only honored when the quote is proven).
// - the order's products, for Who can buy: the check is skipped (it runs for every checkout). With a limited product
//   in the order, an account that can't be read is refused ("try again"): its group can't be proven.
import { companyOfAccount, creditUsed, dueDate, firstOrderPending, isApprovedBuyer, openTermsOrders, overdueBeyond, readAccount, shipsSomething, termsOf } from './lib/companies';
import { baseAmount, formatMoney } from './lib/money';
import { buyableBy, onlyGroupsOf } from './lib/quick-order';
import { quoteMatchesCart, isExpired } from './lib/quotes';
import { loadSettings, minimumFor, type AppSettings } from './lib/settings';
import { QUOTES, errorText, isNum, isObj, isRecordId, oneLine, resultsOf, type Obj } from './lib/util';
import { reverseChargeApplies } from './lib/vat';

export const config: SwellConfig = {
  description: 'Checkout: approved buyers only when set, quote checkouts as quoted, group minimums, payment terms within credit, PO and quote',
  model: {
    events: ['before:order.created'],
    // `$ne: null` rather than `$exists: true`: Swell's condition matcher treats a null cart_id as existing
    conditions: { draft: { $ne: true }, cart_id: { $ne: null } },
  },
};

const NOT_APPROVED_TEXT = 'This store sells to approved business customers only. Sign in with your approved account, or apply for a wholesale account.';
const TRY_AGAIN_TEXT = 'We couldn\'t check your credit for payment terms just now. Please try again in a minute, or choose another payment method.';
const QUOTE_TEXT = 'This checkout no longer matches your accepted quote. Open your quotes on your account page and check out again, or contact us.';

// The refusal for products the buyer can't buy, naming up to 3 of them
function limitedText(products: readonly Obj[], signedInBuyer: boolean): string {
  const names = products.map((p) => `"${oneLine(p.name, 80) || 'A product'}"`);
  const named = names.length > 3 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
  const one = products.length === 1;
  return signedInBuyer
    ? `${named} ${one ? 'isn\'t' : 'aren\'t'} available to your account. Remove ${one ? 'it' : 'them'} from your cart to check out.`
    : `${named} ${one ? 'is' : 'are'} for approved customers only. Sign in with your approved account, or remove ${one ? 'it' : 'them'} from your cart to check out.`;
}

export default async function (req: SwellRequest) {
  const order = req.data;
  if (order.draft === true || !order.cart_id) return; // the conditions say so too

  const currency = typeof order.currency_base === 'string' ? order.currency_base : typeof order.currency === 'string' ? order.currency : 'USD';
  const locale = typeof order.display_locale === 'string' && order.display_locale ? order.display_locale : 'en-US';
  const fmt = (amount: number) => formatMoney(amount, currency, locale);
  const meta = isObj(order.metadata) ? order.metadata : {};
  const app: Obj = {};

  let settings: AppSettings | null = null;
  try {
    settings = await loadSettings(req.swell);
  } catch (err) {
    console.error(`wholesale: order-guard: settings not read, no checks for this order: ${errorText(err)}`);
  }

  // the buyer and their company (a guest has neither)
  let account: Obj | null = null;
  let company: Obj | null = null;
  let buyerFailed = false;
  let signedIn = order.guest !== true;
  // Swell marks the order of a signed-in buyer `guest` too (schema-api-server features/orders/accounts.js, on create)
  if (!signedIn && isRecordId(order.account_id)) {
    try {
      const cart = await req.swell.get(`/carts/${order.cart_id}`, { fields: 'account_id,account_logged_in' });
      signedIn = isObj(cart) && cart.account_logged_in === true && cart.account_id === order.account_id;
    } catch (err) {
      buyerFailed = true;
      console.error(`wholesale: order-guard: cart ${order.cart_id} not read: ${errorText(err)}`);
    }
  }
  if (signedIn && isRecordId(order.account_id)) {
    try {
      account = await readAccount(req.swell, order.account_id);
      company = await companyOfAccount(req.swell, account);
    } catch (err) {
      buyerFailed = true;
      console.error(`wholesale: order-guard: account ${order.account_id} or its company not read: ${errorText(err)}`);
    }
  }
  const buyer = isApprovedBuyer(account, company);
  if (buyer && company) app.company_id = String(company.id);

  // the order's lines, from the cart when the order doesn't carry them yet (null when neither can be read)
  let items: unknown;
  const itemsOf = async (): Promise<unknown> => {
    if (items !== undefined) return items;
    if (Array.isArray(order.items)) return (items = order.items);
    try {
      const cart = await req.swell.get(`/carts/${order.cart_id}`, { fields: 'items' });
      items = isObj(cart) ? cart.items : null;
    } catch (err) {
      console.error(`wholesale: order-guard: cart ${order.cart_id} not read: ${errorText(err)}`);
      items = null;
    }
    return items;
  };

  // 2. a quote's checkout: proven, or refused (checked before members only so a quote can't slip past it)
  let quote: Obj | null = null;
  if (meta.quote_id !== undefined && meta.quote_id !== null && meta.quote_id !== '') {
    try {
      quote = isRecordId(meta.quote_id) ? await req.swell.get(`${QUOTES}/${meta.quote_id}`) : null;
    } catch (err) {
      console.error(`wholesale: order-guard: quote ${String(meta.quote_id)} not read: ${errorText(err)}`);
    }
    const ok = isObj(quote) && quote.id && signedIn
      && String(quote.account_id) === String(order.account_id)
      && String(quote.cart_id ?? '') === String(order.cart_id)
      && quote.status === 'accepted' && !isExpired(quote)
      && quoteMatchesCart(quote, await itemsOf());
    if (!ok) throw req.reject('wholesale_quote_changed', QUOTE_TEXT, { status: 422 });
    app.quote_id = String((quote as Obj).id);
    if ((quote as Obj).number) app.quote_number = String((quote as Obj).number);
  }

  // 1. members only
  if (settings?.approval.members_only && (buyerFailed || !buyer)) {
    throw req.reject('wholesale_not_approved', NOT_APPROVED_TEXT, { status: 403 });
  }

  // 3b. Who can buy: lines of products limited to customer groups the buyer isn't in (guests are in none)
  if (!quote) {
    const lines = await itemsOf();
    const productIds = [...new Set((Array.isArray(lines) ? lines : []).map((i) => (isObj(i) ? String(i.product_id ?? '') : '')).filter(isRecordId))];
    let limited: Obj[] = [];
    if (productIds.length) {
      try {
        const page = await req.swell.get('/products', { where: { id: { $in: productIds } }, fields: 'id,name,purchase_options', limit: productIds.length });
        limited = resultsOf(page).filter((p) => onlyGroupsOf(p).length > 0);
      } catch (err) {
        console.error(`wholesale: order-guard: products not read, Who can buy not checked: ${errorText(err)}`);
      }
    }
    if (limited.length) {
      if (buyerFailed) throw req.reject('wholesale_account_unknown', 'We couldn\'t check your account just now. Please try again in a minute.', { status: 422 });
      const refused = limited.filter((p) => !buyableBy(p, account?.group));
      if (refused.length) throw req.reject('wholesale_product_limited', limitedText(refused, account !== null), { status: 422 });
    }
  }

  if (settings) {
    const { terms } = settings;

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

    // 3. the group's minimum order (after discounts, before shipping and tax), or its first order minimum for the
    // company's first order (when its orders can't be read, the minimum order); not for a quote's checkout
    let first = false;
    if (buyer && company && !quote) {
      try {
        first = await firstOrderPending(req.swell, company, terms);
      } catch (err) {
        console.error(`wholesale: order-guard: orders of company ${company.id} not read, the minimum order applies: ${errorText(err)}`);
      }
    }
    const minimum = buyer && company && !quote ? minimumFor(company.group, terms, first) : null;
    if (minimum !== null) {
      const { sub_total } = await totalsOf();
      if (sub_total !== null) {
        const discount = isNum(order.discount_total) ? order.discount_total : 0;
        const subTotal = baseAmount(order, sub_total - Math.max(0, discount));
        if (subTotal + 0.005 < minimum) {
          throw req.reject(
            'wholesale_minimum_order',
            `${first ? 'Your first order starts' : 'Orders for your account start'} at ${fmt(minimum)} before shipping and tax. Add ${fmt(minimum - subTotal)} more to check out, or request a quote for a smaller order.`,
            { status: 422 },
          );
        }
      }
    }

    // 4. payment terms
    const method = isObj(order.billing) && typeof order.billing.method === 'string' ? order.billing.method : null;
    const onTerms = terms.terms_method !== null && method === terms.terms_method;
    if (onTerms) {
      if (!signedIn && !buyerFailed) throw req.reject('wholesale_terms_unavailable', 'Sign in to your account to pay on terms.', { status: 422 });
      if (buyerFailed) throw req.reject('wholesale_credit_unknown', TRY_AGAIN_TEXT, { status: 422 });
      const t = termsOf(buyer ? company : null);
      if (!t.eligible) {
        throw req.reject(
          'wholesale_terms_unavailable',
          t.hold
            ? 'Payment terms are paused for your account. Please choose another payment method, or contact us.'
            : 'Your account doesn\'t have payment terms. Please choose another payment method, or contact us to apply for terms.',
          { status: 422 },
        );
      }
      const po = oneLine(meta.po_number, 60);
      if (terms.po_required && !po) {
        throw req.reject('wholesale_po_required', 'Enter your PO number in your cart to pay on terms.', { status: 422 });
      }
      let orders: Obj[];
      try {
        orders = await openTermsOrders(req.swell, String((company as Obj).id));
      } catch (err) {
        console.error(`wholesale: order-guard: open orders of company ${(company as Obj).id} not read: ${errorText(err)}`);
        throw req.reject('wholesale_credit_unknown', TRY_AGAIN_TEXT, { status: 422 });
      }
      if (terms.overdue_hold_days !== null) {
        const overdue = overdueBeyond(orders, terms.overdue_hold_days);
        if (overdue.length) {
          throw req.reject(
            'wholesale_terms_on_hold',
            `New orders on terms are on hold: ${overdue.length} ${overdue.length === 1 ? 'invoice is' : 'invoices are'} overdue. Pay ${overdue.length === 1 ? 'it' : 'them'} first, or choose another payment method.`,
            { status: 422 },
          );
        }
      }
      const limit = t.limit as number; // eligible: a limit is set
      if (limit <= 0) {
        throw req.reject('wholesale_credit_limit', 'Your account has no credit for payment terms. Please choose another payment method.', { status: 422 });
      }
      const { grand_total } = await totalsOf();
      if (grand_total === null) throw req.reject('wholesale_credit_unknown', TRY_AGAIN_TEXT, { status: 422 });
      const used = creditUsed(orders);
      if (used + baseAmount(order, grand_total) > limit + 0.005) {
        throw req.reject(
          'wholesale_credit_limit',
          `This order is over your credit limit: ${fmt(Math.max(0, limit - used))} of ${fmt(limit)} is available. Pay open invoices first, request a quote, or choose another payment method.`,
          { status: 422 },
        );
      }
      const netDays = t.netDays as number; // eligible: > 0
      const fromShipment = settings.terms.due_from === 'shipment' && shipsSomething(order);
      Object.assign(app, { terms: true, net_days: netDays, ...(fromShipment ? { due_from: 'shipment' } : { date_due: dueDate(netDays) }) });
    }
  }

  // The buyer's PO number, from the cart's metadata (shopper input: cleaned and capped)
  const po = oneLine(meta.po_number, 60);
  if (po) app.po_number = po;

  // EU VAT: an order the cart-tax hook left without VAT for a business in another EU country, marked for its invoice
  const shipping = isObj(order.shipping) ? order.shipping : {};
  if (buyer && company && settings && order.taxes_fixed === true && reverseChargeApplies(company, settings.vat.vat_number, settings.vat.reverse_charge, shipping.country)) {
    Object.assign(app, { reverse_charge: true, vat_number: String(company.vat_number) });
  }

  return Object.keys(app).length ? req.appValues(app) : undefined;
}
