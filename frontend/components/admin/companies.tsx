"use client";

import { useState } from "react";
import { SwellButton } from "@swell/swell-ui/react";
import { Shell } from "./frame";
import { api, Badge, Cancel, Chip, Dash, Dialog, Empty, focusTitle, formatDate, leaveTo, List, money, NoMatch, Search, TextField, useApi, useQueryState, useWork, Views } from "./shared";

interface Company {
  id: string; name: string; group: string; net_days: number | null; credit_limit: number | null; credit_used?: number;
  terms_hold?: boolean; tax_exempt?: boolean; buyers: number; overdue: number; terms: { eligible: boolean }; rep: string | null;
}
// a customer in a wholesale group who orders for no company
interface Customer {
  id: string; name?: string; first_name?: string; last_name?: string; email: string; group: string; type?: string;
  order_count?: number; date_last_order?: string; date_created?: string;
}
interface CompanyList {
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
  const search = params.get("search") || "";
  const list = useApi<CompanyList>(`/companies?${params}`);
  const { data } = list;
  const [making, setMaking] = useState<Customer | null>(null);
  const noCompany = tab === "no_company";
  const onPage = (p: number) => setParams({ page: String(p) });
  const noMatch = <NoMatch noun={noCompany ? "customer" : "company"} search={search} onClear={() => setParams({ search: null })} />;
  const bar = (
    <>
      <Views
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
      <Search label={noCompany ? "Search by name or email" : "Search by company name"} value={search} onChange={(v) => setParams({ search: v })} />
      {data?.rep && (
        <Chip off={`Sales rep: ${data.rep.name}. Show every rep's companies`} onOff={() => (setParams({ rep: null }), focusTitle())}>
          Sales rep: {data.rep.name}
        </Chip>
      )}
    </>
  );
  return (
    <Shell current="/companies">
      {noCompany ? (
        <List
          of={{ ...list, data: data && { ...data, results: data.customers ?? [] } }}
          bar={bar}
          note="These customers are in a wholesale customer group, so they get its prices, but they order for no company: they can't use payment terms, quotes or saved lists. Make a company to make one its first buyer."
          noun="customer"
          onPage={onPage}
          empty={(d) => (d.results.length ? null : search ? noMatch : <Empty title="No customers without a company">Every customer in a wholesale group orders for a company.</Empty>)}
        >
          {(d) => (
            <table className="data">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Group</th>
                  <th className="num">Orders</th>
                  <th>Last order</th>
                  <th>
                    <span className="sr">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {d.results.map((c) => (
                  <tr key={c.id}>
                    <td>
                      {nameOf(c)}
                      {nameOf(c) !== c.email && <span className="sub">{c.email}</span>}
                    </td>
                    <td data-label="Group">{c.group}</td>
                    <td className="num" data-label="Orders">
                      {c.order_count ?? 0}
                    </td>
                    <td className={c.date_last_order ? "nowrap" : "none"} data-label="Last order">
                      {c.date_last_order ? formatDate(c.date_last_order) : <Dash />}
                    </td>
                    <td className="actions">
                      <div className="row">
                        <SwellButton size="small" variant="secondary" onClick={() => setMaking(c)}>
                          Make a company
                        </SwellButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </List>
      ) : (
        <List
          of={list}
          bar={bar}
          noun="company"
          nouns="companies"
          onPage={onPage}
          empty={(d) => {
            if (d.results.length) return null;
            if (search) return noMatch;
            if (tab === "mine") {
              return d.my_rep ? (
                <Empty title="No companies of yours yet">No companies have {d.my_rep.name} as their sales rep. Choose the rep on a company's page.</Empty>
              ) : (
                <Empty title="You aren't linked to a sales rep" action={<SwellButton href="/reps">Go to Sales reps</SwellButton>}>
                  Choose This is me on your own row under Sales reps to see your companies here.
                </Empty>
              );
            }
            return (
              <Empty title="No companies here" action={<SwellButton href="/applications">Review applications</SwellButton>}>
                Approving an application makes one.
              </Empty>
            );
          }}
        >
          {(d) => (
            <table className="data">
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
                {d.results.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <a className="rowlink" href={`/companies/${c.id}`}>
                        {c.name}
                      </a>
                      {c.tax_exempt && <span className="sub">Tax exempt</span>}
                    </td>
                    <td data-label="Group">{c.group}</td>
                    <td className={c.rep ? undefined : "none"} data-label="Sales rep">
                      {c.rep ?? <Dash />}
                    </td>
                    <td className="num" data-label="Buyers">
                      {c.buyers}
                    </td>
                    <td className="nowrap" data-label="Terms">
                      {c.terms_hold ? <Badge type="warning">Paused</Badge> : c.terms.eligible ? `Net ${c.net_days}` : <span className="muted">None</span>}
                    </td>
                    <td className={c.credit_limit === null ? "num none" : "num"} data-label="Limit">
                      {c.credit_limit === null ? <Dash /> : money(c.credit_limit)}
                    </td>
                    <td className="num" data-label="Used">
                      {money(c.credit_used ?? 0)}
                    </td>
                    <td className={c.overdue > 0 ? "num late" : "num none"} data-label="Overdue">
                      {c.overdue > 0 ? money(c.overdue) : <Dash />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </List>
      )}
      {making && <MakeCompanyDialog customer={making} onClose={() => setMaking(null)} />}
    </Shell>
  );
}

function MakeCompanyDialog({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const [name, setName] = useState(companyNameOf(customer));
  const work = useWork();
  return (
    <Dialog
      title={`Make a company for ${nameOf(customer)}`}
      onClose={onClose}
      problem={work.problem}
      foot={
        <>
          <Cancel onClick={onClose} />
          <SwellButton
            loading={work.busy}
            disabled={!name.trim()}
            onClick={() =>
              work.run(async () => {
                const { id } = await api<{ id: string }>("/companies", { account_id: customer.id, name });
                await leaveTo(`/companies/${id}`);
              })
            }
          >
            Make company
          </SwellButton>
        </>
      }
    >
      <TextField
        label="Company name"
        hint={`${nameOf(customer)} becomes its first buyer and admin, in the ${customer.group} group. Give it payment terms, a sales rep and its other buyers on its page.`}
        value={name}
        onChange={setName}
      />
    </Dialog>
  );
}
