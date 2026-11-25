// Storefront action "quick_order" (requires: account, members only): adds products to the cart by SKU, from up to
// 10 rows of SKU and quantity and a pasted list. The host adds the lines through Swell's own cart, so Swell prices
// them (group prices and tiers included); this function never sets a price or touches the shopper's cart.
import { message, NOT_AVAILABLE, readCall, refuse, type ActionAnswer } from './lib/bridge';
import { isRefusal, signedInMember } from './lib/accounts';
import { cartLinesOf, errorsOf, parseQuickOrder, resolveSkus } from './lib/quick-order';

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
  const member = await signedInMember(req);
  if (isRefusal(member)) return member;

  const { entries, problems } = parseQuickOrder(call.input);
  if (problems.length) return refuse(errorsOf(problems));
  if (!entries.length) return refuse({ lines: 'Enter at least one SKU and quantity.' });

  const resolved = await resolveSkus(req.swell, entries.map((e) => e.sku));
  const { lines, rounded, problems: found } = cartLinesOf(entries, resolved);
  // any unknown or unbuyable SKU: nothing is added
  if (found.length) return refuse(errorsOf(found));

  const added = `Added ${lines.length} ${lines.length === 1 ? 'line' : 'lines'} to your cart.`;
  const note = rounded ? ` ${rounded} ${rounded === 1 ? 'quantity was' : 'quantities were'} rounded up to case sizes.` : '';
  return { cart_add: lines, message: message(added + note) };
}
