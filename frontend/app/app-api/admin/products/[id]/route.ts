import { productPrices } from "@/lib/admin";
import { adminContext, backendOf, handle, json } from "@/lib/swell";

// The product page's Trade prices tab
export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { context } = await adminContext(request);
    return json(await productPrices(backendOf(context), context, (await params).id));
  });
}
