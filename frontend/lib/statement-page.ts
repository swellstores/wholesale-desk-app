// A company's printable statement: what it owes by age, its open invoices (each linked to its invoice) and the payments
// received in the last 90 days, with remit-to and How to pay. The invoice page's styles; printable, or saved as PDF.
import type { Statement } from "../../functions/lib/statements";
import { PAGE_CSS } from "./invoice-page";

const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export interface StatementView {
  store: { name: string; remit_to: string; how_to_pay: string; vat_number: string };
  company: string;
  vat_number: string | null;
  currency: string; // the store's base currency
  statement: Statement;
  invoiceUrl: (orderId: string) => string | null;
}

const STATEMENT_CSS = `
.aging{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px}
.aging>div{padding:12px 14px;border:1px solid #e4e6eb;border-radius:10px}
.aging .amount{font-size:16px;font-weight:650;font-variant-numeric:tabular-nums}
.aging .late .amount{color:#a51d15}
h2{margin:0 0 4px;font-size:16px}
.lines a{color:inherit;font-weight:600}
.lines .late{color:#a51d15;font-size:12px}
.empty{margin:8px 0 0;color:#5b6272}
@media (max-width:600px){.hide-sm{display:none}}
`;

export function statementHtml(v: StatementView): string {
  const s = v.statement;
  const fmt = (n: number) => {
    try {
      return new Intl.NumberFormat("en-US", { style: "currency", currency: v.currency }).format(n);
    } catch {
      return n.toFixed(2);
    }
  };
  const date = (iso: string | null) => (iso ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(new Date(iso)) : "");
  const days = (n: number) => (n === 1 ? "1 day" : `${n} days`);
  const bucket = (label: string, amount: number, late = false) =>
    `<div class="${late && amount > 0 ? "late" : ""}"><div class="label">${label}</div><div class="amount">${fmt(amount)}</div></div>`;
  const open = s.open
    .map((l) => {
      const url = v.invoiceUrl(l.order_id);
      const due = l.date_due ? esc(date(l.date_due)) : l.due_after_shipping ? `${days(l.due_after_shipping)} after shipping` : "";
      return `<tr><td>${url ? `<a href="${esc(url)}">${esc(l.invoice_number)}</a>` : `<strong>${esc(l.invoice_number)}</strong>`}<small>Order ${esc(l.number)}</small></td><td class="hide-sm">${esc(date(l.date))}</td><td>${due}${l.days_late > 0 ? `<div class="late">${days(l.days_late)} late</div>` : ""}</td><td class="num hide-sm">${fmt(l.total)}</td><td class="num">${fmt(l.owed)}</td></tr>`;
    })
    .join("");
  const payments = s.payments
    .map((p) => `<tr><td>${esc(date(p.date))}</td><td>${esc(p.invoice_number)}</td><td class="hide-sm">${esc(p.reference)}</td><td class="num">${fmt(p.amount)}</td></tr>`)
    .join("");
  const state = s.overdue > 0 ? "late" : "open";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><meta name="color-scheme" content="light">
<title>Statement – ${esc(v.company)} – ${esc(v.store.name)}</title>
<style>
${PAGE_CSS}${STATEMENT_CSS}</style></head><body>
<main class="invoice">
  <div class="top">
    <div><div class="store">${esc(v.store.name)}</div>${v.store.vat_number ? `<div class="store-vat">VAT number ${esc(v.store.vat_number)}</div>` : ""}<h1>Statement</h1></div>
    <div class="actions"><button type="button" onclick="window.print()">Print or save as PDF</button></div>
  </div>
  <div class="summary ${state}">
    <div><div class="label">Amount owed</div><div class="big">${fmt(s.total)}</div></div>
    <div><div class="label">Past due</div><div class="big">${fmt(s.overdue)}</div></div>
    <div class="state"><span class="pill">${s.overdue > 0 ? "Past due" : s.total > 0 ? "Open" : "Nothing owed"}</span><small>As of ${esc(date(s.as_of))}</small></div>
  </div>
  <div class="meta">
    <div><div class="label">Account</div><div><strong>${esc(v.company)}</strong></div>${v.vat_number ? `<div>VAT number ${esc(v.vat_number)}</div>` : ""}</div>
    <div><div class="label">Open invoices</div><div>${s.open.length}</div></div>
    <div><div class="label">Received in the last 90 days</div><div>${fmt(s.received)}</div></div>
  </div>
  <div class="aging">${bucket("Not yet due", s.aging.current)}${bucket("1–30 days late", s.aging.d1_30, true)}${bucket("31–60 days late", s.aging.d31_60, true)}${bucket("61+ days late", s.aging.d60, true)}</div>
  <section>
    <h2>Open invoices</h2>
    ${s.open.length ? `<table class="lines"><thead><tr><th scope="col">Invoice</th><th scope="col" class="hide-sm">Date</th><th scope="col">Due</th><th scope="col" class="num hide-sm">Total</th><th scope="col" class="num">Owed</th></tr></thead><tbody>${open}</tbody></table>` : `<p class="empty">No open invoices.</p>`}
  </section>
  <section>
    <h2>Payments received</h2>
    <p class="note">Since ${esc(date(s.payments_since))}</p>
    ${s.payments.length ? `<table class="lines"><thead><tr><th scope="col">Date</th><th scope="col">Invoice</th><th scope="col" class="hide-sm">Reference</th><th scope="col" class="num">Amount</th></tr></thead><tbody>${payments}</tbody></table>` : `<p class="empty">No payments received in the last 90 days.</p>`}
  </section>
  ${
    v.store.remit_to || v.store.how_to_pay
      ? `<div class="meta pay">
    ${v.store.remit_to ? `<div><div class="label">Remit to</div><div class="pre">${esc(v.store.remit_to)}</div></div>` : ""}
    ${v.store.how_to_pay ? `<div><div class="label">How to pay</div><div class="pre">${esc(v.store.how_to_pay)}</div></div>` : ""}
  </div>`
      : ""
  }
  ${s.total > 0 ? `<p class="note">Please include the invoice numbers with your payment.</p>` : ""}
</main></body></html>`;
}
