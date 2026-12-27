"use client";

// The page around the content: title, actions and the app's sections. Nothing here needs Swell UI, so the server sends
// it at once with gray shapes, before the page's own code arrives.
import { useEffect, useRef, type ReactNode } from "react";

const SECTIONS = [
  { href: "/", label: "Overview" },
  { href: "/applications", label: "Applications" },
  { href: "/quotes", label: "Quotes" },
  { href: "/companies", label: "Companies" },
  { href: "/invoices", label: "Invoices on terms" },
  { href: "/prices", label: "Group prices" },
  { href: "/reps", label: "Sales reps" },
];

function Sections({ current }: { current: string }) {
  // on a phone the sections scroll sideways: keep the current one in view (the bar's own scroll, never the page's)
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const bar = ref.current!;
    const link = bar.querySelector<HTMLElement>('[aria-current="page"]')!;
    if (link.offsetLeft + link.offsetWidth > bar.clientWidth) bar.scrollLeft = link.offsetLeft - 16;
  }, []);
  return (
    <nav className="sections" aria-label="Wholesale" ref={ref}>
      {SECTIONS.map((s) => (
        <a key={s.href} href={s.href} aria-current={s.href === current ? "page" : undefined}>
          {s.label}
        </a>
      ))}
    </nav>
  );
}

// A section of the app (`current`), or one record under its section (`back`)
export function Shell({ title = "Wholesale", current, back, badges, actions, children }: { title?: string; current?: string; back?: { href: string; label: string }; badges?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <main className="page">
      <header className="page-head">
        <div>
          {back && (
            <a className="back" href={back.href}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M19 12H5M12 19l-7-7 7-7" />
              </svg>
              {back.label}
            </a>
          )}
          <div className="title">
            {/* takes the focus when what had it is gone, such as a deleted row's button */}
            <h1 tabIndex={-1}>{title}</h1>
            {badges}
          </div>
        </div>
        {actions && <div className="row">{actions}</div>}
      </header>
      {current && <Sections current={current} />}
      {children}
    </main>
  );
}

const Lines = ({ widths }: { widths: number[] }) => widths.map((w, i) => <i key={i} className="shape" style={{ width: `${w}%` }} />);

// Gray shapes where rows or a card's content will be
export function RowShapes({ rows = 6 }: { rows?: number }) {
  return (
    <div className="shapes" aria-busy="true">
      <span className="sr">Loading</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i}>
          <Lines widths={[[24, 16, 12], [30, 12, 9], [20, 18, 12]][i % 3]!} />
        </div>
      ))}
    </div>
  );
}

export function CardShapes({ cards = 2 }: { cards?: number }) {
  return (
    <div className="split" aria-busy="true">
      <span className="sr">Loading</span>
      <div className="stack">
        {Array.from({ length: cards }, (_, i) => (
          <div key={i} className="card pad shapes">
            <Lines widths={[28, 92, 84, 60]} />
          </div>
        ))}
      </div>
      <div className="card pad shapes">
        <Lines widths={[40, 90, 76, 84, 50]} />
      </div>
    </div>
  );
}
