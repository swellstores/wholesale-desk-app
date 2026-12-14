// An application became approved (by Approve, by auto-approval, or by setting its status): the business becomes a
// company in the customer group, with the applicant's account as its first buyer. Approval gives prices only:
// payment terms are a separate step staff take, with a credit limit.
// The account is the application's (account_id), else the one with its email, else a new one (no password: the
// customer sets one with the store's password reset, as the approval email says). An account already in a company
// keeps it.
// Loops: the `approved` event fires only when the status changes to approved, and the application is written back
// (account_id, group, company_id) only when those differ.
import { accountOnApproval, companyOfAccount, newCompany, readAccount } from './lib/companies';
import { loadSettings, type AppSettings } from './lib/settings';
import { APPLICATIONS, COMPANIES, INVITES, isNum, isObj, isRecordId, oneLine, resultsOf, type Obj } from './lib/util';
import { notifyRep } from './lib/reps';
import { checkVat, vatNumberOf, type VatCheck } from './lib/vat';
import { functionsApi, swellPost, swellPut } from './lib/write';

export const config: SwellConfig = {
  description: 'Approved application: the business becomes a company in the customer group, with the applicant as its first buyer',
  model: {
    events: ['apps/wholesale_desk/applications/application.approved'],
  },
};

export const GROUP_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;

export default async function (req: SwellRequest) {
  const application = req.data; // the application as stored now
  if (application.status !== 'approved' || !isRecordId(application.id)) return;

  const settings = await loadSettings(req.swell);
  const email = typeof application.email === 'string' ? application.email.trim().toLowerCase() : '';
  const group = oneLine(application.group, 100) || settings.approval.approval_group;
  if (!GROUP_RE.test(group)) {
    console.error(`wholesale: application ${application.id}: "${group}" isn't a customer group id; nothing was changed`);
    return;
  }

  let account: Obj | null = isRecordId(application.account_id) ? await readAccount(req.swell, application.account_id) : null;
  if (!account && email) account = resultsOf(await req.swell.get('/accounts', { where: { email }, limit: 1 }))[0] ?? null;
  if (!account) {
    if (!email) {
      console.error(`wholesale: application ${application.id} has no email; no account to approve`);
      return;
    }
    const created = await swellPost(req.swell, '/accounts', {
      email,
      first_name: oneLine(application.first_name, 100) || undefined,
      last_name: oneLine(application.last_name, 100) || undefined,
      type: 'business',
      name: oneLine(application.company, 200) || email, // a business account requires a name
    });
    if (!isObj(created) || !created.id) throw new SwellError(`Account for application ${application.id} not created`);
    account = created;
  }

  let company = await companyOfAccount(req.swell, account);
  if (!company) {
    const created = await swellPost(req.swell, COMPANIES, { ...newCompany(account, application, group), ...(await vatOnApproval(application, settings)) });
    if (!isObj(created) || !created.id) throw new SwellError(`Company for application ${application.id} not created`);
    company = created;
    // the store's invitation can give payment terms with approval; the company guard logs them as the store user's
    if (isRecordId(application.invite_id)) {
      const invite = (await req.swell.get(`${INVITES}/${application.invite_id}`)) as Obj | null;
      const terms = isObj(invite) && isNum(invite.net_days) && invite.net_days > 0 && isNum(invite.credit_limit) && invite.credit_limit >= 0;
      // and the inviting staff member's sales rep becomes the company's, who hears it was accepted
      const rep = isObj(invite) && isRecordId(invite.rep_id) ? { rep_id: String(invite.rep_id) } : {};
      if (terms || rep.rep_id) {
        const saved = await swellPut(req.swell, `${COMPANIES}/${created.id}`, {
          ...(terms ? { net_days: invite!.net_days, credit_limit: invite!.credit_limit } : {}),
          ...rep,
          $user: oneLine(invite!.staff, 100) || 'invite',
        });
        if (isObj(saved) && saved.id) company = saved;
        if (rep.rep_id) {
          const name = [oneLine(application.first_name, 100), oneLine(application.last_name, 100)].filter(Boolean).join(' ');
          await notifyRep(functionsApi(req.swell), company, { kind: 'application', ...(name ? { buyer_name: name } : {}) });
        }
      }
      if (isObj(invite) && !invite.account_id) await swellPut(req.swell, `${INVITES}/${invite.id}`, { account_id: String(account.id) });
    }
  }

  const { fields, app } = accountOnApproval(account, company, application);
  // the company's VAT number on the account too, for Swell's own invoices and checkout
  const vat = typeof company.vat_number === 'string' && company.vat_number && !account.vat_number ? { vat_number: company.vat_number } : {};
  await swellPut(req.swell, `/accounts/${account.id}`, { ...fields, ...vat, ...req.appValues(app) });

  if (String(application.account_id ?? '') !== String(account.id) || application.group !== company.group || String(application.company_id ?? '') !== String(company.id)) {
    await swellPut(req.swell, `${APPLICATIONS}/${application.id}`, { account_id: String(account.id), group: company.group, company_id: String(company.id) });
  }
}

// The application's VAT number, checked again in VIES (if VIES doesn't answer now, the check made when the business
// applied stands)
async function vatOnApproval(application: Obj, settings: AppSettings): Promise<Partial<VatCheck>> {
  const vat = vatNumberOf(application.vat_number);
  if (!vat) return {};
  const applied: VatCheck = {
    vat_number: vat.full,
    vat_status: (['valid', 'invalid', 'unavailable', 'not_checked'] as const).find((x) => x === application.vat_status) ?? 'unavailable',
    vat_name: oneLine(application.vat_name, 200) || null,
    vat_checked_at: typeof application.vat_checked_at === 'string' ? application.vat_checked_at : null,
    vat_consultation: oneLine(application.vat_consultation, 100) || null,
  };
  if (!settings.vat.vat_number) return applied;
  const now = await checkVat(vat, settings.vat.vat_number);
  return now.vat_status === 'unavailable' && applied.vat_status !== 'unavailable' ? applied : now;
}
