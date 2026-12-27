"use client";

import { useEffect, useRef, useState } from "react";
import { SwellButton, SwellSelect, SwellSelectOption, SwellStatus } from "@swell/swell-ui/react";
import { CardShapes, Shell } from "./frame";
import { api, Badge, Card, Dialog, Failed, formatDate, leaveTo, plural, TextArea, TextField, useApi, useNotice, useWork, valueOf } from "./shared";
import { LIST_STATUS } from "./prices";

interface Row { sku: string; price: string; quantity_min: string }
interface Detail {
  list: null | {
    id: string; name: string; group: string; discount_percent: number | null; rounding: string; status: string; applied_count: number;
    date_applied: string | null; date_updated: string | null; error: string | null;
    overrides: { sku: string; price: number; quantity_min: number | null }[];
  };
  groups: { id: string; name: string }[];
  taken: string[];
}

const BACK = { href: "/prices", label: "Group prices" };
const ROUNDING = [
  { value: "none", label: "No rounding" },
  { value: "cents_99", label: "End in .99" },
  { value: "nickel", label: "Nearest 5 cents" },
];
const blank = (): Row => ({ sku: "", price: "", quantity_min: "" });

// Lines of sku,price[,min_qty]: commas, semicolons or tabs, as pasted from a spreadsheet; a header row is skipped
export function parseLines(text: string): { rows: Row[]; skipped: number } {
  const rows: Row[] = [];
  let skipped = 0;
  for (const raw of text.split(/\r\n|\r|\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const delimiter = line.includes("\t") ? "\t" : line.includes(";") ? ";" : ",";
    const [sku = "", price = "", min = ""] = line.split(delimiter).map((c) => c.trim().replace(/^"(.*)"$/, "$1").trim());
    if (/^sku$/i.test(sku)) continue;
    let amount = price.replace(/^[$€£]\s*/, "").replace(/\s+/g, "");
    if (delimiter !== "," && /^\d+,\d{1,4}$/.test(amount)) amount = amount.replace(",", "."); // a decimal comma, as in 12,50
    if (!sku || !/^\d+(\.\d+)?$/.test(amount)) {
      skipped++;
      continue;
    }
    rows.push({ sku, price: amount, quantity_min: /^\d+$/.test(min) && Number(min) > 1 ? min : "" });
  }
  return { rows, skipped };
}

export default function PricePage({ id }: { id?: string }) {
  const isNew = id === "new";
  const detail = useApi<Detail>(id ? `/prices/${id}` : null);
  const { data, reload } = detail;
  const notice = useNotice();
  const [name, setName] = useState("");
  const [group, setGroup] = useState("");
  const [percent, setPercent] = useState("");
  const [rounding, setRounding] = useState("none");
  const [rows, setRows] = useState<Row[]>([blank()]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState("");
  const [dialog, setDialog] = useState<"paste" | "delete" | null>(null);
  const body = useRef<HTMLTableSectionElement>(null);

  useEffect(() => {
    // what's typed stays when only the progress was read again
    if (!data || dirty) return;
    const l = data.list;
    setName(l?.name ?? "");
    setGroup(l?.group ?? data.groups.find((g) => !data.taken.includes(g.id))?.id ?? "");
    setPercent(l?.discount_percent === null || l?.discount_percent === undefined ? "" : String(l.discount_percent));
    setRounding(l?.rounding ?? "none");
    setRows(l?.overrides.length ? l.overrides.map((o) => ({ sku: o.sku, price: String(o.price), quantity_min: o.quantity_min ? String(o.quantity_min) : "" })) : [blank()]);
  }, [data]);
  const l = data?.list;
  const running = l?.status === "queued" || l?.status === "running";
  // while the prices are being applied, how far it is
  useEffect(() => {
    if (!running) return;
    const t = setInterval(reload, 5000);
    return () => clearInterval(t);
  }, [running, reload]);

  const title = isNew ? "New price list" : l?.name || "Price list";
  if (!data) {
    return (
      <Shell title={title} back={BACK}>
        {detail.error ? (
          <section className="card">
            <Failed of={detail} />
          </section>
        ) : (
          <CardShapes />
        )}
      </Shell>
    );
  }
  const change = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setDirty(true);
  };
  const setRow = (i: number, key: keyof Row, value: string) => change(setRows)(rows.map((r, j) => (j === i ? { ...r, [key]: value } : r)));
  const lastRow = () => body.current?.querySelector<HTMLInputElement>("tr:last-child input")?.focus();
  const removeRow = (i: number) => {
    change(setRows)(rows.length > 1 ? rows.filter((_, j) => j !== i) : [blank()]);
    if (i === rows.length - 1) setTimeout(lastRow);
  };
  const status = LIST_STATUS[l?.status || "idle"] ?? { label: l?.status ?? "" };
  const filled = rows.filter((r) => r.sku.trim() || r.price.trim());
  const available = data.groups.filter((g) => g.id === group || !data.taken.includes(g.id));

  const save = async () => {
    setBusy("save");
    await notice.run(async () => {
      const r = await api<{ id: string }>(`/prices/${id}`, {
        name, group, discount_percent: percent === "" ? null : Number(percent), rounding,
        overrides: filled.map((x) => ({ sku: x.sku.trim(), price: x.price.trim(), quantity_min: x.quantity_min.trim() || null })),
      });
      if (isNew) await leaveTo(`/prices/${r.id}`);
      setDirty(false);
      reload();
      return l?.status === "done" ? "Saved. Apply prices to update your products." : "Saved.";
    });
    setBusy("");
  };
  const apply = async () => {
    setBusy("apply");
    await notice.run(async () => {
      await api("/prices", { id: l!.id });
      reload();
      return `Applying the ${l!.group} prices to your products, 50 at a time. This takes a minute or two for a large catalog.`;
    });
    setBusy("");
  };
  const download = () => {
    const csv = ["sku,price,min_qty", ...filled.map((r) => `${r.sku.trim()},${Number(r.price).toFixed(2)},${r.quantity_min.trim()}`)].join("\n") + "\n";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `${(name || "price-list").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <Shell
      title={title}
      back={BACK}
      badges={l && <Badge type={status.type}>{status.label}</Badge>}
      actions={
        <>
          {l && (
            <SwellButton variant="secondary" disabled={running || dirty} loading={busy === "apply"} onClick={apply}>
              Apply prices
            </SwellButton>
          )}
          <SwellButton disabled={!dirty && !isNew} loading={busy === "save"} onClick={save}>
            {isNew ? "Create price list" : "Save"}
          </SwellButton>
        </>
      }
    >
      {notice.el}
      {!data.groups.length && <SwellStatus type="warning">Your store has no customer groups yet. Create one in Settings › Customer accounts, then come back.</SwellStatus>}
      {l && l.status !== "failed" && (
        <p className="lead">
          <span role="status">
            {running
              ? "Applying now: "
              : l.status === "done"
                ? `Applied ${formatDate(l.date_applied)} to ${plural(l.applied_count, "product")}.${dirty ? " Save, then apply again to update your products." : ""}`
                : "Not applied yet. Apply prices writes them into your products, so your storefront and checkout show them."}
          </span>
          {/* not read aloud each time it grows */}
          {running && `${plural(l.applied_count, "product")} so far.`}
        </p>
      )}
      {l?.status === "failed" && l.error && (
        <SwellStatus type="danger" role="alert">
          {l.error}
        </SwellStatus>
      )}

      <div className="split">
        <div className="stack">
          <Card title="Prices">
            <div className="fields">
              <TextField label="Name" placeholder="Trade" value={name} onChange={change(setName)} />
              <SwellSelect label="Customer group" hint="Customers in this group see these prices when signed in." placeholder="Choose a group" value={group} disabled={!available.length} onChange={(e) => change(setGroup)(valueOf(e))}>
                {available.map((g) => (
                  <SwellSelectOption key={g.id} value={g.id} hint={g.id}>
                    {g.name}
                  </SwellSelectOption>
                ))}
              </SwellSelect>
              <TextField type="number" label="Percent off retail" hint="For every product without a SKU price below. Empty: retail." min="0" max="95" step="0.5" inputmode="decimal" value={percent} onChange={change(setPercent)} />
              <SwellSelect label="Rounding" value={rounding} onChange={(e) => change(setRounding)(valueOf(e))}>
                {ROUNDING.map((r) => (
                  <SwellSelectOption key={r.value} value={r.value}>
                    {r.label}
                  </SwellSelectOption>
                ))}
              </SwellSelect>
            </div>
          </Card>

          <Card
            title={filled.length ? `SKU prices (${filled.length})` : "SKU prices"}
            flush
            actions={
              <>
                <SwellButton size="small" variant="secondary" appearance="plain" disabled={!filled.length} onClick={download}>
                  Download CSV
                </SwellButton>
                <SwellButton size="small" variant="secondary" onClick={() => setDialog("paste")}>
                  Paste CSV
                </SwellButton>
              </>
            }
          >
            <table className="data">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th className="num">Price each</th>
                  <th className="num">From quantity</th>
                  <th>
                    <span className="sr">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody ref={body}>
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td>
                      <input className="cell-input sku" aria-label={`SKU, row ${i + 1}`} placeholder={i === 0 ? "ESP-1K" : ""} value={r.sku} onChange={(e) => setRow(i, "sku", e.currentTarget.value)} />
                    </td>
                    <td className="num" data-label="Price">
                      <input className="cell-input" type="number" min="0" step="0.01" inputMode="decimal" aria-label={`Price, row ${i + 1}`} placeholder="0.00" value={r.price} onChange={(e) => setRow(i, "price", e.currentTarget.value)} />
                    </td>
                    <td className="num" data-label="From quantity">
                      <input className="cell-input" type="number" min="1" step="1" inputMode="numeric" aria-label={`From quantity, row ${i + 1}`} placeholder="1" value={r.quantity_min} onChange={(e) => setRow(i, "quantity_min", e.currentTarget.value)} />
                    </td>
                    <td className="actions">
                      <SwellButton size="small" variant="secondary" appearance="plain" aria-label={`Remove row ${i + 1}`} onClick={() => removeRow(i)}>
                        Remove
                      </SwellButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="list-foot">
              <SwellButton
                size="small"
                variant="secondary"
                disabled={rows.length >= 1000}
                onClick={() => {
                  change(setRows)([...rows, blank()]);
                  setTimeout(lastRow);
                }}
              >
                Add row
              </SwellButton>
              {!filled.length && "Optional: prices for single SKUs, and quantity tiers."}
            </div>
          </Card>

          {l && (
            <div className="row">
              <SwellButton variant="destructive" appearance="plain" disabled={running} onClick={() => setDialog("delete")}>
                Delete price list
              </SwellButton>
            </div>
          )}
        </div>

        <div className="stack">
          <Card title="How it works">
            <p className="muted">
              Each product gets the percent off its retail price, rounded as you choose, unless it has a SKU price here. A SKU price with a quantity is a tier: it applies from that quantity up.
            </p>
            <p className="muted">
              Apply prices writes them into your products' own price rules, so your storefront, cart and checkout show them to this group. Prices you set by hand on a product for this group are replaced when you apply.
            </p>
          </Card>
        </div>
      </div>

      {dialog === "paste" && (
        <PasteDialog
          onClose={() => setDialog(null)}
          onAdd={(pasted, replace) => {
            const kept = replace ? [] : rows.filter((r) => r.sku.trim() || r.price.trim());
            change(setRows)([...kept, ...pasted].slice(0, 1000));
            setDialog(null);
          }}
        />
      )}
      {dialog === "delete" && <DeleteDialog id={l!.id} name={l!.name} onClose={() => setDialog(null)} />}
    </Shell>
  );
}

function DeleteDialog({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const work = useWork();
  return (
    <Dialog
      title={`Delete ${name || "this price list"}?`}
      onClose={onClose}
      busy={work.saving}
      problem={work.problem}
      foot={
        <SwellButton
          variant="destructive"
          loading={work.busy}
          onClick={() =>
            work.run(async () => {
              await api(`/prices/${id}/delete`, {});
              await work.leave("/prices");
            })
          }
        >
          Delete price list
        </SwellButton>
      }
    >
      <p>Prices it already wrote to your products stay until you change them.</p>
    </Dialog>
  );
}

function PasteDialog({ onClose, onAdd }: { onClose: () => void; onAdd: (rows: Row[], replace: boolean) => void }) {
  const [text, setText] = useState("");
  const { rows, skipped } = parseLines(text);
  return (
    <Dialog
      title="Paste CSV"
      onClose={onClose}
      foot={
        <>
          <SwellButton variant="secondary" disabled={!rows.length} onClick={() => onAdd(rows, true)}>
            Replace all rows
          </SwellButton>
          <SwellButton disabled={!rows.length} onClick={() => onAdd(rows, false)}>
            {rows.length ? `Add ${plural(rows.length, "row")}` : "Add rows"}
          </SwellButton>
        </>
      }
    >
      <TextArea
        label="Lines"
        rows={8}
        hint="One SKU a line: sku, price and an optional quantity, separated by commas, semicolons or tabs. You can paste straight from a spreadsheet."
        placeholder={"ESP-1K,17.20\nESP-1K,16.50,24\nCUP-12-1000,89"}
        value={text}
        onChange={setText}
      />
      {text.trim() && (
        <p className="muted" role="status">
          {plural(rows.length, "row")} read{skipped ? `; ${plural(skipped, "line isn't", "lines aren't")} sku,price and will be left out` : ""}.
        </p>
      )}
    </Dialog>
  );
}
