"use client";

import { useState } from "react";
import { SwellButton, SwellInput, SwellText, SwellTextarea } from "@swell/swell-ui/react";
import { api, Badge, Dialog, formatDate, Loading, Pager, Shell, Tabs, useApi, useNotice, useQueryState } from "./shared";

interface Application {
  id: string; company: string; first_name: string; last_name: string; email: string; business_type?: string;
  city?: string; country?: string; status: "new" | "approved" | "declined"; date_created: string; permit?: string; company_id?: string;
}
interface List { results: Application[]; count: number; page: number; pages: number; counts: Record<string, number> }
interface Detail { application: Record<string, any>; account: Record<string, any> | null; orders: Record<string, any>[] }

const STATUS = { new: { label: "New", type: "warning" as const }, approved: { label: "Approved", type: "success" as const }, declined: { label: "Declined", type: undefined } };

export default function ApplicationsPage() {
  const [params, setParams] = useQueryState();
  const tab = params.get("tab") || "new";
  const [search, setSearch] = useState(params.get("search") || "");
  const { data, error, reload } = useApi<List>(`/applications?${params}`);
  const [selected, setSelected] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [decline, setDecline] = useState<string[] | null>(null);
  const [reason, setReason] = useState("");
  const notice = useNotice();

  const review = (ids: string[], action: "approve" | "decline", extra: Record<string, string> = {}) =>
    notice.run(async () => {
      const r = await api<{ done: number }>("/applications", { ids, action, ...extra });
      setSelected([]);
      reload();
      return action === "approve"
        ? `Approved ${r.done}. They get trade prices and an email with how to sign in. Give payment terms on each company.`
        : `Declined ${r.done}. They get an email${extra.reason ? " with your reason" : ""}.`;
    });

  return (
    <Shell title="Applications" current="/applications">
      {notice.el}
      <Tabs
        label="Application status"
        value={tab}
        onChange={(v) => setParams({ tab: v })}
        options={[
          { value: "new", label: "New", count: data?.counts.new },
          { value: "approved", label: "Approved", count: data?.counts.approved },
          { value: "declined", label: "Declined", count: data?.counts.declined },
          { value: "all", label: "All" },
        ]}
      />
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          setParams({ search });
        }}
      >
        <SwellInput label="Search" placeholder="Company, name or email" value={search} onInput={(e) => setSearch((e.currentTarget as unknown as { value: string }).value)} />
        <SwellButton type="submit" variant="secondary" appearance="outline">
          Search
        </SwellButton>
        {tab === "new" && selected.length > 0 && (
          <>
            <SwellButton onClick={() => review(selected, "approve")}>Approve {selected.length}</SwellButton>
            <SwellButton variant="secondary" appearance="outline" onClick={() => setDecline(selected)}>
              Decline {selected.length}
            </SwellButton>
          </>
        )}
      </form>
      {!data ? (
        <Loading error={error} />
      ) : !data.results.length ? (
        <p className="muted">{tab === "new" ? "No applications waiting. New ones from your storefront appear here." : "Nothing here."}</p>
      ) : (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                {tab === "new" && (
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Select all"
                      checked={selected.length === data.results.length}
                      onChange={(e) => setSelected(e.currentTarget.checked ? data.results.map((a) => a.id) : [])}
                    />
                  </th>
                )}
                <th>Company</th>
                <th>Contact</th>
                <th>Location</th>
                <th>Applied</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {data.results.map((a) => (
                <tr key={a.id}>
                  {tab === "new" && (
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select ${a.company}`}
                        checked={selected.includes(a.id)}
                        onChange={(e) => setSelected(e.currentTarget.checked ? [...selected, a.id] : selected.filter((x) => x !== a.id))}
                      />
                    </td>
                  )}
                  <td>
                    <a
                      className="rowlink"
                      href={`#${a.id}`}
                      onClick={(e) => {
                        e.preventDefault();
                        setOpen(a.id);
                      }}
                    >
                      {a.company}
                    </a>
                    {a.business_type && <div className="small muted">{a.business_type}</div>}
                    {a.permit && <div className="small muted">Certificate on file</div>}
                  </td>
                  <td>
                    {a.first_name} {a.last_name}
                    <div className="small muted">{a.email}</div>
                  </td>
                  <td>{[a.city, a.country].filter(Boolean).join(", ")}</td>
                  <td>{formatDate(a.date_created)}</td>
                  <td>
                    <Badge type={STATUS[a.status]?.type}>{STATUS[a.status]?.label ?? a.status}</Badge>
                    {a.company_id && (
                      <div className="small">
                        <a href={`/companies/${a.company_id}`}>Company</a>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pager page={data.page} pages={data.pages} onPage={(p) => setParams({ page: String(p) })} />}

      <ApplicationDialog id={open} onClose={() => setOpen(null)} onApprove={(id, group) => review([id], "approve", group ? { group } : {}).then(() => setOpen(null))} onDecline={(id) => setDecline([id])} />

      <Dialog open={decline !== null} title="Decline" onClose={() => setDecline(null)}>
        <p>The applicant gets an email saying the application wasn't approved, with your reason if you give one.</p>
        <SwellTextarea label="Reason (optional)" value={reason} onInput={(e) => setReason((e.currentTarget as unknown as { value: string }).value)} />
        <div className="row">
          <SwellButton
            onClick={async () => {
              const ids = decline ?? [];
              setDecline(null);
              setOpen(null);
              await review(ids, "decline", reason ? { reason } : {});
              setReason("");
            }}
          >
            Decline
          </SwellButton>
          <SwellButton appearance="plain" onClick={() => setDecline(null)}>
            Cancel
          </SwellButton>
        </div>
      </Dialog>
    </Shell>
  );
}

function ApplicationDialog({ id, onClose, onApprove, onDecline }: { id: string | null; onClose: () => void; onApprove: (id: string, group: string) => void; onDecline: (id: string) => void }) {
  const { data, error } = useApi<Detail>(id ? `/applications/${id}` : null);
  const [group, setGroup] = useState("");
  const a = data && id && data.application.id === id ? data.application : null;
  const row = (label: string, value: unknown) =>
    value ? (
      <div>
        <div className="small muted">{label}</div>
        <div>{String(value)}</div>
      </div>
    ) : null;
  return (
    <Dialog open={id !== null} title={a ? a.company : "Application"} onClose={onClose}>
      {!a ? (
        <Loading error={error} />
      ) : (
        <>
          <div className="field-grid">
            {row("Contact", `${a.first_name} ${a.last_name}`)}
            {row("Email", a.email)}
            {row("Phone", a.phone)}
            {row("Business", a.business_type)}
            {row("Website", a.website)}
            {row("EIN or permit", a.tax_id)}
            {row("Location", [a.city, a.country].filter(Boolean).join(", "))}
            {row("Certificate", a.permit ? `${a.permit}${a.permit_states ? ` (${a.permit_states})` : ""}${a.permit_expires ? `, expires ${formatDate(a.permit_expires)}` : ""}` : "")}
          </div>
          {a.message && <p className="pre">{a.message}</p>}
          {data!.account && (
            <p className="small">
              Existing customer since {formatDate(data!.account.date_created)}, {data!.account.order_count || 0} orders.
            </p>
          )}
          {a.status === "new" ? (
            <>
              <SwellInput label="Customer group" placeholder="The approval group in settings" value={group} onInput={(e) => setGroup((e.currentTarget as unknown as { value: string }).value)} />
              <p className="small muted">Approving gives trade prices only. Give payment terms on the company afterwards.</p>
              <div className="row">
                <SwellButton onClick={() => onApprove(a.id, group)}>Approve</SwellButton>
                <SwellButton variant="secondary" appearance="outline" onClick={() => onDecline(a.id)}>
                  Decline
                </SwellButton>
              </div>
            </>
          ) : (
            <SwellText>
              {a.status === "approved" ? "Approved" : "Declined"} {formatDate(a.date_reviewed)}
              {a.decline_reason ? `: ${a.decline_reason}` : ""}
            </SwellText>
          )}
        </>
      )}
    </Dialog>
  );
}
