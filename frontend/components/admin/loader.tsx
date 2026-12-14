"use client";

import dynamic from "next/dynamic";

// Swell UI runs in the browser only, so the admin pages load on the client. The server sends the empty shell.
const pages = {
  overview: dynamic(() => import("./overview"), { ssr: false }),
  applications: dynamic(() => import("./applications"), { ssr: false }),
  quotes: dynamic(() => import("./quotes"), { ssr: false }),
  quote: dynamic(() => import("./quote"), { ssr: false }),
  companies: dynamic(() => import("./companies"), { ssr: false }),
  company: dynamic(() => import("./company"), { ssr: false }),
  invoices: dynamic(() => import("./invoices"), { ssr: false }),
  prices: dynamic(() => import("./prices"), { ssr: false }),
  price: dynamic(() => import("./price"), { ssr: false }),
  reps: dynamic(() => import("./reps"), { ssr: false }),
};

export default function ClientPage({ name, id }: { name: keyof typeof pages; id?: string }) {
  const Page = pages[name];
  return <Page id={id} />;
}
