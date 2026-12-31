import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../convex/ref";
import { money } from "../../packages/ui/common";
import { ttl } from "../../packages/shared";

const date = (t: number) =>
  new Date(t).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }) + " IST";
const actionName = (plan: string) =>
  plan === "Extension" ? "Free extension" : plan;

export function Subscription({ shop, plans, history, token }) {
  const manage = useMutation(api.core.manage);
  const [editing, setEditing] = useState(false),
    [plan, select] = useState(""),
    [extra, setExtra] = useState("7"),
    [review, setReview] = useState<any>(),
    [paid, setPaid] = useState(false),
    [busy, setBusy] = useState(false),
    [message, notify] = useState("");
  const active =
    history.find((s) => !s.data.voided && s.data.plan !== "Extension")?.data
      .plan || "Trial";
  const amount = plan === "Extension" ? 0 : plans[plan];
  const days =
    plan === "Extension" ? Number(extra) : plan === "Trial" ? plans.days : 30;
  const valid =
    plan &&
    Number.isSafeInteger(days) &&
    days > 0 &&
    Math.max(shop.until, Date.now()) + days * ttl <= 8640000000000000;
  const stale =
    review &&
    (review.expectedUntil !== shop.until ||
      review.amount !== amount ||
      review.days !== days);
  function reset() {
    setEditing(false);
    select("");
    setReview(undefined);
    setPaid(false);
  }
  async function save() {
    if (!review || busy || stale || (review.amount > 0 && !paid)) return;
    setBusy(true);
    try {
      const until = await manage({
        token,
        op: "plan",
        id: shop._id,
        value: { ...review, paid, confirmed: true },
      });
      reset();
      notify("Saved. New expiry " + date(until));
    } catch {
      notify(
        "Could not confirm the change. Check the history and current expiry before retrying.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack">
      <div className="row justify-between">
        <div>
          <strong>{active}</strong> ·{" "}
          {shop.until <= Date.now()
            ? "Expired"
            : Math.ceil((shop.until - Date.now()) / ttl) + " days left"}
          <br />
          <small>Expiry {date(shop.until)}</small>
        </div>
        {!editing && (
          <button
            className="navy"
            onClick={() => {
              notify("");
              setEditing(true);
            }}
          >
            Manage plan
          </button>
        )}
      </div>
      {editing && (
        <section className="subscription-edit stack">
          {review ? (
            <>
              <h3>Review changes for {shop.name}</h3>
              <p>
                /{shop.slug} · {actionName(review.plan)} · {review.days} days
              </p>
              <div className="line">
                <span>Current expiry</span>
                <strong>{date(review.expectedUntil)}</strong>
              </div>
              <div className="line">
                <span>New expiry</span>
                <strong>
                  {date(
                    Math.max(review.expectedUntil, Date.now()) +
                      review.days * ttl,
                  )}
                </strong>
              </div>
              <div className="line">
                <span>Sale to record</span>
                <strong>{money(review.amount)}</strong>
              </div>
              {!shop.active && (
                <p>This shop will remain inactive until you activate it.</p>
              )}
              {review.amount > 0 && (
                <>
                  <p>Payment is collected separately. Saving records a sale.</p>
                  <label className="check">
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={paid}
                      onChange={(e) => setPaid(e.target.checked)}
                    />
                    I received {money(review.amount)} from {shop.name}
                  </label>
                </>
              )}
              {stale && (
                <p role="alert">
                  The price or expiry changed. Go back and review again.
                </p>
              )}
              <div className="row">
                <button
                  disabled={busy}
                  onClick={() => {
                    setReview(undefined);
                    setPaid(false);
                    notify("");
                  }}
                >
                  Back
                </button>
                <button disabled={busy} onClick={reset}>
                  Cancel
                </button>
                <button
                  className="primary"
                  disabled={busy || stale || (review.amount > 0 && !paid)}
                  onClick={save}
                >
                  {busy
                    ? "Saving…"
                    : review.amount > 0
                      ? "Confirm & record sale"
                      : "Confirm extension"}
                </button>
              </div>
            </>
          ) : (
            <>
              <h3>Renew or extend {shop.name}</h3>
              <label>
                Plan or extension
                <select value={plan} onChange={(e) => select(e.target.value)}>
                  <option value="">Choose an option</option>
                  {["Basic", "Professional", "Premium", "Trial"].map((k) => (
                    <option key={k} value={k}>
                      {k} · {money(plans[k])} ·{" "}
                      {k === "Trial" ? plans.days : 30} days
                    </option>
                  ))}
                  <option value="Extension">Add days for free</option>
                </select>
              </label>
              {plan === "Extension" && (
                <label>
                  Days to add
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={extra}
                    onChange={(e) => setExtra(e.target.value)}
                  />
                </label>
              )}
              <small>
                Unused days carry over. Expired plans start again today.
              </small>
              <div className="row">
                <button onClick={reset}>Cancel</button>
                <button
                  className="navy"
                  disabled={!valid}
                  onClick={() =>
                    setReview({ plan, amount, days, expectedUntil: shop.until })
                  }
                >
                  Review changes
                </button>
              </div>
            </>
          )}
        </section>
      )}
      {message && <p role="status">{message}</p>}
      <details>
        <summary>Plan history ({history.length})</summary>
        {history.map((r) => (
          <div className="line py-3" key={r._id}>
            <div>
              <strong>{actionName(r.data.plan)}</strong>{" "}
              {r.data.days && "· " + r.data.days + " days"}
              <br />
              <small>{date(r._creationTime)}</small>
              {r.data.until && (
                <small className="block">Expiry {date(r.data.until)}</small>
              )}
            </div>
            <div>
              {r.data.voided ? (
                <>
                  <s>{money(r.data.amount)}</s> · Voided
                  <br />
                  <small>{r.data.reason}</small>
                </>
              ) : (
                money(r.data.amount)
              )}
            </div>
          </div>
        ))}
        <p>Initial trial · Registered {date(shop._creationTime)}</p>
      </details>
    </div>
  );
}
