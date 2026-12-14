// Storefront data source "company" (scope: account, not cached: its forms change it) and the actions that change it:
// "invite_member", "remove_member" and "save_location" (requires: account, the company's admins only). The data is the
// signed-in buyer's company: its buyers, open invitations (admins only) and ship-to locations. A guest and a customer
// who isn't an approved buyer get {approved: false}; the actions refuse them.
import { NOT_AVAILABLE, readCall, storefrontAccountId, type ActionAnswer } from './lib/bridge';
import { buyerFor, isRefusal } from './lib/companies';
import { companyData, inviteMember, removeMember, saveLocation, type CompanyData } from './lib/members';
import { functionsApi } from './lib/write';

export const config: SwellConfig = {
  description: 'Storefront data and actions: the signed-in buyer\'s company, its buyers, invitations and locations',
  route: {
    methods: ['post'],
    public: true,
  },
};

const ACTIONS = { invite_member: inviteMember, remove_member: removeMember, save_location: saveLocation } as const;

export async function post(req: SwellRequest): Promise<CompanyData | { approved: false } | ActionAnswer> {
  const accountId = storefrontAccountId(req as SwellRequest & { swellContext?: unknown });
  if (readCall(req, 'data', 'company')) {
    const buyer = await buyerFor(req.swell, accountId);
    if (isRefusal(buyer)) return { approved: false };
    const store = await req.swell.get('/settings/store').catch(() => null);
    return companyData(req.swell, buyer, store);
  }
  for (const [id, act] of Object.entries(ACTIONS)) {
    const call = readCall(req, 'action', id);
    if (!call) continue;
    const buyer = await buyerFor(req.swell, accountId);
    if (isRefusal(buyer)) return buyer;
    return act(functionsApi(req.swell), buyer, call.input);
  }
  return NOT_AVAILABLE;
}
