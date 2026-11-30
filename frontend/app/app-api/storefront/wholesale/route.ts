import { wholesaleState } from "@/lib/storefront";
import { backendOf, handle, json, storefrontContext } from "@/lib/swell";

// The application block's state for this shopper: never cached, since it depends on who is signed in
export function GET(request: Request) {
  return handle(async () => {
    const context = await storefrontContext(request);
    return json(await wholesaleState(backendOf(context), context));
  });
}
