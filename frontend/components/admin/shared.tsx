"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { configure } from "@swell/swell-ui";
import { SwellBadge, SwellButton, SwellInput, SwellStatus, SwellTextarea } from "@swell/swell-ui/react";
import { RowShapes } from "./frame";
import { onTheme, timeZone } from "./theme";

// Swell UI in the dashboard's look: the standard one, which Swell serves on the app's address, until the dashboard
// says which theme it shows. Waited for, so the first page drawn has it.
// Only the browser has that address, and it's put together there: an import the build could read would be a missing file
// in the app's server code, and `swell app push` refuses that.
const PLAIN = { field: { label: { position: "above" } } };
const look: object = typeof window === "undefined"
  ? PLAIN
  : await import(/* @vite-ignore */ new URL("/.swell/ui/v1/dashboard.js", window.location.origin).href).then((m) => m.default, () => PLAIN);
const follow = () => {
  const theme = window.swellTheme;
  const scheme = theme?.scheme ?? (document.documentElement.dataset.theme as "light" | "dark" | undefined);
  configure({ ...(theme?.ui?.config ?? look), theme: scheme ?? "system" });
};
follow();
onTheme(follow);

const PAGE = 25; // rows a page, as frontend/lib/admin.ts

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

type Api<T> = { data: T | null; error: string; loading: boolean; reload: () => void };

// A GET that reloads when its path changes or reload() is called
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    let live = true;
    setLoading(true);
    api<T>(path)
      .then(
        (d) => live && (setData(d), setError("")),
        (e: Error) => live && setError(e.message),
      )
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [path, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  // show what a write answered, without reading again
  const replace = useCallback((next: T) => setData(next), []);
  return { data, error, loading, reload, replace };
}

// ---- cards and lists ----

// What couldn't be read, with a button to ask again
export function Failed({ of }: { of: Pick<Api<unknown>, "error" | "loading" | "reload"> }) {
  return (
    <div className="empty" role="alert">
      <h2>This didn&apos;t load</h2>
      <p>{of.error}</p>
      <SwellButton variant="secondary" loading={of.loading} onClick={of.reload}>
        Try again
      </SwellButton>
    </div>
  );
}

// Why a list has no rows, and what to do about it
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

// A titled card. `flush` lets a table or numbers run edge to edge.
export function Card({ title, actions, flush, children }: { title: string; actions?: ReactNode; flush?: boolean; children: ReactNode }) {
  return (
    <section className="card pad">
      <div className="card-head">
        <h2>{title}</h2>
        {actions && <div className="row">{actions}</div>}
      </div>
      <div className={flush ? "card-body flush" : "card-body"}>{children}</div>
    </section>
  );
}

// One number of a strip
export function Stat({ label, value, note, late }: { label: ReactNode; value: ReactNode; note?: ReactNode; late?: boolean }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className={late ? "late" : undefined}>{value}</dd>
      {note ? <dd className="note">{note}</dd> : null}
    </div>
  );
}

// A list in one card: a bar with its views and search, its rows, and how many there are. The rows stay, faded, while it
// asks again. `empty` says why there are none (nothing when there are some).
export function List<T extends { results: unknown[]; count?: number; page?: number; pages?: number }>({ of, bar, note, empty, noun, nouns, onPage, children }: { of: Api<T>; bar?: ReactNode; note?: ReactNode; empty: (data: T) => ReactNode; noun: string; nouns?: string; onPage?: (page: number) => void; children: (data: T) => ReactNode }) {
  const { data, error, loading } = of;
  const none = data && empty(data);
  const { count = data?.results.length ?? 0, page = 1, pages = 1 } = data ?? {};
  const first = (page - 1) * PAGE + 1;
  return (
    <section className="card list">
      {bar && <div className="list-bar">{bar}</div>}
      {note && <p className="list-note">{note}</p>}
      {error ? (
        <Failed of={of} />
      ) : !data ? (
        <RowShapes />
      ) : (
        none || (
          <>
            <div className="table-wrap" aria-busy={loading}>
              {children(data)}
            </div>
            <div className="list-foot">
              <span role="status">
                {pages > 1 ? `${first}–${Math.min(first + PAGE - 1, count)} of ` : ""}
                {plural(count, noun, nouns)}
              </span>
              {pages > 1 && (
                <nav className="row" aria-label="Pages">
                  <SwellButton size="small" variant="secondary" disabled={page <= 1} onClick={() => onPage?.(page - 1)}>
                    Previous
                  </SwellButton>
                  <SwellButton size="small" variant="secondary" disabled={page >= pages} onClick={() => onPage?.(page + 1)}>
                    Next
                  </SwellButton>
                </nav>
              )}
            </div>
          </>
        )
      )}
    </section>
  );
}

// The views of a list, as links that change its address
export function Views({ value, options, onChange, label }: { value: string; options: { value: string; label: string; count?: number }[]; onChange: (v: string) => void; label: string }) {
  // on a phone the views scroll sideways: keep the chosen one in view (the bar's own scroll, never the page's)
  const ref = useRef<HTMLElement>(null);
  // the views and their counts: one that appears or grows once the page's data loads
  const shape = options.map((o) => `${o.value}:${o.count ?? ""}`).join();
  useEffect(() => {
    const bar = ref.current;
    const view = bar?.querySelector<HTMLElement>("[aria-current]");
    if (!bar || !view) return;
    const left = view.offsetLeft - bar.offsetLeft;
    if (left < bar.scrollLeft || left + view.offsetWidth > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = left - 16;
  }, [value, shape]);
  return (
    <nav className="views" aria-label={label} ref={ref}>
      {options.map((o) => (
        <a
          key={o.value}
          href={`?tab=${o.value}`}
          aria-current={o.value === value ? "true" : undefined}
          onClick={(e) => {
            e.preventDefault();
            onChange(o.value);
          }}
        >
          {o.label}
          {o.count !== undefined ? <span className="count">{o.count.toLocaleString()}</span> : null}
        </a>
      ))}
    </nav>
  );
}

// Searches shortly after the last key, or at once with Enter
export function Search({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [text, setText] = useState(value);
  const asked = useRef(value);
  const input = useRef<HTMLInputElement>(null);
  const ask = () => {
    if (text.trim() === asked.current) return;
    asked.current = text.trim();
    onChange(asked.current);
  };
  useEffect(() => {
    const t = setTimeout(ask, 350);
    return () => clearTimeout(t);
  });
  // cleared from outside, by the button of a search that found nothing
  useEffect(() => {
    if (value === asked.current) return;
    setText((asked.current = value));
    input.current?.focus();
  }, [value]);
  return (
    <label className="search">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input ref={input} type="search" aria-label={label} placeholder={label} value={text} onChange={(e) => setText(e.currentTarget.value)} onKeyDown={(e) => e.key === "Enter" && ask()} />
    </label>
  );
}

// A search that found nothing
export function NoMatch({ search, noun, onClear }: { search: string; noun: string; onClear: () => void }) {
  return (
    <Empty
      title={`No ${noun} matches “${search}”`}
      action={
        <SwellButton variant="secondary" onClick={onClear}>
          Clear search
        </SwellButton>
      }
    />
  );
}

// ---- words, amounts and dates ----

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
export const Dash = () => <span className="muted">–</span>;

export function money(amount: number | null | undefined, currency = "USD") {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return "–";
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(amount);
  } catch {
    return amount.toFixed(2);
  }
}

// An unshipped order's due date, with terms counted from its first shipment
export const afterShipping = (days: number) => `${plural(days, "day")} after shipping`;
export const lateBy = (days: number) => `${plural(days, "day")} late`;

// A date in the store's time zone once the dashboard says it, the browser's until then
export function formatDate(iso?: string | null, zone = timeZone()) {
  if (!iso) return "";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: zone }).format(new Date(iso));
}
// A day chosen in a date field: saved as that day in UTC, so read back in UTC
export const formatDay = (iso?: string | null) => formatDate(iso, "UTC");

// Today as a date field's value: in the store's time zone once the dashboard says it, else in UTC
export function today() {
  const now = new Date();
  return timeZone() ? new Intl.DateTimeFormat("en-CA", { timeZone: timeZone() }).format(now) : now.toISOString().slice(0, 10);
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
    <p>
      {badge} <span className="muted">{text}</span>
    </p>
  );
}

// Status in words (never color alone)
export function Badge({ type, children }: { type?: "success" | "warning" | "danger"; children: ReactNode }) {
  return <SwellBadge type={type}>{children}</SwellBadge>;
}

// ---- what an action does ----

const Cross = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
);

// What the last action did, at the top of the page: what worked goes by itself, what failed stays until it's closed
export function useNotice() {
  const [notice, setNotice] = useState<{ message: string; failed?: boolean } | null>(null);
  useEffect(() => {
    if (!notice || notice.failed) return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);
  const el = (
    <div className="toasts" role="status">
      {notice && (
        <div className={notice.failed ? "toast failed" : "toast"}>
          {notice.message}
          <button type="button" className="close" aria-label="Close" onClick={() => setNotice(null)}>
            <Cross />
          </button>
        </div>
      )}
    </div>
  );
  const say = useCallback((message: string) => setNotice({ message }), []);
  const run = useCallback(async (work: () => Promise<string>) => {
    try {
      setNotice({ message: await work() });
      return true;
    } catch (e) {
      setNotice({ message: (e as Error).message, failed: true });
      return false;
    }
  }, []);
  return { el, run, say };
}

// What a dialog's button does: whether it's still going, and what went wrong, which the dialog shows. While it goes to
// another page with `leave` it's `busy` but no longer `saving`: a load can be stopped, and nothing says so
export function useWork() {
  const [state, setState] = useState<"" | "saving" | "leaving">("");
  const [problem, setProblem] = useState("");
  const run = async (work: () => Promise<unknown>) => {
    setState("saving");
    setProblem("");
    try {
      await work();
    } catch (e) {
      setProblem((e as Error).message);
    }
    setState("");
  };
  const leave = (href: string) => {
    setState("leaving");
    return leaveTo(href);
  };
  return { busy: state !== "", saving: state === "saving", problem, run, leave, clear: () => setProblem("") };
}

// Goes to another page. The button that did it stays busy until that page is there, or this one is back
export function leaveTo(href: string) {
  window.location.href = href;
  return new Promise((back) => addEventListener("pageshow", back, { once: true }));
}

// Where the focus goes when what had it goes away, such as a row that leaves its list
export const focusTitle = () => document.querySelector("h1")?.focus();

// A native dialog in the dashboard's look (Swell UI has none yet), or with `side` a panel for one record of a list.
// `foot` has its buttons after the one that leaves it, `problem` what went wrong with the last one pressed. It stays while
// that one is `busy`, to say how it went. The focus goes back to what opened it.
export function Dialog({ title, side, foot, busy, problem, onClose, children }: { title: string; side?: boolean; foot: ReactNode; busy?: boolean; problem?: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = () => busy || onClose();
  // before React takes it out: a dialog has to be there to give the focus back
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => {
      dialog.close();
      setTimeout(() => document.activeElement === document.body && focusTitle());
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={side ? "side" : undefined}
      aria-label={title}
      // Chrome closes it at a second Escape, whatever onCancel does
      closedby={busy ? "none" : undefined}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      // the page beside the panel
      onClick={(e) => side && e.target === ref.current && close()}
    >
      <h2>{title}</h2>
      <div className="dialog-body">
        {children}
        {problem && (
          <SwellStatus type="danger" role="alert">
            {problem}
          </SwellStatus>
        )}
      </div>
      <div className="dialog-foot">
        <SwellButton variant="secondary" appearance="plain" disabled={busy} onClick={close}>
          {side ? "Close" : "Cancel"}
        </SwellButton>
        {foot}
      </div>
      {/* last, so the focus starts in the first field */}
      <button type="button" className="close" aria-label="Close" disabled={busy} onClick={close}>
        <Cross />
      </button>
    </dialog>
  );
}

// A filter that's on; pressing it takes it off
export function Chip({ children, off, onOff }: { children: ReactNode; off: string; onOff: () => void }) {
  return (
    <button type="button" className="chip" title={off} aria-label={off} onClick={onOff}>
      {children}
      <Cross />
    </button>
  );
}

// ---- the address and fields ----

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
export const valueOf = (e: { currentTarget: unknown }) => (e.currentTarget as { value: string }).value;

export function TextField({ onChange, ...field }: FieldProps & { optional?: string; type?: "text" | "email" | "number" | "search"; min?: string; max?: string; step?: string; inputmode?: string }) {
  return <SwellInput {...field} onInput={(e) => onChange(valueOf(e))} />;
}

export function TextArea({ onChange, rows = 3, ...field }: FieldProps & { optional?: string; rows?: number }) {
  return <SwellTextarea {...field} rows={rows} onInput={(e) => onChange(valueOf(e))} />;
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
