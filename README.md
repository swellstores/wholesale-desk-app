# Wholesale Desk

A Swell app for selling to businesses: applications and approval, companies, group prices, quick order by SKU, quotes, net payment terms with credit control and receivables, and tax exemption. It works with any Wave theme: its storefront blocks (Wholesale application, Wholesale info, Payment terms, Your quotes, Your company, Quick order, Saved lists, Bulk order grid, PO number and quote) go on any page from the storefront editor, inside the account page's section, the product page's details and the cart summary too, its pages (`/wholesale/apply`, whose body is the Wholesale application block, and the account pages `/wholesale/quotes` and `/wholesale/invoices`) show in every theme, its shoppers' words are in the storefront's Store text and Translate (`storefront.text`), and its storefront data and forms (`swell.json` → `storefront`) let themes build their own sections. App id `wholesale_desk`.

## What it does

- **Applications.** A business applies from the storefront (with an optional resale certificate); staff approve or decline it in Apps › Wholesale, or it's approved automatically for everyone or listed email domains (never free email domains). Approval makes a **company** in the customer group with the applicant as its first buyer, and emails them. Approval gives prices only.
- **Invitations to apply.** Staff invite businesses they already work with from Applications › Invite businesses, one at a time or up to 200 from a pasted CSV. Each gets an email with a link (for that email only, 30 days, once) that opens the application prefilled; sending it approves the business at once, into the chosen group, with payment terms if staff gave them. The Invited tab lists them, to resend or cancel.
- **Companies.** Terms, credit, tax exemption and invoices belong to the company; every buyer in it shares them. A buyer's account names its company, and the company lists the account; both must agree.
- **Buyers and locations.** A company's admins (its first buyer, and anyone invited as an admin) manage it from the **Your company** block: they invite colleagues by email (a link that works once, for 14 days, for that email address only; up to 20 a day and 50 buyers a company), cancel invitations, remove buyers (their account leaves the customer group), and keep ship-to locations, which the app copies into every buyer's address book to choose at checkout. Each change is in the company's log.
- **Sales reps.** Staff list the store's reps in Apps › Wholesale › Sales reps and choose each company's rep on its page. A company's buyers see their rep's name, email and phone in **Your company** and **Wholesale info** (in place of the store's contact email), and the rep gets an email (the Sales rep notice) when the company requests a quote, an invoice of its goes overdue, or a business the rep invited sends its application. A staff member links their own dashboard login with This is me, which lists their companies under Companies › My accounts and makes them the rep of the businesses they invite.
- **Payment terms.** Net days and a required credit limit per company, given as a separate step and logged. Checkout (the `order-guard` hook) refuses terms for guests, companies without terms or paused, orders over the credit limit, and new terms orders while an invoice is past the overdue hold; it can require a PO number. Reminders go out before, on and seven days after the due date, then a hold notice.
- **Quotes.** A buyer turns their cart into a quote request; staff price it in the admin and send it; the buyer accepts it into a separate checkout cart at the quoted prices. The checkout guard refuses that checkout if its lines, quantities or prices changed, it expired, or it's someone else's.
- **Quick order.** SKUs and quantities, typed or pasted, go to the cart at Swell's own prices, rounded up to minimums and case sizes. The block names each product as the buyer types and says why a line can't be added before anything goes to the cart.
- **Saved lists.** A company's buyers keep named lists of SKUs and quantities (up to 50 lists of 100 lines a company), shared by everyone in it, in the **Saved lists** block or from Quick order's Save as list, and add a whole list to the cart in one step. Each SKU is checked when saved and again when added, as quick order checks it.
- **Bulk order grid.** On a product page, the product's options as a grid (rows of the first options' values, a column for each value of the last, like color by size), a quantity in each, added to the cart in one step and rounded up to the product's minimum and case size, as Swell's cart rounds each line. Turned-off variants show a dash, out of stock ones Sold out. For approved buyers, or every shopper (the block's Show to).
- **Price list download.** Approved buyers download their prices from Wholesale info as a CSV: SKU, product, option, price, the quantity a tier price starts at, minimum and case size, by product name. It lists their customer group's prices on active products and variants (as Apply prices writes them; a product with options is listed by variant), up to 2,000 rows.
- **Group prices.** A percent off retail per customer group, with rounding, per-SKU overrides and quantity tiers (also by CSV), written into products' own price rules.
- **Who can buy.** A product's Trade prices tab limits it to chosen customer groups (Swell's own purchase option groups, `purchase_options.standard.account_groups`). Wave storefronts hide it from everyone else, quick order says it isn't available, and checkout (the `order-guard` hook) refuses it.
- **Receivables.** Open invoices with aging; record a payment across several invoices (each part is a Swell payment on its order); printable invoices with signed links; CSV export.
- **Tax exemption.** A company marked exempt (only with a certificate on file) gets carts with Swell's `taxes_fixed` and no taxes.

## Setup

1. **Customer group.** In Settings → Customers, create the group for wholesale customers (the default group ID is `trade`). Give it its prices with a price list in Products › Group prices, then apply it.
2. **Payment terms.** In Settings → Payments → Manual methods, add a method such as "Net terms" (ID `net_terms`). In the app's **Payment terms** settings, enter its ID, your How to pay text and remit-to address.
3. **Storefront.** Businesses apply at `/wholesale/apply`, whose body is the **Wholesale application** block (its settings are in the storefront editor's App pages); the block can also go on any page under **Add section › Apps**. **Wholesale info** sums up your terms for businesses deciding to apply (minimums, payment terms, lead time, quotes, a contact email and Apply); set its lead time and contact email in the app's **Approval and ordering** settings. The editor offers to add **Payment terms**, **Your quotes**, **Your company**, **Quick order** and **Saved lists** inside the account page's section, **Bulk order grid** after Add to cart in the product page's details, and **PO number and quote** inside the cart summary, in one click. Signed-in buyers can also open `/wholesale/quotes` and `/wholesale/invoices`. To make the store private, set **Store access** in the storefront editor (Storefront settings › Store access), and choose Wholesale Desk's application page there for the wall's Apply link. The blocks' words (Store text › Wholesale Desk) can be changed and translated in the editor.
4. Optional: minimum order and first order minimum per group, quote validity, auto-approval, "Only approved customers can order".

## Development

```bash
npm install              # also installs frontend/, which keeps its own node_modules
npm test                 # vitest in workerd: unit tests, a fake req.swell, no store is called
npm run typecheck        # functions, tests, dashboard components and the frontend
cd frontend && npx vite build
```

- `functions/` — hooks, the daily job and the storefront data and form routes. `functions/lib/` holds the shared logic.
- `frontend/` — the managed frontend (Vinext, Swell UI): the admin pages, their API (`app/app-api/admin/*`), the storefront blocks (`public/embed.js`) and their API (`app/app-api/storefront/*`, through the storefront's app proxy), and the printable invoice (`app/invoice/[id]`).
- `components/` — the dashboard's component fields (Preact): the customer, order and product tabs.
- `scripts/` — renders the UI with stand-in data, so it can be reviewed without a store: `node scripts/admin-shots.mjs` (every admin page, dialog and state), `node scripts/component-shots.mjs` (the dashboard components), `node scripts/embed-shots.mjs` (the storefront blocks, in a light and a dark stand-in theme, inside the account and cart sections, as the editor's samples and in Spanish) and `node scripts/invoice-shots.mjs` (the printable invoice, also as a PDF). They need Chrome, write to `frontend/.shots/`, and all but the last exit 1 when a page throws or scrolls sideways.

Every write from a function goes through `functions/lib/write.ts`: the functions runtime's Swell client sets `Content-Length` to the JSON's character count, which cuts any body with non-ASCII text short, so such bodies are sent with fetch, escaped to ASCII. The declaration test reads Wave's bridge and embeds readers from a Wave checkout beside this repo (`../wave`) when there is one.

## License

MIT. See [LICENSE](LICENSE). Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).
