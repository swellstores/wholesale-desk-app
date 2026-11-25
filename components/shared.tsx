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

export function Line({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <div style={{ display: 'grid', gap: '2px' }}>
      <swell-text type="caption">{label}</swell-text>
      <div>{children}</div>
    </div>
  );
}

export const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px' };
export const stack = { display: 'grid', gap: '12px', fontFamily: 'var(--swell-font-family, system-ui, sans-serif)' };

// A Swell UI button with a click handler (the element's typings don't declare onClick)
export function Btn({ onClick, children, ...rest }: { onClick?: () => void; children?: ComponentChildren; [attr: string]: unknown }) {
  return h('swell-button', { ...rest, onClick }, children);
}
// A Swell UI input whose value is read on input
export function Input({ onValue, ...rest }: { onValue: (v: string) => void; [attr: string]: unknown }) {
  return h('swell-input', { ...rest, onInput: (e: Event) => onValue((e.currentTarget as HTMLInputElement).value) });
}
