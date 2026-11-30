import { buyerTerms } from "@/lib/storefront";
import { backendOf, handle, json, storefrontContext } from "@/lib/swell";

// The signed-in buyer's payment terms and open invoices
export function GET(request: Request) {
  return handle(async () => {
    const context = await storefrontContext(request);
    return json(await buyerTerms(backendOf(context), context));
  });
}
