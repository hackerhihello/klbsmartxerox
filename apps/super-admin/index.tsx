import { Subscription } from "./Subscription";
import { useQuery, useMutation } from "convex/react";
import { useState } from "react";
import { api } from "../../convex/ref";
import { Account, Logout } from "../../packages/ui/login";
import {
  money,
  download,
  Field,
  error,
  ShopQR,
} from "../../packages/ui/common";
const token = sessionStorage.admin;
function exportSales(d) {
  const rows = [
    ["Shop", "Plan", "Recorded (IST)", "Status", "Recorded INR", "Sales INR"],
    ...d.subs.map((r) => [
      d.shops.find((s) => s._id === r.shop)?.name || "Shop outside report",
      r.data.plan,
      new Date(r._creationTime).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
      }),
      r.data.voided ? "Voided" : "Recorded",
      r.data.amount,
      r.data.voided ? 0 : r.data.amount,
    ]),
  ];
  const cell = (value) => {
    const raw = String(value);
    return (
      '"' +
      (/^\s*[=+@-]/.test(raw) ? "'" : "") +
      raw.replaceAll('"', '""') +
      '"'
    );
  };
  download(
    new Blob(
      ["\uFEFF", rows.map((row) => row.map(cell).join(",")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    ),
    "subscription-report.csv",
  );
}
import { maxUploadMB } from "../../packages/shared/uploads";
function UploadLimit({ shop }) {
  const current = shop.uploadMB ?? maxUploadMB;
  const [draft, setDraft] = useState<string | null>(null),
    [saving, setSaving] = useState(false),
    [saved, setSaved] = useState(false);
  const manage = useMutation(api.core.manage);
  return (
    <form
      className="stack"
      onSubmit={async (event) => {
        event.preventDefault();
        if (saving || draft === null || Number(draft) === current) return;
        setSaving(true);
        try {
          await manage({
            token,
            op: "uploadLimit",
            id: shop._id,
            value: Number(draft),
          });
          setDraft(null);
          setSaved(true);
        } catch (e) {
          error(e);
        } finally {
          setSaving(false);
        }
      }}
    >
      <label>
        Maximum upload per file (MB)
        <input
          type="number"
          min="1"
          max={maxUploadMB}
          step="1"
          required
          disabled={saving}
          value={draft ?? String(current)}
          onChange={(e) => {
            setDraft(e.target.value);
            setSaved(false);
          }}
        />
      </label>
      <small>
        1–{maxUploadMB} MB per original file for /{shop.slug}. Prepared sheets
        can total up to 14 MB per order.
      </small>
      <div className="row">
        <button
          disabled={saving || draft === null || current === Number(draft)}
        >
          {saving ? "Saving…" : "Save upload limit"}
        </button>
        <span role="status">
          {saved ? "Saved · " : ""}
          {current} MB per file
        </span>
      </div>
    </form>
  );
}
export default function Admin() {
  const d = useQuery(api.core.admin, token ? { token } : "skip"),
    manage = useMutation(api.core.manage),
    [rates, R] = useState<any>();
  if (!token) return <Account admin />;
  if (!d) return <p>Connecting…</p>;
  const act = (op, value, id?) =>
    manage({ token, op, value, ...(id ? { id } : {}) }).catch(error);
  const plans = rates || d.plans;
  return (
    <div className="stack">
      <div className="row justify-between">
        <h1>Platform overview</h1>
        <Logout token={token} />
      </div>
      <div className="stats">
        {Object.entries({
          Shops: d.shops.length,
          "Active users": d.users.filter(
            (u) => !u.disabled && u.seen > Date.now() - 86400000 * 30,
          ).length,
          Orders: d.orders,
          "Plan sales": money(
            d.subs
              .filter((s) => !s.data.voided)
              .reduce((v, s) => v + s.data.amount, 0),
          ),
          Storage: (d.bytes / 1e6).toFixed(1) + " MB",
          Stations: d.stations.filter(
            (s) => s.enabled && Date.now() - s.seen < 60000,
          ).length,
        }).map(([k, v]) => (
          <div key={k}>
            {k}
            <b>{String(v)}</b>
          </div>
        ))}
      </div>
      <small>Latest 1,000 records per category</small>
      <details className="panel plan-report">
        <summary>Subscription report</summary>
        <p>Voided entries are excluded from sales.</p>
        {d.subs.length === 0 && <p>No plan changes yet.</p>}
        {d.subs.map((r) => (
          <div className="line py-3" key={r._id}>
            <div>
              <strong>
                {d.shops.find((s) => s._id === r.shop)?.name ||
                  "Shop outside report"}
              </strong>{" "}
              · {r.data.plan}
              <br />
              <small>
                {new Date(r._creationTime).toLocaleString("en-IN", {
                  timeZone: "Asia/Kolkata",
                })}{" "}
                IST
              </small>
            </div>
            <strong>{r.data.voided ? "Voided" : money(r.data.amount)}</strong>
          </div>
        ))}
        <button disabled={!d.subs.length} onClick={() => exportSales(d)}>
          Download CSV
        </button>
      </details>
      {d.shops.map((s) => (
        <section key={s._id} className="panel stack">
          <h2>
            {s.name} ·{" "}
            {!s.active
              ? "Inactive"
              : s.until <= Date.now()
                ? "Expired"
                : "Active"}
          </h2>
          <UploadLimit shop={s} />
          <Subscription
            shop={s}
            plans={d.plans}
            history={d.subs.filter((r) => r.shop === s._id)}
            token={token}
          />
          <div className="row">
            <button
              className=""
              onClick={() => act("active", !s.active, s._id)}
            >
              {s.active ? "Deactivate" : "Activate"}
            </button>
          </div>
          {d.members
            .filter((m) => m.shop === s._id)
            .map((m) => {
              const u = d.users.find((u) => u._id === m.user);
              return (
                u && (
                  <div className="line" key={m._id}>
                    {u.login} · {m.role}
                    <button onClick={() => act("disable", !u.disabled, u._id)}>
                      {u.disabled ? "Enable" : "Disable"}
                    </button>
                  </div>
                )
              );
            })}
          <details>
            <summary>Shop QR</summary>
            <ShopQR slug={s.slug} />
          </details>
        </section>
      ))}
      <section className="panel stack">
        <Account op="create" token={token} />
      </section>
      <section className="panel stack">
        <h2>Default plan prices and trial length</h2>
        <small>
          Changes apply to future selections. Existing expiry dates stay the
          same.
        </small>
        <div className="fields">
          {Object.keys(plans).map((k) => (
            <Field
              key={k}
              type="number"
              label={k === "days" ? "Trial days" : k + " (INR)"}
              value={plans[k]}
              onChange={(v) => R({ ...plans, [k]: v })}
            />
          ))}
        </div>
        <button onClick={() => act("plans", plans)}>Save plans</button>
      </section>
      <section className="panel stack">
        <h2>Support requests</h2>
        {d.support.map((x) => (
          <div className="line" key={x._id}>
            {d.shops.find((s) => s._id === x.shop)?.name} · {x.data.message}
            <button onClick={() => act("close", true, x._id)}>Resolve</button>
          </div>
        ))}
      </section>
    </div>
  );
}
