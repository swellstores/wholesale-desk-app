// The printable invoice for an order on terms: number, dates, PO, quote, lines, taxes, totals, what's still owed,
// due date, remit-to and How to pay. Plain HTML with its own styles, readable on a phone and printable (or saved as
// PDF from the browser). It isn't a legal e-invoice: those come from the store's accounting app.
import type { Obj } from "./wholesale";

const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// The invoice and statement pages' styles
export const PAGE_CSS = `*{box-sizing:border-box}
body{margin:0;background:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;color:#14161f;font-size:14px;line-height:1.5;-webkit-font-smoothing:antialiased}
.invoice{max-width:820px;margin:32px auto;padding:40px;background:#fff;border:1px solid #e4e6eb;border-radius:12px;display:grid;gap:28px}
.top{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start;justify-content:space-between}
.store{font-size:14px;font-weight:600;color:#5b6272}
.store-vat{font-size:12px;color:#5b6272}
h1{margin:2px 0 0;font-size:26px;line-height:1.2;letter-spacing:-.01em}
.actions button{font:inherit;font-weight:600;min-height:40px;padding:0 16px;border-radius:8px;border:1px solid #14161f;background:#14161f;color:#fff;cursor:pointer}
.actions button:hover{background:#2b2f3d}
.actions button:focus-visible{outline:2px solid #3b63f6;outline-offset:2px}
.summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:16px 24px;align-items:center;padding:18px 20px;border:1px solid #e4e6eb;border-radius:10px;background:#f8f9fb}
.summary .big{font-size:20px;font-weight:650;font-variant-numeric:tabular-nums;line-height:1.3}
.summary .state{justify-self:end;text-align:right}
.pill{display:inline-block;padding:3px 12px;border:1px solid #c5c9d3;border-radius:999px;font-size:13px;font-weight:600;background:#fff}
.late .pill{border-color:#c8281e;color:#a51d15}.paid .pill{border-color:#1b7f4b;color:#14633a}
.state small{display:block;margin-top:4px;font-size:12px;color:#5b6272}
.meta{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:18px 24px}
.label{margin-bottom:2px;color:#5b6272;font-size:12px;font-weight:600}
.pre{white-space:pre-line}
table{width:100%;border-collapse:collapse}
.lines th{padding:8px 0;border-bottom:1px solid #14161f;text-align:left;font-size:12px;font-weight:600;color:#5b6272}
.lines td{padding:12px 0;border-bottom:1px solid #e4e6eb;vertical-align:top}
.lines td small{display:block;font-size:12px;color:#5b6272}
.lines th+th,.lines td+td{padding-left:16px}
.num{text-align:right!important;font-variant-numeric:tabular-nums;white-space:nowrap}
.totals{width:min(320px,100%);margin-left:auto}
.totals th{padding:4px 0;text-align:left;font-weight:400;color:#5b6272}
.totals td{padding:4px 0}
.totals .strong th,.totals .strong td{font-weight:650;color:#14161f}
.totals tr.due th,.totals tr.due td{padding-top:10px;border-top:1px solid #14161f;font-size:16px;font-weight:650;color:#14161f}
.pay{padding-top:24px;border-top:1px solid #e4e6eb}
.note{margin:0;color:#5b6272;font-size:12px}
.vat{margin:0;font-size:13px}
@media (max-width:600px){.invoice{margin:0;padding:24px 16px;border:0;border-radius:0}.totals{width:100%}.summary .state{justify-self:start;text-align:left}h1{font-size:22px}}
@page{margin:16mm}
@media print{body{background:#fff}.invoice{max-width:none;margin:0;padding:0;border:0}.actions{display:none}.summary{background:none}tr{break-inside:avoid}}
`;

export interface InvoiceView {
  store: { name: string; remit_to: string; how_to_pay: string; vat_number: string };
  invoice_number: string;
  order: Obj;
  company: string;
  po_number: string | null;
  quote_number: string | null;
  date_due: string | null;
  due_after_shipping?: number | null; // net days from the first shipment, while the order hasn't shipped
  owed: number;
  paid: boolean;
  vat_number: string | null; // the business's
  reverse_charge: boolean; // sold without VAT to a business in another EU country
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
    .map((it) => `<tr><td><strong>${esc(it.product_name)}</strong>${it.variant_name || it.sku ? `<small>${esc([it.variant_name, it.sku].filter(Boolean).join(" · "))}</small>` : ""}</td><td class="num">${esc(it.quantity)}</td><td class="num">${fmt(it.price)}</td><td class="num">${fmt(it.price_total ?? (Number(it.price) || 0) * (Number(it.quantity) || 0))}</td></tr>`)
    .join("");
  const total = (label: string, n: unknown, strong = false) =>
    typeof n === "number" && (n !== 0 || strong) ? `<tr${strong ? ' class="strong"' : ""}><th scope="row">${esc(label)}</th><td class="num">${fmt(n)}</td></tr>` : "";
  const paid = v.paid || v.owed <= 0;
  const daysLate = !paid && v.date_due ? Math.floor((Date.now() - Date.parse(v.date_due)) / 86_400_000) : 0;
  const state = paid ? "paid" : daysLate > 0 ? "late" : "open";
  const fact = (label: string, value: unknown) => (value ? `<div><div class="label">${esc(label)}</div><div>${esc(value)}</div></div>` : "");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><meta name="color-scheme" content="light">
<title>Invoice ${esc(v.invoice_number)} – ${esc(v.store.name)}</title>
<style>
${PAGE_CSS}</style></head><body>
<main class="invoice">
  <div class="top">
    <div><div class="store">${esc(v.store.name)}</div>${v.store.vat_number ? `<div class="store-vat">VAT number ${esc(v.store.vat_number)}</div>` : ""}<h1>Invoice ${esc(v.invoice_number)}</h1></div>
    <div class="actions"><button type="button" onclick="window.print()">Print or save as PDF</button></div>
  </div>
  <div class="summary ${state}">
    <div><div class="label">Amount due</div><div class="big">${fmt(Math.max(0, v.owed))}</div></div>
    ${v.date_due ? `<div><div class="label">Due</div><div class="big">${esc(date(v.date_due))}</div></div>` : v.due_after_shipping && !paid ? `<div><div class="label">Due</div><div class="big">${v.due_after_shipping === 1 ? "1 day" : `${v.due_after_shipping} days`} after shipping</div></div>` : ""}
    <div class="state"><span class="pill">${paid ? "Paid" : daysLate > 0 ? "Overdue" : "Open"}</span>${daysLate > 0 ? `<small>${daysLate === 1 ? "1 day late" : `${daysLate} days late`}</small>` : ""}</div>
  </div>
  <div class="meta">
    <div><div class="label">Bill to</div><div><strong>${esc(v.company)}</strong></div>${billTo.map((l) => `<div>${esc(l)}</div>`).join("")}${v.vat_number ? `<div>VAT number ${esc(v.vat_number)}</div>` : ""}</div>
    <div><div class="label">Order</div><div>${esc(v.order.number)}</div><div>${esc(date(v.order.date_created))}</div></div>
    ${fact("PO number", v.po_number)}
    ${fact("Quote", v.quote_number)}
  </div>
  <table class="lines"><thead><tr><th scope="col">Item</th><th scope="col" class="num">Qty</th><th scope="col" class="num">Price</th><th scope="col" class="num">Total</th></tr></thead>
  <tbody>${rows}</tbody></table>
  <table class="totals"><tbody>${total("Subtotal", v.order.sub_total)}${total("Discounts", typeof v.order.discount_total === "number" ? -v.order.discount_total : 0)}${total("Shipping", v.order.shipment_total)}${v.reverse_charge ? `<tr><th scope="row">VAT (0%)</th><td class="num">${fmt(0)}</td></tr>` : total("Tax", v.order.tax_total)}${total("Total", v.order.grand_total, true)}${total("Paid", typeof v.order.payment_total === "number" ? -v.order.payment_total : 0)}<tr class="due"><th scope="row">Amount due</th><td class="num">${fmt(Math.max(0, v.owed))}</td></tr></tbody></table>
  ${v.reverse_charge ? `<p class="vat">Intra-Community supply of goods, exempt from VAT under Article 138 of Directive 2006/112/EC. Reverse charge: the customer accounts for the VAT.</p>` : ""}
  ${
    v.store.remit_to || v.store.how_to_pay
      ? `<div class="meta pay">
    ${v.store.remit_to ? `<div><div class="label">Remit to</div><div class="pre">${esc(v.store.remit_to)}</div></div>` : ""}
    ${v.store.how_to_pay ? `<div><div class="label">How to pay</div><div class="pre">${esc(v.store.how_to_pay)}</div></div>` : ""}
  </div>`
      : ""
  }
  ${paid ? "" : `<p class="note">Please include the invoice number with your payment.</p>`}
</main></body></html>`;
}
