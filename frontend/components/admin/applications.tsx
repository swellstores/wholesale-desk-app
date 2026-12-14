"use client";

import { useState } from "react";
import { SwellButton } from "@swell/swell-ui/react";
import { api, Badge, Dialog, Empty, formatDate, Loading, Pager, Shell, Tabs, TextArea, TextField, useApi, useNotice, useQueryState, VatStatus } from "./shared";
import { InviteDialog, InvitesTable, type InviteList } from "./invites";

interface Application {
  id: string; company: string; first_name: string; last_name: string; email: string; business_type?: string;
  city?: string; country?: string; status: "new" | "approved" | "declined"; date_created: string; permit?: string; company_id?: string;
}
interface List { results: Application[]; count: number; page: number; pages: number; counts: Record<string, number>; credit_notices?: boolean }
interface Detail { application: Record<string, any>; account: Record<string, any> | null; orders: Record<string, any>[] }

const STATUS = { new: { label: "New", type: "warning" as const }, approved: { label: "Approved", type: "success" as const }, declined: { label: "Declined", type: undefined } };

export default function ApplicationsPage() {
  const [params, setParams] = useQueryState();
  const tab = params.get("tab") || "new";
  const [search, setSearch] = useState(params.get("search") || "");
  const invitedTab = tab === "invited";
  const { data, error, reload } = useApi<List>(invitedTab ? null : `/applications?${params}`);
  // the store's invitations: the Invited tab, its count and the invitation form's groups
  const invites = useApi<InviteList>(`/invites?${invitedTab ? params : ""}`);
  const [inviting, setInviting] = useState(false);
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
    <Shell
      title="Applications"
      current="/applications"
      actions={
        <SwellButton size="small" onClick={() => setInviting(true)}>
          Invite businesses
        </SwellButton>
      }
    >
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
          { value: "invited", label: "Invited", count: invites.data?.waiting },
        ]}
      />
      <div className="row spread" style={{ alignItems: "flex-end" }}>
        <form
          className="searchbar"
          style={{ flex: "1 1 320px" }}
          onSubmit={(e) => {
            e.preventDefault();
            setParams({ search });
          }}
        >
          <TextField type="search" label="Search" placeholder="Company, name or email" value={search} onChange={setSearch} />
          <SwellButton type="submit" size="small" variant="secondary" appearance="outline">
            Search
          </SwellButton>
        </form>
        {tab === "new" && selected.length > 0 && (
          <div className="row" role="group" aria-label="Selected applications">
            <span className="muted small">{selected.length} selected</span>
            <SwellButton size="small" onClick={() => review(selected, "approve")}>
              Approve
            </SwellButton>
            <SwellButton size="small" variant="secondary" appearance="outline" onClick={() => setDecline(selected)}>
              Decline
            </SwellButton>
          </div>
        )}
      </div>
      {invitedTab ? (
        !invites.data ? (
          <Loading error={invites.error} />
        ) : (
          <InvitesTable
            data={invites.data}
            onPage={(p) => setParams({ page: String(p) })}
            onChanged={(message) => {
              invites.reload();
              notice.run(async () => message);
            }}
          />
        )
      ) : !data ? (
        <Loading error={error} />
      ) : !data.results.length ? (
        <div className="table-wrap">
          <Empty>{params.get("search") ? "No application matches that search." : tab === "new" ? "No applications waiting. New ones from your storefront appear here." : "Nothing here."}</Empty>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data wide">
            <thead>
              <tr>
                {tab === "new" && (
                  <th style={{ width: 36 }}>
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
                    {(a.business_type || a.permit) && <span className="sub">{[a.business_type, a.permit ? "Certificate on file" : ""].filter(Boolean).join(" · ")}</span>}
                  </td>
                  <td>
                    {a.first_name} {a.last_name}
                    <span className="sub">{a.email}</span>
                  </td>
                  <td>{[a.city, a.country].filter(Boolean).join(", ")}</td>
                  <td className="nowrap">{formatDate(a.date_created)}</td>
                  <td>
                    <Badge type={STATUS[a.status]?.type}>{STATUS[a.status]?.label ?? a.status}</Badge>
                    {a.company_id && (
                      <span className="sub">
                        <a href={`/companies/${a.company_id}`}>View company</a>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && !invitedTab && <Pager page={data.page} pages={data.pages} onPage={(p) => setParams({ page: String(p) })} />}

      <InviteDialog
        open={inviting}
        data={invites.data ?? null}
        onClose={() => setInviting(false)}
        onSent={(message) => {
          setInviting(false);
          invites.reload();
          notice.run(async () => message);
        }}
      />

      <ApplicationDialog id={open} onClose={() => setOpen(null)} onApprove={(id, group) => review([id], "approve", group ? { group } : {}).then(() => setOpen(null))} onDecline={(id) => setDecline([id])} />

      <Dialog open={decline !== null} title={decline && decline.length > 1 ? `Decline ${decline.length} applications` : "Decline application"} onClose={() => setDecline(null)}>
        {data?.credit_notices ? (
          <p className="muted">The applicant gets an email saying the application wasn't approved, with your reasons and the Equal Credit Opportunity Act notice. The decision is kept.</p>
        ) : (
          <p className="muted">The applicant gets an email saying the application wasn't approved, with your reason if you give one.</p>
        )}
        <TextArea label={data?.credit_notices ? "Reasons" : "Reason (optional)"} value={reason} onChange={setReason} />
        <div className="row">
          <SwellButton
            size="small"
            variant="destructive"
            disabled={Boolean(data?.credit_notices) && !reason.trim()}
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
          <SwellButton size="small" variant="secondary" appearance="plain" onClick={() => setDecline(null)}>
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
        <dt>{label}</dt>
        <dd>{String(value)}</dd>
      </div>
    ) : null;
  return (
    <Dialog open={id !== null} title={a ? a.company : "Application"} onClose={onClose}>
      {!a ? (
        <Loading error={error} />
      ) : (
        <>
          <dl className="facts">
            {row("Contact", `${a.first_name} ${a.last_name}`)}
            {row("Email", a.email)}
            {row("Phone", a.phone)}
            {row("Business", a.business_type)}
            {row("Website", a.website)}
            {row("EIN or permit", a.tax_id)}
            {row("VAT number", a.vat_number)}
            {row("Location", [a.city, a.country].filter(Boolean).join(", "))}
            {row("Certificate", a.permit ? `${a.permit}${a.permit_states ? ` (${a.permit_states})` : ""}${a.permit_expires ? `, expires ${formatDate(a.permit_expires)}` : ""}` : "")}
            {row("Applied", formatDate(a.date_created))}
          </dl>
          <VatStatus record={a} />
          {a.message && <blockquote className="quote pre">{a.message}</blockquote>}
          {data!.account && (
            <p className="small muted">
              Already a customer since {formatDate(data!.account.date_created)}, with {data!.account.order_count || 0} {data!.account.order_count === 1 ? "order" : "orders"}.
            </p>
          )}
          {a.status === "new" ? (
            <>
              <TextField label="Customer group" placeholder="The approval group in settings" hint="Approving gives this group's prices only. Give payment terms on the company afterwards." value={group} onChange={setGroup} />
              <div className="row">
                <SwellButton size="small" onClick={() => onApprove(a.id, group)}>
                  Approve
                </SwellButton>
                <SwellButton size="small" variant="secondary" appearance="outline" onClick={() => onDecline(a.id)}>
                  Decline
                </SwellButton>
                <SwellButton size="small" variant="secondary" appearance="plain" onClick={onClose}>
                  Close
                </SwellButton>
              </div>
            </>
          ) : (
            <>
              <p>
                <Badge type={a.status === "approved" ? "success" : undefined}>{a.status === "approved" ? "Approved" : "Declined"}</Badge> {formatDate(a.date_reviewed)}
                {a.decline_reason ? `: ${a.decline_reason}` : ""}
              </p>
              <div className="row">
                {a.company_id && (
                  <SwellButton size="small" variant="secondary" appearance="outline" href={`/companies/${a.company_id}`}>
                    View company
                  </SwellButton>
                )}
                <SwellButton size="small" variant="secondary" appearance="plain" onClick={onClose}>
                  Close
                </SwellButton>
              </div>
            </>
          )}
        </>
      )}
    </Dialog>
  );
}
