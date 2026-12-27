"use client";

import { SwellButton } from "@swell/swell-ui/react";
import { Shell } from "./frame";
import { Badge, Dash, Empty, formatDate, List, plural, useApi } from "./shared";

interface PriceList {
  id: string; name: string; group: string; discount_percent?: number | null; rounding?: string; status?: string; applied_count?: number;
  date_applied?: string; error?: string; sku_count: number;
}

// The model's statuses (models/price-lists.json): idle, queued, running, done, failed
export const LIST_STATUS: Record<string, { label: string; type?: "success" | "warning" | "danger" }> = {
  idle: { label: "Not applied" },
  queued: { label: "Queued", type: "warning" },
  running: { label: "Applying", type: "warning" },
  done: { label: "Applied", type: "success" },
  failed: { label: "Failed", type: "danger" },
};

export default function PricesPage() {
  const lists = useApi<{ results: PriceList[] }>("/prices");
  return (
    <Shell current="/prices" actions={<SwellButton href="/prices/new">New price list</SwellButton>}>
      <p className="lead">
        A price list gives a customer group its own prices: a percent off retail, rounded as you like, plus prices for single SKUs and quantity tiers.
        Applying it writes them into your products, so your storefront and checkout show them to that group.
      </p>
      <List of={lists} noun="price list" empty={(d) => (d.results.length ? null : <Empty title="No price lists yet" action={<SwellButton variant="secondary" href="/prices/new">New price list</SwellButton>}>Create one for your wholesale customer group.</Empty>)}>
        {(d) => (
          <table className="data">
            <thead>
              <tr>
                <th>Price list</th>
                <th>Group</th>
                <th className="num">Off retail</th>
                <th className="num">SKU prices</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {d.results.map((l) => {
                const status = LIST_STATUS[l.status || "idle"] ?? { label: l.status ?? "" };
                return (
                  <tr key={l.id}>
                    <td>
                      <a className="rowlink" href={`/prices/${l.id}`}>
                        {l.name || "Untitled"}
                      </a>
                    </td>
                    <td data-label="Group">{l.group}</td>
                    <td className={l.discount_percent ? "num" : "num none"} data-label="Off retail">
                      {l.discount_percent ? `${l.discount_percent}%` : <Dash />}
                    </td>
                    <td className={l.sku_count ? "num" : "num none"} data-label="SKU prices">
                      {l.sku_count || <Dash />}
                    </td>
                    <td>
                      <Badge type={status.type}>{status.label}</Badge>
                      {l.status === "done" && l.date_applied && (
                        <span className="sub">
                          {formatDate(l.date_applied)} · {plural(l.applied_count ?? 0, "product")}
                        </span>
                      )}
                      {l.status === "failed" && l.error && <span className="sub late">{l.error}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </List>
    </Shell>
  );
}
