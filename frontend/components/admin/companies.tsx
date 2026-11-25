"use client";

import { useState } from "react";
import { SwellButton, SwellInput } from "@swell/swell-ui/react";
import { Badge, Loading, money, Pager, Shell, Tabs, useApi, useQueryState } from "./shared";

interface Company {
  id: string; name: string; group: string; net_days: number | null; credit_limit: number | null; credit_used?: number;
  terms_hold?: boolean; tax_exempt?: boolean; buyers: number; overdue: number; terms: { eligible: boolean };
}
interface List { results: Company[]; count: number; page: number; pages: number }

export default function CompaniesPage() {
  const [params, setParams] = useQueryState();
  const tab = params.get("tab") || "all";
  const [search, setSearch] = useState(params.get("search") || "");
  const { data, error } = useApi<List>(`/companies?${params}`);
  return (
    <Shell title="Companies" current="/companies">
      <Tabs
        label="Companies"
        value={tab}
        onChange={(v) => setParams({ tab: v })}
        options={[
          { value: "all", label: "All" },
          { value: "terms", label: "On terms" },
          { value: "no_terms", label: "No terms" },
          { value: "paused", label: "Paused" },
          { value: "exempt", label: "Tax exempt" },
        ]}
      />
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          setParams({ search });
        }}
      >
        <SwellInput label="Search" placeholder="Company name" value={search} onInput={(e) => setSearch((e.currentTarget as unknown as { value: string }).value)} />
        <SwellButton type="submit" variant="secondary" appearance="outline">
          Search
        </SwellButton>
      </form>
      {!data ? (
        <Loading error={error} />
      ) : !data.results.length ? (
        <p className="muted">No companies here. Approving an application makes one.</p>
      ) : (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Company</th>
                <th>Group</th>
                <th className="num">Buyers</th>
                <th>Terms</th>
                <th className="num">Limit</th>
                <th className="num">Used</th>
                <th className="num">Overdue</th>
              </tr>
            </thead>
            <tbody>
              {data.results.map((c) => (
                <tr key={c.id}>
                  <td>
                    <a className="rowlink" href={`/companies/${c.id}`}>
                      {c.name}
                    </a>
                    {c.tax_exempt && <div className="small muted">Tax exempt</div>}
                  </td>
                  <td>{c.group}</td>
                  <td className="num">{c.buyers}</td>
                  <td>
                    {c.terms_hold ? <Badge type="warning">Paused</Badge> : c.terms.eligible ? `Net ${c.net_days}` : <span className="muted">None</span>}
                  </td>
                  <td className="num">{c.credit_limit === null ? "–" : money(c.credit_limit)}</td>
                  <td className="num">{money(c.credit_used ?? 0)}</td>
                  <td className={`num ${c.overdue > 0 ? "warn" : ""}`}>{c.overdue > 0 ? money(c.overdue) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pager page={data.page} pages={data.pages} onPage={(p) => setParams({ page: String(p) })} />}
    </Shell>
  );
}
