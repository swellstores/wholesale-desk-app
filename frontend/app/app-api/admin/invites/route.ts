import { inviteBusinesses, listInvites, userOf } from "@/lib/admin";
import { adminContext, backendOf, handle, json, readJson } from "@/lib/swell";

// ?search=&page=: the store's invitations, newest first, and what the invitation form needs
export function GET(request: Request) {
  return handle(async () => {
    const { context } = await adminContext(request);
    return json(await listInvites(backendOf(context), context, new URL(request.url).searchParams));
  });
}

// {rows: [{email, company?, first_name?, last_name?, group?, net_days?, credit_limit?}], check?}: check: only the problems
export function POST(request: Request) {
  return handle(async () => {
    const { context, user } = await adminContext(request);
    return json(await inviteBusinesses(backendOf(context), context, await readJson(request, 256_000), userOf(user)));
  });
}
