import { SwellError } from "@swell/apps-sdk";
import { invoiceHtml } from "@/lib/invoice-page";
import { backendOf, storefrontContext } from "@/lib/swell";
import {
  ID, dueAfterShipping, invoiceKey, invoiceNumberOf, isObj, owed, pathsOf, settingsOf, verifyInvoiceToken, wholesaleOf, type Obj,
} from "@/lib/wholesale";

const page = (status: number, title: string, text: string) =>
  new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title></head><body style="font-family:system-ui,sans-serif;max-width:560px;margin:48px auto;padding:0 16px"><h1 style="font-size:20px">${title}</h1><p>${text}</p></body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } },
  );

// The printable invoice, through the storefront's app proxy (/.swell/apps/wholesale_desk/invoice/<order>?t=<token>).
// It opens with a valid signed link (from the account page or a reminder email), or for a signed-in buyer of the
// order's company. Never cached; never indexed.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const context = await storefrontContext(request);
    const { id } = await params;
    if (!ID.test(id)) return page(404, "Invoice not found", "This link doesn't match an invoice.");
    const backend = backendOf(context);
    const paths = pathsOf(context);
    const order = (await backend.get(`/orders/${id}`)) as Obj | null;
    if (!isObj(order) || !order.id || wholesaleOf(order, context.appId).terms !== true) return page(404, "Invoice not found", "This link doesn't match an invoice.");
    const w = wholesaleOf(order, context.appId);

    const token = new URL(request.url).searchParams.get("t");
    const key = token ? await invoiceKey(backend, paths) : null;
    let allowed = Boolean(key && (await verifyInvoiceToken(key, id, token)));
    if (!allowed && context.accountId && typeof w.company_id === "string" && ID.test(w.company_id)) {
      const company = (await backend.get(`${paths.companies}/${w.company_id}`, { fields: "id,member_ids" })) as Obj | null;
      allowed = Boolean(isObj(company) && Array.isArray(company.member_ids) && company.member_ids.map(String).includes(String(context.accountId)));
    }
    if (!allowed) return page(403, "Sign in to see this invoice", "This invoice link has expired or isn't valid. Sign in to your account to see your invoices, or ask the store for a new link.");

    const [settings, company, store] = await Promise.all([
      settingsOf(backend),
      typeof w.company_id === "string" && ID.test(w.company_id) ? backend.get(`${paths.companies}/${w.company_id}`, { fields: "name,vat_number" }) : null,
      backend.get("/settings/store").catch(() => null),
    ]);
    const name = (isObj(store) && (store.name || (isObj(store.store) && store.store.name))) || "";
    return new Response(
      invoiceHtml({
        store: { name: String(name), remit_to: settings.remit_to, how_to_pay: settings.how_to_pay, vat_number: settings.vat_number },
        invoice_number: invoiceNumberOf(order, context.appId, settings.invoice_prefix),
        order,
        company: isObj(company) && company.name ? String(company.name) : String(order.billing?.name ?? ""),
        po_number: typeof w.po_number === "string" ? w.po_number : null,
        quote_number: typeof w.quote_number === "string" ? w.quote_number : null,
        date_due: typeof w.date_due === "string" ? w.date_due : null,
        due_after_shipping: dueAfterShipping(w),
        owed: owed(order),
        paid: order.paid === true,
        // the number the order was sold under, else the company's
        vat_number: typeof w.vat_number === "string" && w.vat_number ? w.vat_number : isObj(company) && typeof company.vat_number === "string" && company.vat_number ? company.vat_number : null,
        reverse_charge: w.reverse_charge === true,
      }),
      { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } },
    );
  } catch (error) {
    if (error instanceof SwellError && error.status && error.status < 500) return page(error.status, "Invoice unavailable", "Open this invoice from your account page or the link in your email.");
    console.error(error);
    return page(500, "Something went wrong", "Please try again in a minute.");
  }
}
