import { changeInvite, userOf } from "@/lib/admin";
import { adminContext, backendOf, handle, json, readJson } from "@/lib/swell";

// {action: "cancel" | "resend"}
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { context, user } = await adminContext(request);
    return json(await changeInvite(backendOf(context), context, (await params).id, await readJson(request), userOf(user)));
  });
}
