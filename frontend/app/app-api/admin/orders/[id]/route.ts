import { orderSummary } from "@/lib/admin";
import { adminContext, backendOf, handle, json } from "@/lib/swell";

// The order page's Wholesale card
export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { context } = await adminContext(request);
    return json(await orderSummary(backendOf(context), context, (await params).id));
  });
}
