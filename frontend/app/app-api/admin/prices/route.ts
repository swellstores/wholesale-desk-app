import { applyPriceList, priceLists } from "@/lib/admin";
import { adminContext, backendOf, handle, json, readJson } from "@/lib/swell";

export function GET(request: Request) {
  return handle(async () => {
    const { context } = await adminContext(request);
    return json(await priceLists(backendOf(context), context));
  });
}

// {id}: apply that price list
export function POST(request: Request) {
  return handle(async () => {
    const { context } = await adminContext(request);
    const { id } = await readJson<{ id?: string }>(request);
    return json(await applyPriceList(backendOf(context), context, String(id ?? "")));
  });
}
