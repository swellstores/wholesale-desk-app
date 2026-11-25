import { listApplications, reviewApplications, userOf } from "@/lib/admin";
import { adminContext, backendOf, handle, json, readJson } from "@/lib/swell";

export function GET(request: Request) {
  return handle(async () => {
    const { context } = await adminContext(request);
    return json(await listApplications(backendOf(context), context, new URL(request.url).searchParams));
  });
}

// {ids, action: "approve" | "decline", group?, reason?}: one or many applications
export function POST(request: Request) {
  return handle(async () => {
    const { context, user } = await adminContext(request);
    return json(await reviewApplications(backendOf(context), context, await readJson(request), userOf(user)));
  });
}
