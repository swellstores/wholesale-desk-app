import { quoteAction } from "@/lib/storefront";
import { backendOf, handle, json, readJson, storefrontContext } from "@/lib/swell";

// accept {quote} or decline {quote, reason}: → {message, reload} or {errors}
export function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  return handle(async () => {
    const context = await storefrontContext(request);
    const answer = await quoteAction(backendOf(context), context, (await params).action, await readJson(request, 8_000));
    return json(answer, answer.errors ? 422 : 200);
  });
}
