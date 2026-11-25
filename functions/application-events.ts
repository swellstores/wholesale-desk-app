// An application became approved (by Approve, by auto-approval, or by setting its status): its account joins the
// wholesale group. The account is the application's (account_id), else the one with its email, else a new one
// (no password: the customer sets one with the store's password reset, as the approval email says).
// Loops: the `approved` event fires only when the status changes to approved, and the application is written back
// (account_id, group) only when those differ.
import { approvalUpdate, readAccount } from './lib/accounts';
import { loadSettings } from './lib/settings';
import { APPLICATIONS, isObj, isRecordId, oneLine, resultsOf, type Obj } from './lib/util';
import { swellPost, swellPut } from './lib/write';

export const config: SwellConfig = {
  description: 'Approved application: the customer account joins the wholesale group with default terms',
  model: {
    events: ['apps/wholesale/applications/application.approved'],
  },
};

const GROUP_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;

export default async function (req: SwellRequest) {
  const application = req.data; // the application as stored now
  if (application.status !== 'approved' || !isRecordId(application.id)) return;

  const settings = await loadSettings(req.swell);
  const email = typeof application.email === 'string' ? application.email.trim().toLowerCase() : '';
  const group = oneLine(application.group, 100) || settings.access.approval_group;
  if (!GROUP_RE.test(group)) {
    console.error(`wholesale: application ${application.id}: "${group}" isn't a customer group id; the account wasn't changed`);
    return;
  }

  let account: Obj | null = isRecordId(application.account_id) ? await readAccount(req.swell, application.account_id) : null;
  if (!account && email) account = resultsOf(await req.swell.get('/accounts', { where: { email }, limit: 1 }))[0] ?? null;
  if (!account) {
    if (!email) {
      console.error(`wholesale: application ${application.id} has no email; no account to approve`);
      return;
    }
    const company = oneLine(application.company, 200);
    const created = await swellPost(req.swell, '/accounts', {
      email,
      first_name: oneLine(application.first_name, 100) || undefined,
      last_name: oneLine(application.last_name, 100) || undefined,
      type: 'business',
      name: company || email, // a business account requires a name
    });
    if (!isObj(created) || !created.id) throw new SwellError(`Account for application ${application.id} not created`);
    account = created;
  }

  const { fields, app } = approvalUpdate(account, application, group, settings);
  await swellPut(req.swell, `/accounts/${account.id}`, { ...fields, ...(Object.keys(app).length ? req.appValues(app) : {}) });

  if (String(application.account_id ?? '') !== String(account.id) || application.group !== group) {
    await swellPut(req.swell, `${APPLICATIONS}/${application.id}`, { account_id: String(account.id), group });
  }
}
