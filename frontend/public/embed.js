// Wholesale Desk storefront blocks (swell.json storefront.embeds). A storefront that supports Swell app blocks loads
// this file once on pages that hold one of them and mounts each placed block through its block registry:
// - wholesale_application: the account application form; "under review" once a signed-in customer has applied;
//   "You're approved" for an approved buyer.
// - payment_terms: the signed-in buyer's terms, credit, open invoices (signed links) and How to pay.
// - wholesale_quotes: the signed-in customer's quotes, with Accept and Decline.
// Everything renders into the block's own shadow root in the theme's colors and fonts (--swell-* properties), and talks
// only to this app through the storefront's app proxy (context.proxy), which tells the app who is signed in. Blocks for
// buyers render nothing for anyone else. The words are in WORDS, in English: app blocks don't get the storefront's
// Store text yet.
(() => {
  'use strict';

  const WORDS = {
    loading: 'Loading…',
    failed: 'Something went wrong. Please try again.',
    offline: "Couldn't reach the store. Check your connection and try again.",
    retry: 'Try again',
    form_errors: 'Some fields need another look. Each one says why.',
    sign_in: 'Sign in',

    apply_title: 'Apply for a wholesale account',
    apply_text: 'Tell us about your business. We review every application and reply by email.',
    apply_business: 'Your business',
    apply_company: 'Company name',
    apply_business_type: 'Type of business',
    apply_tax_id: 'EIN or resale permit number',
    apply_tax_id_hint: 'A business number only. Never enter a Social Security number.',
    apply_website: 'Website',
    apply_city: 'City',
    apply_country: 'Country',
    apply_contact: 'Contact',
    apply_first_name: 'First name',
    apply_last_name: 'Last name',
    apply_email: 'Email',
    apply_email_hint: "Your account's email. We'll reply there.",
    apply_phone: 'Phone',
    apply_certificate: 'Have a resale or tax exemption certificate?',
    apply_certificate_text: "Add its details so we can set up tax-exempt ordering once you're approved.",
    apply_permit: 'Certificate or permit number',
    apply_permit_states: 'States or regions it covers',
    apply_permit_expires: 'Expiry date',
    apply_message: 'Anything we should know?',
    apply_required: 'required',
    apply_required_note: 'Fields marked * are required.',
    apply_trap: 'Leave this empty',
    apply_submit: 'Send application',
    apply_sending: 'Sending…',
    apply_signin: 'Already approved?',
    apply_privacy: 'We use these details to review your application.',
    apply_sent_title: 'Application sent',
    apply_review_title: 'Your application is under review',
    apply_review_text: "We'll review it {time} and email you with the answer.",
    apply_approved_title: "You're approved",
    apply_approved_text: "Your wholesale prices show across the store when you're signed in.",
    apply_shop: 'Start shopping',
    apply_account: 'Your account',
    apply_next: 'What happens next',
    apply_steps: [
      ['We review your application', 'We check the details you send us.'],
      ['You get an email', 'With how to sign in and set your password.'],
      ['Order at your prices', 'Your prices show across the store once you sign in.'],
    ],
    apply_step_email_signed_in: 'With the answer, at your account\'s email.',

    quotes_title: 'Your quotes',
    quote: 'Quote {number}',
    quote_line: '{count} line',
    quote_lines: '{count} lines',
    quote_po: 'PO number: {po}',
    quote_requested: 'Requested',
    quote_quoted: 'Ready to accept',
    quote_accepted: 'Accepted',
    quote_ordered: 'Ordered',
    quote_declined: 'Declined',
    quote_expired: 'Expired',
    quote_valid_until: 'Valid until {date}',
    quote_awaiting: "We're pricing it and will email you.",
    quote_accept: 'Accept',
    quote_accepting: 'Accepting…',
    quote_accept_named: 'Accept quote {number}',
    quote_decline: 'Decline',
    quote_decline_named: 'Decline quote {number}',
    quote_reason: 'Reason (optional)',
    quote_decline_send: 'Decline quote',
    quote_declining: 'Declining…',
    quote_keep: 'Keep it',
    quote_checkout: 'Check out this quote',
    quote_checkout_note: 'Opens a separate checkout at your quoted prices. Your cart stays as it is.',
    quote_order: 'Order {number}',
    quote_show_lines: 'Show lines',
    quote_product: 'Product',
    quote_quantity: 'Qty',
    quote_asked: 'Asked at',
    quote_quoted_price: 'Quoted',
    quote_reply: 'Note from us',
    quotes_none: "No quotes yet. Request one from your cart: we'll price it and email you.",

    terms_title: 'Payment terms',
    terms_terms: 'Terms',
    terms_net: 'Net {days}',
    terms_none: 'No payment terms yet',
    terms_none_text: 'You pay at checkout. Ask us about paying on terms.',
    terms_limit: 'Credit limit',
    terms_available: 'Available',
    terms_minimum: 'Minimum order',
    terms_used_of: '{used} used of {limit}',
    terms_hold: 'New orders on terms are on hold until overdue invoices are paid.',
    terms_open: 'Open invoices',
    terms_invoice: 'Invoice',
    terms_due: 'Due',
    terms_amount: 'Amount',
    terms_overdue: 'Overdue',
    terms_view_invoice: 'View invoice {number}',
    terms_none_open: 'No open invoices.',
    terms_how_to_pay: 'How to pay',
  };

  const t = (key, vars) => {
    const text = WORDS[key] ?? key;
    return vars ? text.replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m)) : text;
  };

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
h2,h3,p,dl,dd,ol,ul{margin:0}
h2{font-family:var(--swell-font-heading,inherit);font-size:1.5em;line-height:1.2}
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
input,textarea{width:100%;min-height:44px;padding:10px 12px;font:inherit;color:inherit;background:var(--swell-color-background,#fff);border:1px solid var(--wd-line);border-radius:var(--wd-radius)}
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
`;

  let sheet = null;
  const ICONS = {
    check: [['path', { d: 'M5 12.5l4.5 4.5L19 7.5' }]],
    clock: [['circle', { cx: 12, cy: 12, r: 8.5 }], ['path', { d: 'M12 7.5V12l3 2' }]],
    chevron: [['path', { d: 'M6 9l6 6 6-6' }]],
  };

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

  // The block's shadow root, with this file's styles. alive() is false once the storefront removed the block.
  function setup(element, label) {
    const root = element.shadowRoot || element.attachShadow({ mode: 'open' });
    if (!sheet) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
    }
    root.adoptedStyleSheets = [sheet];
    const box = h('section', { class: 'wd', 'aria-label': label });
    root.replaceChildren(box);
    let on = true;
    return { root, box, alive: () => on, stop: () => { on = false; root.replaceChildren(); } };
  }

  // Calls the app. Resolves with its JSON answer; a refusal (422 with errors) resolves too. Anything else rejects with
  // words a shopper can read.
  async function call(proxy, path, body) {
    const init = { headers: { accept: 'application/json' }, credentials: 'same-origin' };
    if (body !== undefined) {
      init.method = 'POST';
      init.headers['content-type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    let res;
    try {
      res = await fetch(proxy + path, init);
    } catch {
      throw new Error(t('offline'));
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok || (res.status === 422 && data && data.errors)) return data;
    throw new Error(data && typeof data.error === 'string' && res.status < 500 ? data.error : t('failed'));
  }

  const loading = (box) => box.replaceChildren(h('p', { class: 'muted', role: 'status' }, h('span', { class: 'spin', 'aria-hidden': 'true' }), t('loading')));
  const failed = (box, err, retry) =>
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

  // ---------- Account application ----------

  function mountApplication(element, context) {
    const { box, alive, stop } = setup(element, t('apply_title'));
    const props = context.props || {};
    const inAccount = context.page && context.page.type === 'account';

    function load() {
      loading(box);
      call(context.proxy, '/wholesale').then(
        (state) => alive() && render(state),
        (err) => alive() && failed(box, err, load),
      );
    }

    function card(body, withSteps, signedIn) {
      const steps = withSteps && on(props, 'show_steps')
        ? h('aside', { 'aria-label': t('apply_next') },
          h('h3', null, t('apply_next')),
          h('ol', { class: 'steps-list' }, WORDS.apply_steps.map(([title, line], i) => h('li', null, h('div', null, h('strong', null, title), h('span', null, signedIn && i === 1 ? t('apply_step_email_signed_in') : line))))))
        : null;
      box.replaceChildren(h('div', { class: steps ? 'apply steps' : 'apply' },
        h('div', { class: 'card' }, h('h2', null, text(props, 'heading', t('apply_title'))), body), steps));
    }

    const stateBox = (name, title, line, extra) => h('div', { class: 'state', role: 'status' }, h('h3', null, icon(name), title), line ? h('p', null, line) : null, extra);

    function render(state) {
      if (state.approved) {
        card(stateBox('check', t('apply_approved_title'), t('apply_approved_text'),
          h('div', { class: 'btns' },
            h('a', { class: 'btn', href: '/' }, t('apply_shop')),
            inAccount ? null : h('a', { class: 'btn secondary', href: '/account' }, t('apply_account')))));
      } else if (state.application && state.application.status === 'new') {
        card(stateBox('clock', t('apply_review_title'), t('apply_review_text', { time: state.review_time || 'soon' })));
      } else {
        form(state);
      }
    }

    function form(state) {
      const account = state.account || {};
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
        note,
        h('p', { class: 'small muted' }, t('apply_required_note')),
        h('fieldset', null,
          h('legend', null, t('apply_business')),
          field('company', t('apply_company'), { required: true, max: 120, auto: 'organization' }),
          optional ? h('div', { class: 'two' },
            field('business_type', t('apply_business_type'), { max: 80 }),
            field('tax_id', t('apply_tax_id'), { max: 40, hint: t('apply_tax_id_hint') })) : null,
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
            field('email', t('apply_email'), { type: 'email', required: true, max: 254, auto: 'email', mode: 'email', value: account.email, readonly: Boolean(account.email), hint: account.email ? t('apply_email_hint') : null }),
            optional ? field('phone', t('apply_phone'), { type: 'tel', max: 40, auto: 'tel', mode: 'tel' }) : null),
          on(props, 'message') ? field('message', t('apply_message'), { max: 2000, rows: 4 }) : null),
        certificate,
        h('label', { class: 'trap', 'aria-hidden': 'true' }, t('apply_trap'), h('input', { type: 'text', name: 'nickname', tabindex: '-1', autocomplete: 'off' })),
        h('div', { class: 'btns' },
          button,
          state.signed_in ? null : h('p', { class: 'small muted' }, `${t('apply_signin')} `, h('a', { href: '/account/login' }, t('sign_in')))),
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
        if (busy) return;
        busy = true;
        clear();
        button.disabled = true;
        button.replaceChildren(h('span', { class: 'spin', 'aria-hidden': 'true' }), t('apply_sending'));
        try {
          const answer = await call(context.proxy, '/apply', Object.fromEntries(new FormData(f)));
          if (!alive()) return;
          if (answer.errors) refused(answer.errors);
          else {
            card(stateBox('check', t('apply_sent_title'), answer.message && answer.message.text));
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

      const intro = typeof props.text === 'string' ? props.text.trim() : t('apply_text');
      card([intro ? h('p', { class: 'lead' }, intro) : null, f], true, state.signed_in);
    }

    load();
    return stop;
  }

  // ---------- Payment terms ----------

  function mountTerms(element, context) {
    const { box, alive, stop } = setup(element, t('terms_title'));
    const props = context.props || {};
    const locale = localeOf(context);

    function load() {
      loading(box);
      call(context.proxy, '/terms').then(
        (v) => alive() && render(v),
        (err) => alive() && failed(box, err, load),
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
      const usedOf = used && limit ? t('terms_used_of', { used: used.formatted, limit: limit.formatted }) : '';
      const fact = (label, value) => h('div', null, h('dt', null, label), h('dd', null, value));

      // the invoices column only when there is something for it: else the terms take the whole width
      const side = invoices.length > 0 || hasTerms;
      box.replaceChildren(h('div', { class: 'card' },
        h('div', null, h('h2', null, text(props, 'heading', t('terms_title'))), v.company ? h('p', { class: 'muted' }, v.company) : null),
        h('div', { class: side ? 'terms' : 'wd' },
          h('div', { class: 'wd' },
            h('dl', { class: 'facts' },
              fact(t('terms_terms'), hasTerms ? t('terms_net', { days: netDays }) : t('terms_none')),
              hasTerms && limit ? fact(t('terms_limit'), limit.formatted) : null,
              hasTerms && available ? fact(t('terms_available'), available.formatted) : null,
              isMoney(v.minimum_order) ? fact(t('terms_minimum'), v.minimum_order.formatted) : null),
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
                  const href = safeUrl(o.invoice_url) || (o.number ? `/account/orders/${encodeURIComponent(o.number)}` : null);
                  return h('tr', null,
                    h('th', { scope: 'row', class: 'inv' }, href ? h('a', { href, target: o.invoice_url ? '_blank' : null, rel: 'noopener', 'aria-label': t('terms_view_invoice', { number: name }) }, name) : name),
                    h('td', null, h('span', { class: 'due' }, date(o.date_due, locale, true), o.overdue ? h('span', { class: 'late' }, t('terms_overdue')) : null)),
                    h('td', { class: 'num' }, o.total.formatted));
                }))))
              : hasTerms ? h('p', { class: 'muted' }, t('terms_none_open')) : null,
            howToPay && (hasTerms || invoices.length)
              ? h('div', { class: 'pay' }, h('h3', null, t('terms_how_to_pay')), h('p', null, howToPay))
              : null) : null)));
    }

    load();
    return stop;
  }

  // ---------- Your quotes ----------

  const STATUS = ['requested', 'quoted', 'accepted', 'ordered', 'declined', 'expired'];

  function mountQuotes(element, context) {
    const { box, alive, stop } = setup(element, t('quotes_title'));
    const props = context.props || {};
    const locale = localeOf(context);
    let flash = null; // the app's last answer, kept above the list after it reloads

    function load(quiet) {
      if (!quiet) loading(box);
      return call(context.proxy, '/quotes').then(
        (v) => alive() && render(v),
        (err) => alive() && failed(box, err, () => load()),
      );
    }

    async function act(path, body, button, busyText) {
      const label = Array.from(button.childNodes);
      button.disabled = true;
      button.replaceChildren(h('span', { class: 'spin', 'aria-hidden': 'true' }), busyText);
      try {
        const answer = await call(context.proxy, path, body);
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
      const sub = [date(q.date_created, locale), t(count === 1 ? 'quote_line' : 'quote_lines', { count }), q.po_number ? t('quote_po', { po: q.po_number }) : ''].filter(Boolean).join(' · ');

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
        acts = h('a', { href: `/account/orders/${encodeURIComponent(q.order_number)}` }, t('quote_order', { number: q.order_number }));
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

    load();
    return stop;
  }

  (window.SwellAppBlocks = window.SwellAppBlocks || []).push({
    app: 'wholesale_desk',
    blocks: {
      wholesale_application: { mount: mountApplication },
      payment_terms: { mount: mountTerms },
      wholesale_quotes: { mount: mountQuotes },
    },
  });
})();
