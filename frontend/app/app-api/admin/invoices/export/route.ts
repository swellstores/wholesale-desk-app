import { csv, listInvoices } from "@/lib/admin";
import { adminContext, backendOf, handle } from "@/lib/swell";

// Open invoices on terms as CSV
export function GET(request: Request) {
  return handle(async () => {
    const { context } = await adminContext(request);
    const { results } = await listInvoices(backendOf(context), context, new URL(request.url).searchParams);
    const body = csv([
      ["Invoice", "Order", "Company", "PO number", "Ordered", "Due", "Days late", "Owed", "Currency"],
      ...results.map((r) => [r.invoice_number, r.number, r.company, r.po_number, r.date_created?.slice(0, 10), r.date_due?.slice(0, 10), r.days_late, r.owed, r.currency]),
    ]);
    return new Response(body, {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=\"invoices-on-terms.csv\"", "Cache-Control": "private, no-store" },
    });
  });
}
