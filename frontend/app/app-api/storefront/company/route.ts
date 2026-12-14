import { buyerCompany } from "@/lib/storefront";
import { backendOf, handle, json, storefrontContext } from "@/lib/swell";

// The company block: the signed-in buyer's company, its buyers, invitations and locations
export function GET(request: Request) {
  return handle(async () => {
    const context = await storefrontContext(request);
    return json(await buyerCompany(backendOf(context), context));
  });
}
