// What a storefront bridge function needs to know about the call (wave/dev/docs/round3/bridge-spec.md §3).
// Data and action functions are public POST routes: the body {bridge: 1, kind, id, input?, page?, locale, currency}
// is untrusted, and only the platform says who is signed in.
import { isObj, type Obj } from './util';

// The signed-in customer's account id, or null for a guest (as bridge-sample/functions/lib/bridge.ts):
// - a signed Swell-Context with surface "storefront" (SAS P1; the platform verifies it before a function sees it);
// - until then, the gateway's session for the public route (req.session, from the shopper's X-Session).
// Never the request body: the route is public, so anything in the body is untrusted.
export function storefrontAccountId(req: Pick<SwellRequest, 'session'> & { swellContext?: unknown }): string | null {
  const c = req.swellContext as { surface?: unknown; account_id?: unknown } | null | undefined;
  if (c && c.surface === 'storefront') return typeof c.account_id === 'string' && c.account_id ? c.account_id : null;
  const id = (req.session as { account_id?: unknown } | null | undefined)?.account_id;
  return typeof id === 'string' && id ? id : null;
}

export interface BridgeCall {
  input: Obj;
  // The host's view of the shopper's cart (spec v1.1 §3.1, B2): an unverified hint, like the rest of the body
  cartId: string | null;
}

// The call when the body is a bridge call of this kind for this source or action, else null.
export function readCall(req: Pick<SwellRequest, 'body'>, kind: 'data' | 'action', id: string): BridgeCall | null {
  const body = req.body;
  if (!isObj(body) || body.bridge !== 1 || body.kind !== kind || body.id !== id) return null;
  return {
    input: isObj(body.input) ? body.input : {},
    cartId: typeof body.cart_id === 'string' && body.cart_id ? body.cart_id : null,
  };
}

// The text limit of the host's reader for messages and field errors (app-bridge.ts MAX_MESSAGE)
export const MAX_TEXT = 300;

export const clip = (text: string): string => (text.length <= MAX_TEXT ? text : `${text.slice(0, MAX_TEXT - 1)}…`);

export type ActionErrors = Record<string, string>;
export interface ActionAnswer {
  cart_add?: { product_id: string; variant_id?: string; quantity: number }[];
  message?: { text: string; tone: 'info' | 'success' | 'error' };
  redirect?: string;
  reload?: true;
  errors?: ActionErrors;
}

// A refusal: the host re-renders the form with these errors and applies no other effect
export function refuse(errors: ActionErrors): ActionAnswer {
  return { errors: Object.fromEntries(Object.entries(errors).map(([k, v]) => [k, clip(v)])) };
}

export const formError = (text: string): ActionAnswer => refuse({ _form: text });

export const message = (text: string, tone: 'info' | 'success' | 'error' = 'success') => ({ text: clip(text), tone });

export const NOT_AVAILABLE = formError('This form isn\'t available.');
export const SIGN_IN = formError('Sign in to your account first.');
export const NOT_APPROVED = formError('Your account isn\'t approved for wholesale ordering yet.');
