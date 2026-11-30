// Storefront action "apply" (swell.json storefront.actions, requires: none): a business applies for a wholesale
// account. The logic is shared with the application block's route (lib/apply.ts).
import { NOT_AVAILABLE, readCall, storefrontAccountId, type ActionAnswer } from './lib/bridge';
import { submitApplication } from './lib/apply';
import { functionsApi } from './lib/write';

export const config: SwellConfig = {
  description: 'Storefront action: apply for a wholesale account',
  route: {
    methods: ['post'],
    public: true,
  },
};

export async function post(req: SwellRequest): Promise<ActionAnswer> {
  const call = readCall(req, 'action', 'apply');
  if (!call) return NOT_AVAILABLE;
  return submitApplication(functionsApi(req.swell), storefrontAccountId(req as SwellRequest & { swellContext?: unknown }), call.input);
}
