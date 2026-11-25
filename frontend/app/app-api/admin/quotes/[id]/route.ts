import { getQuote, priceQuote } from "@/lib/admin";
import { adminContext, backendOf, handle, json, readJson } from "@/lib/swell";

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { context } = await adminContext(request);
    return json(await getQuote(backendOf(context), context, (await params).id));
  });
}

// {prices: [number|null per line], percent_off?, reply?, date_expires?: "YYYY-MM-DD", send?: boolean}
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { context } = await adminContext(request);
    return json(await priceQuote(backendOf(context), context, (await params).id, await readJson(request)));
  });
}
