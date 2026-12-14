// A business applies for a wholesale account: the storefront's "apply" action (functions/storefront-apply.ts) and the
// application block (frontend /app-api/storefront/apply) both end here. The input is untrusted: every field is checked.
// Store access never blocks applying, so guests and customers who aren't approved can apply.
import { formError, message, refuse, type ActionAnswer } from './bridge';
import { companyOfAccount, isApprovedBuyer, readAccount } from './companies';
import { expired, isBusinessInvite, readInvite } from './members';
import { loadSettings, type AppSettings } from './settings';
import type { StoreApi } from './store-api';
import { APPLICATIONS, INVITES, errorText, isObj, multiLine, oneLine, resultsOf, type Obj } from './util';
import { checkVat, vatNumberOf, type VatCheck } from './vat';

// The form's text fields (swell.json): id, most characters, required
const FIELDS: [string, number, boolean][] = [
  ['company', 120, true],
  ['first_name', 60, true],
  ['last_name', 60, true],
  ['phone', 40, false],
  ['tax_id', 40, false],
  ['website', 200, false],
  ['business_type', 80, false],
  ['city', 80, false],
  ['country', 80, false],
  ['permit', 60, false],
  ['permit_states', 120, false],
];
const EMAIL_RE = /^[^\s@%]+@[^\s@]+\.[^\s@]+$/;

const received = (email: string, reviewTime: string): ActionAnswer => ({
  message: message(`Thanks, we've received your application. We'll review it ${reviewTime} and email you at ${email}.`),
});
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// accountId: the signed-in applicant (from the platform, never the input), or null for a guest
export async function submitApplication(api: StoreApi, accountId: string | null, input: Obj): Promise<ActionAnswer> {

  const values: Record<string, string> = {};
  const errors: Record<string, string> = {};
  for (const [id, max, required] of FIELDS) {
    const value = oneLine(input[id], 10_000);
    if (!value) {
      if (required) errors[id] = 'This is required.';
    } else if (value.length > max) {
      errors[id] = `Use at most ${max} characters.`;
    } else {
      values[id] = value;
    }
  }
  const typedEmail = oneLine(input.email, 1000).toLowerCase();
  if (!typedEmail) errors.email = 'This is required.';
  else if (typedEmail.length > 254 || !EMAIL_RE.test(typedEmail)) errors.email = 'Enter an email address.';
  const note = multiLine(input.message, 10_000);
  if (note.length > 2000) errors.message = 'Use at most 2000 characters.';
  const expires = oneLine(input.permit_expires, 20);
  if (expires && (!DATE_RE.test(expires) || !Number.isFinite(Date.parse(expires)))) errors.permit_expires = 'Enter a date.';
  if (Object.keys(errors).length) return refuse(errors);

  // The honeypot: people never see this field and bots fill it in. Answer as for a real application; store nothing.
  if (oneLine(input.nickname, 100)) return received(typedEmail, 'soon');

  // without settings, the application simply waits for review
  const settings = await loadSettings(api).catch((err) => {
    console.error(`wholesale: apply: settings not read: ${errorText(err)}`);
    return null;
  });
  // a store with its own VAT number checks the business's in VIES; one VIES rejects can be corrected
  const vat = await vatOfApplication(settings, values.tax_id);
  if (vat?.vat_status === 'invalid') {
    return refuse({ tax_id: 'VIES, the EU\'s VAT register, says this VAT number isn\'t valid. Check it, with its country code, or leave it empty.' });
  }

  if (typeof input.invite === 'string' && input.invite) {
    return applyByInvite(api, accountId, input.invite, typedEmail, {
      ...values,
      ...vat,
      ...(note ? { message: note } : {}),
      ...(expires ? { permit_expires: new Date(expires).toISOString() } : {}),
    });
  }

  // A signed-in applicant's application belongs to their account, under the account's email
  const account = accountId ? await api.get(`/accounts/${encodeURIComponent(accountId)}`, { fields: 'id,email' }) : null;
  const accountEmail = isObj(account) && typeof account.email === 'string' ? account.email.trim().toLowerCase() : '';
  const email = accountEmail || typedEmail;

  const open = await api.get(APPLICATIONS, {
    where: { status: 'new', $or: [{ email }, ...(accountId ? [{ account_id: accountId }] : [])] },
    fields: 'id',
    limit: 1,
  });
  if (resultsOf(open).length) {
    return formError(`We already have an application from ${email} under review. We'll email you once it's reviewed.`);
  }

  const application = await api.post(APPLICATIONS, {
    ...values,
    ...vat,
    email,
    ...(note ? { message: note } : {}),
    ...(expires ? { permit_expires: new Date(expires).toISOString() } : {}),
    ...(accountId ? { account_id: accountId } : {}),
    status: 'new',
  });

  const access = settings?.approval;
  const domain = email.slice(email.lastIndexOf('@') + 1);
  // Domain approval proves nothing by itself: Swell doesn't verify an email at sign-up, so anyone can make an account
  // as name@listed-domain. It applies only to a guest's application for an email with no account yet: approval then
  // creates the account without a password (application-events), and only the mailbox's owner can set one (the
  // store's password reset). A signed-in applicant, or an email that already has an account, waits for review.
  const domainOk = access?.auto_approve === 'domains' && access.auto_approve_domains.includes(domain) && !accountId
    && !resultsOf(await api.get('/accounts', { where: { email }, fields: 'id', limit: 1 })).length;
  const auto = access && (access.auto_approve === 'all' || domainOk);
  if (auto && isObj(application) && application.id) {
    try {
      // the application's `approved` event provisions the account (application-events) and emails the applicant
      await api.put(`${APPLICATIONS}/${application.id}`, { status: 'approved', reviewed_by: 'auto', date_reviewed: new Date().toISOString() });
      return {
        message: message(accountId
          ? 'Your wholesale account is approved. Wholesale prices open for you within a minute.'
          : `Your wholesale account is approved. We've emailed ${email} how to set your password and sign in.`),
      };
    } catch (err) {
      console.error(`wholesale: apply: auto-approval of ${application.id} failed, it waits for review: ${errorText(err)}`);
    }
  }
  return received(email, settings?.approval.review_time ?? 'soon');
}

// The application's tax number, when it's an EU or UK VAT number and the store has its own: checked in VIES (UK
// numbers aren't checked). Null otherwise: the number stays a plain tax number.
async function vatOfApplication(settings: AppSettings | null, taxId: string | undefined): Promise<VatCheck | null> {
  const vat = settings?.vat.vat_number ? vatNumberOf(taxId) : null;
  return vat ? checkVat(vat, settings!.vat.vat_number) : null;
}

// The store's invitation to apply (kind business, from the Wholesale admin): the link went to the invited email, so
// holding it proves the mailbox, and the application is approved at once with the invitation's group (application-events
// then gives the invitation's terms). It works once, for that email: a guest whose email already has an account signs
// in first, so a stranger's account made with the same address can't take the approval.
async function applyByInvite(api: StoreApi, accountId: string | null, link: string, typedEmail: string, fields: Obj, now = Date.now()): Promise<ActionAnswer> {
  const [invite, account] = await Promise.all([readInvite(api, link), accountId ? readAccount(api, accountId) : null]);
  if (!invite || !isBusinessInvite(invite) || invite.status === 'canceled') return formError('This invitation link isn\'t valid. Ask the store for a new one, or apply without it.');
  if (invite.status === 'accepted') return formError('This invitation was already used.');
  if (expired(invite, now)) return formError('This invitation has expired. Ask the store for a new one, or apply without it.');
  const email = oneLine(invite.email, 254).toLowerCase();
  if (account) {
    if (String(account.email ?? '').toLowerCase() !== email) return formError(`This invitation is for ${email}. Sign out, then sign in with that email address to accept it.`);
    if (isApprovedBuyer(account, await companyOfAccount(api, account))) return formError('Your account already orders wholesale.');
  } else {
    if (typedEmail !== email) return refuse({ email: `Use ${email}, the address the invitation was sent to.` });
    if (resultsOf(await api.get('/accounts', { where: { email }, fields: 'id', limit: 1 })).length) {
      return formError(`There's already an account for ${email}. Sign in with it to accept the invitation.`);
    }
  }

  // used first, so a second submit can't approve twice
  const date = new Date(now).toISOString();
  await api.put(`${INVITES}/${invite.id}`, { status: 'accepted', date_accepted: date, ...(accountId ? { account_id: accountId } : {}) });
  const application = {
    ...fields,
    email,
    ...(accountId ? { account_id: accountId } : {}),
    ...(typeof invite.group === 'string' && invite.group ? { group: invite.group } : {}),
    invite_id: String(invite.id),
  };
  // an application already waiting for this email is the one approved
  const open = resultsOf(await api.get(APPLICATIONS, {
    where: { status: 'new', $or: [{ email }, ...(accountId ? [{ account_id: accountId }] : [])] },
    fields: 'id',
    limit: 1,
  }))[0];
  const saved = open ? await api.put(`${APPLICATIONS}/${open.id}`, application) : await api.post(APPLICATIONS, { ...application, status: 'new' });
  const id = isObj(saved) && saved.id ? String(saved.id) : open ? String(open.id) : null;
  if (!id) throw new Error(`wholesale: invitation ${invite.id}: application not saved`);
  // the application's `approved` event provisions the account and company (application-events) and emails the applicant
  await api.put(`${APPLICATIONS}/${id}`, { status: 'approved', reviewed_by: 'invite', date_reviewed: date });
  await api.put(`${INVITES}/${invite.id}`, { application_id: id });
  return {
    // under the block's "Your wholesale account is open"
    message: message(accountId
      ? 'Your wholesale prices show across the store within a minute.'
      : `We've emailed ${email} how to set your password and sign in.`),
  };
}
