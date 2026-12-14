import { listAction } from "@/lib/storefront";
import { backendOf, handle, json, readJson, storefrontContext } from "@/lib/swell";

// A buyer's lists: save {id?, name, lines} → {message, reload, rounding} or {errors, problems}; delete {id} →
// {message, reload}; check {id} → the list checked as quick order checks its rows, for the storefront's cart
export function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  return handle(async () => {
    const context = await storefrontContext(request);
    const answer = await listAction(backendOf(context), context, (await params).action, await readJson(request, 32_000));
    // a check answers its problems with the list (200); a refusal is 422
    return json(answer, "errors" in answer && answer.errors && !("entries" in answer) ? 422 : 200);
  });
}
