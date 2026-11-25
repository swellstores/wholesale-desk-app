// The printable invoice for an order on terms: number, dates, PO, quote, lines, taxes, totals, what's still owed,
// due date, remit-to and How to pay. Plain HTML with its own styles, readable on a phone and printable (or saved as
// PDF from the browser). It isn't a legal e-invoice: those come from the store's accounting app.
import type { Obj } from "./wholesale";

const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export interface InvoiceView {
  store: { name: string; remit_to: string; how_to_pay: string };
  invoice_number: string;
  order: Obj;
  company: string;
  po_number: string | null;
  quote_number: string | null;
  date_due: string | null;
  owed: number;
  paid: boolean;
}

export function invoiceHtml(v: InvoiceView): string {
  const currency = v.order.currency || "USD";
  const fmt = (n: unknown) => {
    const x = typeof n === "number" && Number.isFinite(n) ? n : 0;
    try {
      return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(x);
    } catch {
      return x.toFixed(2);
    }
  };
  const date = (iso: unknown) => (typeof iso === "string" && iso ? new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(new Date(iso)) : "");
  const items: Obj[] = Array.isArray(v.order.items) ? v.order.items : [];
  const billing = v.order.billing && typeof v.order.billing === "object" ? v.order.billing : {};
  const billTo = [billing.name, billing.address1, billing.address2, [billing.city, billing.state, billing.zip].filter(Boolean).join(" "), billing.country].filter(Boolean);
  const rows = items
    .map((it) => `<tr><td>${esc(it.product_name)}${it.variant_name ? ` – ${esc(it.variant_name)}` : ""}${it.sku ? `<br><small>${esc(it.sku)}</small>` : ""}</td><td class="num">${esc(it.quantity)}</td><td class="num">${fmt(it.price)}</td><td class="num">${fmt(it.price_total ?? (Number(it.price) || 0) * (Number(it.quantity) || 0))}</td></tr>`)
    .join("");
  const total = (label: string, n: unknown, strong = false) =>
    typeof n === "number" && (n !== 0 || strong) ? `<tr><td colspan="3" class="num">${strong ? "<strong>" : ""}${esc(label)}${strong ? "</strong>" : ""}</td><td class="num">${strong ? "<strong>" : ""}${fmt(n)}${strong ? "</strong>" : ""}</td></tr>` : "";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Invoice ${esc(v.invoice_number)} – ${esc(v.store.name)}</title>
<style>
body{margin:0;background:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;color:#111;font-size:14px;line-height:1.5}
.invoice{max-width:800px;margin:24px auto;padding:32px 24px;background:#fff;border-radius:8px;display:grid;gap:24px}
h1{margin:0;font-size:24px}.meta{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px}
.label{color:#555;font-size:12px;text-transform:uppercase;letter-spacing:.03em}.pre{white-space:pre-line}
table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #ddd;vertical-align:top}
.num{text-align:right;font-variant-numeric:tabular-nums}.status{font-weight:600}.due{font-size:18px}
.actions button{font:inherit;padding:8px 16px;border-radius:6px;border:1px solid #111;background:#111;color:#fff;cursor:pointer}
.note{color:#555;font-size:12px}
@media print{body{background:#fff}.invoice{margin:0;padding:0}.actions{display:none}}
</style></head><body>
<main class="invoice">
  <div class="meta">
    <div><h1>Invoice ${esc(v.invoice_number)}</h1><div>${esc(v.store.name)}</div></div>
    <div class="num"><div class="label">Status</div><div class="status">${v.paid || v.owed <= 0 ? "Paid" : v.date_due && Date.parse(v.date_due) < Date.now() ? "Overdue" : "Open"}</div></div>
  </div>
  <div class="meta">
    <div><div class="label">Bill to</div><div>${esc(v.company)}</div>${billTo.map((l) => `<div>${esc(l)}</div>`).join("")}</div>
    <div><div class="label">Order</div><div>${esc(v.order.number)} · ${date(v.order.date_created)}</div>
      ${v.po_number ? `<div class="label" style="margin-top:8px">PO number</div><div>${esc(v.po_number)}</div>` : ""}
      ${v.quote_number ? `<div class="label" style="margin-top:8px">Quote</div><div>${esc(v.quote_number)}</div>` : ""}</div>
    <div><div class="label">Due</div><div class="due">${esc(date(v.date_due))}</div>
      <div class="label" style="margin-top:8px">Amount due</div><div class="due">${fmt(v.owed)}</div></div>
  </div>
  <table><thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Price</th><th class="num">Total</th></tr></thead>
  <tbody>${rows}</tbody>
  <tfoot>${total("Subtotal", v.order.sub_total, true)}${total("Discounts", typeof v.order.discount_total === "number" ? -v.order.discount_total : 0)}${total("Shipping", v.order.shipment_total)}${total("Tax", v.order.tax_total)}${total("Total", v.order.grand_total, true)}${total("Paid", v.order.payment_total)}${total("Amount due", v.owed, true)}</tfoot></table>
  <div class="meta">
    ${v.store.remit_to ? `<div><div class="label">Remit to</div><div class="pre">${esc(v.store.remit_to)}</div></div>` : ""}
    ${v.store.how_to_pay ? `<div><div class="label">How to pay</div><div class="pre">${esc(v.store.how_to_pay)}</div></div>` : ""}
  </div>
  <div class="actions"><button type="button" onclick="window.print()">Print or save as PDF</button></div>
  <p class="note">Please include the invoice number with your payment.</p>
</main></body></html>`;
}
