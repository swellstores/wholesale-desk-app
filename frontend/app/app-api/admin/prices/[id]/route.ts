import { getPriceList, savePriceList } from "@/lib/admin";
import { adminContext, backendOf, handle, json, readJson } from "@/lib/swell";

// a price list ("new": none yet), the store's customer groups and the groups other price lists have
export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { context } = await adminContext(request);
    return json(await getPriceList(backendOf(context), context, (await params).id));
  });
}

// {name, group, discount_percent, rounding, overrides: [{sku, price, quantity_min?}]}: create ("new") or save it
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { context } = await adminContext(request);
    return json(await savePriceList(backendOf(context), context, (await params).id, await readJson(request, 300_000)));
  });
}
