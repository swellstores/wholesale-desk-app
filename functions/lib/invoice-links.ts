// Signed links to an order's printable invoice, for emails and the account page. The invoice page (the app's
// frontend, through the storefront's app proxy) opens for a signed-in buyer of the order's company, or for anyone
// holding a link whose signature matches. A link names the order and an expiry, signed with HMAC-SHA256 under this
// store's own key (a private app record, made on first use), so a link from one store or order opens nothing else.
import { APP_ID, isObj, resultsOf } from './util';
import { swellPost } from './write';

export const KEYS = `/apps/${APP_ID}/keys`;
export const INVOICE_KEY = 'invoice_links';
export const LINK_DAYS = 180;

const b64url = (bytes: ArrayBuffer | Uint8Array): string =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function invoiceKey(swell: Pick<SwellAPI, 'get' | 'post'>): Promise<string> {
  const found = resultsOf(await swell.get(KEYS, { where: { name: INVOICE_KEY }, limit: 1 }))[0];
  if (found && typeof found.value === 'string' && found.value.length >= 32) return found.value;
  const value = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const made = await swellPost(swell as SwellAPI, KEYS, { name: INVOICE_KEY, value });
  // two first uses at once: the unique name keeps one; read it back
  if (!isObj(made) || made.value !== value) return invoiceKey(swell);
  return value;
}

async function hmac(key: string, text: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(text)));
}

// The token for an order's invoice: "<expiry in seconds>.<signature>"
export async function invoiceToken(key: string, orderId: string, now = Date.now()): Promise<string> {
  const exp = Math.floor(now / 1000) + LINK_DAYS * 86400;
  return `${exp}.${await hmac(key, `invoice:${orderId}:${exp}`)}`;
}

export async function verifyInvoiceToken(key: string, orderId: string, token: unknown, now = Date.now()): Promise<boolean> {
  if (typeof token !== 'string') return false;
  const m = /^(\d{1,12})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!m || Number(m[1]) * 1000 < now) return false;
  const want = await hmac(key, `invoice:${orderId}:${m[1]}`);
  // constant-time comparison
  let diff = want.length ^ (m[2] as string).length;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ (m[2] as string).charCodeAt(i % (m[2] as string).length);
  return diff === 0;
}

// The storefront address of an order's invoice page
export const invoicePath = (orderId: string, token: string): string =>
  `/.swell/apps/${APP_ID}/invoice/${orderId}?t=${encodeURIComponent(token)}`;

export function invoiceUrl(storeUrl: string | undefined, orderId: string, token: string): string | null {
  if (!storeUrl || !/^https?:\/\//.test(storeUrl)) return null;
  return `${storeUrl.replace(/\/+$/, '')}${invoicePath(orderId, token)}`;
}
