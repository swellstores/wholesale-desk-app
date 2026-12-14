import { productPrices, saveWhoCanBuy } from "@/lib/admin";
import { adminContext, backendOf, handle, json, readJson } from "@/lib/swell";

// The product page's Trade prices tab
export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { context } = await adminContext(request);
    return json(await productPrices(backendOf(context), context, (await params).id));
  });
}

// Who can buy it: {groups: []} for everyone, or the customer groups it's limited to
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { context } = await adminContext(request);
    return json(await saveWhoCanBuy(backendOf(context), (await params).id, await readJson(request)));
  });
}
