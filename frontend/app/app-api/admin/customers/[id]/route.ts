import { customerSummary } from "@/lib/admin";
import { adminContext, backendOf, handle, json } from "@/lib/swell";

// The customer page's Wholesale tab
export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { context } = await adminContext(request);
    return json(await customerSummary(backendOf(context), context, (await params).id));
  });
}
