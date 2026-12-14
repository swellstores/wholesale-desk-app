import { productGrid } from "@/lib/storefront";
import { backendOf, handle, json, storefrontContext } from "@/lib/swell";

// The bulk order grid: ?product=<id> → the product's variant options and variants, or {available: false}
export function GET(request: Request) {
  return handle(async () => {
    const context = await storefrontContext(request);
    return json(await productGrid(backendOf(context), context, new URL(request.url).searchParams.get("product")));
  });
}
