"use client";

import { useSyncExternalStore, type ComponentType } from "react";
import dynamic from "next/dynamic";
import { CardShapes, RowShapes, Shell } from "./frame";
import { onTheme, timeZone } from "./theme";

// Swell UI runs in the browser only, so the pages load on the client. Until then the server's page has the title, the
// app's sections and gray shapes.
type Load = () => Promise<{ default: ComponentType<{ id?: string }> }>;
const section = (href: string, load: Load) =>
  dynamic(load, {
    ssr: false,
    loading: () => (
      <Shell current={href}>
        {href === "/" ? (
          <CardShapes />
        ) : (
          <section className="card list">
            <RowShapes />
          </section>
        )}
      </Shell>
    ),
  });
const record = (title: string, back: { href: string; label: string }, load: Load) =>
  dynamic(load, {
    ssr: false,
    loading: () => (
      <Shell title={title} back={back}>
        <CardShapes />
      </Shell>
    ),
  });

const pages = {
  overview: section("/", () => import("./overview")),
  applications: section("/applications", () => import("./applications")),
  quotes: section("/quotes", () => import("./quotes")),
  quote: record("Quote", { href: "/quotes", label: "Quotes" }, () => import("./quote")),
  companies: section("/companies", () => import("./companies")),
  company: record("Company", { href: "/companies", label: "Companies" }, () => import("./company")),
  invoices: section("/invoices", () => import("./invoices")),
  prices: section("/prices", () => import("./prices")),
  price: record("Price list", { href: "/prices", label: "Group prices" }, () => import("./price")),
  reps: section("/reps", () => import("./reps")),
};

export default function ClientPage({ name, id }: { name: keyof typeof pages; id?: string }) {
  // draws the page's dates again when the dashboard says the store's time zone
  useSyncExternalStore(onTheme, timeZone, () => undefined);
  const Page = pages[name];
  return <Page id={id} />;
}
