// After a company changes: its buyers' accounts are in the company's customer group (the group gives them its prices
// and tax class). Idempotent: only accounts in another group are written, so a group change reaches every buyer and
// any other update writes nothing.
import { COMPANIES, errorText, isObj, isRecordId, mapLimit, resultsOf } from './lib/util';
import { swellPut } from './lib/write';

export const config: SwellConfig = {
  description: 'A company changed: its buyers are moved to its customer group when they aren\'t in it',
  model: {
    events: ['apps/wholesale_desk/companies/company.updated'],
  },
};

export default async function (req: SwellRequest) {
  if (!isRecordId(req.data?.id)) return;
  const company = await req.swell.get(`${COMPANIES}/${req.data.id}`);
  if (!isObj(company) || typeof company.group !== 'string' || !company.group) return;
  const ids = Array.isArray(company.member_ids) ? company.member_ids.map(String).filter(isRecordId) : [];
  if (!ids.length) return;
  const accounts = resultsOf(await req.swell.get('/accounts', { where: { id: { $in: ids } }, fields: 'id,group', limit: ids.length }));
  const moving = accounts.filter((a) => a.group !== company.group);
  await mapLimit(moving, 5, async (a) => {
    try {
      await swellPut(req.swell, `/accounts/${a.id}`, { group: company.group });
    } catch (err) {
      console.error(`wholesale: company ${company.id}: account ${a.id} not moved to ${company.group}: ${errorText(err)}`);
    }
  });
}
