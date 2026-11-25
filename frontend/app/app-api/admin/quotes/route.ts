import { listQuotes, newQuote } from "@/lib/admin";
import { adminContext, backendOf, handle, json, readJson } from "@/lib/swell";

export function GET(request: Request) {
  return handle(async () => {
    const { context } = await adminContext(request);
    return json(await listQuotes(backendOf(context), context, new URL(request.url).searchParams));
  });
}

// A new quote for a company: {company_id, lines: [{sku, quantity}], po_number?}
export function POST(request: Request) {
  return handle(async () => {
    const { context } = await adminContext(request);
    return json(await newQuote(backendOf(context), context, await readJson(request)));
  });
}
