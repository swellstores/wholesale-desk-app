"use client";

import { SwellButton } from "@swell/swell-ui/react";
import { Badge, Empty, formatDate, Loading, Shell, useApi } from "./shared";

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
  const { data, error } = useApi<{ results: PriceList[] }>("/prices");
  return (
    <Shell
      title="Group prices"
      current="/prices"
      actions={
        <SwellButton size="small" href="/prices/new">
          New price list
        </SwellButton>
      }
    >
      <p className="lead">
        A price list gives a customer group its own prices: a percent off retail, rounded as you like, plus prices for single SKUs and quantity tiers.
        Applying it writes them into your products, so your storefront and checkout show them to that group.
      </p>
      {!data ? (
        <Loading error={error} />
      ) : !data.results.length ? (
        <div className="table-wrap">
          <Empty>No price lists yet. Create one for your wholesale customer group.</Empty>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data wide">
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
              {data.results.map((l) => {
                const status = LIST_STATUS[l.status || "idle"] ?? { label: l.status ?? "" };
                return (
                  <tr key={l.id}>
                    <td>
                      <a className="rowlink" href={`/prices/${l.id}`}>
                        {l.name || "Untitled"}
                      </a>
                    </td>
                    <td>{l.group}</td>
                    <td className="num">{l.discount_percent ? `${l.discount_percent}%` : <span className="muted">–</span>}</td>
                    <td className="num">{l.sku_count || <span className="muted">–</span>}</td>
                    <td>
                      <Badge type={status.type}>{status.label}</Badge>
                      {l.status === "done" && l.date_applied && (
                        <span className="sub">
                          {formatDate(l.date_applied)} · {l.applied_count ?? 0} {l.applied_count === 1 ? "product" : "products"}
                        </span>
                      )}
                      {l.status === "failed" && l.error && <span className="sub warn">{l.error}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Shell>
  );
}

