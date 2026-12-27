"use client";

import { useState } from "react";
import { SwellButton } from "@swell/swell-ui/react";
import { Shell } from "./frame";
import { api, Badge, Cancel, Dash, Dialog, Empty, List, plural, TextField, useApi, useNotice, useWork } from "./shared";

interface Rep { id: string; name: string; email: string; phone: string; companies: number; me: boolean; linked: boolean }
interface RepList { results: Rep[]; can_link: boolean; max: number }
type Form = { name: string; email: string; phone: string };
const companies = (n: number) => plural(n, "company", "companies");

// The store's sales reps: who looks after which companies (set on each company's page). A rep is the company's
// buyers' contact and is emailed about its quote requests, overdue invoices and the invitations they sent.
export default function RepsPage() {
  const reps = useApi<RepList>("/reps");
  const { data, replace } = reps;
  const notice = useNotice();
  const [linking, setLinking] = useState("");
  // the rep whose dialog is open; "new" is one to add
  const [editing, setEditing] = useState<Rep | "new" | null>(null);
  const [deleting, setDeleting] = useState<Rep | null>(null);
  const send = async (path: string, body: unknown) => replace(await api<RepList>(path, body));
  const add = (variant?: "secondary") => (
    <SwellButton variant={variant} disabled={!data || data.results.length >= data.max} onClick={() => setEditing("new")}>
      Add rep
    </SwellButton>
  );

  return (
    <Shell current="/reps" actions={add()}>
      {notice.el}
      <p className="lead">
        Choose each company's rep on its page. Buyers see their rep as their contact, and the rep gets an email when the company requests a quote, when one of its invoices is overdue, and when a business they invited applies. Choose This is me on your own row to see your companies under My accounts.
      </p>
      <List of={reps} noun="sales rep" empty={(d) => (d.results.length ? null : <Empty title="No sales reps yet" action={add("secondary")}>Add the people who look after your companies.</Empty>)}>
        {(d) => (
          <table className="data">
            <thead>
              <tr>
                <th>Rep</th>
                <th>Phone</th>
                <th>Companies</th>
                <th>
                  <span className="sr">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {d.results.map((r) => (
                <tr key={r.id}>
                  <td>
                    {r.name} {r.me && <Badge>You</Badge>}
                    <span className="sub">{r.email}</span>
                  </td>
                  <td className={r.phone ? "nowrap" : "none"} data-label="Phone">
                    {r.phone || <Dash />}
                  </td>
                  <td>{r.companies > 0 ? <a href={`/companies?rep=${r.id}`}>{companies(r.companies)}</a> : <span className="muted">No companies</span>}</td>
                  <td className="actions">
                    <div className="row">
                      <SwellButton size="small" variant="destructive" appearance="plain" onClick={() => setDeleting(r)}>
                        Delete
                      </SwellButton>
                      {d.can_link && (
                        <SwellButton
                          size="small"
                          variant="secondary"
                          loading={linking === r.id}
                          onClick={async () => {
                            setLinking(r.id);
                            await notice.run(async () => {
                              await send(`/reps/${r.id}`, { me: !r.me });
                              return r.me ? `${r.name} isn't linked to your login any more.` : `You're ${r.name}. Your companies are under My accounts.`;
                            });
                            setLinking("");
                          }}
                        >
                          {r.me ? "Not me" : "This is me"}
                        </SwellButton>
                      )}
                      <SwellButton size="small" variant="secondary" onClick={() => setEditing(r)}>
                        Edit
                      </SwellButton>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </List>

      {editing && (
        <RepDialog
          rep={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSave={async (form) => {
            await send(editing === "new" ? "/reps" : `/reps/${editing.id}`, form);
            setEditing(null);
            notice.say(editing === "new" ? `${form.name.trim()} added.` : "Saved.");
          }}
        />
      )}
      {deleting && (
        <DeleteDialog
          rep={deleting}
          onClose={() => setDeleting(null)}
          onDelete={async () => {
            await send(`/reps/${deleting.id}`, { delete: true });
            setDeleting(null);
            notice.say(`${deleting.name} deleted.`);
          }}
        />
      )}
    </Shell>
  );
}

function RepDialog({ rep, onClose, onSave }: { rep: Rep | null; onClose: () => void; onSave: (f: Form) => Promise<void> }) {
  const [form, setForm] = useState<Form>({ name: rep?.name ?? "", email: rep?.email ?? "", phone: rep?.phone ?? "" });
  const work = useWork();
  const set = (k: keyof Form) => (v: string) => setForm({ ...form, [k]: v });
  return (
    <Dialog
      title={rep ? `Edit ${rep.name}` : "Add a sales rep"}
      onClose={onClose}
      problem={work.problem}
      foot={
        <>
          <Cancel onClick={onClose} />
          <SwellButton loading={work.busy} onClick={() => work.run(() => onSave(form))}>
            {rep ? "Save" : "Add rep"}
          </SwellButton>
        </>
      }
    >
      <TextField label="Name" value={form.name} onChange={set("name")} />
      <TextField label="Email" type="email" hint="Their emails go here, and buyers see it." value={form.email} onChange={set("email")} />
      <TextField label="Phone" optional="Optional" hint="Buyers see it with the email." value={form.phone} onChange={set("phone")} />
    </Dialog>
  );
}

function DeleteDialog({ rep, onClose, onDelete }: { rep: Rep; onClose: () => void; onDelete: () => Promise<void> }) {
  const work = useWork();
  return (
    <Dialog
      title={`Delete ${rep.name}?`}
      onClose={onClose}
      problem={work.problem}
      foot={
        <>
          <Cancel onClick={onClose} />
          <SwellButton variant="destructive" loading={work.busy} onClick={() => work.run(onDelete)}>
            Delete rep
          </SwellButton>
        </>
      }
    >
      <p>{rep.companies > 0 ? `Their ${companies(rep.companies)} will have no sales rep until you choose another on each company's page.` : "They don't look after any company."}</p>
    </Dialog>
  );
}
