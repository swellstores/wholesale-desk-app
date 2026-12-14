"use client";

import { useState } from "react";
import { SwellButton } from "@swell/swell-ui/react";
import { api, Badge, Dialog, Empty, Loading, Panel, Shell, TextField, useApi, useNotice } from "./shared";

interface Rep { id: string; name: string; email: string; phone: string; companies: number; me: boolean; linked: boolean }
interface List { results: Rep[]; can_link: boolean; max: number }
type Form = { name: string; email: string; phone: string };
const EMPTY: Form = { name: "", email: "", phone: "" };
const companies = (n: number) => (n === 1 ? "1 company" : `${n} companies`);

// The store's sales reps: who looks after which companies (set on each company's page). A rep is the company's
// buyers' contact and is emailed about its quote requests, overdue invoices and the invitations they sent.
export default function RepsPage() {
  const { data, error, replace } = useApi<List>("/reps");
  const notice = useNotice();
  const [form, setForm] = useState<Form>(EMPTY);
  const [busy, setBusy] = useState("");
  const [editing, setEditing] = useState<Rep | null>(null);
  const [deleting, setDeleting] = useState<Rep | null>(null);
  const send = async (key: string, path: string, body: unknown, done: string) => {
    setBusy(key);
    const ok = await notice.run(async () => {
      replace(await api<List>(path, body));
      return done;
    });
    setBusy("");
    return ok;
  };

  return (
    <Shell title="Sales reps" current="/reps">
      {notice.el}
      <p className="muted" style={{ maxWidth: 720 }}>
        Choose each company's rep on its page. Buyers see their rep as their contact, and the rep gets an email when the company requests a quote, when one of its invoices is overdue, and when a business they invited applies. Choose This is me on your own row to see your companies under My accounts.
      </p>
      <div className="two">
        <Panel title="Reps" flush>
          {!data ? (
            <Loading error={error} lines={4} />
          ) : !data.results.length ? (
            <Empty>No sales reps yet. Add the first one here.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Rep</th>
                    <th className="num">Companies</th>
                  </tr>
                </thead>
                <tbody>
                  {data.results.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <strong>{r.name}</strong> {r.me && <Badge type="info">You</Badge>}
                        <span className="sub">
                          {r.email}
                          {r.phone && (
                            <>
                              {" · "}
                              <span className="nowrap">{r.phone}</span>
                            </>
                          )}
                        </span>
                        <div className="row" style={{ marginTop: 8 }}>
                          <SwellButton size="xsmall" variant="secondary" appearance="outline" onClick={() => setEditing(r)}>
                            Edit
                          </SwellButton>
                          {data.can_link && (
                            <SwellButton size="xsmall" variant="secondary" appearance="outline" loading={busy === `me-${r.id}`} onClick={() => send(`me-${r.id}`, `/reps/${r.id}`, { me: !r.me }, r.me ? `${r.name} isn't linked to your login any more.` : `You're ${r.name}. Your companies are under My accounts.`)}>
                              {r.me ? "Not me" : "This is me"}
                            </SwellButton>
                          )}
                          <SwellButton size="xsmall" variant="destructive" appearance="plain" onClick={() => setDeleting(r)}>
                            Delete
                          </SwellButton>
                        </div>
                      </td>
                      <td className="num">{r.companies > 0 ? <a href={`/companies?rep=${r.id}`}>{companies(r.companies)}</a> : <span className="muted">None</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Add a rep">
          <RepFields form={form} onChange={setForm} />
          <div>
            <SwellButton
              size="small"
              loading={busy === "add"}
              disabled={!data || data.results.length >= data.max}
              onClick={async () => {
                if (await send("add", "/reps", form, `${form.name.trim() || "The rep"} added.`)) setForm(EMPTY);
              }}
            >
              Add rep
            </SwellButton>
          </div>
        </Panel>
      </div>

      {editing && (
        <EditDialog
          rep={editing}
          busy={busy === "edit"}
          onClose={() => setEditing(null)}
          onSave={async (f) => {
            if (await send("edit", `/reps/${editing.id}`, f, "Saved.")) setEditing(null);
          }}
        />
      )}
      <Dialog open={Boolean(deleting)} title={`Delete ${deleting?.name ?? "this rep"}`} onClose={() => setDeleting(null)}>
        <p className="muted">
          {deleting && deleting.companies > 0
            ? `Their ${companies(deleting.companies)} will have no sales rep until you choose another on each company's page.`
            : "They don't look after any company."}
        </p>
        <div className="row">
          <SwellButton
            size="small"
            variant="destructive"
            loading={busy === "delete"}
            onClick={async () => {
              if (deleting && (await send("delete", `/reps/${deleting.id}`, { delete: true }, `${deleting.name} deleted.`))) setDeleting(null);
            }}
          >
            Delete
          </SwellButton>
          <SwellButton size="small" variant="secondary" appearance="plain" onClick={() => setDeleting(null)}>
            Cancel
          </SwellButton>
        </div>
      </Dialog>
    </Shell>
  );
}

function RepFields({ form, onChange }: { form: Form; onChange: (f: Form) => void }) {
  const set = (k: keyof Form) => (v: string) => onChange({ ...form, [k]: v });
  return (
    <>
      <TextField label="Name" value={form.name} onChange={set("name")} />
      <TextField label="Email" type="email" hint="Their emails go here, and buyers see it." value={form.email} onChange={set("email")} />
      <TextField label="Phone" hint="Optional. Buyers see it with the email." value={form.phone} onChange={set("phone")} />
    </>
  );
}

function EditDialog({ rep, busy, onClose, onSave }: { rep: Rep; busy: boolean; onClose: () => void; onSave: (f: Form) => void }) {
  const [form, setForm] = useState<Form>({ name: rep.name, email: rep.email, phone: rep.phone });
  return (
    <Dialog open title={`Edit ${rep.name}`} onClose={onClose}>
      <RepFields form={form} onChange={setForm} />
      <div className="row">
        <SwellButton size="small" loading={busy} onClick={() => onSave(form)}>
          Save
        </SwellButton>
        <SwellButton size="small" variant="secondary" appearance="plain" onClick={onClose}>
          Cancel
        </SwellButton>
      </div>
    </Dialog>
  );
}
