"use client";

import { SwellButton } from "@swell/swell-ui/react";
import { api, Badge, Empty, formatDate, Loading, Shell, useApi, useNotice } from "./shared";

interface PriceList { id: string; name: string; group: string; discount_percent?: number; rounding?: string; status?: string; applied_count?: number; date_applied?: string; error?: string }

const STATUS: Record<string, { label: string; type?: "success" | "warning" | "danger" }> = {
  not_applied: { label: "Not applied" },
  queued: { label: "Queued", type: "warning" },
  running: { label: "Applying", type: "warning" },
  applied: { label: "Applied", type: "success" },
  failed: { label: "Failed", type: "danger" },
};

export default function PricesPage() {
  const { data, error, reload } = useApi<{ results: PriceList[] }>("/prices");
  const notice = useNotice();
  return (
    <Shell title="Group prices" current="/prices">
      {notice.el}
      <p className="lead">
        A price list gives a customer group a percent off retail, with rounding, per-SKU overrides and quantity tiers. Applying writes them into your products' own prices, so
        your storefront and checkout show them. Edit price lists, and import or export CSV, in Products › Group prices.
      </p>
      {!data ? (
        <Loading error={error} />
      ) : !data.results.length ? (
        <div className="table-wrap">
          <Empty>No price lists yet. Make one in Products › Group prices.</Empty>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data wide">
            <thead>
              <tr>
                <th>Price list</th>
                <th>Group</th>
                <th className="num">Off retail</th>
                <th>Status</th>
                <th>
                  <span className="sr">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.results.map((l) => (
                <tr key={l.id}>
                  <td>
                    <strong>{l.name}</strong>
                  </td>
                  <td>{l.group}</td>
                  <td className="num">{l.discount_percent ? `${l.discount_percent}%` : <span className="muted">–</span>}</td>
                  <td>
                    <Badge type={STATUS[l.status || "not_applied"]?.type}>{STATUS[l.status || "not_applied"]?.label ?? l.status}</Badge>
                    {l.date_applied && (
                      <span className="sub">
                        {formatDate(l.date_applied)} · {l.applied_count ?? 0} {l.applied_count === 1 ? "product" : "products"}
                      </span>
                    )}
                    {l.error && <span className="sub warn">{l.error}</span>}
                  </td>
                  <td className="num">
                    <SwellButton
                      size="xsmall"
                      variant="secondary"
                      appearance="outline"
                      disabled={l.status === "queued" || l.status === "running"}
                      onClick={() =>
                        notice.run(async () => {
                          await api("/prices", { id: l.id });
                          reload();
                          return `Applying ${l.name}. This takes a minute or two for a large catalog.`;
                        })
                      }
                    >
                      Apply prices
                    </SwellButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Shell>
  );
}
