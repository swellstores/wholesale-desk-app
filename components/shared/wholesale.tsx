import { h, type ComponentChildren } from 'preact';

// What the dashboard's Wholesale components (customer, order and product pages) share. They call the app's admin
// routes with the frame's fetch, which adds the component token naming the signed-in store user.
export type Fetch = typeof fetch;

export async function call<T>(fetchFn: Fetch, path: string, body?: unknown): Promise<T> {
  const res = await fetchFn(`/app-api/admin${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || 'Something went wrong. Please try again.');
  return data as T;
}

export const money = (n: number | null | undefined, currency = 'USD') => {
  if (n === null || n === undefined || !Number.isFinite(n)) return '–';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(n);
  } catch {
    return n.toFixed(2);
  }
};
export const date = (iso?: string | null) => (iso ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(iso)) : '');
export const late = (days: number) => (days === 1 ? '1 day late' : `${days} days late`);

// The components' own markup, in the dashboard's colors: Swell UI defines these tokens in the frame for light and dark
const CSS = `
.wd{display:grid;gap:16px;font-family:var(--swell-font-family);font-size:var(--swell-font-size);line-height:1.5;color:var(--swell-color-foreground)}
.wd p{margin:0}
.wd-head{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center}
.wd-name{font-size:16px;font-weight:600}
.wd-muted{color:var(--swell-color-muted)}
.wd-small{font-size:12px}
.wd-warn{color:var(--swell-color-danger)}
.wd-num{font-variant-numeric:tabular-nums;white-space:nowrap}
.wd-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
.wd-stat{display:grid;gap:2px;align-content:start;padding:12px 14px;border:1px solid var(--swell-color-border);border-radius:var(--swell-overlay-border-radius);min-width:0}
.wd-stat b{font-size:16px;font-weight:600;line-height:1.3;font-variant-numeric:tabular-nums}
.wd-meter{height:6px;margin-top:6px;border-radius:3px;background:var(--swell-color-secondary-background);overflow:hidden}
.wd-meter>span{display:block;height:100%;border-radius:3px;background:var(--swell-color-accent)}
.wd-meter.high>span{background:var(--swell-color-danger)}
.wd-h{margin:0 0 6px;font-size:13px;font-weight:600}
.wd-list{list-style:none;margin:0;padding:0;border:1px solid var(--swell-color-border);border-radius:var(--swell-overlay-border-radius)}
.wd-list li{display:flex;flex-wrap:wrap;gap:2px 12px;align-items:baseline;justify-content:space-between;padding:9px 14px;border-top:1px solid var(--swell-color-border)}
.wd-list li:first-child{border-top:0}
.wd-dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px 0;margin:0}
.wd-dl dt{padding-right:16px;color:var(--swell-color-muted)}
.wd-dl dd{margin:0;text-align:right;overflow-wrap:anywhere}
.wd-dl .wd-total{padding-top:10px;border-top:1px solid var(--swell-color-border);font-weight:600}
.wd-dl dt.wd-total{color:inherit}
.wd-dl dd.wd-total{font-size:16px}
.wd-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.wd-form{display:grid;gap:10px;padding:14px;border:1px solid var(--swell-color-border);border-radius:var(--swell-overlay-border-radius)}
.wd-groups{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:6px 16px;padding-left:28px}
.wd-scroll{overflow-x:auto;border:1px solid var(--swell-color-border);border-radius:var(--swell-overlay-border-radius)}
.wd-table{width:100%;border-collapse:collapse}
.wd-table th,.wd-table td{padding:9px 14px;text-align:left;border-bottom:1px solid var(--swell-color-border)}
.wd-table th{font-size:12px;font-weight:500;color:var(--swell-color-muted);white-space:nowrap}
.wd-table tbody tr:last-child td{border-bottom:0}
.wd-table .wd-num{text-align:right}
`;

// The root of a component: its styles and a column of content
export function Root({ children }: { children: ComponentChildren }) {
  return (
    <div class="wd">
      <style>{CSS}</style>
      {children}
    </div>
  );
}

// Shown at once while a component loads
export function Loading() {
  return (
    <div class="wd" aria-busy="true" aria-label="Loading">
      <swell-skeleton />
      <swell-skeleton style={{ width: '82%' }} />
      <swell-skeleton style={{ width: '64%' }} />
    </div>
  );
}

export function Stat({ label, value, note, warn, children }: { label: string; value: ComponentChildren; note?: ComponentChildren; warn?: boolean; children?: ComponentChildren }) {
  return (
    <div class="wd-stat">
      <span class="wd-muted wd-small">{label}</span>
      <b class={warn ? 'wd-warn' : undefined}>{value}</b>
      {note ? <span class="wd-muted wd-small">{note}</span> : null}
      {children}
    </div>
  );
}

// Status in words (never color alone)
export function Badge({ type, children }: { type?: 'success' | 'warning' | 'danger'; children: ComponentChildren }) {
  return h('swell-badge', { type, size: 'small' }, children);
}
// A Swell UI button with a click handler (the element's typings don't declare onClick)
export function Btn({ onClick, children, ...rest }: { onClick?: () => void; children?: ComponentChildren; [attr: string]: unknown }) {
  return h('swell-button', { size: 'small', ...rest, onClick }, children);
}
// A Swell UI input whose value is read on input
export function Input({ onValue, ...rest }: { onValue: (v: string) => void; [attr: string]: unknown }) {
  return h('swell-input', { size: 'small', ...rest, onInput: (e: Event) => onValue((e.currentTarget as HTMLInputElement).value) });
}
