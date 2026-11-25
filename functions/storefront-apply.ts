// Storefront action "apply" (swell.json storefront.actions, requires: none): a business applies for a wholesale
// account. The gate never blocks its own app's apply form (bridge-spec §4.1), so guests and non-members can apply.
// The route is public and the body untrusted: every field is checked again here.
import { formError, message, NOT_AVAILABLE, readCall, refuse, storefrontAccountId, type ActionAnswer } from './lib/bridge';
import { loadSettings } from './lib/settings';
import { APPLICATIONS, errorText, isObj, multiLine, oneLine, resultsOf } from './lib/util';
import { swellPost, swellPut } from './lib/write';

export const config: SwellConfig = {
  description: 'Storefront action: apply for a wholesale account',
  route: {
    methods: ['post'],
    public: true,
  },
};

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
];
const EMAIL_RE = /^[^\s@%]+@[^\s@]+\.[^\s@]+$/;

const received = (email: string): ActionAnswer => ({
  message: message(`Thanks, we've received your application. We'll email you at ${email} once it's reviewed.`),
});

export async function post(req: SwellRequest): Promise<ActionAnswer> {
  const call = readCall(req, 'action', 'apply');
  if (!call) return NOT_AVAILABLE;
  const { input } = call;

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
  if (Object.keys(errors).length) return refuse(errors);

  // The honeypot: people never see this field and bots fill it in. Answer as for a real application; store nothing.
  if (oneLine(input.nickname, 100)) return received(typedEmail);

  // A signed-in applicant's application belongs to their account, under the account's email
  const accountId = storefrontAccountId(req as SwellRequest & { swellContext?: unknown });
  const [account, settings] = await Promise.all([
    accountId ? req.swell.get(`/accounts/${encodeURIComponent(accountId)}`, { fields: 'id,email' }) : null,
    // without settings, the application simply waits for review
    loadSettings(req.swell).catch((err) => {
      console.error(`wholesale: apply: settings not read: ${errorText(err)}`);
      return null;
    }),
  ]);
  const accountEmail = isObj(account) && typeof account.email === 'string' ? account.email.trim().toLowerCase() : '';
  const email = accountEmail || typedEmail;

  const open = await req.swell.get(APPLICATIONS, {
    where: { status: 'new', $or: [{ email }, ...(accountId ? [{ account_id: accountId }] : [])] },
    fields: 'id',
    limit: 1,
  });
  if (resultsOf(open).length) {
    return formError(`We already have an application from ${email} under review. We'll email you once it's reviewed.`);
  }

  const application = await swellPost(req.swell, APPLICATIONS, {
    ...values,
    email,
    ...(note ? { message: note } : {}),
    ...(accountId ? { account_id: accountId } : {}),
    status: 'new',
  });

  const access = settings?.access;
  const domain = email.slice(email.lastIndexOf('@') + 1);
  // Domain approval proves nothing by itself: Swell doesn't verify an email at sign-up, so anyone can make an account
  // as name@listed-domain. It applies only to a guest's application for an email with no account yet: approval then
  // creates the account without a password (application-events), and only the mailbox's owner can set one (the
  // store's password reset). A signed-in applicant, or an email that already has an account, waits for review.
  const domainOk = access?.auto_approve === 'domains' && access.auto_approve_domains.includes(domain) && !accountId
    && !resultsOf(await req.swell.get('/accounts', { where: { email }, fields: 'id', limit: 1 })).length;
  const auto = access && (access.auto_approve === 'all' || domainOk);
  if (auto && isObj(application) && application.id) {
    try {
      // the application's `approved` event provisions the account (application-events) and emails the applicant
      await swellPut(req.swell, `${APPLICATIONS}/${application.id}`, { status: 'approved', reviewed_by: 'auto', date_reviewed: new Date().toISOString() });
      return {
        message: message(accountId
          ? 'Your wholesale account is approved. Wholesale prices and ordering open for you within a minute.'
          : `Your wholesale account is approved. Sign in with ${email} to start ordering. No password yet? Choose "Forgot password" on the sign-in page to set one.`),
      };
    } catch (err) {
      console.error(`wholesale: apply: auto-approval of ${application.id} failed, it waits for review: ${errorText(err)}`);
    }
  }
  return received(email);
}
