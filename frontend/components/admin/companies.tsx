"use client";

import { useState } from "react";
import { SwellButton } from "@swell/swell-ui/react";
import { Badge, Empty, Loading, money, Pager, Shell, Tabs, TextField, useApi, useQueryState } from "./shared";

interface Company {
  id: string; name: string; group: string; net_days: number | null; credit_limit: number | null; credit_used?: number;
  terms_hold?: boolean; tax_exempt?: boolean; buyers: number; overdue: number; terms: { eligible: boolean }; rep: string | null;
}
interface List { results: Company[]; count: number; page: number; pages: number; my_rep: { id: string; name: string } | null; rep: { id: string; name: string } | null }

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
          // the signed-in store user's companies, once they've chosen This is me on Sales reps
          ...(data?.my_rep || tab === "mine" ? [{ value: "mine", label: "My accounts" }] : []),
          { value: "terms", label: "On terms" },
          { value: "no_terms", label: "No terms" },
          { value: "paused", label: "Paused" },
          { value: "exempt", label: "Tax exempt" },
        ]}
      />
      <form
        className="searchbar"
        onSubmit={(e) => {
          e.preventDefault();
          setParams({ search });
        }}
      >
        <TextField type="search" label="Search" placeholder="Company name" value={search} onChange={setSearch} />
        <SwellButton type="submit" size="small" variant="secondary" appearance="outline">
          Search
        </SwellButton>
      </form>
      {data?.rep && (
        <p className="row">
          <span>
            {data.rep.name}&apos;s companies.
          </span>
          <a href="/companies" onClick={(e) => { e.preventDefault(); setParams({ rep: null }); }}>
            Show every rep&apos;s
          </a>
        </p>
      )}
      {!data ? (
        <Loading error={error} />
      ) : !data.results.length ? (
        <div className="table-wrap">
          <Empty>
            {params.get("search")
              ? "No company matches that search."
              : tab === "mine"
                ? data.my_rep
                  ? `No companies have ${data.my_rep.name} as their sales rep yet. Choose the rep on a company's page.`
                  : "Choose This is me on your own row under Sales reps to see your companies here."
                : "No companies here. Approving an application makes one."}
          </Empty>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data wide">
            <thead>
              <tr>
                <th>Company</th>
                <th>Group</th>
                <th>Sales rep</th>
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
                    {c.tax_exempt && <span className="sub">Tax exempt</span>}
                  </td>
                  <td>{c.group}</td>
                  <td>{c.rep ?? <span className="muted">–</span>}</td>
                  <td className="num">{c.buyers}</td>
                  <td>
                    {c.terms_hold ? <Badge type="warning">Paused</Badge> : c.terms.eligible ? `Net ${c.net_days}` : <span className="muted">None</span>}
                  </td>
                  <td className="num">{c.credit_limit === null ? <span className="muted">–</span> : money(c.credit_limit)}</td>
                  <td className="num">{money(c.credit_used ?? 0)}</td>
                  <td className={`num ${c.overdue > 0 ? "warn" : ""}`}>{c.overdue > 0 ? money(c.overdue) : <span className="muted">–</span>}</td>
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
