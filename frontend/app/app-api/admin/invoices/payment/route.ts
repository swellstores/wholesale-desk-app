import { userOf } from "@/lib/admin";
import { adminContext, backendOf, handle, json, readJson } from "@/lib/swell";
import { recordPayment, settingsOf, type Allocation } from "@/lib/wholesale";

// {allocations: [{order_id, amount}], date: "YYYY-MM-DD", method, reference}: one payment across a company's invoices
export function POST(request: Request) {
  return handle(async () => {
    const { context, user } = await adminContext(request);
    const backend = backendOf(context);
    const body = await readJson<{ allocations?: Allocation[]; date?: string; method?: string; reference?: string }>(request);
    const receipt = await recordPayment(backend, context, {
      allocations: Array.isArray(body.allocations) ? body.allocations : [],
      date: String(body.date ?? ""), method: String(body.method ?? ""), reference: String(body.reference ?? ""),
    }, await settingsOf(backend), userOf(user));
    return json({ receipt });
  });
}
