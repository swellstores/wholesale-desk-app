import { listReps, saveRep, userOf } from "@/lib/admin";
import { adminContext, backendOf, handle, json, readJson } from "@/lib/swell";

// The store's sales reps, by name
export function GET(request: Request) {
  return handle(async () => {
    const { context, user } = await adminContext(request);
    return json(await listReps(backendOf(context), context, userOf(user)));
  });
}

// {name, email, phone}: a new rep
export function POST(request: Request) {
  return handle(async () => {
    const { context, user } = await adminContext(request);
    return json(await saveRep(backendOf(context), context, null, await readJson(request), userOf(user)));
  });
}
