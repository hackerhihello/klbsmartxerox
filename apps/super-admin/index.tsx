import { useQuery, useMutation } from "convex/react";
import { useState } from "react";
import { api } from "../../convex/ref";
import { Account, Logout } from "../../packages/ui/login";
import {
  money,
  Field,
  download,
  error,
  ShopQR,
} from "../../packages/ui/common";
const token = sessionStorage.admin;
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
          "Plan sales": money(d.subs.reduce((v, s) => v + s.data.amount, 0)),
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
      <div className="row">
        <button
          onClick={() =>
            download(
              new Blob([
                JSON.stringify(
                  { shops: d.shops, subscriptions: d.subs },
                  null,
                  2,
                ),
              ]),
              "business.json",
            )
          }
        >
          Export report
        </button>
      </div>
      {d.shops.map((s) => (
        <section key={s._id} className="panel stack">
          <h2>
            {s.name} · {s.active ? "Active" : "Inactive"}
          </h2>
          <p>Expires {new Date(s.until).toLocaleDateString()}</p>
          <div className="row">
            <button
              className="primary"
              onClick={() => act("active", !s.active, s._id)}
            >
              {s.active ? "Deactivate" : "Activate"}
            </button>
            {Object.keys(plans)
              .filter((k) => k !== "days")
              .map((k) => (
                <button
                  key={k}
                  onClick={() =>
                    confirm(
                      "Record " +
                        k +
                        " from today for " +
                        money(plans[k]) +
                        "? Confirm payment first.",
                    ) && act("plan", k, s._id)
                  }
                >
                  {k}
                </button>
              ))}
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
        <h2>Plans & trial days</h2>
        <div className="fields">
          {Object.keys(plans).map((k) => (
            <Field
              key={k}
              type="number"
              label={k}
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
