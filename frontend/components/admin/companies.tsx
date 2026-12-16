"use client";

import { useState } from "react";
import { SwellButton, SwellStatus } from "@swell/swell-ui/react";
import { api, Badge, Dialog, Empty, formatDate, Loading, money, Pager, Shell, Tabs, TextField, useApi, useQueryState } from "./shared";

interface Company {
  id: string; name: string; group: string; net_days: number | null; credit_limit: number | null; credit_used?: number;
  terms_hold?: boolean; tax_exempt?: boolean; buyers: number; overdue: number; terms: { eligible: boolean }; rep: string | null;
}
// a customer in a wholesale group who orders for no company
interface Customer {
  id: string; name?: string; first_name?: string; last_name?: string; email: string; group: string; type?: string;
  order_count?: number; date_last_order?: string; date_created?: string;
}
interface List {
  results: Company[]; customers?: Customer[]; count: number; page: number; pages: number; my_rep: { id: string; name: string } | null;
  rep: { id: string; name: string } | null; without_company?: number;
}

const personOf = (c: Customer) => [c.first_name, c.last_name].filter(Boolean).join(" ");
const nameOf = (c: Customer) => (c.type === "business" && c.name) || personOf(c) || c.name || c.email;
// the company's name to start from: a business account's name, else none (a person's name isn't a company's)
const companyNameOf = (c: Customer) => (c.type === "business" && c.name ? c.name : "");

export default function CompaniesPage() {
  const [params, setParams] = useQueryState();
  const tab = params.get("tab") || "all";
  const [search, setSearch] = useState(params.get("search") || "");
  const { data, error } = useApi<List>(`/companies?${params}`);
  const [making, setMaking] = useState<Customer | null>(null);
  const noCompany = tab === "no_company";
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
          // customers in a wholesale group without a company, while there are any
          ...(data?.without_company || noCompany ? [{ value: "no_company", label: "No company", count: data?.without_company }] : []),
        ]}
      />
      {noCompany && (
        <p className="muted" style={{ maxWidth: 720 }}>
          These customers are in a wholesale customer group, so they get its prices, but they order for no company: they can't use payment terms, quotes or saved lists. Make a company to make one its first buyer.
        </p>
      )}
      <form
        className="searchbar"
        onSubmit={(e) => {
          e.preventDefault();
          setParams({ search });
        }}
      >
        <TextField type="search" label="Search" placeholder={noCompany ? "Name or email" : "Company name"} value={search} onChange={setSearch} />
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
      ) : noCompany ? (
        <CustomersWithoutCompany customers={data.customers ?? []} searched={Boolean(params.get("search"))} onMake={setMaking} />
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
      {making && <MakeCompanyDialog customer={making} onClose={() => setMaking(null)} />}
    </Shell>
  );
}

function CustomersWithoutCompany({ customers, searched, onMake }: { customers: Customer[]; searched: boolean; onMake: (c: Customer) => void }) {
  if (!customers.length) {
    return (
      <div className="table-wrap">
        <Empty>{searched ? "No customer matches that search." : "Every customer in a wholesale group orders for a company."}</Empty>
      </div>
    );
  }
  return (
    <div className="table-wrap">
      <table className="data wide">
        <thead>
          <tr>
            <th>Customer</th>
            <th>Group</th>
            <th className="num">Orders</th>
            <th>Last order</th>
          </tr>
        </thead>
        <tbody>
          {customers.map((c) => (
            <tr key={c.id}>
              <td>
                <strong>{nameOf(c)}</strong>
                {nameOf(c) !== c.email && <span className="sub">{c.email}</span>}
                <div className="row" style={{ marginTop: 8 }}>
                  <SwellButton size="xsmall" variant="secondary" appearance="outline" onClick={() => onMake(c)}>
                    Make a company
                  </SwellButton>
                </div>
              </td>
              <td>{c.group}</td>
              <td className="num">{c.order_count ?? 0}</td>
              <td>{c.date_last_order ? formatDate(c.date_last_order) : <span className="muted">–</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MakeCompanyDialog({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const [name, setName] = useState(companyNameOf(customer));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  return (
    <Dialog open title={`Make a company for ${nameOf(customer)}`} onClose={onClose}>
      <TextField label="Company name" value={name} onChange={setName} />
      <p className="muted">
        {nameOf(customer)} becomes its first buyer and admin, in the {customer.group} group. Give it payment terms, a sales rep and its other buyers on its page.
      </p>
      {problem && (
        <SwellStatus type="danger" size="small">
          {problem}
        </SwellStatus>
      )}
      <div className="row">
        <SwellButton
          size="small"
          loading={busy}
          disabled={!name.trim()}
          onClick={async () => {
            setBusy(true);
            setProblem("");
            try {
              const { id } = await api<{ id: string }>("/companies", { account_id: customer.id, name });
              window.location.href = `/companies/${id}`;
            } catch (e) {
              setProblem((e as Error).message);
              setBusy(false);
            }
          }}
        >
          Make company
        </SwellButton>
        <SwellButton size="small" variant="secondary" appearance="plain" onClick={onClose}>
          Cancel
        </SwellButton>
      </div>
    </Dialog>
  );
}
