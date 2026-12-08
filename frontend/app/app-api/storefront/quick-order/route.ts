import { quickOrderCheck } from "@/lib/storefront";
import { backendOf, handle, json, readJson, storefrontContext } from "@/lib/swell";

// Quick order rows and a pasted list, {sku_1, qty_1, …, lines} → each SKU's product or problem and the lines that can
// be added; {errors} for anyone who isn't an approved buyer
export function POST(request: Request) {
  return handle(async () => {
    const context = await storefrontContext(request);
    const answer = await quickOrderCheck(backendOf(context), context, await readJson(request, 32_000));
    return json(answer, "errors" in answer && !("entries" in answer) ? 422 : 200);
  });
}
