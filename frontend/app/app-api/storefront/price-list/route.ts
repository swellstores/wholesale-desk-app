import { buyerPriceList } from "@/lib/storefront";
import { backendOf, handle, json, storefrontContext } from "@/lib/swell";

// The approved buyer's price list as CSV; anyone else gets why not (403)
export function GET(request: Request) {
  return handle(async () => {
    const context = await storefrontContext(request);
    const answer = await buyerPriceList(backendOf(context), context);
    if (!("csv" in answer)) return json({ error: answer.errors?._form ?? "Sign in to your account first." }, 403);
    return new Response(answer.csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="price-list.csv"',
        "Cache-Control": "private, no-store",
      },
    });
  });
}
