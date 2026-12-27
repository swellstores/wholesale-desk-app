"use client";

import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { SwellButton } from "@swell/swell-ui/react";
import { RowShapes, Shell } from "./frame";
import { api, Badge, Dialog, Empty, Failed, focusTitle, formatDate, formatDay, List, NoMatch, plural, Search, TextArea, TextField, useApi, useNotice, useQueryState, useWork, VatStatus, Views } from "./shared";
import { InviteDialog, InvitesTable, type InviteList } from "./invites";

interface Application {
  id: string; company: string; first_name: string; last_name: string; email: string; business_type?: string;
  city?: string; country?: string; status: "new" | "approved" | "declined"; date_created: string; permit?: string; company_id?: string;
}
interface ApplicationList { results: Application[]; count: number; page: number; pages: number; counts: Record<string, number>; credit_notices?: boolean }
interface Detail { application: Record<string, any>; account: Record<string, any> | null; orders: Record<string, any>[] }

const STATUS = { new: { label: "New", type: "warning" as const }, approved: { label: "Approved", type: "success" as const }, declined: { label: "Declined", type: undefined } };

export default function ApplicationsPage() {
  const [params, setParams] = useQueryState();
  const tab = params.get("tab") || "new";
  const search = params.get("search") || "";
  const isNew = tab === "new";
  const invitedTab = tab === "invited";
  const applications = useApi<ApplicationList>(invitedTab ? null : `/applications?${params}`);
  const { data, reload } = applications;
  // the store's invitations: the Invited view, its count and the invitation form's groups
  const invites = useApi<InviteList>(`/invites?${invitedTab ? params : ""}`);
  const [inviting, setInviting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [declining, setDeclining] = useState<string[] | null>(null);
  const [approving, setApproving] = useState(false);
  const notice = useNotice();
  // only rows that show are selected: another view, search or page starts with none
  useEffect(() => setSelected([]), [params, data]);
  // the Overview's "Invite a business" lands here with #invite
  useEffect(() => {
    if (window.location.hash !== "#invite") return;
    window.history.replaceState(null, "", window.location.pathname);
    setInviting(true);
  }, []);

  const review = async (ids: string[], action: "approve" | "decline", extra: Record<string, string> = {}) => {
    const r = await api<{ done: number }>("/applications", { ids, action, ...extra });
    // the dialogs close first: they'd give the focus back to a row that leaves the list
    flushSync(() => {
      setSelected([]);
      setOpen(null);
      setDeclining(null);
    });
    focusTitle();
    reload();
    return action === "approve"
      ? `Approved ${r.done}. They get trade prices and an email with how to sign in. Give payment terms on each company.`
      : `Declined ${r.done}. They get an email${extra.reason ? " with your reason" : ""}.`;
  };
  const onPage = (p: number) => setParams({ page: String(p) });
  const bar = (
    <>
      <Views
        label="Applications"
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
      <Search label="Search by company, name or email" value={search} onChange={(v) => setParams({ search: v })} />
    </>
  );
  const invite = <SwellButton onClick={() => setInviting(true)}>Invite businesses</SwellButton>;

  return (
    <Shell current="/applications" actions={invite}>
      {notice.el}
      {invitedTab ? (
        <List
          of={invites}
          bar={bar}
          noun="invitation"
          onPage={onPage}
          empty={(d) =>
            d.results.length ? null : search ? (
              <NoMatch noun="invitation" search={search} onClear={() => setParams({ search: null })} />
            ) : (
              <Empty
                title="No invitations yet"
                action={
                  <SwellButton variant="secondary" onClick={() => setInviting(true)}>
                    Invite businesses
                  </SwellButton>
                }
              >
                Invite a business you already work with, and its account is approved as soon as it applies.
              </Empty>
            )
          }
        >
          {(d) => <InvitesTable invites={d.results} notice={notice} onChanged={invites.reload} />}
        </List>
      ) : (
        <List
          of={applications}
          bar={bar}
          noun="application"
          onPage={onPage}
          empty={(d) =>
            d.results.length ? null : search ? (
              <NoMatch noun="application" search={search} onClear={() => setParams({ search: null })} />
            ) : isNew ? (
              <Empty
                title="No applications waiting"
                action={
                  <SwellButton variant="secondary" onClick={() => setInviting(true)}>
                    Invite a business
                  </SwellButton>
                }
              >
                New ones from your storefront appear here.
              </Empty>
            ) : (
              <Empty title={tab === "all" ? "No applications yet" : `No ${tab} applications`} />
            )
          }
        >
          {(d) => (
            <table className="data">
              <thead>
                <tr>
                  {isNew && (
                    <th className="check">
                      <input
                        type="checkbox"
                        aria-label="Select all"
                        checked={d.results.every((a) => selected.includes(a.id))}
                        onChange={(e) => setSelected(e.currentTarget.checked ? d.results.map((a) => a.id) : [])}
                      />
                    </th>
                  )}
                  <th>Company</th>
                  <th>Contact</th>
                  <th>Location</th>
                  <th>Applied</th>
                  {!isNew && <th>Status</th>}
                </tr>
              </thead>
              <tbody>
                {d.results.map((a) => {
                  const where = [a.city, a.country].filter(Boolean).join(", ");
                  return (
                    <tr key={a.id}>
                      {isNew && (
                        <td className="check">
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
                      <td className={where ? undefined : "none"}>{where}</td>
                      <td className="nowrap" data-label="Applied">
                        {formatDate(a.date_created)}
                      </td>
                      {!isNew && (
                        <td>
                          <span className="row">
                            <Badge type={STATUS[a.status]?.type}>{STATUS[a.status]?.label ?? a.status}</Badge>
                            {a.company_id && <a href={`/companies/${a.company_id}`}>View company</a>}
                          </span>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </List>
      )}
      {isNew && selected.length > 0 && (
        <div className="bulk" role="group" aria-label="Selected applications">
          <span role="status">{selected.length} selected</span>
          <SwellButton
            loading={approving}
            onClick={async () => {
              setApproving(true);
              await notice.run(() => review(selected, "approve"));
              setApproving(false);
            }}
          >
            Approve
          </SwellButton>
          <SwellButton variant="secondary" disabled={approving} onClick={() => setDeclining(selected)}>
            Decline
          </SwellButton>
          <SwellButton
            variant="secondary"
            appearance="plain"
            onClick={() => {
              setSelected([]);
              focusTitle();
            }}
          >
            Clear
          </SwellButton>
        </div>
      )}

      {inviting && (
        <InviteDialog
          of={invites}
          onClose={() => setInviting(false)}
          onSent={(message) => {
            setInviting(false);
            invites.reload();
            notice.say(message);
          }}
        />
      )}
      {open && (
        <ApplicationPanel
          id={open}
          onClose={() => setOpen(null)}
          onApprove={async (group) => notice.say(await review([open], "approve", group ? { group } : {}))}
          onDecline={() => setDeclining([open])}
        />
      )}
      {declining && (
        <DeclineDialog
          count={declining.length}
          notices={Boolean(data?.credit_notices)}
          onClose={() => setDeclining(null)}
          onDecline={async (reason) => notice.say(await review(declining, "decline", reason ? { reason } : {}))}
        />
      )}
    </Shell>
  );
}

function DeclineDialog({ count, notices, onClose, onDecline }: { count: number; notices: boolean; onClose: () => void; onDecline: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState("");
  const work = useWork();
  const each = count > 1 ? "Each applicant" : "The applicant";
  return (
    <Dialog
      title={count > 1 ? `Decline ${count} applications?` : "Decline this application?"}
      onClose={onClose}
      busy={work.busy}
      problem={work.problem}
      foot={
        <SwellButton variant="destructive" loading={work.busy} disabled={notices && !reason.trim()} onClick={() => work.run(() => onDecline(reason))}>
          {count > 1 ? `Decline ${count}` : "Decline"}
        </SwellButton>
      }
    >
      <p>
        {notices
          ? `${each} gets an email saying the application wasn't approved, with your reasons and the Equal Credit Opportunity Act notice. The decision is kept.`
          : `${each} gets an email saying the application wasn't approved, with your reason if you give one.`}
      </p>
      <TextArea label={notices ? "Reasons" : "Reason"} optional={notices ? undefined : "Optional"} value={reason} onChange={setReason} />
    </Dialog>
  );
}

function ApplicationPanel({ id, onClose, onApprove, onDecline }: { id: string; onClose: () => void; onApprove: (group: string) => Promise<void>; onDecline: () => void }) {
  const detail = useApi<Detail>(`/applications/${id}`);
  const [group, setGroup] = useState("");
  const work = useWork();
  const a = detail.data?.application;
  const account = detail.data?.account;
  const fact = (label: string, value: unknown) =>
    value ? (
      <>
        <dt>{label}</dt>
        <dd>{String(value)}</dd>
      </>
    ) : null;
  return (
    <Dialog
      side
      title={a ? a.company : "Application"}
      onClose={onClose}
      busy={work.busy}
      problem={work.problem}
      foot={
        a?.status === "new" ? (
          <>
            <SwellButton variant="secondary" disabled={work.busy} onClick={onDecline}>
              Decline
            </SwellButton>
            <SwellButton loading={work.busy} onClick={() => work.run(() => onApprove(group))}>
              Approve
            </SwellButton>
          </>
        ) : (
          a?.company_id && (
            <SwellButton variant="secondary" href={`/companies/${a.company_id}`}>
              View company
            </SwellButton>
          )
        )
      }
    >
      {!a ? (
        detail.error ? <Failed of={detail} /> : <RowShapes />
      ) : (
        <>
          {a.status !== "new" && (
            <p>
              <Badge type={a.status === "approved" ? "success" : undefined}>{a.status === "approved" ? "Approved" : "Declined"}</Badge> {formatDate(a.date_reviewed)}
              {a.decline_reason ? `: ${a.decline_reason}` : ""}
            </p>
          )}
          <dl className="facts">
            {fact("Contact", `${a.first_name} ${a.last_name}`)}
            {fact("Email", a.email)}
            {fact("Phone", a.phone)}
            {fact("Business", a.business_type)}
            {fact("Website", a.website)}
            {fact("EIN or permit", a.tax_id)}
            {fact("VAT number", a.vat_number)}
            {fact("Location", [a.city, a.country].filter(Boolean).join(", "))}
            {fact("Certificate", a.permit ? `${a.permit}${a.permit_states ? ` (${a.permit_states})` : ""}${a.permit_expires ? `, expires ${formatDay(a.permit_expires)}` : ""}` : "")}
            {fact("Applied", formatDate(a.date_created))}
          </dl>
          <VatStatus record={a} />
          {a.message && <blockquote className="quote pre">{a.message}</blockquote>}
          {account && (
            <p className="muted">
              Already a customer since {formatDate(account.date_created)}, with {plural(account.order_count || 0, "order")}.
            </p>
          )}
          {a.status === "new" && <TextField label="Customer group" placeholder="The approval group in settings" hint="Approving gives this group's prices only. Give payment terms on the company afterwards." value={group} onChange={setGroup} />}
        </>
      )}
    </Dialog>
  );
}
