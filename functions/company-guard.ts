// Every company write (before:company.created / before:company.updated): refuses one that breaks a rule (terms
// without a credit limit, tax exemption without a certificate), stamps when terms are first given, and appends the
// change log. The Wholesale admin names the store user in `$user`; other writes are logged as "dashboard".
import { changeLog, merged, ruleProblem } from './lib/company-rules';
import { isObj, oneLine } from './lib/util';

export const config: SwellConfig = {
  description: 'Company rules: terms need a credit limit, exemption needs a certificate; logs changes',
  model: {
    events: ['apps/wholesale_desk/companies/before:company.created', 'apps/wholesale_desk/companies/before:company.updated'],
  },
};

export default async function (req: SwellRequest) {
  const data = req.data;
  const problem = ruleProblem(merged(data));
  if (problem) throw req.reject('wholesale_company_rule', problem, { status: 400 });

  const user = oneLine(data.$user, 100) || 'dashboard';
  const { log, granted } = changeLog(data, user);
  if (!log.length && !Object.keys(granted).length) return;
  const before = isObj(data.$record) && Array.isArray(data.$record.log) ? data.$record.log : [];
  return { ...granted, ...(log.length ? { log: [...before, ...log].slice(-200) } : {}) };
}
