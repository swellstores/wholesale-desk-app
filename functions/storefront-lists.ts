// Storefront data source "lists" (scope: account, not cached: its forms change it) and the actions that change and
// use them: "save_list", "delete_list" and "add_list" (requires: account). Lists belong to the signed-in buyer's
// company; every buyer in it can use and change them. A guest and a customer who isn't an approved buyer get
// {approved: false}; the actions refuse them.
import { NOT_AVAILABLE, readCall, storefrontAccountId, type ActionAnswer } from './lib/bridge';
import { buyerFor, isRefusal } from './lib/companies';
import { addList, asAction, deleteList, listsData, saveList, type ListsData } from './lib/lists';
import { functionsApi } from './lib/write';

export const config: SwellConfig = {
  description: 'Storefront data and actions: the signed-in buyer\'s company\'s saved lists',
  route: {
    methods: ['post'],
    public: true,
  },
};

const ACTIONS = {
  save_list: async (...a: Parameters<typeof saveList>) => asAction(await saveList(...a)),
  delete_list: deleteList,
  add_list: addList,
} as const;

export async function post(req: SwellRequest): Promise<ListsData | { approved: false } | ActionAnswer> {
  const accountId = storefrontAccountId(req as SwellRequest & { swellContext?: unknown });
  if (readCall(req, 'data', 'lists')) {
    const buyer = await buyerFor(req.swell, accountId);
    if (isRefusal(buyer)) return { approved: false };
    return listsData(req.swell, buyer, false);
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
