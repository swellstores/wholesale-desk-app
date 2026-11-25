import { getCompany, updateCompany, userOf } from "@/lib/admin";
import { adminContext, backendOf, handle, json, readJson } from "@/lib/swell";

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { context } = await adminContext(request);
    return json(await getCompany(backendOf(context), context, (await params).id));
  });
}

// Terms {net_days, credit_limit}, holds, group, exemption, certificate, notes. The app's company-guard refuses rule
// breaks (terms without a limit, exemption without a certificate) and logs each change with the store user.
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { context, user } = await adminContext(request);
    return json(await updateCompany(backendOf(context), context, (await params).id, await readJson(request), userOf(user)));
  });
}
