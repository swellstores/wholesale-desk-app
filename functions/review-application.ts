// Record actions Approve and Decline on an application (content/applications.json, shown while it's new). Approving
// sets the status, which fires the application's `approved` event: application-events then makes the company and
// its first buyer, and the Wholesale application approved email goes out. Approval gives prices only. Declining sends the declined email;
// with credit decision notices on, it needs reasons, the email adds the ECOA notice and the decision is kept.
import { DECLINE_REASONS_NEEDED, decisionRecord, ecoaNotice } from './lib/credit-decisions';
import { loadSettings } from './lib/settings';
import { APPLICATIONS, CREDIT_DECISIONS, errorText, isObj, isRecordId, multiLine, oneLine } from './lib/util';
import { swellPost, swellPut } from './lib/write';

export const config: SwellConfig = {
  description: 'Approve or decline a wholesale application',
  action: true,
};

const GROUP_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;

// a thrown 400 shows in the dashboard as an error, a returned message as a notice
function fail(message: string, status = 400): never {
  throw new SwellError(message, { status });
}

export default async function (req: SwellRequest) {
  const action = req.data.$action;
  if (action?.id !== 'approve' && action?.id !== 'decline') fail('This action isn\'t one of Approve or Decline.');
  const id = action.record_id;
  if (!isRecordId(id)) fail('Open an application to review it.');

  const application = await req.swell.get(`${APPLICATIONS}/${id}`);
  if (!isObj(application) || !application.id) fail('This application doesn\'t exist any more.', 404);
  if (application.status !== 'new') fail(`This application was already ${String(application.status)}.`);
  const company = oneLine(application.company, 200) || 'the applicant';
  const reviewed = { reviewed_by: oneLine(action.user_id, 100) || 'admin', date_reviewed: new Date().toISOString() };

  if (action.id === 'approve') {
    const group = oneLine(req.data.group, 100) || (await loadSettings(req.swell)).approval.approval_group;
    if (!GROUP_RE.test(group)) fail('Enter a customer group ID: letters, digits, dashes and underscores.');
    await swellPut(req.swell, `${APPLICATIONS}/${id}`, { status: 'approved', group, ...reviewed });
    return { message: `Approved ${company}. They join the ${group} group with its prices and get an email with how to sign in. Give them payment terms in Apps › Wholesale.` };
  }

  const reason = multiLine(req.data.decline_reason, 1000);
  const { terms } = await loadSettings(req.swell);
  if (terms.credit_notices && !reason) fail(DECLINE_REASONS_NEEDED);
  const notice = terms.credit_notices ? { credit_notice: ecoaNotice(terms.credit_notice_agency) } : {};
  await swellPut(req.swell, `${APPLICATIONS}/${id}`, { status: 'declined', ...reviewed, ...(reason ? { decline_reason: reason } : {}), ...notice });
  if (terms.credit_notices) {
    await swellPost(req.swell, CREDIT_DECISIONS, decisionRecord({
      kind: 'application_declined', application_id: String(id), business: oneLine(application.company, 200), email: oneLine(application.email, 254),
      reasons: reason, user: reviewed.reviewed_by, agency: terms.credit_notice_agency,
    })).catch((err: unknown) => console.error(`wholesale: application ${id}: credit decision not kept: ${errorText(err)}`));
  }
  return { message: `Declined ${company}. They'll get an email${reason ? ' with your reason' : ''}.` };
}
