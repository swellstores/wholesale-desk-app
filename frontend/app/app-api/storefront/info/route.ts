import { wholesaleInfo } from "@/lib/storefront";
import { backendOf, handle, json, storefrontContext } from "@/lib/swell";

// The Wholesale info block: the store's wholesale terms summary, and whether the shopper is approved or under review
export function GET(request: Request) {
  return handle(async () => {
    const context = await storefrontContext(request);
    return json(await wholesaleInfo(backendOf(context), context));
  });
}
