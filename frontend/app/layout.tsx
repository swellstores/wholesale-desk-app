import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";

export const metadata: Metadata = {
  title: "Wholesale Desk",
  description: "Approve business customers, price quotes and manage payment terms",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // the dashboard says light or dark with its request, before the page's script can ask it for the whole theme
  const scheme = (await headers()).get("Swell-Dashboard-Scheme") ?? undefined;
  return (
    <html lang="en" data-theme={scheme} suppressHydrationWarning>
      <head>
        <link rel="stylesheet" href="/.swell/ui/v1/dashboard.css" />
        <script src="/dashboard-theme.js" />
      </head>
      <body>{children}</body>
    </html>
  );
}
