"use client";

// The store's invitations to apply: an email with a link that opens the application prefilled and approves it as soon
// as the business sends it, into the chosen group, with payment terms if given here.
import { useEffect, useState } from "react";
import { SwellButton, SwellSelect, SwellSelectOption, SwellStatus } from "@swell/swell-ui/react";
import { api, Badge, Dialog, Empty, formatDate, Loading, money, Pager, TextArea, TextField } from "./shared";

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
  pending: { label: "Sent", type: "info" as const },
  accepted: { label: "Applied", type: "success" as const },
  expired: { label: "Expired", type: undefined },
  canceled: { label: "Canceled", type: undefined },
};
const COLUMNS: (keyof Row)[] = ["email", "company", "first_name", "last_name", "group", "net_days", "credit_limit"];
const valueOf = (e: { currentTarget: unknown }) => (e.currentTarget as { value: string }).value;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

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

export function InvitesTable({ data, onPage, onChanged }: { data: InviteList; onPage: (p: number) => void; onChanged: (message: string) => void }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const change = async (i: Invite, action: "cancel" | "resend") => {
    setBusy(i.id);
    setError("");
    try {
      await api(`/invites/${i.id}`, { action });
      onChanged(action === "cancel" ? `Invitation to ${i.email} canceled. Its link no longer works.` : `New invitation sent to ${i.email}. The old link no longer works.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  };
  if (!data.results.length) {
    return (
      <div className="table-wrap">
        <Empty>No invitations yet. Invite a business you already work with, and its account is approved as soon as it applies.</Empty>
      </div>
    );
  }
  return (
    <>
      {error && (
        <SwellStatus type="danger" size="small">
          {error}
        </SwellStatus>
      )}
      <div className="table-wrap">
        <table className="data wide">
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
            {data.results.map((i) => {
              const name = [i.first_name, i.last_name].filter(Boolean).join(" ");
              return (
                <tr key={i.id}>
                  <td>
                    {i.company_name || i.email}
                    <span className="sub">{[name, i.company_name ? i.email : ""].filter(Boolean).join(" · ")}</span>
                  </td>
                  <td>
                    {i.group}
                    {i.net_days ? <span className="sub">Net {i.net_days} · {money(i.credit_limit ?? 0)} limit</span> : <span className="sub">No terms</span>}
                  </td>
                  <td className="nowrap">
                    {formatDate(i.date_created)}
                    {i.status === "pending" && <span className="sub">Link works until {formatDate(i.date_expires)}</span>}
                    {i.status === "accepted" && i.date_accepted && <span className="sub">Applied {formatDate(i.date_accepted)}</span>}
                  </td>
                  <td>
                    <Badge type={STATUS[i.status]?.type}>{STATUS[i.status]?.label ?? i.status}</Badge>
                  </td>
                  <td>
                    {i.status !== "accepted" && (
                      <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
                        <SwellButton size="xsmall" variant="secondary" appearance="outline" loading={busy === i.id} disabled={Boolean(busy)} onClick={() => change(i, "resend")}>
                          Resend
                        </SwellButton>
                        {i.status === "pending" && (
                          <SwellButton size="xsmall" variant="destructive" appearance="plain" disabled={Boolean(busy)} onClick={() => change(i, "cancel")}>
                            Cancel
                          </SwellButton>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Pager page={data.page} pages={data.pages} onPage={onPage} />
    </>
  );
}

export function InviteDialog({ open, data, onClose, onSent }: { open: boolean; data: InviteList | null; onClose: () => void; onSent: (message: string) => void }) {
  const [mode, setMode] = useState<"one" | "csv">("one");
  const [one, setOne] = useState<Row>({ email: "", company: "", first_name: "", last_name: "", group: "", net_days: "", credit_limit: "" });
  const [csv, setCsv] = useState("");
  const [checked, setChecked] = useState<{ ready: number; problems: Problem[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    setOne({ email: "", company: "", first_name: "", last_name: "", group: data?.approval_group ?? "", net_days: "", credit_limit: "" });
    setCsv("");
    setChecked(null);
    setError("");
    setMode("one");
  }, [open, data?.approval_group]);
  const parsed = mode === "one" ? { rows: [one], header: false } : parseInvites(csv);
  const rows = parsed.rows;
  // problems name the row sent; the pasted text's line also counts a header line
  const line = (row: number) => row + (parsed.header ? 1 : 0);
  const set = (key: keyof Row) => (v: string) => setOne((r) => ({ ...r, [key]: v }));

  const send = async (check: boolean) => {
    setBusy(true);
    setError("");
    try {
      const r = await api<{ sent: number; ready: number; problems: Problem[] }>("/invites", { rows, check });
      if (check) return setChecked({ ready: r.ready, problems: r.problems });
      if (mode === "one" && r.problems.length) return setError(r.problems[0]!.text);
      const left = r.problems.length ? ` ${plural(r.problems.length, "line was", "lines were")} left out.` : "";
      onSent(`${r.sent === 1 ? `Invitation sent to ${rows.length === 1 ? rows[0]!.email.trim().toLowerCase() : "1 business"}` : `${r.sent} invitations sent`}. ${r.sent === 1 ? "Its link works" : "Their links work"} for ${data?.days ?? 30} days.${left}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} title="Invite businesses" onClose={onClose}>
      <p className="muted">
        Each business gets an email with a link to your application form, filled in with what you enter here. Its account is approved as soon as it sends the form, into the group you choose, with payment terms if you give them.
      </p>
      <div className="nav" role="tablist" aria-label="How to invite">
        <a href="#one" role="tab" aria-selected={mode === "one"} aria-current={mode === "one" ? "page" : undefined} onClick={(e) => (e.preventDefault(), setMode("one"), setError(""))}>
          One business
        </a>
        <a href="#csv" role="tab" aria-selected={mode === "csv"} aria-current={mode === "csv" ? "page" : undefined} onClick={(e) => (e.preventDefault(), setMode("csv"), setError(""))}>
          Paste CSV
        </a>
      </div>
      {!data ? (
        <Loading />
      ) : mode === "one" ? (
        <div className="stack" style={{ gap: 12 }}>
          <TextField type="email" label="Email" placeholder="jo@pineandrye.com" value={one.email} onChange={set("email")} />
          <TextField label="Business name" hint="Optional. Fills in the application; they can change it." value={one.company} onChange={set("company")} />
          <div className="fields">
            <TextField label="First name" hint="Optional" value={one.first_name} onChange={set("first_name")} />
            <TextField label="Last name" hint="Optional" value={one.last_name} onChange={set("last_name")} />
          </div>
          <SwellSelect size="small" label="Customer group" hint="Approval puts the business in this group, with its prices." value={one.group} onChange={(e) => set("group")(valueOf(e))}>
            {data.groups.map((g) => (
              <SwellSelectOption key={g.id} value={g.id} hint={g.id}>
                {g.name}
              </SwellSelectOption>
            ))}
          </SwellSelect>
          {data.terms_ready ? (
            <div className="fields">
              <TextField type="number" label="Net days" hint="Optional. Payment terms from approval." min="1" max="365" step="1" value={one.net_days} onChange={set("net_days")} />
              <TextField type="number" label="Credit limit" hint="Required with net days. 0 for no credit." min="0" step="0.01" value={one.credit_limit} onChange={set("credit_limit")} />
            </div>
          ) : (
            <p className="small muted">To give payment terms with the invitation, choose the terms payment method in the app's settings first.</p>
          )}
        </div>
      ) : (
        <div className="stack" style={{ gap: 12 }}>
          <TextArea
            label="Businesses"
            rows={8}
            hint={`One a line, up to ${data.max}: email, business name, first name, last name, group, net days, credit limit. Only the email is required. A first line with these names sets the columns' order.`}
            placeholder={"email,company,first_name,last_name,group,net_days,credit_limit\njo@pineandrye.com,Pine & Rye Bakery,Jo,Rivera,trade,30,2500\nsam@tidewater.coffee,Tidewater Coffee,,,,,"}
            value={csv}
            onChange={(v) => (setCsv(v), setChecked(null))}
          />
          {csv.trim() && !checked && <p className="small muted">{plural(rows.length, "business", "businesses")} read. Check them before sending.</p>}
          {checked && (
            <div className="stack" style={{ gap: 8 }}>
              <SwellStatus type={checked.problems.length ? "warning" : "success"} size="small">
                {plural(checked.ready, "invitation is", "invitations are")} ready to send.
                {checked.problems.length ? ` ${plural(checked.problems.length, "line needs", "lines need")} another look and will be left out:` : ""}
              </SwellStatus>
              {checked.problems.length > 0 && (
                <ul className="problems small">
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
        </div>
      )}
      {error && (
        <SwellStatus type="danger" size="small">
          {error}
        </SwellStatus>
      )}
      <div className="row">
        {mode === "csv" && !checked ? (
          <SwellButton size="small" loading={busy} disabled={!rows.length || rows.length > (data?.max ?? 200)} onClick={() => send(true)}>
            Check {rows.length ? plural(rows.length, "business", "businesses") : ""}
          </SwellButton>
        ) : (
          <SwellButton size="small" loading={busy} disabled={mode === "one" ? !one.email.trim() : !checked?.ready} onClick={() => send(false)}>
            {mode === "one" ? "Send invitation" : `Send ${plural(checked?.ready ?? 0, "invitation", "invitations")}`}
          </SwellButton>
        )}
        <SwellButton size="small" variant="secondary" appearance="plain" onClick={onClose}>
          Cancel
        </SwellButton>
      </div>
    </Dialog>
  );
}
