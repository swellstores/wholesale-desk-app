"use client";

// The store's invitations to apply: an email with a link that opens the application prefilled and approves it as soon
// as the business sends it, into the chosen group, with payment terms if given here.
import { useState, type ReactNode } from "react";
import { SwellButton, SwellRadio, SwellRadioOption, SwellSelect, SwellSelectOption, SwellStatus } from "@swell/swell-ui/react";
import { RowShapes } from "./frame";
import { api, Badge, Cancel, Dialog, Empty, Failed, focusTitle, formatDate, List, money, NoMatch, plural, TextArea, TextField, useApi, useNotice, useWork, valueOf } from "./shared";

export interface Invite {
  id: string; email: string; company_name?: string; first_name?: string; last_name?: string; group: string; net_days?: number; credit_limit?: number;
  status: "pending" | "accepted" | "canceled" | "expired"; date_created: string; date_expires: string; date_accepted?: string;
}
export interface InviteList {
  results: Invite[]; count: number; page: number; pages: number; waiting: number;
  groups: { id: string; name: string }[]; approval_group: string; terms_ready: boolean; max: number; days: number;
}
type Row = { email: string; company: string; first_name: string; last_name: string; group: string; net_days: string; credit_limit: string };
type Problem = { row: number; email: string; text: string };

const STATUS = {
  pending: { label: "Sent", type: undefined },
  accepted: { label: "Applied", type: "success" as const },
  expired: { label: "Expired", type: undefined },
  canceled: { label: "Canceled", type: undefined },
};
const COLUMNS: (keyof Row)[] = ["email", "company", "first_name", "last_name", "group", "net_days", "credit_limit"];

// CSV or tab-separated lines, as pasted from a spreadsheet. A first line naming the columns sets their order; without
// one they are email, company, first_name, last_name, group, net_days, credit_limit.
export function parseInvites(text: string): { rows: Row[]; header: boolean } {
  const lines = text.split(/\r\n|\r|\n/).filter((l) => l.trim());
  if (!lines.length) return { rows: [], header: false };
  const delimiter = lines[0]!.includes("\t") ? "\t" : lines[0]!.includes(";") && !lines[0]!.includes(",") ? ";" : ",";
  const split = (line: string) => {
    const cells: string[] = [];
    let cur = "";
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i]!;
      if (quoted) {
        if (c === '"' && line[i + 1] === '"') (cur += '"'), i++;
        else if (c === '"') quoted = false;
        else cur += c;
      } else if (c === '"' && !cur.trim()) quoted = true;
      else if (c === delimiter) cells.push(cur.trim()), (cur = "");
      else cur += c;
    }
    cells.push(cur.trim());
    return cells;
  };
  const first = split(lines[0]!).map((c) => c.toLowerCase().replace(/[\s-]+/g, "_"));
  const header = first.includes("email");
  const NAMES: Record<string, keyof Row> = { business: "company", company_name: "company", name: "company", first: "first_name", last: "last_name", customer_group: "group", terms: "net_days", net: "net_days", limit: "credit_limit" };
  const order = header ? first.map((c) => (COLUMNS.includes(c as keyof Row) ? (c as keyof Row) : NAMES[c] ?? null)) : COLUMNS;
  const rows = (header ? lines.slice(1) : lines).map((line) => {
    const row: Row = { email: "", company: "", first_name: "", last_name: "", group: "", net_days: "", credit_limit: "" };
    split(line).forEach((v, i) => {
      const key = order[i];
      if (key) row[key] = v;
    });
    return row;
  });
  return { rows, header };
}

export function InvitesTable({ of, bar, search, notice, onClear, onPage, onInvite }: { of: ReturnType<typeof useApi<InviteList>>; bar: ReactNode; search: string; notice: ReturnType<typeof useNotice>; onClear: () => void; onPage: (p: number) => void; onInvite: () => void }) {
  const [busy, setBusy] = useState("");
  const change = async (i: Invite, action: "cancel" | "resend") => {
    setBusy(`${i.id} ${action}`);
    await notice.run(async () => {
      await api(`/invites/${i.id}`, { action });
      of.reload();
      if (action === "cancel") focusTitle();
      return action === "cancel" ? `Invitation to ${i.email} canceled. Its link no longer works.` : `New invitation sent to ${i.email}. The old link no longer works.`;
    });
    setBusy("");
  };
  return (
    <List
      of={of}
      bar={bar}
      noun="invitation"
      onPage={onPage}
      empty={(d) =>
        d.results.length ? null : search ? (
          <NoMatch noun="invitation" search={search} onClear={onClear} />
        ) : (
          <Empty title="No invitations yet" action={<SwellButton variant="secondary" onClick={onInvite}>Invite businesses</SwellButton>}>
            Invite a business you already work with, and its account is approved as soon as it applies.
          </Empty>
        )
      }
    >
      {(d) => (
        <table className="data">
          <thead>
            <tr>
              <th>Business</th>
              <th>Group and terms</th>
              <th>Sent</th>
              <th>Status</th>
              <th>
                <span className="sr">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {d.results.map((i) => (
              <tr key={i.id}>
                <td>
                  {i.company_name || i.email}
                  <span className="sub">{[[i.first_name, i.last_name].filter(Boolean).join(" "), i.company_name ? i.email : ""].filter(Boolean).join(" · ")}</span>
                </td>
                <td data-label="Group">
                  {i.group}
                  <span className="sub">{i.net_days ? `Net ${i.net_days} · ${money(i.credit_limit ?? 0)} limit` : "No terms"}</span>
                </td>
                <td className="nowrap" data-label="Sent">
                  {formatDate(i.date_created)}
                  {i.status === "pending" && <span className="sub">Link works until {formatDate(i.date_expires)}</span>}
                  {i.status === "accepted" && i.date_accepted && <span className="sub">Applied {formatDate(i.date_accepted)}</span>}
                </td>
                <td>
                  <Badge type={STATUS[i.status]?.type}>{STATUS[i.status]?.label ?? i.status}</Badge>
                </td>
                <td className={i.status === "accepted" ? "none" : "actions"}>
                  {i.status !== "accepted" && (
                    <div className="row">
                      {i.status === "pending" && (
                        <SwellButton size="small" variant="destructive" appearance="plain" loading={busy === `${i.id} cancel`} disabled={Boolean(busy)} onClick={() => change(i, "cancel")}>
                          Cancel
                        </SwellButton>
                      )}
                      <SwellButton size="small" variant="secondary" loading={busy === `${i.id} resend`} disabled={Boolean(busy)} onClick={() => change(i, "resend")}>
                        Resend
                      </SwellButton>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </List>
  );
}

export function InviteDialog({ of, onClose, onSent }: { of: ReturnType<typeof useApi<InviteList>>; onClose: () => void; onSent: (message: string) => void }) {
  const { data } = of;
  const [mode, setMode] = useState<"one" | "csv">("one");
  const [one, setOne] = useState<Row>({ email: "", company: "", first_name: "", last_name: "", group: "", net_days: "", credit_limit: "" });
  const [csv, setCsv] = useState("");
  const [checked, setChecked] = useState<{ ready: number; problems: Problem[] } | null>(null);
  const work = useWork();
  const group = one.group || data?.approval_group || "";
  const parsed = mode === "one" ? { rows: [{ ...one, group }], header: false } : parseInvites(csv);
  const rows = parsed.rows;
  // problems name the row sent; the pasted text's line also counts a header line
  const line = (row: number) => row + (parsed.header ? 1 : 0);
  const set = (key: keyof Row) => (v: string) => setOne((r) => ({ ...r, [key]: v }));

  const send = (check: boolean) =>
    work.run(async () => {
      const r = await api<{ sent: number; ready: number; problems: Problem[] }>("/invites", { rows, check });
      if (check) return setChecked({ ready: r.ready, problems: r.problems });
      if (mode === "one" && r.problems.length) throw new Error(r.problems[0]!.text);
      const left = r.problems.length ? ` ${plural(r.problems.length, "line was", "lines were")} left out.` : "";
      onSent(`${r.sent === 1 ? `Invitation sent to ${rows.length === 1 ? rows[0]!.email.trim().toLowerCase() : "1 business"}` : `${r.sent} invitations sent`}. ${r.sent === 1 ? "Its link works" : "Their links work"} for ${data?.days ?? 30} days.${left}`);
    });

  return (
    <Dialog
      title="Invite businesses"
      onClose={onClose}
      problem={work.problem}
      foot={
        <>
          <Cancel onClick={onClose} />
          {mode === "csv" && !checked ? (
            <SwellButton loading={work.busy} disabled={!rows.length || rows.length > (data?.max ?? 200)} onClick={() => send(true)}>
              Check {rows.length ? plural(rows.length, "business", "businesses") : ""}
            </SwellButton>
          ) : (
            <SwellButton loading={work.busy} disabled={mode === "one" ? !one.email.trim() : !checked?.ready} onClick={() => send(false)}>
              {mode === "one" ? "Send invitation" : `Send ${plural(checked?.ready ?? 0, "invitation")}`}
            </SwellButton>
          )}
        </>
      }
    >
      <p className="muted">
        Each business gets an email with a link to your application form, filled in with what you enter here. Its account is approved as soon as it sends the form, into the group you choose, with payment terms if you give them.
      </p>
      <SwellRadio appearance="segmented" aria-label="How to invite" value={mode} onChange={(e) => (setMode(valueOf(e) as "one" | "csv"), work.clear())}>
        <SwellRadioOption value="one">One business</SwellRadioOption>
        <SwellRadioOption value="csv">Paste CSV</SwellRadioOption>
      </SwellRadio>
      {!data ? (
        of.error ? <Failed of={of} /> : <RowShapes />
      ) : mode === "one" ? (
        <>
          <TextField type="email" label="Email" placeholder="jo@pineandrye.com" value={one.email} onChange={set("email")} />
          <TextField label="Business name" optional="Optional" hint="Fills in the application; they can change it." value={one.company} onChange={set("company")} />
          <div className="fields">
            <TextField label="First name" optional="Optional" value={one.first_name} onChange={set("first_name")} />
            <TextField label="Last name" optional="Optional" value={one.last_name} onChange={set("last_name")} />
          </div>
          <SwellSelect label="Customer group" hint="Approval puts the business in this group, with its prices." value={group} onChange={(e) => set("group")(valueOf(e))}>
            {data.groups.map((g) => (
              <SwellSelectOption key={g.id} value={g.id} hint={g.id}>
                {g.name}
              </SwellSelectOption>
            ))}
          </SwellSelect>
          {data.terms_ready ? (
            <div className="fields">
              <TextField type="number" label="Net days" optional="Optional" hint="Payment terms from approval." min="1" max="365" step="1" value={one.net_days} onChange={set("net_days")} />
              <TextField type="number" label="Credit limit" hint="Required with net days. 0 for no credit." min="0" step="0.01" value={one.credit_limit} onChange={set("credit_limit")} />
            </div>
          ) : (
            <p className="muted">To give payment terms with the invitation, choose the terms payment method in the app's settings first.</p>
          )}
        </>
      ) : (
        <>
          <TextArea
            label="Businesses"
            rows={8}
            hint={`One a line, up to ${data.max}: email, business name, first name, last name, group, net days, credit limit. Only the email is required. A first line with these names sets the columns' order.`}
            placeholder={"email,company,first_name,last_name,group,net_days,credit_limit\njo@pineandrye.com,Pine & Rye Bakery,Jo,Rivera,trade,30,2500\nsam@tidewater.coffee,Tidewater Coffee,,,,,"}
            value={csv}
            onChange={(v) => (setCsv(v), setChecked(null))}
          />
          {csv.trim() && !checked && <p className="muted">{plural(rows.length, "business", "businesses")} read. Check them before sending.</p>}
          {checked && (
            <div role="status">
              <SwellStatus type={checked.problems.length ? "warning" : "success"}>
                {plural(checked.ready, "invitation is", "invitations are")} ready to send.
                {checked.problems.length ? ` ${plural(checked.problems.length, "line needs", "lines need")} another look and will be left out:` : ""}
              </SwellStatus>
              {checked.problems.length > 0 && (
                <ul className="problems">
                  {checked.problems.slice(0, 20).map((p) => (
                    <li key={p.row}>
                      <strong>Line {line(p.row)}</strong>
                      {p.email ? ` (${p.email})` : ""}: {p.text}
                    </li>
                  ))}
                  {checked.problems.length > 20 && <li>…and {checked.problems.length - 20} more.</li>}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </Dialog>
  );
}
