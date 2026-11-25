"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { configure } from "@swell/swell-ui";
import { SwellBadge, SwellButton, SwellSkeleton, SwellStatus, SwellText } from "@swell/swell-ui/react";

// The dashboard passes app pages no theme, so follow the system's light or dark mode
configure({ theme: "system" });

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
  return { data, error, reload };
}

const NAV = [
  { href: "/", label: "Overview" },
  { href: "/applications", label: "Applications" },
  { href: "/quotes", label: "Quotes" },
  { href: "/companies", label: "Companies" },
  { href: "/invoices", label: "Invoices on terms" },
  { href: "/prices", label: "Group prices" },
];

export function Shell({ title, current, actions, children }: { title: string; current: string; actions?: ReactNode; children: ReactNode }) {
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
        <SwellText type="title" level={1}>
          {title}
        </SwellText>
        {actions && <div className="row">{actions}</div>}
      </div>
      {children}
    </main>
  );
}

export function Loading({ error }: { error?: string }) {
  if (error) return <SwellStatus type="danger">{error}</SwellStatus>;
  return <SwellSkeleton />;
}

export function money(amount: number | null | undefined, currency = "USD") {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return "–";
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(amount);
  } catch {
    return amount.toFixed(2);
  }
}

export function formatDate(iso?: string | null) {
  if (!iso) return "";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(iso));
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
      <SwellButton size="small" appearance="outline" variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Previous
      </SwellButton>
      <span className="muted">
        Page {page} of {pages}
      </span>
      <SwellButton size="small" appearance="outline" variant="secondary" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Next
      </SwellButton>
    </div>
  );
}

export function Tabs({ value, options, onChange, label }: { value: string; options: { value: string; label: string; count?: number }[]; onChange: (v: string) => void; label: string }) {
  return (
    <div className="nav" role="tablist" aria-label={label}>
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
          {o.count !== undefined ? ` (${o.count})` : ""}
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
      <div className="stack">
        <SwellText type="title" level={2}>
          {title}
        </SwellText>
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

// A labeled native input, for forms Swell UI's inputs don't cover (dates, numbers with steps)
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="stack" style={{ gap: 4 }}>
      <span className="small" style={{ fontWeight: 600 }}>
        {label}
      </span>
      {children}
      {hint && <span className="small muted">{hint}</span>}
    </label>
  );
}
