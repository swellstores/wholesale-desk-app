// EU VAT numbers: checked in VIES (the EU Commission's VAT register) when a business applies, when it's approved and
// when staff ask, and stored with the date and VIES's consultation number (proof of the check). A business with a
// valid number from another EU country than the store's, shipping to another EU country than the store's, can buy
// without VAT (an intra-Community supply, Article 138 of Directive 2006/112/EC) when the store turns that on: the
// cart-tax hook applies it, and the order guard marks the order so its invoice says why.
// UK numbers are kept but not checked (HMRC's check needs an HMRC Developer Hub app).
import { isObj, oneLine, type Obj } from './util';

// VIES country codes (Greece is EL, Northern Ireland XI)
export const EU_VAT = new Set(['AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'EL', 'ES', 'FI', 'FR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK', 'XI']);
// shipping countries (ISO codes) inside the EU's VAT area
const EU_SHIP = new Set([...EU_VAT].filter((c) => c !== 'XI').map((c) => (c === 'EL' ? 'GR' : c)));

const VIES_URL = 'https://ec.europa.eu/taxation_customs/vies/rest-api/check-vat-number';
const TIMEOUT_MS = 6000;

export type VatStatus = 'valid' | 'invalid' | 'unavailable' | 'not_checked';
export interface VatNumber { country: string; number: string; full: string }
export interface VatCheck {
  vat_number: string;
  vat_status: VatStatus;
  vat_name: string | null; // the name VIES has for it
  vat_checked_at: string | null;
  vat_consultation: string | null; // VIES's consultation number, when the store's own number asked
}

// "de 123.456.789" → DE123456789; Greece's GR prefix becomes EL. Null when it isn't an EU or UK VAT number.
export function vatNumberOf(raw: unknown): VatNumber | null {
  if (typeof raw !== 'string') return null;
  let s = raw.toUpperCase().replace(/[\s.\-/]/g, '');
  if (s.startsWith('GR')) s = `EL${s.slice(2)}`;
  const m = /^([A-Z]{2})([0-9A-Z+*]{2,12})$/.exec(s);
  if (!m || !(EU_VAT.has(m[1]!) || m[1] === 'GB')) return null;
  if (!/\d/.test(m[2]!)) return null;
  return { country: m[1]!, number: m[2]!, full: s };
}

// One VIES check. Never throws: VIES or a member state being down is 'unavailable'.
export async function checkVat(vat: VatNumber, requester: VatNumber | null, now = Date.now()): Promise<VatCheck> {
  const base = { vat_number: vat.full, vat_name: null, vat_consultation: null };
  if (!EU_VAT.has(vat.country)) return { ...base, vat_status: 'not_checked', vat_checked_at: null };
  const checkedAt = new Date(now).toISOString();
  try {
    const res = await fetch(VIES_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        countryCode: vat.country,
        vatNumber: vat.number,
        ...(requester && EU_VAT.has(requester.country) ? { requesterMemberStateCode: requester.country, requesterNumber: requester.number } : {}),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok || !isObj(body) || typeof body.valid !== 'boolean') {
      const error = isObj(body) && Array.isArray(body.errorWrappers) ? body.errorWrappers.map((e: Obj) => e?.error).join(',') : `HTTP ${res.status}`;
      // INVALID_INPUT: VIES couldn't read the number at all, so it isn't valid
      if (/INVALID_INPUT/.test(error)) return { ...base, vat_status: 'invalid', vat_checked_at: checkedAt };
      console.error(`wholesale: VIES check of ${vat.full}: ${error}`);
      return { ...base, vat_status: 'unavailable', vat_checked_at: checkedAt };
    }
    const name = oneLine(body.name, 200);
    return {
      vat_number: vat.full,
      vat_status: body.valid ? 'valid' : 'invalid',
      vat_name: name && name !== '---' ? name : null,
      vat_checked_at: checkedAt,
      vat_consultation: oneLine(body.requestIdentifier, 100) || null,
    };
  } catch (err) {
    console.error(`wholesale: VIES check of ${vat.full}: ${err instanceof Error ? err.message : String(err)}`);
    return { ...base, vat_status: 'unavailable', vat_checked_at: checkedAt };
  }
}

// An order without VAT for a business in another EU country: the store turned it on and has its own EU number, the
// business's number is valid in VIES and from another country, and the goods ship to another EU country.
export function reverseChargeApplies(company: Obj | null, seller: VatNumber | null, enabled: boolean, shipCountry: unknown): boolean {
  if (!enabled || !seller || !EU_VAT.has(seller.country) || seller.country === 'XI' || !company || company.vat_status !== 'valid') return false;
  const buyer = vatNumberOf(company.vat_number);
  if (!buyer || !EU_VAT.has(buyer.country) || buyer.country === 'XI' || buyer.country === seller.country) return false;
  const ship = typeof shipCountry === 'string' ? shipCountry.toUpperCase() : '';
  const sellerShip = seller.country === 'EL' ? 'GR' : seller.country;
  return EU_SHIP.has(ship) && ship !== sellerShip;
}
