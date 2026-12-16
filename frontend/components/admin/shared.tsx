"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { configure } from "@swell/swell-ui";
import { SwellBadge, SwellButton, SwellInput, SwellSkeleton, SwellStatus, SwellTextarea } from "@swell/swell-ui/react";

// The dashboard passes app pages no theme, so follow the system's light or dark mode. Labels sit above their fields,
// so the kit's fields and the app's own date fields line up in one form.
configure({ theme: "system", field: { label: { position: "above" } } });

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/app-api/admin${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { accept: "application/json", ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || "Something went wrong. Please try again.");
  return data as T;
}

// A GET that reloads when its path changes or reload() is called
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    let live = true;
    setError("");
    api<T>(path).then(
      (d) => live && setData(d),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [path, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  // show what a write answered, without reading again
  const replace = useCallback((next: T) => setData(next), []);
  return { data, error, reload, replace };
}

const NAV = [
  { href: "/", label: "Overview" },
  { href: "/applications", label: "Applications" },
  { href: "/quotes", label: "Quotes" },
  { href: "/companies", label: "Companies" },
  { href: "/invoices", label: "Invoices on terms" },
  { href: "/prices", label: "Group prices" },
  { href: "/reps", label: "Sales reps" },
];

export function Shell({ title, current, actions, back, children }: { title: string; current: string; actions?: ReactNode; back?: { href: string; label: string }; children: ReactNode }) {
  return (
    <main className="page">
      <nav className="nav" aria-label="Wholesale Desk">
        {NAV.map((n) => (
          <a key={n.href} href={n.href} aria-current={n.href === current ? "page" : undefined}>
            {n.label}
          </a>
        ))}
      </nav>
      <div className="page-head">
        <div>
          {back && (
            <a className="crumb" href={back.href}>
              ← {back.label}
            </a>
          )}
          <h1>{title}</h1>
        </div>
        {actions && <div className="row">{actions}</div>}
      </div>
      {children}
    </main>
  );
}

// Shown at once while a page or a panel loads
export function Loading({ error, lines = 4 }: { error?: string; lines?: number }) {
  if (error) return <SwellStatus type="danger">{error}</SwellStatus>;
  return (
    <div className="stack" aria-busy="true" aria-label="Loading">
      {Array.from({ length: lines }, (_, i) => (
        <SwellSkeleton key={i} style={{ width: `${[100, 92, 96, 70][i % 4]}%` }} />
      ))}
    </div>
  );
}

// A titled box. `flush` drops the padding, for a table or a list of rows that runs edge to edge.
export function Panel({ title, actions, flush, children }: { title: string; actions?: ReactNode; flush?: boolean; children: ReactNode }) {
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{title}</h2>
        {actions && <div className="row">{actions}</div>}
      </div>
      <div className={flush ? "panel-body flush" : "panel-body"}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, note, href, warn }: { label: string; value: ReactNode; note?: ReactNode; href?: string; warn?: boolean }) {
  const inner = (
    <>
      <span className="label">{label}</span>
      <span className={warn ? "value warn" : "value"}>{value}</span>
      {note ? <span className="note">{note}</span> : null}
    </>
  );
  return href ? (
    <a className="stat" href={href}>
      {inner}
    </a>
  ) : (
    <div className="stat">{inner}</div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function money(amount: number | null | undefined, currency = "USD") {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return "–";
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(amount);
  } catch {
    return amount.toFixed(2);
  }
}

// An unshipped order's due date, with terms counted from its first shipment
export const afterShipping = (days: number) => `${days === 1 ? "1 day" : `${days} days`} after shipping`;

export function formatDate(iso?: string | null) {
  if (!iso) return "";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(iso));
}

// The last VIES check of a VAT number (an application's or a company's), in words
export function VatStatus({ record }: { record: Record<string, any> }) {
  if (!record.vat_number) return null;
  const when = formatDate(record.vat_checked_at);
  const [badge, text]: [ReactNode, string] =
    record.vat_status === "valid"
      ? [<Badge type="success">Valid</Badge>, `In VIES on ${when}${record.vat_name ? `, registered to ${record.vat_name}` : ""}.${record.vat_consultation ? ` Consultation number ${record.vat_consultation}.` : ""}`]
      : record.vat_status === "invalid"
        ? [<Badge type="danger">Not valid</Badge>, `VIES said it isn't valid on ${when}.`]
        : record.vat_status === "not_checked"
          ? [<Badge>Not checked</Badge>, "UK VAT numbers aren't checked."]
          : [<Badge type="warning">Not checked</Badge>, when ? `VIES didn't answer on ${when}. Check it again later.` : "Not checked in VIES yet."];
  return (
    <p className="small vat-status">
      {badge} <span className="muted">{text}</span>
    </p>
  );
}

// Status in words (never color alone)
export function Badge({ type, children }: { type?: "success" | "warning" | "danger" | "info"; children: ReactNode }) {
  return (
    <SwellBadge type={type === "info" ? undefined : type} size="small">
      {children}
    </SwellBadge>
  );
}

export function Notice({ message, type, onDone }: { message: string; type?: "danger" | "success"; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 6000);
    return () => clearTimeout(t);
  }, [message, onDone]);
  return (
    <div className="toast" role="status" aria-live="polite">
      <SwellStatus type={type} appearance="filled">
        {message}
      </SwellStatus>
    </div>
  );
}

// One notice at a time, for the result of an action
export function useNotice() {
  const [notice, setNotice] = useState<{ message: string; type?: "danger" | "success" } | null>(null);
  const done = useCallback(() => setNotice(null), []);
  const el = notice ? <Notice message={notice.message} type={notice.type} onDone={done} /> : null;
  const run = useCallback(async (work: () => Promise<string>) => {
    try {
      setNotice({ message: await work(), type: "success" });
      return true;
    } catch (e) {
      setNotice({ message: (e as Error).message, type: "danger" });
      return false;
    }
  }, []);
  return { el, run };
}

export function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  if (pages <= 1) return null;
  return (
    <div className="row" role="navigation" aria-label="Pages">
      <SwellButton size="xsmall" appearance="outline" variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Previous
      </SwellButton>
      <span className="muted small">
        Page {page} of {pages}
      </span>
      <SwellButton size="xsmall" appearance="outline" variant="secondary" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Next
      </SwellButton>
    </div>
  );
}

export function Tabs({ value, options, onChange, label }: { value: string; options: { value: string; label: string; count?: number }[]; onChange: (v: string) => void; label: string }) {
  // on a phone the tabs scroll sideways: keep the chosen one in view (the bar's own scroll, never the page's)
  const ref = useRef<HTMLDivElement>(null);
  // the tabs and their counts: a tab that appears or grows once the page's data loads
  const shape = options.map((o) => `${o.value}:${o.count ?? ""}`).join();
  useEffect(() => {
    const bar = ref.current;
    const tab = bar?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!bar || !tab) return;
    const left = tab.offsetLeft - bar.offsetLeft;
    if (left < bar.scrollLeft || left + tab.offsetWidth > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = left - 16;
  }, [value, shape]);
  return (
    <div className="nav" role="tablist" aria-label={label} ref={ref}>
      {options.map((o) => (
        <a
          key={o.value}
          href={`?tab=${o.value}`}
          role="tab"
          aria-selected={o.value === value}
          aria-current={o.value === value ? "page" : undefined}
          onClick={(e) => {
            e.preventDefault();
            onChange(o.value);
          }}
        >
          {o.label}
          {o.count !== undefined ? <span className="count">{o.count}</span> : null}
        </a>
      ))}
    </div>
  );
}

// A native dialog in the kit's colors (Swell UI has no dialog yet)
export function Dialog({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onClose={onClose} onCancel={onClose}>
      <div className="stack" style={{ gap: 16 }}>
        <h2>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

export function useQueryState() {
  const [params, setParams] = useState(() => new URLSearchParams(typeof window === "undefined" ? "" : window.location.search));
  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    if (!("page" in changes)) next.delete("page");
    window.history.replaceState(null, "", `${window.location.pathname}${next.size ? `?${next}` : ""}`);
    setParams(next);
  };
  return [params, update] as const;
}

type FieldProps = { label: string; value: string; onChange: (value: string) => void; hint?: string; placeholder?: string };
const valueOf = (e: { currentTarget: unknown }) => (e.currentTarget as { value: string }).value;

// The kit's text field at the size the admin pages use
export function TextField({ label, value, onChange, hint, placeholder, type, min, max, step, inputmode }: FieldProps & { type?: "text" | "email" | "number" | "search"; min?: string; max?: string; step?: string; inputmode?: string }) {
  return <SwellInput size="small" label={label} hint={hint} placeholder={placeholder} type={type} min={min} max={max} step={step} inputmode={inputmode} value={value} onInput={(e) => onChange(valueOf(e))} />;
}

export function TextArea({ label, value, onChange, hint, placeholder, rows = 3 }: FieldProps & { rows?: number }) {
  return <SwellTextarea size="small" label={label} hint={hint} placeholder={placeholder} rows={rows} value={value} onInput={(e) => onChange(valueOf(e))} />;
}

// A date: the browser's own date field under the kit's label (Swell UI has no date field yet)
export function DateField({ label, value, onChange, hint }: FieldProps) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type="date" value={value} onChange={(e) => onChange(e.currentTarget.value)} />
      {hint && <small>{hint}</small>}
    </label>
  );
}
