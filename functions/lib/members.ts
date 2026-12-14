// A company's buyers, invitations and ship-to locations: what its buyers see (the `company` data) and what its admins
// change (invite_member, remove_member, save_location), and accepting an invitation. Every function takes the
// signed-in approved buyer (buyerFor, signedInBuyer) or the platform's account id, never an id from the request.
//
// A buyer is a member of the company and their account names it (companies.ts): joining writes both, leaving clears
// both. Locations live on the company, and a copy of each is kept in every buyer's address book, so checkout offers
// them; the company remembers each copy's address id to change or remove it.
import { formError, message, refuse, type ActionAnswer } from './bridge';
import { companyOfAccount, isApprovedBuyer, memberOf, readAccount, readCompany, wholesaleOf, type Buyer } from './companies';
import { repContact, repOf, type RepContact } from './reps';
import type { StoreApi } from './store-api';
import { APP_ID, COMPANIES, DAY_MS, INVITES, errorText, isObj, isRecordId, mapLimit, oneLine, resultsOf, type Obj } from './util';

export const MAX_MEMBERS = 50; // buyers and open invitations together
export const MAX_LOCATIONS = 20;
export const INVITES_PER_DAY = 20; // per company: the emails go to any address, from the store
export const INVITE_DAYS = 14;

const EMAIL_RE = /^[^\s@%<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
const COUNTRY_RE = /^[A-Z]{2}$/;

export type Role = 'admin' | 'buyer';
const roleOf = (v: unknown): Role => (v === 'admin' ? 'admin' : 'buyer');

export interface Location {
  id: string;
  name: string;
  address1: string;
  address2: string;
  city: string;
  state: string;
  zip: string;
  country: string;
  phone: string;
}
const ADDRESS_FIELDS = ['address1', 'address2', 'city', 'state', 'zip', 'country', 'phone'] as const;
const LOCATION_LIMITS: Record<keyof Omit<Location, 'id'>, number> = { name: 80, address1: 120, address2: 120, city: 80, state: 80, zip: 20, country: 2, phone: 40 };

export interface CompanyData {
  approved: true;
  company: string | null;
  role: Role;
  can_manage: boolean;
  members: { id: string; name: string; email: string | null; role: Role; you: boolean }[];
  invites: { id: string; email: string; role: Role; date_created: string | null; date_expires: string | null }[];
  locations: Location[];
  country: string | null; // the store's country: the location form's first choice
  max_members: number;
  max_locations: number;
  rep: RepContact | null; // the company's sales rep: the buyers' contact
}

const membersOf = (company: Obj): Obj[] => (Array.isArray(company.members) ? company.members.filter(isObj) : []);
const memberIdsOf = (company: Obj): string[] => (Array.isArray(company.member_ids) ? company.member_ids.map(String) : []);
const rawLocations = (company: Obj): Obj[] => (Array.isArray(company.locations) ? company.locations.filter(isObj) : []);
const copiesOf = (location: Obj): Obj[] => (Array.isArray(location.copies) ? location.copies.filter(isObj) : []);

export function locationOf(raw: Obj): Location {
  const text = (k: keyof typeof LOCATION_LIMITS) => oneLine(raw[k], LOCATION_LIMITS[k]);
  return { id: String(raw.id ?? ''), name: text('name'), address1: text('address1'), address2: text('address2'), city: text('city'), state: text('state'), zip: text('zip'), country: text('country').toUpperCase(), phone: text('phone') };
}

const personName = (a: Obj): string =>
  oneLine([a.first_name, a.last_name].filter((x) => typeof x === 'string' && x.trim()).join(' '), 120) || oneLine(a.email, 254);

const isAdmin = (buyer: Buyer): boolean => memberOf(buyer.company, buyer.accountId)?.role === 'admin';
export const ADMINS_ONLY = formError('Only your company\'s admins can change its buyers and locations.');

const pendingWhere = (companyId: string, now: number) => ({ company_id: companyId, status: 'pending', date_expires: { $gt: new Date(now).toISOString() } });

// The company's change log with a line for this change, by the storefront account that made it (the company guard
// logs only terms, credit and group)
const logged = (company: Obj, change: string, by: Obj, now: number): Obj[] => {
  const before = Array.isArray(company.log) ? company.log : [];
  return [...before, { date: new Date(now).toISOString(), user: `${personName(by)} (storefront)`, change }].slice(-200);
};

// ---------------------------------------------------------------------------------------------------------------
// What the company's buyers see

// The store's country (its settings' country, else its locale's region, as en-US gives US), or null
export function storeCountryOf(store: unknown): string | null {
  const s = isObj(store) ? store : {};
  const region = typeof s.locale === 'string' ? s.locale.split(/[-_]/)[1] : undefined;
  for (const c of [s.country, region]) if (typeof c === 'string' && COUNTRY_RE.test(c.toUpperCase())) return c.toUpperCase();
  return null;
}

export async function companyData(api: Pick<StoreApi, 'get'>, buyer: Buyer, store: unknown, now = Date.now()): Promise<CompanyData> {
  const { company } = buyer;
  const admin = isAdmin(buyer);
  const ids = memberIdsOf(company).filter(isRecordId);
  const [accounts, invites, rep] = await Promise.all([
    ids.length ? api.get('/accounts', { where: { id: { $in: ids } }, fields: 'id,first_name,last_name,email', limit: ids.length }) : null,
    admin ? api.get(INVITES, { where: pendingWhere(String(company.id), now), fields: 'id,email,role,date_created,date_expires', sort: 'date_created asc', limit: MAX_MEMBERS }) : null,
    repOf(api, company.rep_id).catch(() => null),
  ]);
  const byId = new Map(resultsOf(accounts).map((a) => [String(a.id), a]));
  const roles = new Map(membersOf(company).map((m) => [String(m.account_id), roleOf(m.role)]));
  const members = ids
    .map((id) => ({ id, account: byId.get(id) }))
    .filter((m): m is { id: string; account: Obj } => Boolean(m.account))
    .map(({ id, account }) => ({ id, name: personName(account), email: admin || id === buyer.accountId ? oneLine(account.email, 254) || null : null, role: roles.get(id) ?? 'buyer', you: id === buyer.accountId }))
    // admins first, then by name
    .sort((x, y) => (x.role === y.role ? x.name.localeCompare(y.name) : x.role === 'admin' ? -1 : 1));
  return {
    approved: true,
    company: typeof company.name === 'string' && company.name ? company.name : null,
    role: roles.get(buyer.accountId) ?? 'buyer',
    can_manage: admin,
    members,
    invites: resultsOf(invites).map((i) => ({ id: String(i.id), email: oneLine(i.email, 254), role: roleOf(i.role), date_created: typeof i.date_created === 'string' ? i.date_created : null, date_expires: typeof i.date_expires === 'string' ? i.date_expires : null })),
    locations: rawLocations(company).map(locationOf),
    country: storeCountryOf(store),
    max_members: MAX_MEMBERS,
    max_locations: MAX_LOCATIONS,
    rep: repContact(rep),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Invitations

export function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function inviteMember(api: StoreApi, buyer: Buyer, input: Obj, now = Date.now()): Promise<ActionAnswer> {
  if (!isAdmin(buyer)) return ADMINS_ONLY;
  const email = oneLine(input.email, 1000).toLowerCase();
  if (!email) return refuse({ email: 'Enter their email address.' });
  if (email.length > 254 || !EMAIL_RE.test(email)) return refuse({ email: 'Enter an email address, like pat@example.com.' });
  const role = roleOf(input.role);
  const { company } = buyer;
  const companyId = String(company.id);
  const ids = memberIdsOf(company).filter(isRecordId);

  const [members, pending, today] = await Promise.all([
    ids.length ? api.get('/accounts', { where: { id: { $in: ids }, email }, fields: 'id', limit: 1 }) : null,
    api.get(INVITES, { where: pendingWhere(companyId, now), fields: 'id,email', limit: MAX_MEMBERS }),
    api.get(INVITES, { where: { company_id: companyId, date_created: { $gt: new Date(now - DAY_MS).toISOString() } }, fields: 'id', limit: INVITES_PER_DAY }),
  ]);
  if (resultsOf(members).length) return refuse({ email: `${email} is already a buyer in your company.` });
  const open = resultsOf(pending);
  const again = open.filter((i) => String(i.email).toLowerCase() === email);
  if (ids.length + open.length - again.length >= MAX_MEMBERS) return formError(`Your company can have at most ${MAX_MEMBERS} buyers and invitations. Remove one first.`);
  if (resultsOf(today).length >= INVITES_PER_DAY) return formError('Your company has sent the most invitations for today. Please try again tomorrow.');

  // inviting the same email again sends a new link; the old one stops working
  await mapLimit(again, 3, (i) => api.put(`${INVITES}/${i.id}`, { status: 'canceled' }));
  await api.post(INVITES, {
    company_id: companyId,
    company_name: typeof company.name === 'string' ? company.name : '',
    email,
    role,
    invited_by: buyer.accountId,
    invited_by_name: personName(buyer.account),
    token: newToken(),
    status: 'pending',
    date_expires: new Date(now + INVITE_DAYS * DAY_MS).toISOString(),
  });
  return { message: message(`Invitation sent to ${email}. The link works for ${INVITE_DAYS} days.`), reload: true };
}

export interface InviteState {
  status: 'pending' | 'accepted' | 'expired' | 'invalid';
  kind?: 'business'; // the store's invitation to apply; else a company admin's invitation to join
  first_name?: string;
  last_name?: string;
  approved?: boolean; // business: the signed-in account already orders wholesale
  account_exists?: boolean; // business, for a guest: the invited email has an account, so they sign in first
  company?: string;
  invited_by?: string;
  email?: string;
  role?: Role;
  signed_in: boolean;
  email_matches?: boolean;
  member?: boolean; // the signed-in account is already in this company
}

// The invitation a link names ("<invite id>.<token>"), when its token matches
export async function readInvite(api: Pick<StoreApi, 'get'>, link: unknown): Promise<Obj | null> {
  if (typeof link !== 'string' || link.length > 100) return null;
  const [id, token] = link.split('.');
  if (!isRecordId(id) || !token) return null;
  const invite = await api.get(`${INVITES}/${id}`);
  return isObj(invite) && typeof invite.token === 'string' && sameSecret(invite.token, token) ? invite : null;
}

export const expired = (invite: Obj, now: number) => !(Date.parse(String(invite.date_expires)) > now);
export const isBusinessInvite = (invite: Obj) => invite.kind === 'business';

// What the invitation link's page shows: whose invitation it is, and whether the signed-in account can accept it
export async function inviteState(api: Pick<StoreApi, 'get'>, accountId: string | null, link: unknown, now = Date.now()): Promise<InviteState> {
  const [invite, account] = await Promise.all([readInvite(api, link), accountId ? readAccount(api, accountId) : null]);
  const signed_in = Boolean(account);
  if (!invite || invite.status === 'canceled') return { status: 'invalid', signed_in };
  if (isBusinessInvite(invite)) return businessInviteState(api, invite, account, now);
  if (invite.status === 'accepted') return { status: 'accepted', signed_in, company: oneLine(invite.company_name, 200), member: Boolean(account) && String(invite.account_id) === String(account?.id) };
  if (expired(invite, now)) return { status: 'expired', signed_in, company: oneLine(invite.company_name, 200) };
  const email = oneLine(invite.email, 254).toLowerCase();
  return {
    status: 'pending',
    company: oneLine(invite.company_name, 200),
    invited_by: oneLine(invite.invited_by_name, 120),
    email,
    role: roleOf(invite.role),
    signed_in,
    email_matches: signed_in && String(account?.email ?? '').toLowerCase() === email,
  };
}

// The store's invitation to apply: the application form, prefilled, for the invited email. Only the link's holder
// (the mailbox's owner) learns whether the email has an account.
async function businessInviteState(api: Pick<StoreApi, 'get'>, invite: Obj, account: Obj | null, now: number): Promise<InviteState> {
  const signed_in = Boolean(account);
  const base = { kind: 'business' as const, signed_in, company: oneLine(invite.company_name, 200) };
  if (invite.status === 'accepted') return { ...base, status: 'accepted', member: Boolean(account) && String(invite.account_id) === String(account?.id) };
  if (expired(invite, now)) return { ...base, status: 'expired' };
  const email = oneLine(invite.email, 254).toLowerCase();
  const [current, existing] = await Promise.all([
    account ? companyOfAccount(api, account) : null,
    account ? null : api.get('/accounts', { where: { email }, fields: 'id', limit: 1 }),
  ]);
  return {
    ...base,
    status: 'pending',
    email,
    first_name: oneLine(invite.first_name, 60),
    last_name: oneLine(invite.last_name, 60),
    email_matches: signed_in && String(account?.email ?? '').toLowerCase() === email,
    approved: Boolean(account) && isApprovedBuyer(account, current),
    ...(account ? {} : { account_exists: resultsOf(existing).length > 0 }),
  };
}

// Accepting an invitation: the signed-in account, with the invited email, joins the company with the invited role.
// Safe to repeat: a second accept finds the account already in the company and only finishes what's missing.
export async function acceptInvite(api: StoreApi, accountId: string | null, link: unknown, now = Date.now()): Promise<ActionAnswer> {
  if (!accountId) return formError('Sign in first, with the email address the invitation was sent to.');
  const [invite, account] = await Promise.all([readInvite(api, link), readAccount(api, accountId)]);
  if (!account) return formError('Sign in first, with the email address the invitation was sent to.');
  if (!invite || invite.status === 'canceled') return formError('This invitation link isn\'t valid. Ask your company\'s admin to invite you again.');
  if (isBusinessInvite(invite)) return formError('Fill in the application to accept this invitation.');
  const accepted = invite.status === 'accepted';
  if (accepted && String(invite.account_id) !== accountId) return formError('This invitation was already used. Ask your company\'s admin to invite you again.');
  if (!accepted && expired(invite, now)) return formError('This invitation has expired. Ask your company\'s admin to invite you again.');
  const email = oneLine(invite.email, 254).toLowerCase();
  if (String(account.email ?? '').toLowerCase() !== email) return formError(`This invitation is for ${email}. Sign in with that email address to accept it.`);

  const company = await readCompany(api, invite.company_id);
  if (!company || !company.approved_at) return formError('This company can\'t take new buyers right now. Please contact the store.');
  const current = await companyOfAccount(api, account);
  if (current && String(current.id) !== String(company.id) && isApprovedBuyer(account, current)) {
    return formError(`Your account already orders for ${current.name || 'another business'}. Please contact the store to move it.`);
  }

  const companyId = String(company.id);
  const role = roleOf(invite.role);
  const name = typeof company.name === 'string' && company.name ? company.name : '';
  if (!memberIdsOf(company).includes(accountId)) {
    await api.put(`${COMPANIES}/${companyId}`, {
      $set: {
        members: [...membersOf(company), { account_id: accountId, role, date_added: new Date(now).toISOString() }],
        member_ids: [...memberIdsOf(company), accountId],
        log: logged(company, `Buyer joined by invitation: ${personName(account)} (${email}), ${role}`, account, now),
      },
    });
  }
  const needsName = account.type !== 'business' || !account.name;
  await api.put(`/accounts/${accountId}`, {
    group: company.group,
    type: 'business',
    ...(needsName && name ? { name } : {}),
    $app: { [APP_ID]: { company_id: companyId } },
  });
  if (!accepted) await api.put(`${INVITES}/${invite.id}`, { status: 'accepted', account_id: accountId, date_accepted: new Date(now).toISOString() });
  // the company's locations, into the new buyer's address book
  await copyLocations(api, { ...company, member_ids: [...new Set([...memberIdsOf(company), accountId])] }, [accountId], null);
  return { message: message(`You've joined ${name || 'your company'}. You can order with your company's prices and terms now.`), reload: true };
}

// ---------------------------------------------------------------------------------------------------------------
// Removing buyers and canceling invitations

export async function removeMember(api: StoreApi, buyer: Buyer, input: Obj, now = Date.now()): Promise<ActionAnswer> {
  if (!isAdmin(buyer)) return ADMINS_ONLY;
  const { company } = buyer;
  const companyId = String(company.id);

  if (oneLine(input.invite, 40)) {
    const id = oneLine(input.invite, 40);
    const invite = isRecordId(id) ? await api.get(`${INVITES}/${id}`) : null;
    if (!isObj(invite) || String(invite.company_id) !== companyId || invite.status !== 'pending') return formError('That invitation was already used or canceled.');
    await api.put(`${INVITES}/${id}`, { status: 'canceled' });
    return { message: message(`The invitation to ${oneLine(invite.email, 254)} is canceled.`), reload: true };
  }

  const id = String(input.member ?? '');
  if (!isRecordId(id) || !memberIdsOf(company).includes(id)) return formError('That person isn\'t a buyer in your company.');
  if (id === buyer.accountId) return formError('You can\'t remove yourself. Ask another admin of your company, or the store.');
  const account = await readAccount(api, id);
  const who = account ? personName(account) : 'The buyer';
  await api.put(`${COMPANIES}/${companyId}`, {
    $set: {
      members: membersOf(company).filter((m) => String(m.account_id) !== id),
      member_ids: memberIdsOf(company).filter((m) => m !== id),
      locations: rawLocations(company).map((l) => ({ ...l, copies: copiesOf(l).filter((c) => String(c.account_id) !== id) })),
      log: logged(company, `Buyer removed: ${who}${account?.email ? ` (${account.email})` : ''}`, buyer.account, now),
    },
  });
  // their account no longer orders for the company: no company, no trade group (its prices), no company addresses
  if (account && String(wholesaleOf(account).company_id ?? '') === companyId) {
    await api.put(`/accounts/${id}`, { group: null, $app: { [APP_ID]: { company_id: null } } });
  }
  await mapLimit(rawLocations(company).flatMap((l) => copiesOf(l).filter((c) => String(c.account_id) === id)), 3, (c) => dropCopy(api, c));
  return { message: message(`${who} can no longer order for ${company.name || 'your company'}.`), reload: true };
}

// ---------------------------------------------------------------------------------------------------------------
// Locations

const addressOf = (companyName: string, l: Location): Obj => ({
  name: l.name && l.name.toLowerCase() !== companyName.toLowerCase() ? `${companyName}, ${l.name}`.replace(/^, /, '') : companyName || l.name,
  ...Object.fromEntries(ADDRESS_FIELDS.map((k) => [k, l[k] || null])),
});

async function dropCopy(api: StoreApi, copy: Obj): Promise<void> {
  if (!isRecordId(String(copy.account_id)) || !isRecordId(String(copy.address_id))) return;
  try {
    await api.delete(`/accounts/${copy.account_id}/addresses/${copy.address_id}`);
  } catch (err) {
    console.error(`wholesale: address ${copy.address_id} of account ${copy.account_id} not removed: ${errorText(err)}`);
  }
}

// Each location (or only the one with id `only`) into the given buyers' address books: changes the copy a buyer has,
// or adds one. Returns the company's locations with their copies as they now are (the caller writes them).
async function syncCopies(api: StoreApi, company: Obj, accountIds: readonly string[], only: string | null): Promise<Obj[]> {
  const companyName = typeof company.name === 'string' ? company.name : '';
  return mapLimit(rawLocations(company), 1, async (raw) => {
    if (only !== null && String(raw.id) !== only) return raw;
    const location = locationOf(raw);
    const body = addressOf(companyName, location);
    const copies = copiesOf(raw);
    const next = await mapLimit(accountIds.filter(isRecordId), 3, async (accountId) => {
      const had = copies.find((c) => String(c.account_id) === accountId);
      try {
        if (had && isRecordId(String(had.address_id))) {
          const changed = await api.put(`/accounts/${accountId}/addresses/${had.address_id}`, body).catch(() => null);
          if (isObj(changed) && changed.id) return { account_id: accountId, address_id: String(changed.id) };
        }
        // Swell merges an address equal to one the account has, so adding again doesn't duplicate it
        const added = await api.post(`/accounts/${accountId}/addresses`, body);
        return isObj(added) && added.id ? { account_id: accountId, address_id: String(added.id) } : had ?? null;
      } catch (err) {
        console.error(`wholesale: location ${location.id} not copied to account ${accountId}: ${errorText(err)}`);
        return had ?? null;
      }
    });
    const kept = copies.filter((c) => !accountIds.includes(String(c.account_id)));
    return { ...raw, copies: [...kept, ...next.filter((c): c is Obj => c !== null)] };
  });
}

async function copyLocations(api: StoreApi, company: Obj, accountIds: readonly string[], only: string | null): Promise<void> {
  if (!rawLocations(company).length || !accountIds.length) return;
  const locations = await syncCopies(api, company, accountIds, only);
  await api.put(`${COMPANIES}/${company.id}`, { $set: { locations } });
}

export async function saveLocation(api: StoreApi, buyer: Buyer, input: Obj, now = Date.now()): Promise<ActionAnswer> {
  if (!isAdmin(buyer)) return ADMINS_ONLY;
  const { company } = buyer;
  const companyId = String(company.id);
  const list = rawLocations(company);
  const id = oneLine(input.id, 40);
  const existing = id ? list.find((l) => String(l.id) === id) : undefined;
  if (id && !existing) return formError('That location was removed. Reload the page to see your company\'s locations.');

  if (existing && ['1', 'true', true].includes(input.delete)) {
    const location = locationOf(existing);
    await api.put(`${COMPANIES}/${companyId}`, {
      $set: { locations: list.filter((l) => l !== existing), log: logged(company, `Location removed: ${location.name}`, buyer.account, now) },
    });
    await mapLimit(copiesOf(existing), 3, (c) => dropCopy(api, c));
    return { message: message(`${location.name} is removed from your company's locations.`), reload: true };
  }

  const values = locationOf({ ...input, id: existing?.id ?? `loc_${newToken().slice(0, 10)}` });
  const errors: Record<string, string> = {};
  for (const [k, max] of Object.entries(LOCATION_LIMITS) as [keyof typeof LOCATION_LIMITS, number][]) {
    if (k !== 'country' && oneLine(input[k], 1000).length > max) errors[k] = `Use at most ${max} characters.`;
  }
  if (!values.name) errors.name = 'Enter a name for this location, like "Main store".';
  if (!values.address1) errors.address1 = 'Enter the street address.';
  if (!values.city) errors.city = 'Enter the city.';
  if (!COUNTRY_RE.test(oneLine(input.country, 10).toUpperCase())) errors.country = 'Choose a country.';
  if (Object.keys(errors).length) return refuse(errors);
  if (!existing && list.length >= MAX_LOCATIONS) return formError(`Your company can have at most ${MAX_LOCATIONS} locations. Remove one first.`);

  const { id: _, ...fields } = values;
  const saved: Obj = existing ? { ...existing, ...fields } : { ...values, copies: [] };
  const locations = existing ? list.map((l) => (l === existing ? saved : l)) : [...list, saved];
  const after = { ...company, locations };
  // every buyer's address book gets the location (changed or added), then the company keeps it with its copies
  const synced = await syncCopies(api, after, memberIdsOf(company), String(saved.id));
  await api.put(`${COMPANIES}/${companyId}`, {
    $set: { locations: synced, log: logged(company, `Location ${existing ? 'changed' : 'added'}: ${values.name}`, buyer.account, now) },
  });
  return { message: message(`${values.name} is saved. Your company's buyers can choose it at checkout.`), reload: true };
}
