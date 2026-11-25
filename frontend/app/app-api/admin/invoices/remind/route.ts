import { remindNow } from "@/lib/admin";
import { adminContext, backendOf, handle, json, readJson } from "@/lib/swell";

export function POST(request: Request) {
  return handle(async () => {
    const { context } = await adminContext(request);
    const { order_id } = await readJson<{ order_id?: string }>(request);
    return json(await remindNow(backendOf(context), context, String(order_id ?? "")));
  });
}
