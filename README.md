# Wholesale Desk

A Swell app for selling to approved business customers: account applications and approval, a private storefront or
hidden prices, quick order by SKU, quotes, net payment terms with credit limits, and group price lists. It is the
companion app of the B2B storefront theme, which renders its data and posts its forms through the storefront app
bridge (`swell.json` → `storefront`: data sources `quotes`, `terms`, `application`; actions `apply`, `quick_order`,
`request_quote`, `accept_quote`, `decline_quote`; and a gate).

## What it does

- **Applications.** A business applies from the storefront; the store approves or declines it in Customers →
  Applications (or approves automatically, for everyone or listed email domains). Approval puts the customer's account
  (created if needed) in the wholesale group with the default terms, and emails them.
- **Gate.** Checkout and the app's forms (quick order, quotes) refuse customers outside the allowed customer groups.
  What shoppers can see is the theme's own Store access setting (whole storefront, or prices and add to cart), which
  the theme enforces; set it to the same groups.
- **Quick order.** SKUs and quantities, typed or pasted from a spreadsheet, go to the cart at Swell's own prices,
  rounded up to minimums and case sizes.
- **Quotes.** A customer turns their cart into a quote request; the store prices it in Orders → Quotes; the customer
  accepts it into a separate checkout at the quoted prices.
- **Payment terms.** Net days and a credit limit per account; checkout refuses the terms payment method over the limit
  or for an account without terms; daily reminders before and after the due date.
- **Group prices.** X% off retail per customer group, with rounding, per-SKU overrides and quantity tiers (also by
  CSV), written into products' own price rules so the storefront and checkout price them natively.

## Setup

1. **Customer groups.** In Settings → Customers, create the group(s) for wholesale customers (the app's defaults use
   the group ID `trade`). In the app's **Access and approval** settings, set the allowed groups, the group given on
   approval, and the gate. In the theme's settings, set Store access to the same groups.
2. **Pay on terms.** In Settings → Payments → Manual methods, add a method such as "Net terms" (ID `net_terms`). Enter
   its ID in the app's **Payment terms** settings, with the default net days and credit limit given on approval.
3. **Application page.** Create a content page with the slug `apply` and add the theme's application form to it. The
   gate keeps it open to guests, with sign-in, `contact`, `about` and the policies.
4. Optional: minimum order per group (Payment terms), quote validity (Quotes), and group price lists (Products → Group
   prices: Apply prices after each change).

## Development

```bash
npm test          # vitest in workerd, unit tests only (test/unit), a fake req.swell: no store is called
npm run typecheck
```

`functions/lib/` holds the shared code. Every write goes through `functions/lib/write.ts`: the functions runtime's
Swell client sets `Content-Length` to the JSON's character count, which cuts any body with non-ASCII text short, so
such bodies are sent with fetch, escaped to ASCII (remove it once the client is fixed).
`test/unit/declaration.test.ts` reads `swell.json` with the storefront host's strict reader
(`../wave/frontend/src/app-bridge.ts`) and runs forms through the host's checks to the functions and back.
