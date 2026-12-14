// Storefront action "quick_order" (requires: account, approved buyers only): adds products to the cart by SKU, from up to
// 10 rows of SKU and quantity and a pasted list. The host adds the lines through Swell's own cart, so Swell prices
// them (group prices and tiers included); this function never sets a price or touches the shopper's cart.
import { message, NOT_AVAILABLE, readCall, refuse, type ActionAnswer } from './lib/bridge';
import { isRefusal, signedInBuyer } from './lib/companies';
import { cartLinesOf, errorsOf, parseQuickOrder, resolveSkus, roundingText, summarize } from './lib/quick-order';

export const config: SwellConfig = {
  description: 'Storefront action: quick order by SKU',
  route: {
    methods: ['post'],
    public: true,
  },
};

export async function post(req: SwellRequest): Promise<ActionAnswer> {
  const call = readCall(req, 'action', 'quick_order');
  if (!call) return NOT_AVAILABLE;
  const buyer = await signedInBuyer(req);
  if (isRefusal(buyer)) return buyer;

  const { entries, problems } = parseQuickOrder(call.input);
  if (problems.length) return refuse(errorsOf(problems));
  if (!entries.length) return refuse({ lines: 'Enter at least one SKU and quantity.' });

  const resolved = await resolveSkus(req.swell, entries.map((e) => e.sku), buyer.account.group);
  const { lines, rounded, problems: found } = cartLinesOf(entries, resolved);
  // nothing addable: the form stays as typed, each problem on its row
  if (!lines.length) return refuse(errorsOf(found));

  // the good lines go to the cart; the message says what wasn't added and what was rounded, and why
  const parts = [`Added ${lines.length} ${lines.length === 1 ? 'line' : 'lines'} to your cart.`];
  if (found.length) parts.push(`Not added: ${summarize(found.map((p) => p.text), 3)}`);
  if (rounded.length) parts.push(`Rounded up: ${summarize(rounded.map(roundingText), 3)}`);
  return { cart_add: lines, message: message(parts.join(' '), found.length ? 'info' : 'success') };
}
