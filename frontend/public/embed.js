// Wholesale Desk storefront blocks (swell.json storefront.embeds). A storefront that supports Swell app blocks loads
// this file once on pages that hold one of them and mounts each placed block through its block registry:
// - wholesale_application: the account application form; "under review" once a signed-in customer has applied;
//   "You're approved" for an approved buyer.
// - payment_terms: the signed-in buyer's terms, credit, open invoices (signed links) and How to pay.
// - wholesale_quotes: the signed-in customer's quotes, with Accept and Decline.
// - quick_order: rows of SKU and quantity and a pasted list, checked against the catalog as the buyer types, then added
//   to the cart.
// - po_and_quote: on the cart, the buyer's payment terms, what's left to reach their minimum order, the PO number for the
//   order and a quote request for the cart.
// - wholesale_info: the store's wholesale terms (minimums, payment terms, lead time, quotes, contact) and Apply.
// - your_company: the buyer's company: its buyers, invitations and ship-to locations, kept by its admins.
// - buyer_summary: on the account overview, what needs the buyer: quotes to review, open invoices (overdue ones)
//   and credit available, each with a link to its page.
// Everything renders into the block's own shadow root in the theme's colors and fonts (--swell-* properties), and talks
// only to this app through the storefront's app proxy (context.proxy), which tells the app who is signed in. Blocks for
// buyers render nothing for anyone else. Their words are the app's storefront.text (swell.json), which the storefront
// gives each block in the page's language with the merchant's own changes (context.text, context.t); WORDS below is the
// same English, for storefronts that don't.
//
// What goes to the shopper's cart goes through the storefront itself, never the app: context.cart where the storefront
// offers it, else a plain form post to the app's action (quick_order, request_quote) or to the storefront's /cart/po,
// which loads the next page with the storefront's own message. Newer storefronts also say which account view a block
// is on (context.page.view: the buyer blocks show on the overview only), when a block is a page's body
// (context.page.body: its heading is the page's h1, as on /wholesale/apply), and, in the storefront editor, the block's
// sample (context.sample: the block renders it and sends nothing). Each is used only when present.
(() => {
  'use strict';

  // <words> The blocks' English words: swell.json storefront.text.words, exactly (test/unit/embed-words.test.ts)
  const WORDS = {
    "loading": "Loading…",
    "failed": "Something went wrong. Please try again.",
    "offline": "Couldn't reach the store. Check your connection and try again.",
    "retry": "Try again",
    "rate_limited": "Too many changes at once. Wait a minute and try again.",
    "form_errors": "Some fields need another look. Each one says why.",
    "sign_in": "Sign in",
    "apply_title": "Apply for a wholesale account",
    "apply_text": "Tell us about your business. We review every application and reply by email.",
    "apply_business": "Your business",
    "apply_company": "Company name",
    "apply_business_type": "Type of business",
    "apply_tax_id": "EIN or resale permit number",
    "apply_tax_id_hint": "A business number only. Never enter a Social Security number.",
    "apply_vat": "VAT number",
    "apply_vat_hint": "With its country code, like DE123456789. We check it in VIES, the EU's VAT register.",
    "apply_website": "Website",
    "apply_city": "City",
    "apply_country": "Country",
    "apply_contact": "Contact",
    "apply_first_name": "First name",
    "apply_last_name": "Last name",
    "apply_email": "Email",
    "apply_email_hint": "Your account's email. We'll reply there.",
    "apply_phone": "Phone",
    "apply_certificate": "Have a resale or tax exemption certificate?",
    "apply_certificate_text": "Add its details so we can set up tax-exempt ordering once you're approved.",
    "apply_permit": "Certificate or permit number",
    "apply_permit_states": "States or regions it covers",
    "apply_permit_expires": "Expiry date",
    "apply_message": "Anything we should know?",
    "apply_required": "required",
    "apply_required_note": "Fields marked * are required.",
    "apply_trap": "Leave this empty",
    "apply_submit": "Send application",
    "apply_sending": "Sending…",
    "apply_signin": "Already approved?",
    "apply_privacy": "We use these details to review your application.",
    "apply_sent_title": "Application sent",
    "apply_review_title": "Your application is under review",
    "apply_review_text": "We'll review it {time} and email you with the answer.",
    "apply_review_soon": "We'll review it soon and email you with the answer.",
    "apply_approved_title": "You're approved",
    "apply_approved_text": "Your wholesale prices show across the store when you're signed in.",
    "apply_shop": "Start shopping",
    "apply_account": "Your account",
    "apply_next": "What happens next",
    "apply_step_1": "We review your application",
    "apply_step_1_text": "We check the details you send us.",
    "apply_step_2": "You get an email",
    "apply_step_2_text": "With how to sign in and set your password.",
    "apply_step_2_signed_in": "With the answer, at your account's email.",
    "apply_step_3": "Order at your prices",
    "apply_step_3_text": "Your prices show across the store once you sign in.",
    "quotes_title": "Your quotes",
    "quote": "Quote {number}",
    "quote_lines": {
      "one": "{count} line",
      "other": "{count} lines"
    },
    "quote_po": "PO number: {po}",
    "quote_requested": "Requested",
    "quote_quoted": "Ready to accept",
    "quote_accepted": "Accepted",
    "quote_ordered": "Ordered",
    "quote_declined": "Declined",
    "quote_expired": "Expired",
    "quote_valid_until": "Valid until {date}",
    "quote_awaiting": "We're pricing it and will email you.",
    "quote_accept": "Accept",
    "quote_accepting": "Accepting…",
    "quote_accept_named": "Accept quote {number}",
    "quote_decline": "Decline",
    "quote_decline_named": "Decline quote {number}",
    "quote_reason": "Reason (optional)",
    "quote_decline_send": "Decline quote",
    "quote_declining": "Declining…",
    "quote_keep": "Keep it",
    "quote_checkout": "Check out this quote",
    "quote_checkout_note": "Opens a separate checkout at your quoted prices. Your cart stays as it is.",
    "quote_order": "Order {number}",
    "quote_show_lines": "Show lines",
    "quote_product": "Product",
    "quote_quantity": "Qty",
    "quote_asked": "Asked at",
    "quote_quoted_price": "Quoted",
    "quote_reply": "Note from us",
    "quotes_none": "No quotes yet. Request one from your cart: we'll price it and email you.",
    "terms_title": "Payment terms",
    "terms_terms": "Terms",
    "terms_net": "Net {days}",
    "terms_none": "No payment terms yet",
    "terms_none_text": "You pay at checkout. Ask us about paying on terms.",
    "terms_limit": "Credit limit",
    "terms_available": "Available",
    "terms_minimum": "Minimum order",
    "terms_minimum_first": "Minimum first order",
    "terms_used_of": "{used} used of {limit}",
    "terms_hold": "New orders on terms are on hold until overdue invoices are paid.",
    "terms_open": "Open invoices",
    "terms_invoice": "Invoice",
    "terms_due": "Due",
    "terms_amount": "Amount",
    "terms_overdue": "Overdue",
    "terms_due_shipping": {
      "one": "{count} day after shipping",
      "other": "{count} days after shipping"
    },
    "terms_view_invoice": "View invoice {number}",
    "terms_none_open": "No open invoices.",
    "terms_how_to_pay": "How to pay",
    "terms_statement": "View statement",
    "qo_title": "Quick order",
    "qo_text": "Enter SKUs and quantities, or paste a list from a spreadsheet.",
    "qo_sku": "SKU",
    "qo_qty": "Quantity",
    "qo_sku_row": "SKU, row {n}",
    "qo_qty_row": "Quantity, row {n}",
    "qo_add_row": "Add a row",
    "qo_paste": "Paste a list",
    "qo_paste_label": "SKUs and quantities",
    "qo_paste_hint": "One SKU and quantity a line, like CUP-12 24. Columns copied from a spreadsheet work too.",
    "qo_found": "{count} found",
    "qo_rounded": "rounded up to {to}",
    "qo_line_price": "{amount} ({price} each)",
    "qo_subtotal": "Subtotal: {amount}",
    "qo_rounded_list": "Rounded up: {list}.",
    "qo_looking": "Looking up…",
    "qo_submit": "Add to cart",
    "qo_checking": "Checking…",
    "qo_adding": "Adding…",
    "qo_empty": "Enter at least one SKU.",
    "qo_none": "None of these can be added. Each line says why.",
    "qo_some": "Some lines can't be added. Each one says why.",
    "qo_add_rest": {
      "one": "Add the other line",
      "other": "Add the other {count} lines"
    },
    "qo_added": {
      "one": "Added {count} line to your cart.",
      "other": "Added {count} lines to your cart."
    },
    "qo_added_some": "Some items couldn't be added to your cart.",
    "qo_added_none": "The items couldn't be added to your cart.",
    "qo_item_unavailable": "A product isn't available right now, so nothing was added.",
    "qo_quantity_unavailable": "There isn't enough stock for these quantities, so nothing was added.",
    "qo_guest": "Sign in to your wholesale account to order by SKU.",
    "qo_review": "Your wholesale application is under review. Quick order opens once you're approved.",
    "qo_not_buyer": "Quick order is for approved wholesale buyers.",
    "qo_apply": "Apply for a wholesale account",
    "qo_not_sku": "\"{sku}\" isn't a SKU",
    "qo_bad_qty": "{sku}: enter a quantity from 1 to 9999",
    "qo_line_unreadable": "Line {line}: use a SKU and a quantity",
    "qo_line_not_sku": "Line {line}: \"{sku}\" isn't a SKU",
    "qo_line_bad_qty": "Line {line}: enter a quantity from 1 to 9999",
    "qo_total_qty": "{sku}: enter a quantity from 1 to 9999 (all lines together)",
    "qo_too_many": "Enter at most {max} different SKUs at a time (you entered {count})",
    "qo_has_options": "{sku} comes in options: use the SKU of the one you want",
    "qo_discontinued": "{sku} is discontinued",
    "qo_out_of_stock": "{sku} is out of stock",
    "qo_subscription_only": "{sku} is sold by subscription only",
    "qo_not_found": "{sku} isn't in the catalog",
    "qo_unavailable": "{sku} isn't available",
    "qo_case_over_max": "{sku}: its case size takes it over 9999",
    "qo_round_case": "{sku} {from} → {to} (sold in cases of {inc})",
    "qo_round_min": "{sku} {from} → {to} (minimum {min})",
    "qo_no_sku": "{name} has no SKU",
    "qo_more_lines": "{count} more lines: a list holds {max}",
    "qo_and_more": {
      "one": "and {count} more",
      "other": "and {count} more"
    },
    "qo_save": "Save as list",
    "qo_save_title": "Save these lines as a list",
    "qo_save_hint": "Everyone who orders for your company can add it to their cart from Saved lists.",
    "qo_saved": "Saved as \"{name}\". Find it under Saved lists in your account.",
    "sl_title": "Saved lists",
    "sl_shared": "Shared with everyone who orders for {company}.",
    "sl_none": "No saved lists yet. Keep the products you order often in a list, then add them all to your cart in one step.",
    "sl_new": "New list",
    "sl_name": "List name",
    "sl_name_empty": "Enter a name for the list.",
    "sl_lines": "SKUs and quantities",
    "sl_save": "Save list",
    "sl_saving": "Saving…",
    "sl_saved": "Saved \"{name}\".",
    "sl_not_saved": "The list wasn't saved: {list}",
    "sl_count": {
      "one": "{count} item",
      "other": "{count} items"
    },
    "sl_units": {
      "one": "{count} unit",
      "other": "{count} units"
    },
    "sl_updated": "Updated {date} by {name}",
    "sl_updated_date": "Updated {date}",
    "sl_add": "Add to cart",
    "sl_add_named": "Add {name} to your cart",
    "sl_added": {
      "one": "Added {count} line from \"{name}\" to your cart.",
      "other": "Added {count} lines from \"{name}\" to your cart."
    },
    "sl_not_added": "Not added: {list}",
    "sl_none_added": "Nothing on \"{name}\" can be added to your cart: {list}",
    "sl_show": "Show items",
    "sl_product": "Product",
    "sl_edit": "Edit",
    "sl_edit_named": "Edit {name}",
    "sl_delete": "Delete",
    "sl_delete_named": "Delete {name}",
    "sl_delete_confirm": "Delete \"{name}\"? It's gone for everyone at {company}.",
    "sl_deleting": "Deleting…",
    "sl_deleted": "Deleted \"{name}\".",
    "sl_full": "Your company keeps {max} lists, the most it can. Delete one to make another.",
    "sl_order_title": "Save this order as a list",
    "sl_order_name": "Order {number}",
    "sl_left_out": "Left out: {list}",
    "vg_title": "Bulk order",
    "vg_text": "Enter a quantity for each option you want, then add them all to your cart at once.",
    "vg_qty_named": "Quantity of {name}",
    "vg_sold_out": "Sold out",
    "vg_not_offered": "Not offered",
    "vg_total": {
      "one": "Total: {count} unit",
      "other": "Total: {count} units"
    },
    "vg_case": "Sold in cases of {inc} for each option.",
    "vg_min": "Minimum {min} for each option.",
    "vg_min_case": "Minimum {min}, then in cases of {inc}, for each option.",
    "vg_empty": "Enter a quantity for at least one option.",
    "vg_each": "{price} each",
    "vg_break": "{price} from {min}",
    "vg_breaks_some": "Some options cost less in larger quantities. The total counts it.",
    "po_label": "PO number",
    "po_hint": "Shows on your order and invoice.",
    "po_required_hint": "Required to pay on terms. Shows on your order and invoice.",
    "po_save": "Save",
    "po_saving": "Saving…",
    "po_saved": "Saved",
    "po_invalid": "Use letters, digits, spaces and - _ / # . only.",
    "rq_text": "Need a price for a large order?",
    "rq_open": "Request a quote",
    "rq_notes": "Notes for us (optional)",
    "rq_note": "We'll price your cart and email you. Your cart stays as it is.",
    "rq_send": "Send quote request",
    "rq_sending": "Sending…",
    "rq_cancel": "Cancel",
    "sum_title": "Your account",
    "sum_quotes": "Quotes to review",
    "sum_quotes_link": "Review quotes",
    "sum_due": "Open invoices",
    "sum_due_none": "Nothing due",
    "sum_overdue": "{count} overdue",
    "sum_due_link": "View invoices",
    "sum_credit": "Credit available",
    "sum_credit_of": "of {limit}",
    "cart_terms": "You can pay on Net {days} terms at checkout.",
    "cart_terms_shipment": "You can pay on Net {days} terms at checkout, counted from when your order ships.",
    "cart_minimum": "Orders for your account start at {amount} before shipping and tax. Add {short} more to check out.",
    "cart_minimum_first": "Your first order starts at {amount} before shipping and tax. Add {short} more to check out.",
    "info_title": "Wholesale",
    "info_text": "Buying for your business? Open a wholesale account for trade prices.",
    "info_terms": "Payment terms",
    "info_terms_value": "Net {days} for approved accounts",
    "info_lead_time": "Lead time",
    "info_quotes": "Large orders",
    "info_quotes_value": "Ask for a quote from your cart",
    "info_apply": "Apply for an account",
    "info_review": "We review applications {time}.",
    "info_contact": "Questions?",
    "info_prices": "Download price list",
    "info_prices_busy": "Preparing…",
    "info_prices_hint": "Your prices with SKUs, minimums and case sizes, as a spreadsheet (CSV).",
    "info_prices_file": "price-list",
    "rep_title": "Your sales rep:",
    "co_title": "Your company",
    "co_buyers": "Buyers",
    "co_admin": "Admin",
    "co_buyer": "Buyer",
    "co_you": "You",
    "co_invited": "Invited",
    "co_invite_dates": "Invited {date} · Link expires {expires}",
    "co_remove": "Remove",
    "co_remove_named": "Remove {name}",
    "co_remove_confirm": "Remove {name}? They can no longer order for {company}.",
    "co_keep": "Keep",
    "co_removing": "Removing…",
    "co_cancel_invite": "Cancel invitation",
    "co_cancel_invite_named": "Cancel the invitation to {email}",
    "co_invite": "Invite a colleague",
    "co_invite_email": "Their email",
    "co_invite_role": "Role",
    "co_role_hint": "Admins can also invite colleagues and change locations.",
    "co_invite_note": "We'll email them a link to join. It works for 14 days.",
    "co_invite_send": "Send invitation",
    "co_inviting": "Sending…",
    "co_cancel": "Cancel",
    "co_locations": "Locations",
    "co_locations_none": "No locations yet.",
    "co_locations_none_admin": "Add the places you ship to, and every buyer in your company can choose them at checkout.",
    "co_locations_note": "Each location is in every buyer's address book, to choose at checkout.",
    "co_location_add": "Add a location",
    "co_location_edit": "Edit",
    "co_location_edit_named": "Edit {name}",
    "co_location_remove_confirm": "Remove {name}? It leaves every buyer's address book.",
    "co_location_name": "Location name",
    "co_location_name_hint": "How your buyers know it, like \"Main store\".",
    "co_address1": "Street address",
    "co_address2": "Apartment, suite or unit (optional)",
    "co_city": "City",
    "co_state": "State or region",
    "co_zip": "ZIP or postal code",
    "co_country": "Country",
    "co_country_choose": "Choose a country",
    "co_phone": "Phone (optional)",
    "co_location_save": "Save location",
    "co_saving": "Saving…",
    "co_admins_only": "Ask an admin of your company to invite colleagues or change locations.",
    "inv_title": "Join {company}",
    "inv_text": "{name} invited you to order wholesale for {company}. You'll share its prices, payment terms and ship-to locations.",
    "inv_someone": "A colleague",
    "inv_admin": "You'll join as an admin, so you can also invite colleagues and change your company's locations.",
    "inv_sign_in_text": "Sign in or create an account with {email} to accept.",
    "inv_create": "Create an account",
    "inv_other_email": "This invitation is for {email}. Sign out, then sign in with that email address to accept it.",
    "inv_accept": "Accept invitation",
    "inv_accepting": "Joining…",
    "inv_joined_title": "You've joined {company}",
    "inv_joined_text": "Your company's prices, quick order and payment terms are open to you now.",
    "inv_used_title": "This invitation was already used",
    "inv_used_text": "Ask your company's admin to invite you again if you need to join.",
    "inv_expired_title": "This invitation has expired",
    "inv_expired_text": "Ask your company's admin to invite you again.",
    "inv_invalid_title": "This invitation link doesn't work",
    "inv_invalid_text": "It may have been canceled or replaced by a newer invitation. Ask your company's admin to invite you again.",
    "inv_apply_instead": "Apply for a wholesale account instead",
    "inv_business_note": "You're invited. Your wholesale account opens as soon as you send this form.",
    "inv_business_email_hint": "The address your invitation was sent to.",
    "inv_business_sign_in": "There's already an account for {email}. Sign in to accept your invitation.",
    "inv_business_used_text": "If you sent the application, check your email for how to sign in.",
    "inv_business_again": "Ask the store for a new invitation, or apply without one.",
    "inv_business_open": "Your wholesale account is open"
  };

  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  // A word with its {placeholders} filled, its plural form picked from values.count
  function fill(word, values, rules) {
    let w = word;
    if (w && typeof w === 'object') w = typeof values?.count === 'number' && has(w, rules.select(values.count)) ? w[rules.select(values.count)] : w.other;
    if (typeof w !== 'string') return null;
    return values ? w.replace(/\{([a-z][a-z0-9_]*)\}/g, (m, k) => (has(values, k) ? String(values[k]) : m)) : w;
  }
  const pluralRules = (locale) => {
    try {
      return new Intl.PluralRules(locale);
    } catch {
      return new Intl.PluralRules('en');
    }
  };
  // The block's t(key, values?): the storefront's words for the page when it gives them (context.text, filled by
  // context.t), else WORDS; a key the storefront's words lack (an older declaration) falls back to WORDS too
  function wordsOf(context) {
    const given = context.text && typeof context.text === 'object' ? context.text : null;
    const host = given && typeof context.t === 'function' ? context.t : null;
    const rules = pluralRules(context.storefront && context.storefront.locale);
    const english = pluralRules('en');
    return (key, values) => {
      if (given && has(given, key)) {
        const word = host ? host(key, values) : fill(given[key], values, rules);
        if (typeof word === 'string' && word !== key) return word;
      }
      return has(WORDS, key) ? fill(WORDS[key], values, english) : key;
    };
  }
  // </words>

  // Tones mix a hue with the theme's own text color, so they read on light and dark themes alike
  const CSS = `
:host{display:block;container-type:inline-size;color:var(--swell-color-text,#1a1a1a);font-family:var(--swell-font-body,system-ui,sans-serif);line-height:1.5;
  --wd-line:var(--swell-color-border,#e2e2e0);--wd-surface:var(--swell-color-surface,#f6f6f4);--wd-muted:var(--swell-color-muted,#666);
  --wd-accent:var(--swell-color-accent,#1a1a1a);--wd-radius:var(--swell-radius,8px);--wd-gap:calc(var(--swell-space,8px)*2);
  --wd-red:color-mix(in srgb,#dc2626 78%,var(--swell-color-text,#1a1a1a));--wd-amber:color-mix(in srgb,#d97706 70%,var(--swell-color-text,#1a1a1a));
  --wd-green:color-mix(in srgb,#16a34a 70%,var(--swell-color-text,#1a1a1a))}
:host([hidden]){display:none}
*{box-sizing:border-box}
[hidden]{display:none!important}
h1,h2,h3,p,dl,dd,ol,ul{margin:0}
h1,h2{font-family:var(--swell-font-heading,inherit);line-height:1.2}
h1{font-size:clamp(1.75em,4cqi,2.25em)}
h2{font-size:1.5em}
@container (max-width:640px){h2{font-size:1.25em}}
h3{font-size:1.05em;line-height:1.3}
a{color:inherit}
.muted{color:var(--wd-muted)}.small{font-size:.875em}
.wd{display:grid;gap:calc(var(--wd-gap)*1.5)}
.card{display:grid;gap:var(--wd-gap);align-content:start;padding:clamp(18px,4cqi,32px);border:1px solid var(--wd-line);border-radius:var(--wd-radius);background:var(--wd-surface)}
.lead{max-width:64ch;color:var(--wd-muted)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:10px 18px;border:1px solid transparent;border-radius:var(--wd-radius);background:var(--wd-accent);color:var(--swell-color-on-accent,#fff);font:inherit;font-weight:600;line-height:1.2;text-decoration:none;cursor:pointer}
.btn.secondary{background:transparent;color:inherit;border-color:var(--wd-line)}
.btn:hover{filter:brightness(1.08)}.btn.secondary:hover{background:var(--wd-surface);filter:none}
.btn[disabled]{opacity:.6;cursor:default;filter:none}
.btns{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
:focus-visible{outline:2px solid var(--wd-accent);outline-offset:2px}
.spin{display:inline-block;width:1em;height:1em;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;vertical-align:-.15em;margin-right:8px;animation:wd-spin .7s linear infinite}
@keyframes wd-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.spin{animation-duration:2s}}
.sk{display:block;max-width:100%;height:.875em;border-radius:4px;background:color-mix(in srgb,currentColor 9%,transparent);animation:wd-pulse 1.4s ease-in-out infinite}.sk.h{height:1.375em}.sk.v{height:1.25em}.sk.in{height:40px;border-radius:var(--wd-radius)}
.skfacts{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:var(--wd-gap)}.skfacts>div{display:grid;gap:8px;align-content:start}.skrow{display:flex;justify-content:space-between;gap:16px;padding:12px 0;border-bottom:1px solid var(--wd-line)}
@keyframes wd-pulse{50%{opacity:.45}}
@media (prefers-reduced-motion:reduce){.sk{animation:none}}
.note{display:grid;gap:10px;justify-items:start;padding:12px 14px;border-radius:var(--wd-radius);border:1px solid var(--wd-line);background:var(--wd-surface)}
.note.error{border-color:color-mix(in srgb,var(--wd-red) 45%,transparent);color:var(--wd-red)}
.note .btn.secondary{color:var(--swell-color-text,#1a1a1a)}
.note.success{border-color:color-mix(in srgb,var(--wd-green) 45%,transparent)}
.note.info{border-color:color-mix(in srgb,var(--wd-accent) 35%,transparent)}
.icon{flex:none;width:20px;height:20px}
.state{display:grid;gap:10px;padding:clamp(16px,3cqi,24px);border-radius:var(--wd-radius);background:var(--swell-color-background,#fff);border:1px solid var(--wd-line)}
.state h3{display:flex;align-items:center;gap:8px}.state h3 .icon{color:var(--wd-accent)}
.state p{color:var(--wd-muted);max-width:64ch}
/* application */
.apply{display:grid;gap:calc(var(--wd-gap)*1.5);align-items:start}
@container (min-width:820px){.apply.steps{grid-template-columns:minmax(0,1fr) minmax(0,300px)}}
form{display:grid;gap:calc(var(--wd-gap)*1.25)}
fieldset{display:grid;gap:var(--wd-gap);margin:0;padding:0;border:0;min-width:0}
legend{margin:0 0 6px;padding:0;font-weight:600;font-size:1.05em}
.two{display:grid;gap:var(--wd-gap);align-items:start}
@container (min-width:560px){.two{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
.field{display:grid;gap:6px;min-width:0}
.field label{font-weight:600;font-size:.9375em}
.req{color:var(--wd-red)}
input,textarea,select{width:100%;min-height:44px;padding:10px 12px;font:inherit;color:inherit;background:var(--swell-color-background,#fff);border:1px solid var(--wd-line);border-radius:var(--wd-radius)}
input[readonly]{background:var(--wd-surface);color:var(--wd-muted)}
textarea{min-height:96px;resize:vertical}
[aria-invalid=true]{border-color:var(--wd-red)}
.hint{font-size:.8125em;color:var(--wd-muted)}
.err{font-size:.8125em;color:var(--wd-red);font-weight:600}
.more{border-top:1px solid var(--wd-line);padding-top:var(--wd-gap)}
summary{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:28px;cursor:pointer;list-style:none;font-weight:600}
summary::-webkit-details-marker{display:none}
summary .icon{transition:transform .15s ease}details[open]>summary .icon{transform:rotate(180deg)}
@media (prefers-reduced-motion:reduce){summary .icon{transition:none}}
.more>fieldset{margin-top:var(--wd-gap)}
.trap{position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden}
.sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.steps-list{display:grid;gap:18px;padding:clamp(16px,3cqi,24px);border-radius:var(--wd-radius);background:var(--wd-surface);list-style:none;counter-reset:wd}
.steps-list li{display:grid;grid-template-columns:28px minmax(0,1fr);gap:12px;counter-increment:wd}
.steps-list li::before{content:counter(wd);display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--swell-color-text,#1a1a1a);color:var(--swell-color-background,#fff);font-size:13px;font-weight:600}
.steps-list strong{display:block;font-size:.9375em}.steps-list span{display:block;margin-top:2px;font-size:.8125em;color:var(--wd-muted)}
aside h3{margin-bottom:10px}
/* terms */
.terms{display:grid;gap:calc(var(--wd-gap)*1.5)}
@container (min-width:760px){.terms{grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);align-items:start}}
.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:var(--wd-gap)}
.facts dt{font-size:.8125em;color:var(--wd-muted)}.facts dd{font-weight:600;font-size:1.125em;font-variant-numeric:tabular-nums}
.facts.info{grid-template-columns:repeat(auto-fit,minmax(170px,1fr))}.facts.tiles{grid-template-columns:repeat(auto-fit,minmax(180px,1fr))}.tile{display:grid;gap:4px;align-content:start;padding:16px;border:1px solid var(--wd-line);border-radius:var(--wd-radius);background:var(--wd-surface)}.tile .late{margin-left:8px;vertical-align:2px}.tile .of{margin-left:6px;color:var(--wd-muted);font-size:.8125rem;font-weight:500}.tile dd.small{font-weight:400;font-size:.875em}.facts dd.txt{font-size:1em;font-weight:500}
.meter{height:8px;border-radius:4px;background:var(--wd-line);overflow:hidden}
.meter span{display:block;height:100%;border-radius:4px;background:var(--wd-accent)}
.meter.high span{background:var(--wd-amber)}
.hold{display:flex;gap:8px;align-items:flex-start;color:var(--wd-amber);font-weight:600;font-size:.9375em}
.scroll{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
caption{text-align:left;font-weight:600;font-size:1.05em;padding-bottom:8px}
th,td{padding:10px 8px;border-bottom:1px solid var(--wd-line);text-align:left;vertical-align:top}
thead th{font-size:.8125em;font-weight:600;color:var(--wd-muted)}
tbody th{font-weight:600}
.inv{white-space:nowrap}
.statement{margin-top:calc(var(--wd-gap)*.75)}
.due{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center}
.num{text-align:right;white-space:nowrap}
.late{display:inline-block;padding:1px 8px;border-radius:999px;font-size:.75em;font-weight:700;color:var(--wd-red);background:color-mix(in srgb,var(--wd-red) 12%,transparent)}
.pay{display:grid;gap:6px;padding-top:var(--wd-gap)}
.pay p{white-space:pre-line;overflow-wrap:anywhere;color:var(--wd-muted)}
/* quotes */
.quotes{display:grid;gap:0;padding:0;list-style:none;border-top:1px solid var(--wd-line)}
.quote{display:grid;gap:12px;padding:calc(var(--wd-gap)*1.25) 0;border-bottom:1px solid var(--wd-line)}
.qrow{display:grid;gap:12px;align-items:start}
@container (min-width:640px){.qrow{grid-template-columns:minmax(0,1fr) auto}}
.qhead{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center}
.qno{font-weight:700}
.sub{display:block;font-size:.875em;color:var(--wd-muted)}
.total{font-weight:700;font-size:1.125em;font-variant-numeric:tabular-nums}
.badge{display:inline-flex;align-items:center;padding:2px 10px;border-radius:999px;font-size:.75em;font-weight:700;background:var(--wd-surface);border:1px solid var(--wd-line)}
.badge.quoted{background:color-mix(in srgb,var(--wd-accent) 14%,transparent);border-color:color-mix(in srgb,var(--wd-accent) 40%,transparent)}
.badge.accepted,.badge.ordered{color:var(--wd-green);border-color:color-mix(in srgb,var(--wd-green) 40%,transparent)}
.badge.declined,.badge.expired{color:var(--wd-muted)}
.qside{display:grid;gap:4px;justify-items:start}
@container (min-width:640px){.qside{justify-items:end;text-align:right}}
.reply{padding:10px 14px;border-left:3px solid var(--wd-accent);background:var(--wd-surface);border-radius:0 var(--wd-radius) var(--wd-radius) 0;white-space:pre-line;overflow-wrap:anywhere}
.decline{display:grid;gap:10px;padding:14px;border:1px solid var(--wd-line);border-radius:var(--wd-radius);background:var(--wd-surface)}
.sku{display:block;font-size:.8125em;font-weight:400;color:var(--wd-muted)}
.status:empty{display:none}
/* your company */
.company{display:grid;gap:calc(var(--wd-gap)*1.5)}
@container (min-width:760px){.company{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start}}
.people{display:grid;padding:0;list-style:none;border-top:1px solid var(--wd-line)}
.person{display:grid;gap:10px;padding:12px 0;border-bottom:1px solid var(--wd-line)}
.prow{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:space-between}
.prow>div{min-width:0}
.pname{font-weight:600;overflow-wrap:anywhere}
.confirm{display:grid;gap:10px;padding:12px 14px;border:1px solid var(--wd-line);border-radius:var(--wd-radius);background:var(--swell-color-background,#fff)}
.panel{gap:var(--wd-gap);padding:clamp(14px,3cqi,20px);border:1px solid var(--wd-line);border-radius:var(--wd-radius);background:var(--swell-color-background,#fff)}
.panel h4{margin:0;font-size:1em}
.locs{display:grid;gap:12px;padding:0;list-style:none}
.loc{display:grid;gap:10px;padding:14px;border:1px solid var(--wd-line);border-radius:var(--wd-radius);background:var(--swell-color-background,#fff)}
.locname{display:flex;gap:8px;align-items:center}.locname .icon{width:18px;height:18px;color:var(--wd-muted)}
address{font-style:normal;color:var(--wd-muted);font-size:.9375em;overflow-wrap:anywhere}
.btn.small{min-height:36px;padding:6px 12px;font-size:.9375em}
/* quick order */
.qo-head,.qo-row{display:grid;grid-template-columns:minmax(0,1fr) 7.5em;gap:6px 12px;align-items:start}
.qo-head span{font-size:.8125em;font-weight:600;color:var(--wd-muted)}
.qo-rows{display:grid;gap:12px;margin:0;padding:0;list-style:none}
.qo-row .found{grid-column:1/-1}
.qo-total{font-weight:600;font-variant-numeric:tabular-nums}
@container (max-width:420px){.qo-head,.qo-row{grid-template-columns:minmax(0,1fr) 5.5em}}
.found{display:flex;gap:6px;align-items:flex-start;font-size:.8125em;color:var(--wd-muted);overflow-wrap:anywhere}
.found .icon{width:16px;height:16px;margin-top:2px;color:var(--wd-green)}
.found.bad{color:var(--wd-red);font-weight:600}
.found:empty{display:none}
/* saved lists */
.items>summary{justify-content:flex-start;gap:6px;min-height:24px;font-size:.875em;font-weight:500;color:var(--wd-muted)}
.items>summary .icon{width:16px;height:16px}
.items table{margin-top:6px;font-size:.9375em}.items th,.items td{padding:8px 8px 8px 0}.items tbody tr:last-child td{border-bottom:0}
th.num,td.num{text-align:right;padding-right:0}
/* a company's sales rep */
.rep{margin:0;overflow-wrap:anywhere}.rep a[href^="tel:"]{white-space:nowrap}
/* bulk order grid */
.vg{width:auto;min-width:100%}
.vg th[scope=row]{font-weight:600;white-space:nowrap;padding-right:16px;vertical-align:middle}
.vg td{padding:6px 0 6px 10px;vertical-align:middle}.vg td.num{min-width:4.5em}
.vg input{width:4.5em;min-height:40px;padding:6px 8px;text-align:right}
@container (max-width:480px){.vg th[scope=row]{padding-right:8px}.vg td{padding-left:6px}.vg td.num{min-width:3.4em}.vg input{width:3.4em;padding:6px}}
.vg-price{display:block;margin-top:2px;font-size:.75rem;color:var(--wd-muted);font-variant-numeric:tabular-nums;white-space:nowrap}.vg-prices{font-weight:600;font-variant-numeric:tabular-nums}
.vg-foot{display:flex;flex-wrap:wrap;gap:12px 20px;align-items:center;justify-content:space-between}
.vg-total{font-weight:600;font-variant-numeric:tabular-nums}
/* PO number and quote */
.tools{display:grid;gap:var(--wd-gap);max-width:640px}
.inline{display:flex;gap:8px;align-items:stretch}
.inline input{flex:1;min-width:0}
.label-row{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline}
.saved{display:inline-flex;align-items:center;gap:4px;font-size:.8125em;font-weight:600;color:var(--wd-green)}
.saved .icon{width:16px;height:16px}
.rq{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center;justify-content:space-between;padding-top:var(--wd-gap);border-top:1px solid var(--wd-line)}
`;

  let sheet = null;
  const ICONS = {
    check: [['path', { d: 'M5 12.5l4.5 4.5L19 7.5' }]],
    clock: [['circle', { cx: 12, cy: 12, r: 8.5 }], ['path', { d: 'M12 7.5V12l3 2' }]],
    chevron: [['path', { d: 'M6 9l6 6 6-6' }]],
    pin: [['path', { d: 'M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0113 0c0 5.4-6.5 11-6.5 11z' }], ['circle', { cx: 12, cy: 10, r: 2.5 }]],
    download: [['path', { d: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14' }]],
  };

  // A company's sales rep, the buyer's contact: name, email and phone (each a link)
  function repLine(t, rep, small) {
    if (!rep || typeof rep.name !== 'string' || typeof rep.email !== 'string' || !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(rep.email)) return null;
    const phone = typeof rep.phone === 'string' ? rep.phone.trim() : '';
    const dial = phone.replace(/[^\d+]/g, '');
    return h('p', { class: small ? 'rep small' : 'rep' },
      h('span', { class: 'muted' }, t('rep_title')), ' ',
      h('strong', null, rep.name), h('span', { class: 'sep', 'aria-hidden': 'true' }, ' · '),
      h('a', { href: `mailto:${rep.email}` }, rep.email),
      phone ? [h('span', { class: 'sep', 'aria-hidden': 'true' }, ' · '), dial.length >= 5 ? h('a', { href: `tel:${dial}` }, phone) : phone] : null);
  }

  // A small element builder: h('p', {class: 'x'}, 'text', child, [children]). Text is always set as text, never HTML.
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v; // the CSSOM: a page's CSP may refuse style attributes
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    const add = (c) => {
      if (Array.isArray(c)) c.forEach(add);
      else if (c !== null && c !== undefined && c !== false) el.append(typeof c === 'object' ? c : String(c));
    };
    children.forEach(add);
    return el;
  }

  function icon(name) {
    const NS = 'http://www.w3.org/2000/svg';
    const make = (tag, attrs) => {
      const el = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
      return el;
    };
    const svg = make('svg', { class: 'icon', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' });
    for (const [tag, attrs] of ICONS[name]) svg.append(make(tag, attrs));
    return svg;
  }

  // Each mount's words (wordsOf), made once
  const tOfs = new WeakMap();
  function tOf(context) {
    if (!tOfs.has(context)) tOfs.set(context, wordsOf(context));
    return tOfs.get(context);
  }

  // The block's shadow root, with this file's styles, and its words. alive() is false once the storefront removed the
  // block. Its heading is smaller in a narrow place (a section's column, a phone), from its own width.
  function setup(element, context, labelKeys) {
    const t = tOf(context);
    const root = element.shadowRoot || element.attachShadow({ mode: 'open' });
    if (!sheet) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
    }
    root.adoptedStyleSheets = [sheet];
    const box = h('section', { class: 'wd', 'aria-label': [].concat(labelKeys).map((k) => t(k)).join(', ') });
    root.replaceChildren(box);
    // With nothing to show (a guest, a buyer who isn't approved, an empty cart) the block's element is hidden, so the
    // storefront can drop the room around it.
    const fit = () => { element.hidden = !box.firstChild; };
    new MutationObserver(fit).observe(box, { childList: true });
    fit();
    let on = true;
    return { root, box, t, alive: () => on, stop: () => { on = false; root.replaceChildren(); } };
  }

  // Calls the app. Resolves with its JSON answer; a refusal (422 with errors) resolves too. Anything else rejects with
  // words a shopper can read. The page's language goes as Accept-Language once the storefront says it.
  async function call(context, path, body) {
    const proxy = context.proxy;
    const init = { headers: { accept: 'application/json' }, credentials: 'same-origin' };
    const lang = context.storefront && context.storefront.locale;
    if (typeof lang === 'string' && /^[A-Za-z0-9-]{2,35}$/.test(lang)) init.headers['accept-language'] = lang;
    if (body !== undefined) {
      init.method = 'POST';
      init.headers['content-type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    let res;
    try {
      res = await fetch(proxy + path, init);
    } catch {
      throw new Error(tOf(context)('offline'));
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok || (res.status === 422 && data && data.errors)) return data;
    throw new Error(data && typeof data.error === 'string' && res.status < 500 ? data.error : tOf(context)('failed'));
  }

  // While a block's data loads: a skeleton shaped like what it will show, at once (screen readers hear "Loading…").
  // card: a heading, facts and lines; tiles: a heading and three tiles; table: a heading and rows; form: a heading,
  // fields and a button; lines: a couple of lines (inside the cart).
  const bar = (width, cls) => h('span', { class: cls ? `sk ${cls}` : 'sk', style: `width:${width}` });
  const SKELETONS = {
    card: () => [bar('40%', 'h'), h('div', { class: 'skfacts' }, [0, 1, 2].map(() => h('div', null, bar('50%'), bar('75%', 'v')))), bar('90%'), bar('60%')],
    tiles: () => [bar('30%', 'h'), h('div', { class: 'skfacts' }, [0, 1, 2].map(() => h('div', { class: 'tile' }, bar('55%'), bar('70%', 'v'), bar('40%'))))],
    table: () => [bar('35%', 'h'), h('div', null, [92, 78, 85, 70].map((w) => h('div', { class: 'skrow' }, bar(`${w * 0.4}%`), bar(`${w * 0.25}%`), bar('15%'))))],
    form: () => [bar('45%', 'h'), bar('80%'), [0, 1, 2].map(() => h('div', { class: 'wd', style: 'gap:6px' }, bar('25%'), bar('100%', 'in'))), bar('140px', 'in')],
    lines: () => [bar('70%'), bar('45%')],
  };
  const loading = (box, t, shape = 'card') => box.replaceChildren(h('div', { class: 'skel', role: 'status' },
    h('span', { class: 'sr' }, t('loading')),
    h('div', { class: 'wd', 'aria-hidden': 'true' }, SKELETONS[shape]())));
  const failed = (box, t, err, retry) =>
    box.replaceChildren(h('div', { class: 'note error', role: 'alert' }, h('p', null, err.message), h('button', { type: 'button', class: 'btn secondary', onclick: retry }, t('retry'))));

  const localeOf = (context) => (context.storefront && context.storefront.locale) || document.documentElement.lang || undefined;
  function date(iso, locale, utc) {
    if (!iso) return '';
    try {
      return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', ...(utc ? { timeZone: 'UTC' } : {}) }).format(new Date(iso));
    } catch {
      return String(iso).slice(0, 10);
    }
  }
  function money(n, currency, locale) {
    if (typeof n !== 'number' || !Number.isFinite(n)) return '';
    try {
      return new Intl.NumberFormat(locale, { style: 'currency', currency: currency || 'USD' }).format(n);
    } catch {
      return n.toFixed(2);
    }
  }
  const isMoney = (m) => m && typeof m === 'object' && typeof m.amount === 'number' && typeof m.formatted === 'string';
  // Only links to this storefront or https pages
  function safeUrl(url) {
    if (typeof url !== 'string' || !url) return null;
    if (url.startsWith('/') && !url.startsWith('//')) return url;
    try {
      return new URL(url).protocol === 'https:' ? url : null;
    } catch {
      return null;
    }
  }
  const text = (props, key, fallback) => (typeof props[key] === 'string' && props[key].trim() ? props[key].trim() : fallback);
  const on = (props, key) => props[key] !== false;
  let uid = 0;

  // A path on this storefront, under the page's language once the storefront offers context.href
  const hrefOf = (context, path) => (typeof context.href === 'function' ? context.href(path) : path);
  // A page prop's value (a root path, without the language prefix), else the app's own page
  const PATH_RE = /^\/(?!\/)[A-Za-z0-9._~%/-]{0,199}$/;
  const pageOf = (props, key, own) => (typeof props[key] === 'string' && PATH_RE.test(props[key]) && !/(^|\/)\.{1,2}(\/|$)/.test(props[key]) ? props[key] : own);
  const signInHref = (context) => `${hrefOf(context, '/account/login')}?return=${encodeURIComponent(location.pathname)}`;
  // The page's h1 when the block is the page's body, else the block's h2
  const headingTag = (context) => (context.page && context.page.body === true ? 'h1' : 'h2');
  const inAccount = (context) => Boolean(context.page && context.page.type === 'account');
  // Buyer blocks on account pages: the overview only, once the storefront says which view this is
  const accountOverview = (context) => !inAccount(context) || !context.page.view || context.page.view === 'overview';
  // Wholesale info on account pages: the sign-in and sign-up views only (for a shopper deciding whether to apply)
  const signInView = (context) => !inAccount(context) || !context.page.view || context.page.view === 'login' || context.page.view === 'signup';
  // The storefront's own cart for this block, when it offers one (not in editor frames)
  const cartOf = (context) => (context.cart && typeof context.cart === 'object' ? context.cart : null);
  // In the storefront editor, the block's sample: render it, send nothing, read no shopper data
  const isSample = (context) => context.sample !== undefined && context.sample !== null;
  const ACTIONS = '/__site/actions/wholesale_desk';
  const invalid = (el, on) => (on ? el.setAttribute('aria-invalid', 'true') : el.removeAttribute('aria-invalid'));
  // A form that posts to this app's action (or the storefront's own route) and loads the next page with its message
  function postForm(box, action, fields) {
    const f = h('form', { method: 'post', action, hidden: true });
    for (const [name, value] of Object.entries(fields)) {
      const field = h('textarea', { name }); // a textarea keeps a list's line breaks
      field.value = value;
      f.append(field);
    }
    box.append(f);
    HTMLFormElement.prototype.submit.call(f);
  }

  // ---------- Account application ----------

  function mountApplication(element, context) {
    const { box, t, alive, stop } = setup(element, context, 'apply_title');
    const props = context.props || {};
    // an invitation's link opens this page with ?invite=<id>.<token>: the block shows the invitation instead of the form
    const invite = isSample(context) ? null : new URLSearchParams(location.search).get('invite');

    function load() {
      loading(box, t, 'form');
      if (invite) {
        call(context, `/invite?invite=${encodeURIComponent(invite)}`).then(
          (v) => alive() && invitation(v),
          (err) => alive() && failed(box, t, err, load),
        );
        return;
      }
      call(context, '/wholesale').then(
        (state) => alive() && render(state),
        (err) => alive() && failed(box, t, err, load),
      );
    }

    // ----- an invitation to join a company
    const back = (path) => `${hrefOf(context, path)}?return=${encodeURIComponent(location.pathname + location.search)}`;
    const plain = (title, body) => box.replaceChildren(h('div', { class: 'apply' }, h('div', { class: 'card' }, h(headingTag(context), null, title), body)));
    const joined = (company) => plain(text(props, 'heading', t('apply_title')), stateBox('check', t('inv_joined_title', { company }), t('inv_joined_text'),
      h('div', { class: 'btns' },
        h('a', { class: 'btn', href: hrefOf(context, '/') }, t('apply_shop')),
        h('a', { class: 'btn secondary', href: hrefOf(context, '/account') }, t('apply_account')))));
    const instead = () => h('p', { class: 'small' }, h('a', { href: location.pathname }, t('inv_apply_instead')));

    function invitation(v) {
      if (!v || typeof v !== 'object') v = {};
      if (v.kind === 'business') return storeInvitation(v);
      const company = typeof v.company === 'string' ? v.company : '';
      if (v.status === 'accepted' && v.member === true) return joined(company);
      if (v.status !== 'pending') {
        const [title, line] = v.status === 'accepted' ? ['inv_used_title', 'inv_used_text'] : v.status === 'expired' ? ['inv_expired_title', 'inv_expired_text'] : ['inv_invalid_title', 'inv_invalid_text'];
        return plain(text(props, 'heading', t('apply_title')), [stateBox('clock', t(title), t(line)), instead()]);
      }
      const email = typeof v.email === 'string' ? v.email : '';
      let next;
      if (!v.signed_in) {
        next = [
          h('p', null, t('inv_sign_in_text', { email })),
          h('div', { class: 'btns' },
            h('a', { class: 'btn', href: back('/account/login') }, t('sign_in')),
            h('a', { class: 'btn secondary', href: back('/account/signup') }, t('inv_create'))),
        ];
      } else if (v.email_matches !== true) {
        next = h('div', { class: 'note info' }, h('p', null, t('inv_other_email', { email })));
      } else {
        const note = h('div', { class: 'note error', role: 'alert', tabindex: '-1', hidden: true });
        const accept = h('button', { type: 'button', class: 'btn' }, t('inv_accept'));
        accept.addEventListener('click', async () => {
          if (accept.disabled) return;
          note.hidden = true;
          accept.disabled = true;
          accept.replaceChildren(h('span', { class: 'spin', 'aria-hidden': 'true' }), t('inv_accepting'));
          try {
            const answer = await call(context, '/invite', { invite });
            if (!alive()) return;
            if (!answer.errors) return joined(company);
            note.replaceChildren(h('p', null, answer.errors._form || t('failed')));
          } catch (err) {
            if (!alive()) return;
            note.replaceChildren(h('p', null, err.message));
          }
          note.hidden = false;
          note.focus();
          accept.disabled = false;
          accept.replaceChildren(t('inv_accept'));
        });
        next = [note, h('div', { class: 'btns' }, accept)];
      }
      plain(t('inv_title', { company }), [
        h('p', { class: 'lead' }, t('inv_text', { name: v.invited_by || t('inv_someone'), company })),
        v.role === 'admin' ? h('p', { class: 'small muted' }, t('inv_admin')) : null,
        next,
      ]);
    }

    // the store's invitation to apply: the form, prefilled for the invited email, approved as soon as it's sent
    function storeInvitation(v) {
      const email = typeof v.email === 'string' ? v.email : '';
      const heading = text(props, 'heading', t('apply_title'));
      const regular = () => call(context, '/wholesale').then((state) => alive() && render(state), (err) => alive() && failed(box, t, err, load));
      if (v.approved || (v.status === 'accepted' && v.member === true)) return regular();
      if (v.status === 'accepted') return plain(heading, [stateBox('check', t('inv_used_title'), t('inv_business_used_text')), instead()]);
      if (v.status !== 'pending') {
        return plain(heading, [stateBox('clock', t(v.status === 'expired' ? 'inv_expired_title' : 'inv_invalid_title'), t('inv_business_again')), instead()]);
      }
      if (v.signed_in && v.email_matches !== true) return plain(heading, h('div', { class: 'note info' }, h('p', null, t('inv_other_email', { email }))));
      if (!v.signed_in && v.account_exists) {
        return plain(heading, [
          h('p', null, t('inv_business_sign_in', { email })),
          h('div', { class: 'btns' }, h('a', { class: 'btn', href: back('/account/login') }, t('sign_in'))),
        ]);
      }
      form({
        signed_in: v.signed_in,
        account: { first_name: v.first_name, last_name: v.last_name, email },
        invite: { company: typeof v.company === 'string' ? v.company : '' },
      });
    }

    const step = (title, line) => h('li', null, h('div', null, h('strong', null, title), h('span', null, line)));
    function card(body, withSteps, signedIn) {
      const steps = withSteps && on(props, 'show_steps')
        ? h('aside', { 'aria-label': t('apply_next') },
          h('h3', null, t('apply_next')),
          h('ol', { class: 'steps-list' },
            step(t('apply_step_1'), t('apply_step_1_text')),
            step(t('apply_step_2'), t(signedIn ? 'apply_step_2_signed_in' : 'apply_step_2_text')),
            step(t('apply_step_3'), t('apply_step_3_text'))))
        : null;
      box.replaceChildren(h('div', { class: steps ? 'apply steps' : 'apply' },
        h('div', { class: 'card' }, h(headingTag(context), null, text(props, 'heading', t('apply_title'))), body), steps));
    }

    const stateBox = (name, title, line, extra) => h('div', { class: 'state', role: 'status' }, h('h3', null, icon(name), title), line ? h('p', null, line) : null, extra);

    function render(state) {
      if (!state || typeof state !== 'object') state = {};
      if (state.approved) {
        card(stateBox('check', t('apply_approved_title'), t('apply_approved_text'),
          h('div', { class: 'btns' },
            h('a', { class: 'btn', href: hrefOf(context, '/') }, t('apply_shop')),
            inAccount(context) ? null : h('a', { class: 'btn secondary', href: hrefOf(context, '/account') }, t('apply_account')))));
      } else if (state.application && state.application.status === 'new') {
        const time = typeof state.review_time === 'string' ? state.review_time.trim() : '';
        card(stateBox('clock', t('apply_review_title'), time ? t('apply_review_text', { time }) : t('apply_review_soon')));
      } else {
        form(state);
      }
    }

    function form(state) {
      const account = state.account || {};
      // the store's invitation (?invite=): the invited email is fixed, and sending approves the account
      const invited = state.invite ? state.invite : null;
      const fields = new Map();
      function field(id, label, o = {}) {
        const fid = `wd${++uid}-${id}`;
        const attrs = { id: fid, name: id, maxlength: o.max, required: o.required, autocomplete: o.auto, inputmode: o.mode, readonly: o.readonly };
        const input = o.rows ? h('textarea', { ...attrs, rows: o.rows }) : h('input', { ...attrs, type: o.type || 'text' });
        if (o.value) input.value = o.value;
        const hint = o.hint ? h('span', { id: `${fid}-hint`, class: 'hint' }, o.hint) : null;
        const err = h('span', { id: `${fid}-err`, class: 'err', hidden: true });
        if (hint) input.setAttribute('aria-describedby', hint.id);
        fields.set(id, { input, err, hint });
        return h('div', { class: 'field' },
          h('label', { for: fid }, label, o.required ? [h('span', { class: 'req', 'aria-hidden': 'true' }, ' *'), h('span', { class: 'sr' }, ` (${t('apply_required')})`)] : null),
          input, hint, err);
      }

      const optional = on(props, 'optional_fields');
      const note = h('div', { class: 'note error', role: 'alert', tabindex: '-1', hidden: true });
      const button = h('button', { type: 'submit', class: 'btn' }, t('apply_submit'));
      const certificate = on(props, 'certificate')
        ? h('details', { class: 'more' },
          h('summary', null, t('apply_certificate'), icon('chevron')),
          h('fieldset', null,
            h('legend', { class: 'sr' }, t('apply_certificate')),
            h('p', { class: 'small muted' }, t('apply_certificate_text')),
            h('div', { class: 'two' }, field('permit', t('apply_permit'), { max: 60 }), field('permit_states', t('apply_permit_states'), { max: 120 })),
            h('div', { class: 'two' }, field('permit_expires', t('apply_permit_expires'), { type: 'date', max: 20 }))))
        : null;

      const f = h('form', { novalidate: true },
        invited ? h('div', { class: 'note info' }, h('p', null, t('inv_business_note'))) : null,
        note,
        h('p', { class: 'small muted' }, t('apply_required_note')),
        h('fieldset', null,
          h('legend', null, t('apply_business')),
          field('company', t('apply_company'), { required: true, max: 120, auto: 'organization', value: invited && invited.company }),
          optional ? h('div', { class: 'two' },
            field('business_type', t('apply_business_type'), { max: 80 }),
            // a store with its own VAT number asks for a VAT number, which the app checks in VIES
            field('tax_id', t(state.vat ? 'apply_vat' : 'apply_tax_id'), { max: 40, hint: t(state.vat ? 'apply_vat_hint' : 'apply_tax_id_hint') })) : null,
          optional ? field('website', t('apply_website'), { max: 200, auto: 'url', mode: 'url' }) : null,
          optional ? h('div', { class: 'two' },
            field('city', t('apply_city'), { max: 80, auto: 'address-level2' }),
            field('country', t('apply_country'), { max: 80, auto: 'country-name' })) : null),
        h('fieldset', null,
          h('legend', null, t('apply_contact')),
          h('div', { class: 'two' },
            field('first_name', t('apply_first_name'), { required: true, max: 60, auto: 'given-name', value: account.first_name }),
            field('last_name', t('apply_last_name'), { required: true, max: 60, auto: 'family-name', value: account.last_name })),
          h('div', { class: 'two' },
            // a signed-in applicant's application goes under their account's email (the app uses it whatever is typed)
            field('email', t('apply_email'), { type: 'email', required: true, max: 254, auto: 'email', mode: 'email', value: account.email, readonly: Boolean(account.email), hint: invited ? t('inv_business_email_hint') : account.email ? t('apply_email_hint') : null }),
            optional ? field('phone', t('apply_phone'), { type: 'tel', max: 40, auto: 'tel', mode: 'tel' }) : null),
          on(props, 'message') ? field('message', t('apply_message'), { max: 2000, rows: 4 }) : null),
        certificate,
        h('label', { class: 'trap', 'aria-hidden': 'true' }, t('apply_trap'), h('input', { type: 'text', name: 'nickname', tabindex: '-1', autocomplete: 'off' })),
        h('div', { class: 'btns' },
          button,
          state.signed_in ? null : h('p', { class: 'small muted' }, `${t('apply_signin')} `, h('a', { href: signInHref(context) }, t('sign_in')))),
        h('p', { class: 'small muted' }, t('apply_privacy')));

      function clear() {
        note.hidden = true;
        for (const { input, err, hint } of fields.values()) {
          err.hidden = true;
          err.textContent = '';
          input.removeAttribute('aria-invalid');
          if (hint) input.setAttribute('aria-describedby', hint.id);
          else input.removeAttribute('aria-describedby');
        }
      }
      function refused(errors) {
        let first = null;
        for (const [id, message] of Object.entries(errors)) {
          const x = fields.get(id);
          if (!x) continue;
          x.err.textContent = message;
          x.err.hidden = false;
          x.input.setAttribute('aria-invalid', 'true');
          x.input.setAttribute('aria-describedby', [x.hint && x.hint.id, x.err.id].filter(Boolean).join(' '));
          if (certificate && certificate.contains(x.input)) certificate.open = true;
          first = first || x.input;
        }
        const formError = errors._form || (first ? t('form_errors') : t('failed'));
        note.replaceChildren(h('p', null, formError));
        note.hidden = false;
        (first || note).focus();
        if (!first) note.scrollIntoView({ block: 'nearest' });
      }

      let busy = false;
      f.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (busy || isSample(context)) return;
        busy = true;
        clear();
        button.disabled = true;
        button.replaceChildren(h('span', { class: 'spin', 'aria-hidden': 'true' }), t('apply_sending'));
        try {
          const answer = await call(context, '/apply', { ...Object.fromEntries(new FormData(f)), ...(invited ? { invite } : {}) });
          if (!alive()) return;
          if (answer.errors) refused(answer.errors);
          else {
            card(stateBox('check', t(invited ? 'inv_business_open' : 'apply_sent_title'), answer.message && answer.message.text));
            box.querySelector('.state')?.scrollIntoView({ block: 'nearest' });
          }
        } catch (err) {
          if (alive()) refused({ _form: err.message });
        } finally {
          busy = false;
          button.disabled = false;
          button.replaceChildren(t('apply_submit'));
        }
      });

      // invited: no review, so neither the review text nor the steps
      card([invited ? null : h('p', { class: 'lead' }, text(props, 'text', t('apply_text'))), f], !invited, state.signed_in);
    }

    if (isSample(context)) render(context.sample);
    else load();
    return stop;
  }

  // ---------- Payment terms ----------

  function mountTerms(element, context) {
    const { box, t, alive, stop } = setup(element, context, 'terms_title');
    if (!accountOverview(context)) return stop;
    const props = context.props || {};
    const locale = localeOf(context);

    function load() {
      loading(box, t);
      call(context, '/terms').then(
        (v) => alive() && render(v),
        (err) => alive() && failed(box, t, err, load),
      );
    }

    function render(v) {
      // only for approved buyers: nothing for anyone else
      if (!v || v.approved !== true) return box.replaceChildren();
      const limit = isMoney(v.credit_limit) ? v.credit_limit : null;
      const used = isMoney(v.credit_used) ? v.credit_used : null;
      const available = isMoney(v.credit_available) ? v.credit_available : null;
      const share = limit && used && limit.amount > 0 ? Math.min(100, Math.max(0, Math.round((used.amount / limit.amount) * 100))) : null;
      const invoices = (Array.isArray(v.open_orders) ? v.open_orders : []).filter((o) => o && isMoney(o.total)).slice(0, 20);
      const netDays = typeof v.net_days === 'number' && v.net_days > 0 ? v.net_days : null;
      const hasTerms = Boolean(netDays) && (v.eligible === true || v.on_hold === true);
      const howToPay = typeof v.how_to_pay === 'string' ? v.how_to_pay.trim() : '';
      // amounts in the page's language, as Your quotes shows them
      const fmt = (m) => money(m.amount, m.currency, locale) || m.formatted;
      const usedOf = used && limit ? t('terms_used_of', { used: fmt(used), limit: fmt(limit) }) : '';
      const fact = (label, value) => h('div', null, h('dt', null, label), h('dd', null, value));

      // the invoices column only when there is something for it: else the terms take the whole width
      const side = invoices.length > 0 || hasTerms;
      box.replaceChildren(h('div', { class: 'card' },
        h('div', null, h('h2', null, text(props, 'heading', t('terms_title'))), v.company ? h('p', { class: 'muted' }, v.company) : null),
        h('div', { class: side ? 'terms' : 'wd' },
          h('div', { class: 'wd' },
            h('dl', { class: 'facts' },
              fact(t('terms_terms'), hasTerms ? t('terms_net', { days: netDays }) : t('terms_none')),
              hasTerms && limit ? fact(t('terms_limit'), fmt(limit)) : null,
              hasTerms && available ? fact(t('terms_available'), fmt(available)) : null,
              isMoney(v.minimum_order) ? fact(t(v.minimum_first_order === true ? 'terms_minimum_first' : 'terms_minimum'), fmt(v.minimum_order)) : null),
            hasTerms ? null : h('p', { class: 'small muted' }, t('terms_none_text')),
            hasTerms && share !== null && usedOf
              ? h('div', { class: 'wd', style: 'gap:6px' },
                h('div', { class: share >= 80 ? 'meter high' : 'meter', role: 'img', 'aria-label': usedOf }, h('span', { style: `width:${share}%` })),
                h('p', { class: 'small muted', 'aria-hidden': 'true' }, usedOf))
              : null,
            v.on_hold === true ? h('p', { class: 'hold', role: 'status' }, icon('clock'), h('span', null, t('terms_hold'))) : null),
          side ? h('div', null,
            invoices.length
              ? h('div', { class: 'scroll' }, h('table', null,
                h('caption', null, t('terms_open')),
                h('thead', null, h('tr', null,
                  h('th', { scope: 'col' }, t('terms_invoice')), h('th', { scope: 'col' }, t('terms_due')), h('th', { scope: 'col', class: 'num' }, t('terms_amount')))),
                h('tbody', null, invoices.map((o) => {
                  const name = o.invoice_number || o.number;
                  const href = safeUrl(o.invoice_url) || (o.number ? hrefOf(context, `/account/orders/${encodeURIComponent(o.number)}`) : null);
                  return h('tr', null,
                    h('th', { scope: 'row', class: 'inv' }, href ? h('a', { href, target: o.invoice_url ? '_blank' : null, rel: 'noopener', 'aria-label': t('terms_view_invoice', { number: name }) }, name) : name),
                    h('td', null, h('span', { class: 'due' }, typeof o.due_after_shipping === 'number' && !o.date_due ? t('terms_due_shipping', { count: o.due_after_shipping }) : date(o.date_due, locale, true), o.overdue ? h('span', { class: 'late' }, t('terms_overdue')) : null)),
                    h('td', { class: 'num' }, fmt(o.total)));
                }))))
              : hasTerms ? h('p', { class: 'muted' }, t('terms_none_open')) : null,
            // the printable statement: open invoices by age and payments received (the app's /statement page)
            (hasTerms || invoices.length) && typeof context.proxy === 'string' ? h('p', { class: 'small statement' }, h('a', { href: `${context.proxy}/statement`, target: '_blank', rel: 'noopener' }, t('terms_statement'))) : null,
            howToPay && (hasTerms || invoices.length)
              ? h('div', { class: 'pay' }, h('h3', null, t('terms_how_to_pay')), h('p', null, howToPay))
              : null) : null)));
    }

    if (isSample(context)) render(context.sample);
    else load();
    return stop;
  }

  // ---------- Account summary ----------

  // The approved buyer's account at a glance, on the overview: priced quotes waiting for them, what's due on terms
  // (and how much is overdue) and the credit left, each linking to the app's page for it. Read from the same routes
  // as Your quotes and Payment terms; a part with nothing to show is left out, and nothing at all for anyone else.
  function mountSummary(element, context) {
    const { box, t, alive, stop } = setup(element, context, 'sum_title');
    if (!accountOverview(context)) return stop;
    const props = context.props || {};
    const locale = localeOf(context);

    function load() {
      loading(box, t, 'tiles');
      Promise.all([call(context, '/terms'), call(context, '/quotes')]).then(
        ([terms, quotes]) => alive() && render(terms, quotes && Array.isArray(quotes.results) ? quotes.results : []),
        (err) => alive() && failed(box, t, err, load),
      );
    }

    function render(v, quotes) {
      if (!v || v.approved !== true) return box.replaceChildren();
      const fmt = (m) => money(m.amount, m.currency, locale) || m.formatted;
      const now = Date.now();
      // priced quotes the buyer can still accept
      const toReview = (Array.isArray(quotes) ? quotes : []).filter((q) => q && q.status === 'quoted' && !(q.date_expires && Date.parse(q.date_expires) < now)).length;
      const invoices = (Array.isArray(v.open_orders) ? v.open_orders : []).filter((o) => o && isMoney(o.total));
      const hasTerms = typeof v.net_days === 'number' && v.net_days > 0 && (v.eligible === true || v.on_hold === true);
      // the total due when the invoices share a currency, else their count
      const currencies = new Set(invoices.map((o) => o.total.currency));
      const due = invoices.length && currencies.size === 1
        ? fmt({ amount: Math.round(invoices.reduce((n, o) => n + o.total.amount, 0) * 100) / 100, currency: invoices[0].total.currency, formatted: '' })
        : String(invoices.length);
      const overdue = invoices.filter((o) => o.overdue === true).length;
      const available = isMoney(v.credit_available) ? v.credit_available : null;
      const limit = isMoney(v.credit_limit) ? v.credit_limit : null;

      const tile = (label, value, extra, link, href) => h('div', { class: 'tile' },
        h('dt', null, label),
        h('dd', null, value, extra),
        link && href ? h('dd', { class: 'small' }, h('a', { href }, link)) : null);
      const tiles = [
        toReview > 0 ? tile(t('sum_quotes'), String(toReview), null, t('sum_quotes_link'), hrefOf(context, '/wholesale/quotes')) : null,
        hasTerms || invoices.length
          ? tile(t('sum_due'), invoices.length ? due : t('sum_due_none'),
            overdue ? h('span', { class: 'late' }, t('sum_overdue', { count: overdue })) : null,
            invoices.length ? t('sum_due_link') : null, hrefOf(context, '/wholesale/invoices'))
          : null,
        hasTerms && available ? tile(t('sum_credit'), fmt(available), limit ? h('span', { class: 'of' }, t('sum_credit_of', { limit: fmt(limit) })) : null) : null,
      ].filter(Boolean);
      if (!tiles.length) return box.replaceChildren();
      box.replaceChildren(h('div', { class: 'wd' },
        h(headingTag(context), null, text(props, 'heading', t('sum_title'))),
        h('dl', { class: 'facts tiles' }, tiles)));
    }

    if (isSample(context)) render(context.sample.terms, context.sample.quotes);
    else load();
    return stop;
  }

  // ---------- Wholesale info ----------

  // The store's wholesale terms for businesses deciding to apply: the minimums of the group approved businesses join,
  // payment terms, lead time, quotes and a contact, then Apply (or that the shopper is approved, or under review).
  // The same for every shopper but that last part; in the editor its sample is the options data (a guest's view).
  function mountInfo(element, context) {
    const { box, t, alive, stop } = setup(element, context, 'info_title');
    if (!signInView(context)) return stop;
    const props = context.props || {};
    const locale = localeOf(context);
    const apply = () => hrefOf(context, pageOf(props, 'apply_page', '/wholesale/apply'));

    function load() {
      loading(box, t);
      call(context, '/info').then(
        (v) => alive() && render(v),
        (err) => alive() && failed(box, t, err, load),
      );
    }

    // the approved buyer's prices as a spreadsheet: fetched, then saved under the file's name
    function priceList() {
      const note = h('div', { class: 'note error', role: 'alert', tabindex: '-1', hidden: true });
      const button = h('button', { type: 'button', class: 'btn secondary', disabled: isSample(context) }, icon('download'), t('info_prices'));
      button.addEventListener('click', async () => {
        if (button.disabled) return;
        button.disabled = true;
        note.hidden = true;
        button.replaceChildren(h('span', { class: 'spin', 'aria-hidden': 'true' }), t('info_prices_busy'));
        let problem = null;
        try {
          const res = await fetch(`${context.proxy}/price-list`, { headers: { accept: 'text/csv' }, credentials: 'same-origin' });
          if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            problem = res.status < 500 && data && typeof data.error === 'string' ? data.error : t('failed');
          } else if (alive()) {
            const url = URL.createObjectURL(await res.blob());
            const a = h('a', { href: url, download: t('info_prices_file') + '.csv', hidden: true });
            box.append(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 10000);
          }
        } catch {
          problem = t('offline');
        }
        if (!alive()) return;
        button.disabled = false;
        button.replaceChildren(icon('download'), t('info_prices'));
        if (problem) {
          note.replaceChildren(h('p', null, problem));
          note.hidden = false;
          note.focus();
        }
      });
      return [note, h('div', { class: 'btns' }, button, h('p', { class: 'small muted' }, t('info_prices_hint')))];
    }

    const stateBox = (name, title, line) => h('div', { class: 'state', role: 'status' }, h('h3', null, icon(name), title), line ? h('p', null, line) : null);

    function render(v) {
      if (!v || typeof v !== 'object') v = {};
      const fmt = (m) => money(m.amount, m.currency, locale) || m.formatted;
      const group = typeof v.approval_group === 'string' ? v.approval_group : '';
      const minOf = (list) => (Array.isArray(list) ? list.find((m) => m && m.group === group && isMoney(m.amount)) : null);
      const minimum = minOf(v.minimums);
      const first = minOf(v.first_order_minimums);
      const netDays = v.terms === true && typeof v.net_days === 'number' && v.net_days > 0 ? v.net_days : null;
      const leadTime = typeof v.lead_time === 'string' ? v.lead_time.trim() : '';
      const email = typeof v.contact_email === 'string' && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(v.contact_email) ? v.contact_email : '';
      const time = typeof v.review_time === 'string' ? v.review_time.trim() : '';
      // amounts large, as Payment terms shows them; words at the text's size
      const fact = (label, value, words) => h('div', null, h('dt', null, label), h('dd', words ? { class: 'txt' } : null, value));
      const facts = [
        first ? fact(t('terms_minimum_first'), fmt(first.amount)) : null,
        minimum ? fact(t('terms_minimum'), fmt(minimum.amount)) : null,
        netDays ? fact(t('info_terms'), t('info_terms_value', { days: netDays }), true) : null,
        leadTime ? fact(t('info_lead_time'), leadTime, true) : null,
        v.quotes === true ? fact(t('info_quotes'), t('info_quotes_value'), true) : null,
      ].filter(Boolean);

      let next;
      if (v.approved === true) next = [stateBox('check', t('apply_approved_title'), t('apply_approved_text')), priceList()];
      else if (v.under_review === true) next = stateBox('clock', t('apply_review_title'), time ? t('apply_review_text', { time }) : t('apply_review_soon'));
      else {
        next = h('div', { class: 'btns' },
          h('a', { class: 'btn', href: apply() }, t('info_apply')),
          time ? h('p', { class: 'small muted' }, t('info_review', { time })) : null);
      }
      box.replaceChildren(h('div', { class: 'card' },
        h('div', { class: 'wd', style: 'gap:6px' },
          h(headingTag(context), null, text(props, 'heading', t('info_title'))),
          h('p', { class: 'lead' }, text(props, 'text', t('info_text')))),
        facts.length ? h('dl', { class: 'facts info' }, facts) : null,
        next,
        (v.approved === true && repLine(t, v.rep, true)) || (email ? h('p', { class: 'small muted' }, t('info_contact'), ' ', h('a', { href: `mailto:${email}` }, email)) : null)));
    }

    if (isSample(context)) render(context.sample);
    else load();
    return stop;
  }

  // ---------- Your company ----------

  // The signed-in buyer's company: its buyers, open invitations and ship-to locations. Its admins invite colleagues
  // (the app emails a link that works once), remove buyers, cancel invitations and keep the locations, which the app
  // copies to every buyer's address book for checkout. Other buyers see the list. Nothing for anyone else.
  const COUNTRIES = 'ADAEAFAGAIALAMAOAQARASATAUAWAXAZBABBBDBEBFBGBHBIBJBLBMBNBOBQBRBSBTBVBWBYBZCACCCDCFCGCHCICKCLCMCNCOCRCUCVCWCXCYCZDEDJDKDMDODZECEEEGEHERESETFIFJFKFMFOFRGAGBGDGEGFGGGHGIGLGMGNGPGQGRGSGTGUGWGYHKHMHNHRHTHUIDIEILIMINIOIQIRISITJEJMJOJPKEKGKHKIKMKNKPKRKWKYKZLALBLCLILKLRLSLTLULVLYMAMCMDMEMFMGMHMKMLMMMNMOMPMQMRMSMTMUMVMWMXMYMZNANCNENFNGNINLNONPNRNUNZOMPAPEPFPGPHPKPLPMPNPRPSPTPWPYQARERORSRURWSASBSCSDSESGSHSISJSKSLSMSNSOSRSSSTSVSXSYSZTCTDTFTGTHTJTKTLTMTNTOTRTTTVTWTZUAUGUMUSUYUZVAVCVEVGVIVNVUWFWSYEYTZAZMZW'.match(/../g);
  function countryName(code, locale) {
    try {
      return new Intl.DisplayNames([locale || 'en'], { type: 'region' }).of(code) || code;
    } catch {
      return code;
    }
  }

  // a form's labeled fields, their errors and the form's own error note (as the application form shows them)
  function fieldKit(t) {
    const fields = new Map();
    const note = h('div', { class: 'note error', role: 'alert', tabindex: '-1', hidden: true });
    function field(id, label, o = {}) {
      const fid = `wd${++uid}-${id}`;
      const attrs = { id: fid, name: id, maxlength: o.max, required: o.required, autocomplete: o.auto, inputmode: o.mode };
      const input = o.options
        ? h('select', attrs, o.options.map(([value, name]) => h('option', { value, selected: value === o.value }, name)))
        : o.rows ? h('textarea', { ...attrs, rows: o.rows, spellcheck: 'false' }) : h('input', { ...attrs, type: o.type || 'text' });
      if (o.value && !o.options) input.value = o.value;
      const hint = o.hint ? h('span', { id: `${fid}-hint`, class: 'hint' }, o.hint) : null;
      const err = h('span', { id: `${fid}-err`, class: 'err', hidden: true });
      if (hint) input.setAttribute('aria-describedby', hint.id);
      fields.set(id, { input, err, hint });
      return h('div', { class: 'field' },
        h('label', { for: fid }, label, o.required ? [h('span', { class: 'req', 'aria-hidden': 'true' }, ' *'), h('span', { class: 'sr' }, ` (${t('apply_required')})`)] : null),
        input, hint, err);
    }
    function clear() {
      note.hidden = true;
      for (const { input, err, hint } of fields.values()) {
        err.hidden = true;
        err.textContent = '';
        input.removeAttribute('aria-invalid');
        if (hint) input.setAttribute('aria-describedby', hint.id);
        else input.removeAttribute('aria-describedby');
      }
    }
    function refused(errors) {
      let first = null;
      for (const [id, text] of Object.entries(errors)) {
        const x = fields.get(id);
        if (!x) continue;
        x.err.textContent = text;
        x.err.hidden = false;
        x.input.setAttribute('aria-invalid', 'true');
        x.input.setAttribute('aria-describedby', [x.hint && x.hint.id, x.err.id].filter(Boolean).join(' '));
        first = first || x.input;
      }
      note.replaceChildren(h('p', null, errors._form || (first ? t('form_errors') : t('failed'))));
      note.hidden = false;
      (first || note).focus();
    }
    const values = () => Object.fromEntries(Array.from(fields, ([id, x]) => [id, x.input.value]));
    return { field, note, clear, refused, values, first: () => fields.values().next().value?.input };
  }

  function mountCompany(element, context) {
    const { box, t, alive, stop } = setup(element, context, 'co_title');
    if (!accountOverview(context)) return stop;
    const props = context.props || {};
    const locale = localeOf(context);
    let flash = null; // the app's last answer, kept above the lists after they reload
    let opened = null; // the open form ('invite', 'location' or 'location:<id>') or confirmation ('remove:<id>')
    let data = null;

    function load(quiet) {
      if (!quiet) loading(box, t, 'table');
      return call(context, '/company').then(
        (v) => alive() && render(v),
        (err) => alive() && failed(box, t, err, () => load()),
      );
    }

    const status = h('div', { class: 'status', role: 'status', 'aria-live': 'polite' });
    function showFlash() {
      status.replaceChildren(flash && flash.text
        ? h('div', { class: `note ${flash.tone === 'error' ? 'error' : flash.tone === 'info' ? 'info' : 'success'}` }, h('p', null, flash.text))
        : '');
      if (flash) status.scrollIntoView({ block: 'nearest' });
    }

    // Sends a change; on success the lists reload and the forms close. A refusal stays on its form (refused) or, for a
    // button, shows above the lists.
    async function send(action, body, button, busyText, refused) {
      if (isSample(context)) return;
      const label = Array.from(button.childNodes);
      button.disabled = true;
      button.replaceChildren(h('span', { class: 'spin', 'aria-hidden': 'true' }), busyText);
      const restore = () => {
        button.disabled = false;
        button.replaceChildren(...label);
      };
      try {
        const answer = await call(context, `/company/${action}`, body);
        if (!alive()) return;
        if (answer.errors) {
          restore();
          if (refused) refused(answer.errors);
          else {
            flash = { tone: 'error', text: answer.errors._form || Object.values(answer.errors)[0] || t('failed') };
            showFlash();
          }
          return;
        }
        flash = answer.message || null;
        opened = null;
        await load(true);
      } catch (err) {
        if (!alive()) return;
        restore();
        if (refused) refused({ _form: err.message });
        else {
          flash = { tone: 'error', text: err.message };
          showFlash();
        }
      }
    }

    const kit = () => fieldKit(t);

    // opens or closes a form or confirmation, then focuses its first field (or, closing, the button that opened it)
    function toggle(key, focusBack) {
      opened = opened === key ? null : key;
      render(data);
      const target = opened ? box.querySelector('[data-open] input, [data-open] select, [data-open] button') : focusBack && box.querySelector(`[data-key="${focusBack}"]`);
      if (target) target.focus();
    }
    const cancel = (key) => h('button', { type: 'button', class: 'btn secondary', onclick: () => toggle(opened, key) }, t('co_cancel'));

    function memberRow(m, v) {
      const name = m.name || m.email || '';
      const key = `remove:${m.id}`;
      const confirming = opened === key;
      let remove = null;
      if (v.can_manage && !m.you) {
        remove = h('button', { type: 'button', class: 'btn secondary small', 'data-key': key, 'aria-expanded': String(confirming), 'aria-label': t('co_remove_named', { name }), onclick: () => toggle(key, key) }, t('co_remove'));
      }
      let confirm = null;
      if (confirming) {
        const yes = h('button', { type: 'button', class: 'btn small' }, t('co_remove'));
        yes.addEventListener('click', () => send('remove', { member: m.id }, yes, t('co_removing')));
        confirm = h('div', { class: 'confirm', 'data-open': '' },
          h('p', null, t('co_remove_confirm', { name, company: v.company || '' })),
          h('div', { class: 'btns' }, yes, h('button', { type: 'button', class: 'btn secondary small', onclick: () => toggle(key, key) }, t('co_keep'))));
      }
      return h('li', { class: 'person' },
        h('div', { class: 'prow' },
          h('div', null,
            h('div', { class: 'qhead' }, h('span', { class: 'pname' }, name),
              h('span', { class: `badge ${m.role === 'admin' ? 'quoted' : ''}` }, t(m.role === 'admin' ? 'co_admin' : 'co_buyer')),
              m.you ? h('span', { class: 'badge' }, t('co_you')) : null),
            m.email ? h('span', { class: 'sub' }, m.email) : null),
          remove),
        confirm);
    }

    function inviteRow(i) {
      const key = `invite:${i.id}`;
      const cancelInvite = h('button', { type: 'button', class: 'btn secondary small', 'data-key': key, 'aria-label': t('co_cancel_invite_named', { email: i.email }) }, t('co_cancel_invite'));
      cancelInvite.addEventListener('click', () => send('remove', { invite: i.id }, cancelInvite, t('co_removing')));
      return h('li', { class: 'person' },
        h('div', { class: 'prow' },
          h('div', null,
            h('div', { class: 'qhead' }, h('span', { class: 'pname' }, i.email),
              h('span', { class: 'badge' }, t('co_invited')),
              h('span', { class: `badge ${i.role === 'admin' ? 'quoted' : ''}` }, t(i.role === 'admin' ? 'co_admin' : 'co_buyer'))),
            h('span', { class: 'sub' }, t('co_invite_dates', { date: date(i.date_created, locale), expires: date(i.date_expires, locale) }))),
          cancelInvite));
    }

    function inviteForm() {
      const k = kit();
      const button = h('button', { type: 'submit', class: 'btn' }, t('co_invite_send'));
      const f = h('form', { class: 'panel', novalidate: true, 'data-open': '' },
        h('h4', null, t('co_invite')),
        k.note,
        // one above the other: the form is in half the block's width beside the locations
        k.field('email', t('co_invite_email'), { type: 'email', required: true, max: 254, auto: 'off', mode: 'email' }),
        k.field('role', t('co_invite_role'), { options: [['buyer', t('co_buyer')], ['admin', t('co_admin')]], value: 'buyer', hint: t('co_role_hint') }),
        h('p', { class: 'small muted' }, t('co_invite_note')),
        h('div', { class: 'btns' }, button, cancel('invite')));
      f.addEventListener('submit', (event) => {
        event.preventDefault();
        k.clear();
        send('invite', k.values(), button, t('co_inviting'), k.refused);
      });
      return f;
    }

    function addressLines(l) {
      const place = [l.city, [l.state, l.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
      return [l.address1, l.address2, place, l.country ? countryName(l.country, locale) : '', l.phone].filter(Boolean);
    }

    function locationForm(l, v) {
      const k = kit();
      const editing = Boolean(l);
      const x = l || {};
      const country = x.country || v.country || '';
      const options = COUNTRIES.map((c) => [c, countryName(c, locale)]).sort((a, b) => a[1].localeCompare(b[1], locale));
      if (!country) options.unshift(['', t('co_country_choose')]);
      const button = h('button', { type: 'submit', class: 'btn' }, t('co_location_save'));
      const f = h('form', { class: 'panel', novalidate: true, 'data-open': '' },
        h('h4', null, editing ? t('co_location_edit_named', { name: x.name }) : t('co_location_add')),
        k.note,
        k.field('name', t('co_location_name'), { required: true, max: 80, value: x.name, hint: t('co_location_name_hint') }),
        k.field('address1', t('co_address1'), { required: true, max: 120, auto: 'address-line1', value: x.address1 }),
        k.field('address2', t('co_address2'), { max: 120, auto: 'address-line2', value: x.address2 }),
        h('div', { class: 'two' },
          k.field('city', t('co_city'), { required: true, max: 80, auto: 'address-level2', value: x.city }),
          k.field('state', t('co_state'), { max: 80, auto: 'address-level1', value: x.state })),
        h('div', { class: 'two' },
          k.field('zip', t('co_zip'), { max: 20, auto: 'postal-code', value: x.zip }),
          k.field('country', t('co_country'), { required: true, auto: 'country', options, value: country })),
        k.field('phone', t('co_phone'), { type: 'tel', max: 40, auto: 'tel', mode: 'tel', value: x.phone }),
        h('div', { class: 'btns' }, button, cancel(editing ? `location:${x.id}` : 'location')));
      f.addEventListener('submit', (event) => {
        event.preventDefault();
        k.clear();
        send('location', { ...k.values(), ...(editing ? { id: x.id } : {}) }, button, t('co_saving'), k.refused);
      });
      return f;
    }

    function locationCard(l, v) {
      const editKey = `location:${l.id}`;
      const removeKey = `remove-location:${l.id}`;
      if (opened === editKey) return h('li', null, locationForm(l, v));
      let tools = null;
      if (v.can_manage) {
        let confirm = null;
        if (opened === removeKey) {
          const yes = h('button', { type: 'button', class: 'btn small' }, t('co_remove'));
          yes.addEventListener('click', () => send('location', { id: l.id, delete: true }, yes, t('co_removing')));
          confirm = h('div', { class: 'confirm', 'data-open': '' },
            h('p', null, t('co_location_remove_confirm', { name: l.name })),
            h('div', { class: 'btns' }, yes, h('button', { type: 'button', class: 'btn secondary small', onclick: () => toggle(removeKey, removeKey) }, t('co_keep'))));
        }
        tools = [
          h('div', { class: 'btns' },
            h('button', { type: 'button', class: 'btn secondary small', 'data-key': editKey, 'aria-label': t('co_location_edit_named', { name: l.name }), onclick: () => toggle(editKey, editKey) }, t('co_location_edit')),
            h('button', { type: 'button', class: 'btn secondary small', 'data-key': removeKey, 'aria-expanded': String(opened === removeKey), 'aria-label': t('co_remove_named', { name: l.name }), onclick: () => toggle(removeKey, removeKey) }, t('co_remove'))),
          confirm,
        ];
      }
      return h('li', { class: 'loc' },
        h('div', { class: 'locname' }, icon('pin'), h('strong', null, l.name)),
        h('address', null, addressLines(l).map((line, i) => (i ? [h('br'), line] : line))),
        tools);
    }

    function render(v) {
      // only for approved buyers: nothing for anyone else
      if (!v || v.approved !== true) return box.replaceChildren();
      data = v;
      const members = (Array.isArray(v.members) ? v.members : []).filter((m) => m && typeof m.id === 'string').slice(0, 100);
      const invites = v.can_manage ? (Array.isArray(v.invites) ? v.invites : []).filter((i) => i && typeof i.id === 'string').slice(0, 100) : [];
      const locations = (Array.isArray(v.locations) ? v.locations : []).filter((l) => l && typeof l.id === 'string' && l.name).slice(0, 50);
      const max = typeof v.max_members === 'number' ? v.max_members : 50;
      const maxLocations = typeof v.max_locations === 'number' ? v.max_locations : 20;
      const canInvite = v.can_manage && members.length + invites.length < max;
      const canAdd = v.can_manage && locations.length < maxLocations;

      box.replaceChildren(h('div', { class: 'card' },
        h('div', null, h('h2', null, text(props, 'heading', t('co_title'))), v.company ? h('p', { class: 'muted' }, v.company) : null),
        repLine(t, v.rep),
        status,
        h('div', { class: 'company' },
          h('div', { class: 'wd', style: 'gap:12px' },
            h('h3', null, t('co_buyers')),
            h('ul', { class: 'people' }, members.map((m) => memberRow(m, v)), invites.map(inviteRow)),
            opened === 'invite'
              ? inviteForm()
              : canInvite ? h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn secondary', 'data-key': 'invite', 'aria-expanded': 'false', onclick: () => toggle('invite') }, t('co_invite'))) : null),
          h('div', { class: 'wd', style: 'gap:12px' },
            h('h3', null, t('co_locations')),
            locations.length
              ? h('ul', { class: 'locs' }, locations.map((l) => locationCard(l, v)))
              : h('p', { class: 'muted' }, t(v.can_manage ? 'co_locations_none_admin' : 'co_locations_none')),
            opened === 'location'
              ? locationForm(null, v)
              : canAdd ? h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn secondary', 'data-key': 'location', 'aria-expanded': 'false', onclick: () => toggle('location') }, t('co_location_add'))) : null,
            locations.length ? h('p', { class: 'small muted' }, t('co_locations_note')) : null)),
        v.can_manage ? null : h('p', { class: 'small muted' }, t('co_admins_only'))));
      showFlash();
    }

    if (isSample(context)) render(context.sample);
    else load();
    return stop;
  }

  // ---------- Your quotes ----------

  const STATUS = ['requested', 'quoted', 'accepted', 'ordered', 'declined', 'expired'];

  function mountQuotes(element, context) {
    const { box, t, alive, stop } = setup(element, context, 'quotes_title');
    if (!accountOverview(context)) return stop;
    const props = context.props || {};
    const locale = localeOf(context);
    let flash = null; // the app's last answer, kept above the list after it reloads

    function load(quiet) {
      if (!quiet) loading(box, t, 'table');
      return call(context, '/quotes').then(
        (v) => alive() && render(v),
        (err) => alive() && failed(box, t, err, () => load()),
      );
    }

    async function act(path, body, button, busyText) {
      if (isSample(context)) return;
      const label = Array.from(button.childNodes);
      button.disabled = true;
      button.replaceChildren(h('span', { class: 'spin', 'aria-hidden': 'true' }), busyText);
      try {
        const answer = await call(context, path, body);
        if (!alive()) return;
        flash = answer.errors
          ? { tone: 'error', text: answer.errors._form || Object.values(answer.errors)[0] || t('failed') }
          : answer.message || null;
        if (answer.errors) {
          button.disabled = false;
          button.replaceChildren(...label);
          showFlash();
        } else {
          await load(true);
        }
      } catch (err) {
        if (!alive()) return;
        flash = { tone: 'error', text: err.message };
        button.disabled = false;
        button.replaceChildren(...label);
        showFlash();
      }
    }

    const status = h('div', { class: 'status', role: 'status', 'aria-live': 'polite' });
    function showFlash() {
      status.replaceChildren(flash && flash.text
        ? h('div', { class: `note ${flash.tone === 'error' ? 'error' : flash.tone === 'info' ? 'info' : 'success'}` }, h('p', null, flash.text))
        : '');
      if (flash) status.scrollIntoView({ block: 'nearest' });
    }

    function quote(q) {
      const lines = (Array.isArray(q.items) ? q.items : []).filter((l) => l && l.product_name).slice(0, 100);
      const total = typeof q.total === 'number' ? q.total : q.total_requested;
      const number = q.number || '';
      const count = typeof q.item_count === 'number' ? q.item_count : lines.length;
      const checkout = q.status === 'accepted' ? safeUrl(q.checkout_url) : null;
      const word = STATUS.includes(q.status) ? t(`quote_${q.status}`) : '';
      const sub = [date(q.date_created, locale), t('quote_lines', { count }), q.po_number ? t('quote_po', { po: q.po_number }) : ''].filter(Boolean).join(' · ');

      let acts = null;
      if (q.status === 'quoted') {
        const accept = h('button', { type: 'button', class: 'btn', 'aria-label': t('quote_accept_named', { number }) }, t('quote_accept'));
        accept.addEventListener('click', () => act('/quotes/accept', { quote: q.id }, accept, t('quote_accepting')));
        const reason = h('textarea', { id: `wd${++uid}-reason`, name: 'reason', rows: 2, maxlength: 1000, style: 'min-height:64px' });
        const send = h('button', { type: 'submit', class: 'btn secondary' }, t('quote_decline_send'));
        const decline = h('form', { class: 'decline', hidden: true },
          h('div', { class: 'field' }, h('label', { for: reason.id }, t('quote_reason')), reason),
          h('div', { class: 'btns' }, send, h('button', { type: 'button', class: 'btn secondary', onclick: () => { decline.hidden = true; open.setAttribute('aria-expanded', 'false'); open.focus(); } }, t('quote_keep'))));
        decline.addEventListener('submit', (event) => {
          event.preventDefault();
          act('/quotes/decline', { quote: q.id, reason: reason.value }, send, t('quote_declining'));
        });
        const open = h('button', { type: 'button', class: 'btn secondary', 'aria-expanded': 'false', 'aria-label': t('quote_decline_named', { number }) }, t('quote_decline'));
        open.addEventListener('click', () => {
          decline.hidden = !decline.hidden;
          open.setAttribute('aria-expanded', String(!decline.hidden));
          if (!decline.hidden) reason.focus();
        });
        acts = [h('div', { class: 'btns' }, accept, open), decline];
      } else if (checkout) {
        acts = [h('div', { class: 'btns' }, h('a', { class: 'btn', href: checkout }, t('quote_checkout'))), h('p', { class: 'small muted' }, t('quote_checkout_note'))];
      } else if (q.status === 'ordered' && q.order_number) {
        acts = h('a', { href: hrefOf(context, `/account/orders/${encodeURIComponent(q.order_number)}`) }, t('quote_order', { number: q.order_number }));
      }

      return h('li', { class: 'quote' },
        h('div', { class: 'qrow' },
          h('div', null,
            h('div', { class: 'qhead' }, h('span', { class: 'qno' }, t('quote', { number })), word ? h('span', { class: `badge ${q.status}` }, word) : null),
            h('span', { class: 'sub' }, sub)),
          h('div', { class: 'qside' },
            h('span', { class: 'total' }, money(total, q.currency, locale)),
            q.status === 'quoted' && q.date_expires ? h('span', { class: 'sub' }, t('quote_valid_until', { date: date(q.date_expires, locale) })) : null,
            q.status === 'requested' ? h('span', { class: 'sub' }, t('quote_awaiting')) : null)),
        q.reply ? h('p', { class: 'reply' }, h('span', { class: 'sr' }, `${t('quote_reply')}: `), q.reply) : null,
        acts,
        lines.length
          ? h('details', null,
            h('summary', null, t('quote_show_lines'), icon('chevron')),
            h('div', { class: 'scroll' }, h('table', null,
              h('thead', null, h('tr', null,
                h('th', { scope: 'col' }, t('quote_product')),
                h('th', { scope: 'col', class: 'num' }, t('quote_quantity')),
                h('th', { scope: 'col', class: 'num' }, t('quote_asked')),
                h('th', { scope: 'col', class: 'num' }, t('quote_quoted_price')))),
              h('tbody', null, lines.map((l) => h('tr', null,
                h('th', { scope: 'row', style: 'font-weight:500' }, [l.product_name, l.variant_name].filter(Boolean).join(' · '), l.sku ? h('span', { class: 'sku' }, l.sku) : null),
                h('td', { class: 'num' }, typeof l.quantity === 'number' ? l.quantity : ''),
                h('td', { class: 'num' }, money(l.price, q.currency, locale)),
                h('td', { class: 'num' }, money(l.price_quoted, q.currency, locale) || '–')))))))
          : null);
    }

    function render(v) {
      // a guest sees nothing
      if (!v || !v.signed_in) return box.replaceChildren();
      const list = (Array.isArray(v.results) ? v.results : []).filter((q) => q && typeof q.id === 'string').slice(0, 20);
      box.replaceChildren(h('div', { class: 'card' },
        h('h2', null, text(props, 'heading', t('quotes_title'))),
        status,
        list.length ? h('ul', { class: 'quotes' }, list.map(quote)) : h('p', { class: 'muted' }, t('quotes_none'))));
      showFlash();
    }

    // the editor's sample: the quotes data source's declared sample (a list of quotes)
    if (isSample(context)) render(Array.isArray(context.sample) ? { signed_in: true, results: context.sample } : context.sample);
    else load();
    return stop;
  }

  // ---------- Quick order ----------

  const ROWS = 5; // rows shown at first; up to MAX_ROWS (swell.json quick_order fields sku_1 … sku_10)
  const MAX_ROWS = 10;
  const SKU_RE = /^[A-Za-z0-9][A-Za-z0-9._\-/#+]{0,63}$/;
  // The storefront cart's notices (context.cart's result.notice) in the block's words; any other refusal is qo_added_none
  const NOTICE_WORDS = { partial: 'qo_added_some', item_unavailable: 'qo_item_unavailable', quantity_unavailable: 'qo_quantity_unavailable', rate_limited: 'rate_limited', unavailable: 'failed', session_reset: 'failed' };
  // What the app's check says (its problems and roundings: one of these words and its values) in the block's words; the
  // app's English for anything else
  const QO_SAID = ['qo_not_sku', 'qo_bad_qty', 'qo_line_unreadable', 'qo_line_not_sku', 'qo_line_bad_qty', 'qo_total_qty', 'qo_too_many', 'qo_has_options',
    'qo_discontinued', 'qo_out_of_stock', 'qo_subscription_only', 'qo_not_found', 'qo_unavailable', 'qo_case_over_max', 'qo_round_case', 'qo_round_min',
    'qo_no_sku', 'qo_more_lines'];
  const saidText = (t, s) => (s && QO_SAID.includes(s.code) && s.values && typeof s.values === 'object' ? t(s.code, s.values) : s && typeof s.text === 'string' ? s.text : '');
  // "a; b; c; and 4 more." (at most 3 by name)
  const listText = (t, texts) => `${texts.slice(0, 3).join('; ')}${texts.length > 3 ? `; ${t('qo_and_more', { count: texts.length - 3 })}` : ''}.`;

  function mountQuickOrder(element, context) {
    const { box, t, alive, stop } = setup(element, context, 'qo_title');
    if (!accountOverview(context)) return stop;
    const props = context.props || {};

    function load() {
      loading(box, t, 'table');
      call(context, '/wholesale').then(
        (state) => alive() && render(state),
        (err) => alive() && failed(box, t, err, load),
      );
    }

    const card = (...body) => box.replaceChildren(h('div', { class: 'card' },
      h(headingTag(context), null, text(props, 'heading', t('qo_title'))), ...body));

    // the application page: the block's Application page setting, else the app's own
    const apply = () => hrefOf(context, pageOf(props, 'apply_page', '/wholesale/apply'));

    function render(state) {
      if (state.approved) return form();
      // on account pages the block is for buyers only; elsewhere it says why there is no form
      if (inAccount(context)) return box.replaceChildren();
      if (!state.signed_in) {
        return card(h('p', { class: 'lead' }, t('qo_guest')), h('div', { class: 'btns' },
          h('a', { class: 'btn', href: signInHref(context) }, t('sign_in')),
          h('a', { class: 'btn secondary', href: apply() }, t('qo_apply'))));
      }
      if (state.application && state.application.status === 'new') return card(h('p', { class: 'lead' }, t('qo_review')));
      card(h('p', { class: 'lead' }, t('qo_not_buyer')), h('div', { class: 'btns' }, h('a', { class: 'btn', href: apply() }, t('qo_apply'))));
    }

    // sample: the editor's stand-in rows, {entries: [{sku, quantity, name, to?}]}
    function form(sample) {
      const rows = [];
      const list = h('ol', { class: 'qo-rows' });
      const note = h('div', { class: 'note', role: 'alert', tabindex: '-1', hidden: true });
      const linesId = `wd${++uid}-lines`;
      const lines = h('textarea', { id: linesId, name: 'lines', rows: 6, maxlength: 20000, spellcheck: 'false', 'aria-describedby': `${linesId}-hint` });
      const linesFound = h('p', { class: 'found', id: `${linesId}-found`, 'aria-live': 'polite' });
      const linesErr = h('p', { class: 'found bad', id: `${linesId}-err`, 'aria-live': 'polite' });
      const subtotal = h('p', { class: 'qo-total', 'aria-live': 'polite', hidden: true });
      const paste = h('details', { class: 'more' },
        h('summary', null, t('qo_paste'), icon('chevron')),
        h('div', { class: 'field', style: 'margin-top:12px' },
          h('label', { for: linesId }, t('qo_paste_label')),
          lines,
          h('span', { id: `${linesId}-hint`, class: 'hint' }, t('qo_paste_hint')),
          linesFound, linesErr));
      const more = h('button', { type: 'button', class: 'btn secondary small' }, t('qo_add_row'));
      const submit = h('button', { type: 'submit', class: 'btn', disabled: isSample(context) }, t('qo_submit'));
      // Save as list: the rows and pasted lines as one of the company's saved lists, in a form of its own below
      const saveAs = h('button', { type: 'button', class: 'btn secondary', 'aria-expanded': 'false' }, t('qo_save'));
      const sk = fieldKit(t);
      const saveButton = h('button', { type: 'submit', class: 'btn' }, t('sl_save'));
      const saveForm = h('form', { class: 'panel', novalidate: true, hidden: true },
        h('h4', null, t('qo_save_title')),
        sk.note,
        sk.field('name', t('sl_name'), { required: true, max: 80, auto: 'off', hint: t('qo_save_hint') }),
        h('div', { class: 'btns' }, saveButton, h('button', { type: 'button', class: 'btn secondary', onclick: () => openSave(false) }, t('co_cancel'))));
      function openSave(on) {
        saveForm.hidden = !on;
        saveAs.setAttribute('aria-expanded', String(on));
        sk.clear();
        (on ? sk.first() : saveAs).focus();
      }
      saveAs.addEventListener('click', () => openSave(saveForm.hidden));
      const f = h('form', { novalidate: true },
        note,
        h('div', { class: 'qo-head', 'aria-hidden': 'true' }, h('span', null, t('qo_sku')), h('span', null, t('qo_qty'))),
        list,
        h('div', { class: 'btns' }, more),
        paste,
        subtotal,
        h('div', { class: 'btns' }, submit, saveAs));

      function addRow() {
        const n = rows.length + 1;
        const id = `wd${++uid}-r${n}`;
        const sku = h('input', { id: `${id}-sku`, name: `sku_${n}`, maxlength: 64, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': t('qo_sku_row', { n }), 'aria-describedby': `${id}-found` });
        const qty = h('input', { id: `${id}-qty`, name: `qty_${n}`, type: 'number', min: 1, max: 9999, step: 1, inputmode: 'numeric', placeholder: '1', 'aria-label': t('qo_qty_row', { n }) });
        const found = h('p', { class: 'found', id: `${id}-found`, 'aria-live': 'polite' });
        // a spreadsheet pasted into a SKU box goes to the pasted list, which reads every line
        sku.addEventListener('paste', (event) => {
          const pasted = event.clipboardData && event.clipboardData.getData('text');
          if (!pasted || !/[\n\t]/.test(pasted.trim())) return;
          event.preventDefault();
          paste.open = true;
          lines.value = `${lines.value.trim() ? `${lines.value.trimEnd()}\n` : ''}${pasted.trim()}`;
          lines.focus();
          changed([]);
        });
        sku.addEventListener('change', () => changed([rows.indexOf(row)]));
        qty.addEventListener('change', () => sku.value.trim() && changed([rows.indexOf(row)]));
        const row = { sku, qty, found };
        rows.push(row);
        list.append(h('li', { class: 'qo-row' }, sku, qty, found));
        more.hidden = rows.length >= MAX_ROWS;
        return row;
      }
      for (let i = 0; i < ROWS; i++) addRow();
      more.addEventListener('click', () => addRow().sku.focus());
      lines.addEventListener('change', () => changed([]));

      const input = () => {
        const out = { lines: lines.value };
        rows.forEach((r, i) => {
          out[`sku_${i + 1}`] = r.sku.value.trim();
          out[`qty_${i + 1}`] = r.qty.value.trim();
        });
        return out;
      };
      const hasAny = () => rows.some((r) => r.sku.value.trim()) || lines.value.trim() !== '';

      // Shows the app's check: each row's product (and any rounding up to a case size) or why it can't be added
      function show(check) {
        const errors = check.errors || {};
        const entries = Array.isArray(check.entries) ? check.entries : [];
        // a field's problems in the block's words, when the app sends them one by one; else its English summary
        const problems = Array.isArray(check.problems) ? check.problems : null;
        const errorOf = (field) => {
          if (!problems) return errors[field];
          const texts = problems.filter((p) => p && p.field === field).map((p) => saidText(t, p)).filter(Boolean);
          return texts.length ? listText(t, texts) : '';
        };
        // prices: the buyer's, only on a page in the store's currency (Wave names a page's currency only when it's another)
        const currency = typeof check.currency === 'string' && !(context.storefront && context.storefront.currency) ? check.currency : null;
        const fmt = (n) => money(n, currency, localeOf(context));
        const priceOf = (entry) => {
          if (currency === null || typeof entry.amount !== 'number') return '';
          return (entry.to || entry.quantity) > 1 ? t('qo_line_price', { amount: fmt(entry.amount), price: fmt(entry.price) }) : fmt(entry.amount);
        };
        subtotal.hidden = currency === null || !(check.total > 0);
        subtotal.replaceChildren(subtotal.hidden ? '' : t('qo_subtotal', { amount: fmt(check.total) }));
        rows.forEach((r, i) => {
          const field = `sku_${i + 1}`;
          const entry = entries.find((e) => e && e.field === field);
          const error = errorOf(field);
          invalid(r.sku, Boolean(error));
          if (error) r.found.replaceChildren(error);
          else if (entry && entry.name) {
            r.found.replaceChildren(icon('check'), h('span', null, [entry.name, entry.to ? t('qo_rounded', { to: entry.to }) : '', priceOf(entry)].filter(Boolean).join(' · ')));
          } else r.found.replaceChildren();
          r.found.classList.toggle('bad', Boolean(error));
        });
        const fromList = entries.filter((e) => e && e.field === 'lines' && !e.problem).length;
        const linesError = errorOf('lines');
        invalid(lines, Boolean(linesError));
        linesFound.replaceChildren(...(fromList ? [icon('check'), h('span', null, t('qo_found', { count: fromList }))] : []));
        linesErr.replaceChildren(linesError || '');
        lines.setAttribute('aria-describedby', `${linesId}-hint ${linesId}-found ${linesId}-err`);
      }

      // Looks up what changed a moment after the buyer leaves a box; a later lookup replaces an earlier one
      let seq = 0;
      let timer = null;
      function changed(indexes) {
        if (isSample(context)) return;
        for (const i of indexes) {
          const r = rows[i];
          if (!r) continue;
          const sku = r.sku.value.trim();
          r.found.classList.remove('bad');
          r.sku.removeAttribute('aria-invalid');
          r.found.replaceChildren(sku && SKU_RE.test(sku) ? t('qo_looking') : '');
        }
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (!hasAny()) return show({});
          const mine = ++seq;
          call(context, '/quick-order', input()).then((check) => {
            if (alive() && mine === seq && Array.isArray(check.entries)) show(check);
          }, () => {
            // a failed lookup leaves the rows as typed: Add to cart checks again
            if (alive() && mine === seq) rows.forEach((r) => r.found.textContent === t('qo_looking') && r.found.replaceChildren());
          });
        }, 250);
      }

      function say(tone, message, extra) {
        note.className = `note ${tone}`;
        note.replaceChildren(h('p', null, message), extra || '');
        note.hidden = false;
        note.focus();
      }
      function busy(on, label) {
        submit.disabled = on;
        submit.replaceChildren(...(on ? [h('span', { class: 'spin', 'aria-hidden': 'true' }), label] : [t('qo_submit')]));
      }

      // Adds what can be added: through the storefront's cart when it offers one, else the app's action
      async function add(check) {
        const good = check.entries.filter((e) => !e.problem);
        const cart = cartOf(context);
        if (cart && typeof cart.add === 'function') {
          busy(true, t('qo_adding'));
          let result = null;
          try {
            result = await cart.add(check.lines, { preview: check.preview });
          } catch {
            result = null;
          }
          if (!alive()) return;
          busy(false);
          const status = result && result.status;
          if (status === 'ok') {
            rows.forEach((r) => { r.sku.value = ''; r.qty.value = ''; r.found.replaceChildren(); });
            lines.value = '';
            show({});
            const rounding = Array.isArray(check.rounding) ? check.rounding.map((s) => saidText(t, s)) : Array.isArray(check.rounded) ? check.rounded : [];
            const rounded = rounding.length ? ` ${t('qo_rounded_list', { list: rounding.join('; ') })}` : '';
            say('success', `${t('qo_added', { count: check.lines.length })}${rounded}`);
          } else say('error', t(status === 'error' || !result ? 'failed' : NOTICE_WORDS[result.notice] || (status === 'partial' ? 'qo_added_some' : 'qo_added_none')));
          return;
        }
        // the action adds the lines and the next page shows its message; only the lines that can be added are sent
        busy(true, t('qo_adding'));
        postForm(box, `${ACTIONS}/quick_order`, { lines: good.map((e) => `${e.sku}\t${e.quantity}`).join('\n'), _return: location.pathname });
      }

      let working = false;
      f.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (working || isSample(context)) return;
        note.hidden = true;
        if (!hasAny()) {
          say('error', t('qo_empty'));
          rows[0].sku.focus();
          return;
        }
        working = true;
        clearTimeout(timer);
        seq++;
        busy(true, t('qo_checking'));
        let check;
        try {
          check = await call(context, '/quick-order', input());
        } catch (err) {
          if (alive()) {
            busy(false);
            say('error', err.message);
          }
          working = false;
          return;
        }
        if (!alive()) return;
        busy(false);
        working = false;
        if (!Array.isArray(check.entries)) return say('error', (check.errors && check.errors._form) || t('failed'));
        show(check);
        const bad = Object.keys(check.errors || {}).length;
        if (!check.lines.length) return say('error', t('qo_none'));
        if (bad) {
          const rest = h('button', { type: 'button', class: 'btn secondary small' }, t('qo_add_rest', { count: check.lines.length }));
          rest.addEventListener('click', () => {
            if (working) return;
            working = true;
            note.hidden = true;
            add(check).finally(() => { working = false; });
          });
          return say('info', t('qo_some'), h('div', { class: 'btns' }, rest));
        }
        working = true;
        await add(check);
        working = false;
      });

      saveForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (working || isSample(context)) return;
        sk.clear();
        note.hidden = true;
        if (!hasAny()) return sk.refused({ _form: t('qo_empty') });
        const name = sk.values().name.trim();
        if (!name) return sk.refused({ name: t('sl_name_empty') });
        working = true;
        const label = Array.from(saveButton.childNodes);
        saveButton.disabled = true;
        saveButton.replaceChildren(h('span', { class: 'spin', 'aria-hidden': 'true' }), t('sl_saving'));
        try {
          const answer = await call(context, '/lists/save', { ...input(), name });
          if (!alive()) return;
          const worded = (list) => (Array.isArray(list) ? list.map((x) => saidText(t, x)).filter(Boolean) : []);
          if (answer.errors) {
            const texts = worded(answer.problems);
            if (answer.errors.name) sk.refused({ name: answer.errors.name });
            else sk.refused({ _form: texts.length ? t('sl_not_saved', { list: listText(t, texts) }) : answer.errors._form || Object.values(answer.errors)[0] || t('failed') });
            return;
          }
          saveForm.hidden = true;
          saveAs.setAttribute('aria-expanded', 'false');
          saveForm.reset();
          const rounding = worded(answer.rounding);
          say('success', [t('qo_saved', { name }), ...(rounding.length ? [t('qo_rounded_list', { list: rounding.join('; ') })] : [])].join(' '));
        } catch (err) {
          if (alive()) sk.refused({ _form: err.message });
        } finally {
          saveButton.disabled = false;
          saveButton.replaceChildren(...label);
          working = false;
        }
      });

      // the editor's sample: its rows, each with its product found
      const given = sample && Array.isArray(sample.entries) ? sample.entries.filter((e) => e && typeof e.sku === 'string').slice(0, MAX_ROWS) : [];
      given.forEach((e, i) => {
        const r = rows[i] || addRow();
        r.sku.value = e.sku;
        if (typeof e.quantity === 'number') r.qty.value = String(e.quantity);
      });
      if (given.length) show({ entries: given.map((e, i) => ({ ...e, field: `sku_${i + 1}` })), currency: sample.currency, total: sample.total });

      card(h('p', { class: 'lead' }, text(props, 'text', t('qo_text'))), f, saveForm);
    }

    if (isSample(context)) form(context.sample);
    else load();
    return stop;
  }

  // ---------- Saved lists ----------

  // The Saved lists block on an order in the account (context.page {view: 'order', id, number}): the order saved as a
  // new list, named "Order <number>" unless the buyer changes it. Lines that can't be on a list are left out and named
  // once it's saved. Nothing for anyone but an approved buyer.
  function saveOrder(box, context, t, alive) {
    const page = context.page;
    const worded = (list) => (Array.isArray(list) ? list.map((s) => saidText(t, s)).filter(Boolean) : []);
    function load() {
      loading(box, t, 'lines');
      call(context, '/lists').then(
        (v) => alive() && (v && v.approved === true ? render() : box.replaceChildren()),
        (err) => alive() && failed(box, t, err, load),
      );
    }
    function render() {
      const sk = fieldKit(t);
      const button = h('button', { type: 'submit', class: 'btn' }, t('sl_save'));
      const status = h('div', { class: 'status', role: 'status', 'aria-live': 'polite' });
      const form = h('form', { novalidate: true },
        sk.note,
        sk.field('name', t('sl_name'), { required: true, max: 80, auto: 'off', value: page.number ? t('sl_order_name', { number: page.number }) : '' }),
        h('div', { class: 'btns' }, button));
      box.replaceChildren(h('div', { class: 'card' },
        h(headingTag(context), null, t('sl_order_title')),
        h('p', { class: 'lead' }, t('qo_save_hint')),
        status,
        form));
      let working = false;
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (working) return;
        sk.clear();
        const name = sk.values().name.trim();
        if (!name) return sk.refused({ name: t('sl_name_empty') });
        working = true;
        const label = Array.from(button.childNodes);
        button.disabled = true;
        button.replaceChildren(h('span', { class: 'spin', 'aria-hidden': 'true' }), t('sl_saving'));
        try {
          const answer = await call(context, '/lists/save', { order_id: page.id, name });
          if (!alive()) return;
          if (answer.errors) {
            const texts = worded(answer.problems);
            if (answer.errors.name) sk.refused({ name: answer.errors.name });
            else sk.refused({ _form: texts.length ? t('sl_not_saved', { list: listText(t, texts) }) : answer.errors._form || t('failed') });
            return;
          }
          const rounding = worded(answer.rounding);
          const left = worded(answer.left_out);
          form.remove();
          status.replaceChildren(h('div', { class: `note ${left.length ? 'info' : 'success'}` }, h('p', null, [
            t('qo_saved', { name }),
            rounding.length ? t('qo_rounded_list', { list: rounding.join('; ') }) : '',
            left.length ? t('sl_left_out', { list: listText(t, left) }) : '',
          ].filter(Boolean).join(' '))));
        } catch (err) {
          if (alive()) sk.refused({ _form: err.message });
        } finally {
          button.disabled = false;
          button.replaceChildren(...label);
          working = false;
        }
      });
    }
    load();
  }

  // The signed-in buyer's company's saved lists: named lists of SKUs and quantities that every buyer in the company
  // uses and changes. A list goes to the cart in one step (checked first, as quick order checks its rows), shows its
  // items, and opens to change or delete. Nothing for anyone else.
  function mountLists(element, context) {
    const { box, t, alive, stop } = setup(element, context, 'sl_title');
    if (inAccount(context) && context.page.view === 'order') {
      if (typeof context.page.id === 'string' && !isSample(context)) saveOrder(box, context, t, alive);
      return stop;
    }
    if (!accountOverview(context)) return stop;
    const props = context.props || {};
    const locale = localeOf(context);
    let flash = null; // the last answer, kept above the lists after they reload
    let opened = null; // the open form ('new' or 'edit:<id>') or confirmation ('delete:<id>')
    let data = null;
    let working = false;
    const shown = new Set(); // lists whose items are open

    function load(quiet) {
      if (!quiet) loading(box, t, 'table');
      return call(context, '/lists').then(
        (v) => alive() && render(v),
        (err) => alive() && failed(box, t, err, () => load()),
      );
    }

    const status = h('div', { class: 'status', role: 'status', 'aria-live': 'polite' });
    function showFlash() {
      status.replaceChildren(flash && flash.text
        ? h('div', { class: `note ${flash.tone === 'error' ? 'error' : flash.tone === 'info' ? 'info' : 'success'}` }, h('p', null, flash.text))
        : '');
      if (flash) status.scrollIntoView({ block: 'nearest' });
    }
    function say(tone, text) {
      flash = { tone, text };
      showFlash();
    }
    // the app's problems and roundings in the block's words
    const worded = (list) => (Array.isArray(list) ? list.map((s) => saidText(t, s)).filter(Boolean) : []);

    function busy(button, text) {
      const label = Array.from(button.childNodes);
      button.disabled = true;
      button.replaceChildren(h('span', { class: 'spin', 'aria-hidden': 'true' }), text);
      return () => {
        button.disabled = false;
        button.replaceChildren(...label);
      };
    }

    // Saves or deletes a list; on success the lists reload and the form closes. A refusal stays on its form (refused)
    // or shows above the lists.
    async function send(action, body, button, busyText, done, refused) {
      if (isSample(context) || working) return;
      working = true;
      const restore = busy(button, busyText);
      try {
        const answer = await call(context, `/lists/${action}`, body);
        if (!alive()) return;
        if (answer.errors) {
          restore();
          if (refused) refused(answer);
          else say('error', answer.errors._form || Object.values(answer.errors)[0] || t('failed'));
          return;
        }
        flash = { tone: 'success', text: done(answer) };
        opened = null;
        await load(true);
      } catch (err) {
        if (!alive()) return;
        restore();
        if (refused) refused({ errors: { _form: err.message } });
        else say('error', err.message);
      } finally {
        working = false;
      }
    }

    // Adds a list to the cart: through the storefront's cart when it offers one, else the app's action (the next page
    // shows its message). What can't be added is named, and the rest goes in.
    async function addToCart(l, button) {
      if (isSample(context) || working) return;
      working = true;
      const restore = busy(button, t('qo_checking'));
      try {
        const check = await call(context, '/lists/check', { id: l.id });
        if (!alive()) return;
        if (!Array.isArray(check.entries)) {
          restore();
          return say('error', (check.errors && check.errors._form) || t('failed'));
        }
        const notAdded = worded(check.problems);
        if (!check.lines.length) {
          restore();
          return say('error', t('sl_none_added', { name: l.name, list: listText(t, notAdded) }));
        }
        const cart = cartOf(context);
        if (!cart || typeof cart.add !== 'function') {
          busy(button, t('qo_adding'));
          return postForm(box, `${ACTIONS}/add_list`, { id: l.id, _return: location.pathname });
        }
        restore();
        const restoreAdding = busy(button, t('qo_adding'));
        let result = null;
        try {
          result = await cart.add(check.lines, { preview: check.preview });
        } catch {
          result = null;
        }
        if (!alive()) return;
        restoreAdding();
        const state = result && result.status;
        if (state !== 'ok') return say('error', t(state === 'error' || !result ? 'failed' : NOTICE_WORDS[result.notice] || (state === 'partial' ? 'qo_added_some' : 'qo_added_none')));
        const rounding = worded(check.rounding);
        const parts = [t('sl_added', { count: check.lines.length, name: l.name })];
        if (notAdded.length) parts.push(t('sl_not_added', { list: listText(t, notAdded) }));
        if (rounding.length) parts.push(t('qo_rounded_list', { list: rounding.join('; ') }));
        say(notAdded.length ? 'info' : 'success', parts.join(' '));
      } catch (err) {
        if (!alive()) return;
        restore();
        say('error', err.message);
      } finally {
        working = false;
      }
    }

    // opens or closes a form or confirmation, then focuses its first field (or, closing, the button that opened it)
    function toggle(key, focusBack) {
      opened = opened === key ? null : key;
      flash = null;
      render(data);
      const target = opened ? box.querySelector('[data-open] input, [data-open] textarea, [data-open] button') : focusBack && box.querySelector(`[data-key="${focusBack}"]`);
      if (target) target.focus();
    }

    function listForm(l) {
      const k = fieldKit(t);
      const key = l ? `edit:${l.id}` : 'new';
      const lines = l && Array.isArray(l.lines) ? l.lines.map((x) => `${x.sku} ${x.quantity}`).join('\n') : '';
      const button = h('button', { type: 'submit', class: 'btn' }, t('sl_save'));
      const f = h('form', { class: 'panel', novalidate: true, 'data-open': '' },
        h('h4', null, l ? t('sl_edit_named', { name: l.name }) : t('sl_new')),
        k.note,
        k.field('name', t('sl_name'), { required: true, max: 80, value: l ? l.name : '', auto: 'off' }),
        k.field('lines', t('sl_lines'), { required: true, max: 20000, rows: 8, value: lines, hint: t('qo_paste_hint') }),
        h('div', { class: 'btns' }, button, h('button', { type: 'button', class: 'btn secondary', onclick: () => toggle(key, l ? key : 'new') }, t('co_cancel'))));
      f.addEventListener('submit', (event) => {
        event.preventDefault();
        k.clear();
        const v = k.values();
        const empty = {};
        if (!v.name.trim()) empty.name = t('sl_name_empty');
        if (!v.lines.trim()) empty.lines = t('qo_empty');
        if (Object.keys(empty).length) return k.refused(empty);
        const name = v.name.trim();
        send('save', { ...v, ...(l ? { id: l.id } : {}) }, button, t('sl_saving'),
          (answer) => [t('sl_saved', { name }), ...(worded(answer.rounding).length ? [t('qo_rounded_list', { list: worded(answer.rounding).join('; ') })] : [])].join(' '),
          (answer) => {
            const texts = worded(answer.problems);
            k.refused(texts.length ? { ...answer.errors, lines: listText(t, texts) } : answer.errors);
          });
      });
      return f;
    }

    function itemsOf(l) {
      const lines = (Array.isArray(l.lines) ? l.lines : []).filter((x) => x && typeof x.sku === 'string').slice(0, 100);
      if (!lines.length) return null;
      const d = h('details', { class: 'items', open: shown.has(l.id) },
        h('summary', null, t('sl_show'), icon('chevron')),
        h('div', { class: 'scroll' }, h('table', null,
          h('thead', null, h('tr', null, h('th', { scope: 'col' }, t('qo_sku')), h('th', { scope: 'col' }, t('sl_product')), h('th', { scope: 'col', class: 'num' }, t('qo_qty')))),
          h('tbody', null, lines.map((x) => h('tr', null, h('td', { class: 'inv' }, x.sku), h('td', null, x.name || '–'), h('td', { class: 'num' }, String(x.quantity))))))));
      d.addEventListener('toggle', () => (d.open ? shown.add(l.id) : shown.delete(l.id)));
      return d;
    }

    function listRow(l, v) {
      const editKey = `edit:${l.id}`;
      const deleteKey = `delete:${l.id}`;
      if (opened === editKey) return h('li', { class: 'person' }, listForm(l));
      const updated = l.updated_by
        ? t('sl_updated', { date: date(l.date_updated, locale), name: l.updated_by })
        : l.date_updated ? t('sl_updated_date', { date: date(l.date_updated, locale) }) : '';
      const meta = [t('sl_count', { count: l.line_count || 0 }), t('sl_units', { count: l.unit_count || 0 }), updated].filter(Boolean).join(' · ');
      const add = h('button', { type: 'button', class: 'btn small', 'aria-label': t('sl_add_named', { name: l.name }) }, t('sl_add'));
      add.addEventListener('click', () => addToCart(l, add));
      let confirm = null;
      if (opened === deleteKey) {
        const yes = h('button', { type: 'button', class: 'btn small' }, t('sl_delete'));
        yes.addEventListener('click', () => send('delete', { id: l.id }, yes, t('sl_deleting'), () => t('sl_deleted', { name: l.name })));
        confirm = h('div', { class: 'confirm', 'data-open': '' },
          h('p', null, t('sl_delete_confirm', { name: l.name, company: v.company || '' })),
          h('div', { class: 'btns' }, yes, h('button', { type: 'button', class: 'btn secondary small', onclick: () => toggle(deleteKey, deleteKey) }, t('co_keep'))));
      }
      return h('li', { class: 'person' },
        h('div', { class: 'prow' },
          h('div', null, h('span', { class: 'pname' }, l.name), h('span', { class: 'sub' }, meta)),
          h('div', { class: 'btns' }, add,
            h('button', { type: 'button', class: 'btn secondary small', 'data-key': editKey, 'aria-label': t('sl_edit_named', { name: l.name }), onclick: () => toggle(editKey, editKey) }, t('sl_edit')),
            h('button', { type: 'button', class: 'btn secondary small', 'data-key': deleteKey, 'aria-expanded': String(opened === deleteKey), 'aria-label': t('sl_delete_named', { name: l.name }), onclick: () => toggle(deleteKey, deleteKey) }, t('sl_delete')))),
        confirm,
        itemsOf(l));
    }

    function render(v) {
      // only for approved buyers: nothing for anyone else
      if (!v || v.approved !== true) return box.replaceChildren();
      data = v;
      const lists = (Array.isArray(v.lists) ? v.lists : []).filter((l) => l && typeof l.id === 'string' && l.name).slice(0, 100);
      const max = typeof v.max_lists === 'number' ? v.max_lists : 50;
      const canAdd = lists.length < max;
      box.replaceChildren(h('div', { class: 'card' },
        h('div', { class: 'prow' },
          h('div', null,
            h('h2', null, text(props, 'heading', t('sl_title'))),
            v.company ? h('p', { class: 'muted' }, t('sl_shared', { company: v.company })) : null),
          canAdd && opened !== 'new' ? h('button', { type: 'button', class: 'btn secondary', 'data-key': 'new', 'aria-expanded': 'false', onclick: () => toggle('new') }, t('sl_new')) : null),
        status,
        opened === 'new' ? listForm(null) : null,
        lists.length
          ? h('ul', { class: 'people' }, lists.map((l) => listRow(l, v)))
          : opened === 'new' ? null : h('p', { class: 'muted' }, t('sl_none')),
        canAdd ? null : h('p', { class: 'small muted' }, t('sl_full', { max }))));
      showFlash();
    }

    if (isSample(context)) render(context.sample);
    else load();
    return stop;
  }

  // ---------- Bulk order grid ----------

  // A product page's variants as a grid: a row for each value of the first options, a column for each value of the
  // last, a quantity in each cell. Everything entered goes to the cart in one step, each line rounded up to the
  // product's minimum and case size as Swell's cart rounds it. For approved buyers, or every shopper (Show to).
  const MAX_GRID_QTY = 9999;
  // A grid variant's price for a quantity, as Swell's cart works it out: its own breaks on its own quantity (a variant
  // with prices of its own), else the product's on the product's quantity across its variants
  const isBreak = (b) => Boolean(b) && typeof b.min === 'number' && typeof b.price === 'number';
  const gridUnitPrice = (variant, own, all, productBreaks) => {
    const mine = Array.isArray(variant.breaks);
    let price = variant.price;
    for (const b of (mine ? variant.breaks.filter(isBreak) : productBreaks)) if (b.min <= (mine ? own : all) && b.price < price) price = b.price;
    return price;
  };

  function roundUp(quantity, min, inc) {
    let q = quantity;
    if (min > 0 && q < min) q = min;
    if (inc > 0) q = q > 0 ? Math.ceil(q / inc) * inc : inc;
    return q;
  }

  function mountGrid(element, context) {
    const { box, t, alive, stop } = setup(element, context, 'vg_title');
    const props = context.props || {};
    const everyone = props.show_to === 'everyone';
    const productId = context.page && context.page.type === 'product' && typeof context.page.id === 'string' ? context.page.id : null;

    function load() {
      if (!productId) return box.replaceChildren();
      loading(box, t, 'table');
      call(context, `/grid?product=${encodeURIComponent(productId)}`).then(
        (v) => alive() && render(v),
        (err) => alive() && failed(box, t, err, load),
      );
    }

    function render(v) {
      // a product without variants, or a shopper the merchant didn't show it to: nothing
      if (!v || v.available !== true || (!everyone && v.approved !== true)) return box.replaceChildren();
      const options = (Array.isArray(v.options) ? v.options : []).filter((o) => o && Array.isArray(o.values) && o.values.length).slice(0, 3);
      if (!options.length) return box.replaceChildren();
      const min = typeof v.min === 'number' ? v.min : 0;
      const inc = typeof v.inc === 'number' ? v.inc : 0;
      const name = (v.product && v.product.name) || '';
      const byValues = new Map((Array.isArray(v.variants) ? v.variants : []).filter((x) => x && Array.isArray(x.values)).map((x) => [x.values.join('|'), x]));

      // rows: every combination of the first options' values; columns: the last option's (one Quantity column alone)
      const lead = options.length > 1 ? options.slice(0, -1) : options;
      const last = options.length > 1 ? options[options.length - 1] : null;
      let rows = [[]];
      for (const o of lead) rows = rows.flatMap((r) => o.values.map((val) => [...r, val]));
      const cols = last ? last.values : [null];

      // prices: the shopper's, in the store's currency, only on a page in that currency (Wave names a page's currency
      // only when it's another) and when Swell priced every variant
      const locale = localeOf(context);
      const variantList = [...byValues.values()];
      const productBreaks = (Array.isArray(v.breaks) ? v.breaks : []).filter(isBreak);
      const currency = typeof v.currency === 'string' && !(context.storefront && context.storefront.currency)
        && variantList.every((x) => typeof x.price === 'number') ? v.currency : null;
      const fmt = (n) => money(n, currency, locale);
      const offered = variantList.filter((x) => x.available);
      const onePrice = currency !== null && offered.length > 0 && offered.every((x) => x.price === offered[0].price && !Array.isArray(x.breaks));
      const someBreaks = currency !== null && (productBreaks.length > 0 || variantList.some((x) => Array.isArray(x.breaks) && x.breaks.length));

      const cells = [];
      const total = h('p', { class: 'vg-total', 'aria-live': 'polite' });
      const note = h('div', { class: 'note', role: 'alert', tabindex: '-1', hidden: true });
      function say(tone, message) {
        note.className = `note ${tone}`;
        note.replaceChildren(h('p', null, message));
        note.hidden = false;
        note.focus();
      }
      const quantityOf = (input) => {
        const n = Number(input.value);
        return Number.isInteger(n) && n > 0 ? Math.min(n, MAX_GRID_QTY) : 0;
      };
      // what the cart will get: each quantity rounded up to the minimum and case size, and its price at that quantity
      const lineOf = (c) => {
        const n = quantityOf(c.input);
        return n > 0 ? roundUp(n, min, inc) : 0;
      };
      const showTotal = () => {
        const lines = cells.map((c) => ({ variant: c.variant, quantity: lineOf(c) })).filter((l) => l.quantity > 0);
        const count = lines.reduce((s, l) => s + l.quantity, 0);
        const amount = lines.reduce((s, l) => s + l.quantity * gridUnitPrice(l.variant, l.quantity, count, productBreaks), 0);
        total.replaceChildren(t('vg_total', { count }), currency !== null && count > 0 ? ` · ${fmt(Math.round(amount * 100) / 100)}` : '');
      };

      const table = h('table', { class: 'vg' },
        h('thead', null, h('tr', null,
          h('th', { scope: 'col' }, lead.map((o) => o.name).join(' / ')),
          cols.map((c) => h('th', { scope: 'col', class: 'num' }, c ? c.name : t('qo_qty'))))),
        h('tbody', null, rows.map((r) => {
          const rowName = r.map((val) => val.name).join(' / ');
          return h('tr', null,
            h('th', { scope: 'row' }, rowName),
            cols.map((c) => {
              const ids = [...r, ...(c ? [c] : [])].map((val) => val.id);
              const variant = byValues.get(ids.join('|'));
              const label = [rowName, c ? c.name : ''].filter(Boolean).join(' / ');
              if (!variant) return h('td', { class: 'num muted' }, h('span', { 'aria-hidden': 'true' }, '–'), h('span', { class: 'sr' }, t('vg_not_offered')));
              if (!variant.available) return h('td', { class: 'num muted small' }, t('vg_sold_out'));
              const input = h('input', { type: 'number', min: 0, max: MAX_GRID_QTY, step: 1, inputmode: 'numeric', placeholder: '0', 'aria-label': t('vg_qty_named', { name: label }) });
              input.addEventListener('input', showTotal);
              cells.push({ input, variant, label });
              // each option's price under it, unless they're all the same (said once, above the grid)
              return h('td', { class: 'num' }, input, currency !== null && !onePrice ? h('span', { class: 'vg-price' }, fmt(variant.price)) : null);
            }));
        })));

      const hint = min > 0 && inc > 0 && min !== inc ? t('vg_min_case', { min, inc }) : inc > 0 ? t('vg_case', { inc }) : min > 1 ? t('vg_min', { min }) : null;
      const submit = h('button', { type: 'submit', class: 'btn', disabled: isSample(context) || !cells.length }, t('qo_submit'));
      const priceLine = onePrice
        ? h('p', { class: 'vg-prices' }, [t('vg_each', { price: fmt(offered[0].price) }), ...productBreaks.map((b) => t('vg_break', { price: fmt(b.price), min: b.min }))].join(' · '))
        : someBreaks ? h('p', { class: 'small muted' }, t('vg_breaks_some')) : null;
      const f = h('form', { novalidate: true },
        note,
        priceLine,
        h('div', { class: 'scroll' }, table),
        hint ? h('p', { class: 'small muted' }, hint) : null,
        h('div', { class: 'vg-foot' }, total, submit));
      showTotal();

      let working = false;
      f.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (working || isSample(context)) return;
        const chosen = cells.map((c) => ({ ...c, quantity: quantityOf(c.input) })).filter((c) => c.quantity > 0);
        if (!chosen.length) {
          say('error', t('vg_empty'));
          if (cells[0]) cells[0].input.focus();
          return;
        }
        const lines = chosen.map((c) => ({ product_id: v.product.id, variant_id: c.variant.id, quantity: roundUp(c.quantity, min, inc) }));
        const rounded = chosen.map((c, i) => (lines[i].quantity !== c.quantity ? `${c.label} ${c.quantity} → ${lines[i].quantity}` : null)).filter(Boolean);
        const cart = cartOf(context);
        working = true;
        submit.disabled = true;
        submit.replaceChildren(h('span', { class: 'spin', 'aria-hidden': 'true' }), t('qo_adding'));
        if (!cart || typeof cart.add !== 'function') {
          // the app's quick order action adds them by SKU, and the next page shows its message
          if (chosen.every((c) => c.variant.sku)) {
            return postForm(box, `${ACTIONS}/quick_order`, { lines: chosen.map((c) => `${c.variant.sku}\t${c.quantity}`).join('\n'), _return: location.pathname });
          }
        }
        let result = null;
        try {
          result = cart && typeof cart.add === 'function' ? await cart.add(lines, { preview: chosen.map((c, i) => ({ name: `${name} – ${c.label}`.slice(0, 200), quantity: lines[i].quantity })) }) : null;
        } catch {
          result = null;
        }
        if (!alive()) return;
        working = false;
        submit.disabled = false;
        submit.replaceChildren(t('qo_submit'));
        const state = result && result.status;
        if (state !== 'ok') return say('error', t(state === 'error' || !result ? 'failed' : NOTICE_WORDS[result.notice] || (state === 'partial' ? 'qo_added_some' : 'qo_added_none')));
        cells.forEach((c) => { c.input.value = ''; });
        showTotal();
        say('success', [t('qo_added', { count: lines.length }), ...(rounded.length ? [t('qo_rounded_list', { list: rounded.join('; ') })] : [])].join(' '));
      });

      box.replaceChildren(h('div', { class: 'card' },
        h('div', null,
          h('h2', null, text(props, 'heading', t('vg_title'))),
          h('p', { class: 'lead' }, text(props, 'text', t('vg_text')))),
        f));
    }

    if (isSample(context)) render(context.sample);
    else load();
    return stop;
  }

  // ---------- PO number and quote (cart) ----------

  const PO_RE = /^[A-Za-z0-9 \-_/#.]*$/; // the storefront's /cart/po rule
  // A PO number the storefront refused after the mount that asked was gone (in the cart's sections the storefront draws
  // the block again before setPoNumber answers): the block's current mount shows it, else the next one to render within
  // a few seconds. It stays in this page only; any other mount drops it.
  const PO_KEEP_MS = 10000;
  let poRefused = null; // {value, error, at}
  let poShow = null; // the current mount's way to show it
  function refusePo(refusal) {
    if (poShow) poShow(refusal);
    else poRefused = { ...refusal, at: Date.now() };
  }
  function takePoRefused() {
    const r = poRefused;
    poRefused = null;
    return r && Date.now() - r.at < PO_KEEP_MS ? r : null;
  }

  function mountPoQuote(element, context) {
    const { box, t, alive, stop } = setup(element, context, ['po_label', 'rq_open']);
    const props = context.props || {};
    const cart = cartOf(context);
    let show = null; // this mount's poShow, once it has a form
    const end = () => {
      if (poShow && poShow === show) poShow = null;
      stop();
    };
    // an empty cart has nothing to number or price, once the storefront says how many lines it has
    if (!isSample(context) && cart && typeof cart.count === 'function' && cart.count() === 0) {
      takePoRefused();
      return end;
    }

    function load() {
      loading(box, t, 'lines');
      call(context, '/cart').then(
        (state) => alive() && render(state),
        (err) => alive() && failed(box, t, err, load),
      );
    }

    function render(state) {
      // for approved buyers only: nothing for anyone else
      if (!state || state.approved !== true) {
        takePoRefused();
        return box.replaceChildren();
      }
      let saved = typeof state.po_number === 'string' ? state.po_number : '';

      // PO number: saved on the cart by the storefront (its /cart/po), so checkout and a quote request both find it
      const poId = `wd${++uid}-po`;
      const po = h('input', { id: poId, name: 'po_number', maxlength: 60, autocomplete: 'off', spellcheck: 'false', 'aria-describedby': `${poId}-hint` });
      po.value = saved;
      const poErr = h('span', { id: `${poId}-err`, class: 'err', hidden: true });
      const savedMark = h('span', { class: 'saved', hidden: true }, icon('check'), t('po_saved'));
      const save = h('button', { type: 'submit', class: 'btn secondary', disabled: isSample(context) }, t('po_save'));
      const mark = () => { savedMark.hidden = !saved || po.value.trim() !== saved; };
      po.addEventListener('input', () => { mark(); poError(null); });
      mark();
      function poError(message) {
        poErr.textContent = message || '';
        poErr.hidden = !message;
        invalid(po, Boolean(message));
        po.setAttribute('aria-describedby', message ? `${poId}-hint ${poId}-err` : `${poId}-hint`);
        if (message) po.focus();
      }
      const poValid = () => {
        const ok = PO_RE.test(po.value.trim());
        poError(ok ? null : t('po_invalid'));
        return ok;
      };
      const poForm = h('form', { class: 'field', method: 'post', action: '/cart/po', novalidate: true },
        h('div', { class: 'label-row' }, h('label', { for: poId }, t('po_label')), savedMark),
        h('div', { class: 'inline' }, po, save),
        h('span', { id: `${poId}-hint`, class: 'hint' }, t(state.po_required ? 'po_required_hint' : 'po_hint')),
        poErr);
      const refusal = (result) => t(!result || result.status === 'error' ? 'failed' : result.notice === 'po_invalid' ? 'po_invalid' : result.notice === 'rate_limited' ? 'rate_limited' : 'failed');
      poForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (isSample(context) || !poValid()) return;
        save.disabled = true;
        save.replaceChildren(h('span', { class: 'spin', 'aria-hidden': 'true' }), t('po_saving'));
        if (cart && typeof cart.setPoNumber === 'function') {
          let result = null;
          try {
            result = await cart.setPoNumber(po.value.trim());
          } catch {
            result = null;
          }
          const ok = Boolean(result && result.status === 'ok');
          if (!alive()) {
            // drawn again: the new mount shows the saved number, or this refusal
            if (!ok) refusePo({ value: po.value.trim(), error: refusal(result) });
            return;
          }
          save.disabled = false;
          save.replaceChildren(t('po_save'));
          if (ok) {
            saved = po.value.trim();
            mark();
          } else poError(refusal(result));
          return;
        }
        po.value = po.value.trim();
        HTMLFormElement.prototype.submit.call(poForm); // the storefront saves it and shows the cart again
      });

      // Request a quote: the cart goes to the store to price; the buyer lands on their quotes
      let quote = null;
      if (state.quotes === true) {
        const notesId = `wd${++uid}-notes`;
        const notes = h('textarea', { id: notesId, name: 'notes', rows: 3, maxlength: 2000, style: 'min-height:80px' });
        const send = h('button', { type: 'submit', class: 'btn', disabled: isSample(context) }, t('rq_send'));
        const open = h('button', { type: 'button', class: 'btn secondary', 'aria-expanded': 'false' }, t('rq_open'));
        const qForm = h('form', { class: 'decline', hidden: true, novalidate: true },
          h('div', { class: 'field' }, h('label', { for: notesId }, t('rq_notes')), notes),
          h('p', { class: 'small muted' }, t('rq_note')),
          h('div', { class: 'btns' }, send, h('button', { type: 'button', class: 'btn secondary', onclick: () => toggle(false) }, t('rq_cancel'))));
        open.setAttribute('aria-controls', (qForm.id = `wd${++uid}-quote`));
        function toggle(show) {
          qForm.hidden = !show;
          open.setAttribute('aria-expanded', String(show));
          (show ? notes : open).focus();
        }
        open.addEventListener('click', () => toggle(qForm.hidden));
        qForm.addEventListener('submit', (event) => {
          event.preventDefault();
          if (isSample(context) || !poValid()) return; // the PO typed above goes with the request, saved or not
          send.disabled = true;
          send.replaceChildren(h('span', { class: 'spin', 'aria-hidden': 'true' }), t('rq_sending'));
          postForm(box, `${ACTIONS}/request_quote`, { notes: notes.value, po_number: po.value.trim(), _return: location.pathname });
        });
        quote = [h('div', { class: 'rq' }, h('p', null, text(props, 'quote_text', t('rq_text'))), open), qForm];
      }

      // the terms they can pay on, and while the cart is under the account's minimum order, what's left to add (the
      // checkout refuses the order until then)
      const amountOf = (m) => (m && typeof m === 'object' && typeof m.formatted === 'string' ? m.formatted : null);
      const min = state.minimum && typeof state.minimum === 'object' ? state.minimum : null;
      const minLine = min && amountOf(min.amount) && amountOf(min.short)
        ? h('div', { class: 'note info' }, h('p', null, t(min.first ? 'cart_minimum_first' : 'cart_minimum', { amount: amountOf(min.amount), short: amountOf(min.short) })))
        : null;
      const terms = state.terms && typeof state.terms === 'object' && Number.isInteger(state.terms.net_days) ? state.terms : null;
      const termsLine = terms ? h('p', { class: 'small muted' }, t(terms.from_shipment ? 'cart_terms_shipment' : 'cart_terms', { days: terms.net_days })) : null;

      box.replaceChildren(h('div', { class: 'tools' }, minLine, termsLine, poForm, quote));
      if (isSample(context)) return;
      show = (refused) => {
        po.value = refused.value;
        mark();
        poError(refused.error);
      };
      poShow = show;
      const refused = takePoRefused();
      if (refused) show(refused);
    }

    if (isSample(context)) render(context.sample);
    else load();
    return end;
  }

  (window.SwellAppBlocks = window.SwellAppBlocks || []).push({
    app: 'wholesale_desk',
    blocks: {
      wholesale_application: { mount: mountApplication },
      payment_terms: { mount: mountTerms },
      wholesale_info: { mount: mountInfo },
      your_company: { mount: mountCompany },
      buyer_summary: { mount: mountSummary },
      wholesale_quotes: { mount: mountQuotes },
      quick_order: { mount: mountQuickOrder },
      saved_lists: { mount: mountLists },
      variant_grid: { mount: mountGrid },
      po_and_quote: { mount: mountPoQuote },
    },
  });
})();
