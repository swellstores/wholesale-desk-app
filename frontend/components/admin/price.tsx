"use client";

import { useEffect, useState } from "react";
import { SwellButton, SwellSelect, SwellSelectOption, SwellStatus } from "@swell/swell-ui/react";
import { api, Badge, Dialog, formatDate, Loading, Panel, Shell, TextArea, TextField, useApi, useNotice } from "./shared";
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
const valueOf = (e: { currentTarget: unknown }) => (e.currentTarget as { value: string }).value;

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
  const { data, error, reload } = useApi<Detail>(id ? `/prices/${id}` : null);
  const notice = useNotice();
  const [name, setName] = useState("");
  const [group, setGroup] = useState("");
  const [percent, setPercent] = useState("");
  const [rounding, setRounding] = useState("none");
  const [rows, setRows] = useState<Row[]>([blank()]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState("");
  const [pasting, setPasting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!data) return;
    const l = data.list;
    setName(l?.name ?? "");
    setGroup(l?.group ?? data.groups.find((g) => !data.taken.includes(g.id))?.id ?? "");
    setPercent(l?.discount_percent === null || l?.discount_percent === undefined ? "" : String(l.discount_percent));
    setRounding(l?.rounding ?? "none");
    setRows(l?.overrides.length ? l.overrides.map((o) => ({ sku: o.sku, price: String(o.price), quantity_min: o.quantity_min ? String(o.quantity_min) : "" })) : [blank()]);
    setDirty(false);
  }, [data]);

  const title = isNew ? "New price list" : data?.list?.name || "Price list";
  if (!data) return <Shell title={title} current="/prices" back={BACK}><Loading error={error} lines={8} /></Shell>;
  const l = data.list;
  const change = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setDirty(true);
  };
  const setRow = (i: number, key: keyof Row, value: string) => {
    setRows(rows.map((r, j) => (j === i ? { ...r, [key]: value } : r)));
    setDirty(true);
  };
  const running = l?.status === "queued" || l?.status === "running";
  const status = LIST_STATUS[l?.status || "idle"] ?? { label: l?.status ?? "" };
  const filled = rows.filter((r) => r.sku.trim() || r.price.trim());
  const available = data.groups.filter((g) => g.id === group || !data.taken.includes(g.id));

  const save = async () => {
    setBusy("save");
    const ok = await notice.run(async () => {
      const r = await api<{ id: string }>(`/prices/${id}`, {
        name, group, discount_percent: percent === "" ? null : Number(percent), rounding,
        overrides: filled.map((x) => ({ sku: x.sku.trim(), price: x.price.trim(), quantity_min: x.quantity_min.trim() || null })),
      });
      if (isNew) window.location.href = `/prices/${r.id}`;
      else reload();
      return l?.status === "done" ? "Saved. Apply prices to update your products." : "Saved.";
    });
    if (ok && !isNew) setDirty(false);
    setBusy("");
  };
  const apply = () => {
    setBusy("apply");
    notice
      .run(async () => {
        await api("/prices", { id: l!.id });
        reload();
        return `Applying the ${l!.group} prices to your products, 50 at a time. This takes a minute or two for a large catalog.`;
      })
      .finally(() => setBusy(""));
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
      current="/prices"
      back={BACK}
      actions={
        <>
          {l && <Badge type={status.type}>{status.label}</Badge>}
          {l && (
            <SwellButton size="small" variant="secondary" appearance="outline" disabled={running || dirty} loading={busy === "apply"} onClick={apply}>
              Apply prices
            </SwellButton>
          )}
          <SwellButton size="small" disabled={!dirty && !isNew} loading={busy === "save"} onClick={save}>
            {isNew ? "Create price list" : "Save"}
          </SwellButton>
        </>
      }
    >
      {notice.el}
      {!data.groups.length && (
        <SwellStatus type="warning" size="small">
          Your store has no customer groups yet. Create one in Settings › Customer accounts, then come back.
        </SwellStatus>
      )}
      {l && (
        <p className="muted">
          {running
            ? `Applying now: ${l.applied_count} products so far.`
            : l.status === "done"
            ? `Applied ${formatDate(l.date_applied)} to ${l.applied_count} ${l.applied_count === 1 ? "product" : "products"}.${dirty ? " Save, then apply again to update your products." : ""}`
            : l.status === "failed"
            ? ""
            : "Not applied yet. Apply prices writes them into your products, so your storefront and checkout show them."}
        </p>
      )}
      {l?.status === "failed" && l.error && (
        <SwellStatus type="danger" size="small">
          {l.error}
        </SwellStatus>
      )}

      <div className="two">
        <Panel title="Prices">
          <TextField label="Name" placeholder="Trade" value={name} onChange={change(setName)} />
          <SwellSelect
            size="small"
            label="Customer group"
            hint="Customers in this group see these prices when signed in."
            placeholder="Choose a group"
            value={group}
            disabled={!available.length}
            onChange={(e) => change(setGroup)(valueOf(e))}
          >
            {available.map((g) => (
              <SwellSelectOption key={g.id} value={g.id} hint={g.id}>
                {g.name}
              </SwellSelectOption>
            ))}
          </SwellSelect>
          <div className="fields">
            <TextField
              type="number"
              label="Percent off retail"
              hint="For every product without a SKU price below. Empty: retail."
              min="0"
              max="95"
              step="0.5"
              inputmode="decimal"
              value={percent}
              onChange={change(setPercent)}
            />
            <SwellSelect size="small" label="Rounding" value={rounding} onChange={(e) => change(setRounding)(valueOf(e))}>
              {ROUNDING.map((r) => (
                <SwellSelectOption key={r.value} value={r.value}>
                  {r.label}
                </SwellSelectOption>
              ))}
            </SwellSelect>
          </div>
        </Panel>

        <Panel title="How it works">
          <p className="muted">
            Each product gets the percent off its retail price, rounded as you choose, unless it has a SKU price here. A SKU price with a quantity is a
            tier: it applies from that quantity up.
          </p>
          <p className="muted">
            Apply prices writes them into your products' own price rules, so your storefront, cart and checkout show them to this group. Prices you set
            by hand on a product for this group are replaced when you apply.
          </p>
        </Panel>
      </div>

      <Panel
        title={`SKU prices (${filled.length})`}
        flush
        actions={
          <>
            <SwellButton size="xsmall" variant="secondary" appearance="outline" onClick={() => setPasting(true)}>
              Paste CSV
            </SwellButton>
            <SwellButton size="xsmall" variant="secondary" appearance="plain" disabled={!filled.length} onClick={download}>
              Download CSV
            </SwellButton>
          </>
        }
      >
        <div className="table-wrap">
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
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>
                    <input className="cell-input sku" aria-label={`SKU, row ${i + 1}`} placeholder={i === 0 ? "ESP-1K" : ""} value={r.sku} onChange={(e) => setRow(i, "sku", e.currentTarget.value)} />
                  </td>
                  <td className="num">
                    <input className="cell-input" type="number" min="0" step="0.01" inputMode="decimal" aria-label={`Price, row ${i + 1}`} placeholder="0.00" value={r.price} onChange={(e) => setRow(i, "price", e.currentTarget.value)} />
                  </td>
                  <td className="num">
                    <input className="cell-input" type="number" min="1" step="1" inputMode="numeric" aria-label={`From quantity, row ${i + 1}`} placeholder="1" value={r.quantity_min} onChange={(e) => setRow(i, "quantity_min", e.currentTarget.value)} />
                  </td>
                  <td className="num">
                    <SwellButton
                      size="xsmall"
                      variant="secondary"
                      appearance="plain"
                      aria-label={`Remove row ${i + 1}`}
                      onClick={() => {
                        setRows(rows.length > 1 ? rows.filter((_, j) => j !== i) : [blank()]);
                        setDirty(true);
                      }}
                    >
                      Remove
                    </SwellButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="row" style={{ padding: "12px 18px" }}>
          <SwellButton size="xsmall" variant="secondary" appearance="outline" disabled={rows.length >= 1000} onClick={() => setRows([...rows, blank()])}>
            Add row
          </SwellButton>
          {!filled.length && <span className="muted small">Optional: prices for single SKUs, and quantity tiers.</span>}
        </div>
      </Panel>

      {l && (
        <div>
          <SwellButton size="small" variant="destructive" appearance="plain" disabled={running} onClick={() => setDeleting(true)}>
            Delete price list
          </SwellButton>
        </div>
      )}

      <PasteDialog
        open={pasting}
        onClose={() => setPasting(false)}
        onAdd={(pasted, replace) => {
          const kept = replace ? [] : rows.filter((r) => r.sku.trim() || r.price.trim());
          setRows([...kept, ...pasted].slice(0, 1000));
          setDirty(true);
          setPasting(false);
        }}
      />
      <Dialog open={deleting} title={`Delete ${l?.name || "this price list"}`} onClose={() => setDeleting(false)}>
        <p className="muted">The price list goes. Prices it already wrote to your products stay until you change them.</p>
        <div className="row">
          <SwellButton
            size="small"
            variant="destructive"
            loading={busy === "delete"}
            onClick={async () => {
              setBusy("delete");
              const ok = await notice.run(async () => {
                await api(`/prices/${l!.id}/delete`, {});
                window.location.href = "/prices";
                return "Deleted.";
              });
              if (!ok) setBusy("");
            }}
          >
            Delete
          </SwellButton>
          <SwellButton size="small" variant="secondary" appearance="plain" onClick={() => setDeleting(false)}>
            Cancel
          </SwellButton>
        </div>
      </Dialog>
    </Shell>
  );
}

function PasteDialog({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (rows: Row[], replace: boolean) => void }) {
  const [text, setText] = useState("");
  const { rows, skipped } = parseLines(text);
  useEffect(() => {
    if (open) setText("");
  }, [open]);
  return (
    <Dialog open={open} title="Paste CSV" onClose={onClose}>
      <p className="muted">One SKU a line: sku, price and an optional quantity, separated by commas, semicolons or tabs. You can paste straight from a spreadsheet.</p>
      <TextArea label="Lines" rows={8} placeholder={"ESP-1K,17.20\nESP-1K,16.50,24\nCUP-12-1000,89"} value={text} onChange={setText} />
      {text.trim() && (
        <p className="small muted">
          {rows.length} {rows.length === 1 ? "row" : "rows"} read{skipped ? `; ${skipped} ${skipped === 1 ? "line isn't" : "lines aren't"} sku,price and will be left out` : ""}.
        </p>
      )}
      <div className="row">
        <SwellButton size="small" disabled={!rows.length} onClick={() => onAdd(rows, false)}>
          Add rows
        </SwellButton>
        <SwellButton size="small" variant="secondary" appearance="outline" disabled={!rows.length} onClick={() => onAdd(rows, true)}>
          Replace all rows
        </SwellButton>
        <SwellButton size="small" variant="secondary" appearance="plain" onClick={onClose}>
          Cancel
        </SwellButton>
      </div>
    </Dialog>
  );
}

