import { buyerQuotes } from "@/lib/storefront";
import { backendOf, handle, json, storefrontContext } from "@/lib/swell";

// The signed-in customer's quotes
export function GET(request: Request) {
  return handle(async () => {
    const context = await storefrontContext(request);
    return json(await buyerQuotes(backendOf(context), context));
  });
}
