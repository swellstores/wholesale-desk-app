import { buyerLists } from "@/lib/storefront";
import { backendOf, handle, json, storefrontContext } from "@/lib/swell";

// The saved lists block: the signed-in buyer's company's lists, with their lines
export function GET(request: Request) {
  return handle(async () => {
    const context = await storefrontContext(request);
    return json(await buyerLists(backendOf(context), context));
  });
}
