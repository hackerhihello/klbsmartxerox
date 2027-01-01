import {
  validUpi,
  upiHint,
  logoHint,
} from "../../packages/shared/shop-profile";
import { physical, routing } from "../../packages/shared/printers";
import {
  manualPrint,
  testPrinter,
  checkPrintAccess,
  closePrint,
} from "./manual";
import { t, t as translate } from "../../packages/ui/locale";
import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation, useAction } from "convex/react";
import {
  Bell,
  Printer,
  Eye,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
  CheckCircle2,
} from "lucide-react";
import { api } from "../../convex/ref";
import {
  desktop,
  backend,
  Field,
  money,
  ShopQR,
  Receipt,
  error,
  tr,
} from "../../packages/ui/common";
import { Account, Logout } from "../../packages/ui/login";
import { read, type Source } from "../../packages/document-processing";

const token = sessionStorage.owner;
export default function Owner() {
  return token ? <Board /> : <Account />;
}
function Board() {
  const data = useQuery(api.core.dashboard, { token }),
    [tab, T] = useState("Orders"),
    [filter, F] = useState("All"),
    [now, tick] = useState(Date.now()),
    audio = useRef<AudioContext | null>(null),
    last = useRef("");
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => () => closePrint(), []);
  useEffect(() => {
    if (data) checkPrintAccess(data.orders, now);
  }, [data, now]);
  const newest = data?.orders[0]?._id;
  useEffect(() => {
    if (newest && last.current && newest !== last.current && audio.current) {
      const a = audio.current,
        n = a.createOscillator();
      n.connect(a.destination);
      n.start();
      n.stop(a.currentTime + 0.2);
    }
    if (data) last.current = newest || "empty";
  }, [newest, data]);
  if (!data) return <p>Connecting…</p>;
  const { shop, orders, stations, printers, role } = data;
  const day = (d) =>
    new Date(d).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const today = orders.filter((o) => day(o._creationTime) === day(now)),
    done = today.filter((o) => o.status === "Completed");
  const sum = (a, fn) => a.reduce((v, o) => v + fn(o), 0);
  const revenue = (a) => money(sum(a, (o) => (o.paid ? o.price : 0)));
  const pages = (a) => sum(a, (o) => o.pages * o.settings.copies);
  const online = (p) =>
    stations.some(
      (s) => s.enabled && s._id === p.station && s.seen > now - 60000,
    ) &&
    physical(p.name) &&
    !p.data.error;
  const stats = {
    Today: today.length,
    Pending: orders.filter((o) => o.status === "Pending").length,
    Printing: orders.filter((o) => o.status === "Printing").length,
    Completed: done.length,
    "Today’s sales": revenue(today),
    "Last 7 days": revenue(
      orders.filter((o) => o._creationTime > now - 7 * 86400000),
    ),
    Unpaid: money(
      sum(orders, (o) =>
        !o.paid && !["Cancelled", "Rejected"].includes(o.status) ? o.price : 0,
      ),
    ),
    "Windows printers online": printers.filter(online).length,
  };
  return (
    <div className="stack owner-board">
      <div className="row justify-between owner-heading">
        <div>
          <small>
            {role} ·{" "}
            {!shop.active
              ? "Awaiting activation"
              : shop.until <= now
                ? "Plan expired"
                : shop.open
                  ? "Open"
                  : "Closed"}
          </small>
          <h1>{shop.name}</h1>
        </div>
        <div className="row">
          <button
            onClick={async (e) => {
              const b = e.currentTarget;
              audio.current ??= new AudioContext();
              await audio.current.resume();
              b.textContent = "Sound on";
            }}
          >
            <Bell />
            Enable sound
          </button>
          <Logout token={token} />
        </div>
      </div>
      <div className={tab === "Reports" ? "stats" : "stats compact-stats"}>
        {Object.entries(stats).map(([k, v]) => (
          <div key={k}>
            {t(k)}
            <b>{String(v)}</b>
          </div>
        ))}
      </div>
      <div className="row owner-tabs">
        {[
          "Orders",
          "Reports",
          "Printers",
          "Shop QR",
          ...(role !== "Staff" ? ["Settings"] : []),
        ].map((t) => (
          <button
            aria-pressed={t === tab}
            className={t === tab ? "navy" : ""}
            key={t}
            onClick={() => T(t)}
          >
            {translate(t)}
          </button>
        ))}
      </div>
      {tab === "Orders" && (
        <>
          <div className="row justify-between">
            <h2>{tr("Live queue", "ಲೈವ್ ಸರದಿ", "लाइव कतार")}</h2>
            <Field
              options={[
                "All",
                "Pending",
                "Held",
                "Approved",
                "Printing",
                "Failed",
                "Uncertain",
                "Sent",
                "Completed",
                "Cancelled",
                "Rejected",
              ]}
              value={filter}
              onChange={F}
            />
          </div>
          {orders.length > 0 &&
            !orders.some((o) => filter === "All" || o.status === filter) && (
              <p className="panel">No orders match this filter.</p>
            )}
          {!orders.length && (
            <div className="panel">
              <h2>Ready for orders</h2>
              <p>Display your shop QR at the counter.</p>
              <ShopQR slug={shop.slug} />
            </div>
          )}
          {orders
            .filter((o) => filter === "All" || o.status === filter)
            .map((o) => (
              <Order
                shopName={shop.name}
                key={o._id}
                o={o}
                printers={printers}
                stations={stations}
                now={now}
                setup={() => T("Printers")}
              />
            ))}
        </>
      )}
      {tab === "Shop QR" && (
        <section className="panel">
          <ShopQR slug={shop.slug} />
        </section>
      )}
      {tab === "Reports" && (
        <section className="panel">
          <h2>Printed today · {pages(done)} sides</h2>
          <p>
            B&W {pages(done.filter((o) => !o.settings.color))} · Colour{" "}
            {pages(done.filter((o) => o.settings.color))}
          </p>
          <h2>Paid orders · last seven days</h2>
          {Array.from({ length: 7 }, (_, i) => {
            const date = day(now - i * 86400000),
              a = orders.filter((o) => day(o._creationTime) === date);
            return (
              <div className="line" key={date}>
                {date}
                <meter
                  value={sum(a, (o) => (o.paid ? o.price : 0))}
                  max={Math.max(
                    1,
                    sum(orders, (o) => o.price),
                  )}
                />
                {revenue(a)}
              </div>
            );
          })}
          <small>
            Latest 500 orders by order date. Records expire after 7 days.
          </small>
        </section>
      )}
      {tab === "Settings" && <Settings data={data} />}
      {tab === "Printers" && <Devices {...{ stations, printers, online }} />}
    </div>
  );
}
function Layout({ o }) {
  const [angle, A] = useState(o.settings.edit?.angle ?? 0),
    [reverse, R] = useState(o.settings.edit?.reverse ?? false),
    [duplex, D] = useState(o.settings.duplex);
  const edit = useMutation(api.core.edit);
  return (
    <details>
      <summary>{t("Edit layout")}</summary>
      <div className="row">
        <Field
          label="Rotation from original"
          value={angle}
          options={[0, 90, 180, 270]}
          onChange={(v) => A(+v)}
        />
        <label className="check">
          <input
            type="checkbox"
            checked={reverse}
            onChange={() => R(!reverse)}
          />
          Reverse pages
        </label>
        <label className="check">
          <input type="checkbox" checked={duplex} onChange={() => D(!duplex)} />
          Duplex
        </label>
        <button
          onClick={() =>
            edit({ token, order: o._id, angle, reverse, duplex }).catch(error)
          }
        >
          Apply and recalculate
        </button>
      </div>
    </details>
  );
}

function OrderPreview({ o, close }) {
  const ref = useRef<HTMLDialogElement>(null);
  const get = useAction(api.files.download);
  const [pdf, setPdf] = useState<Source["pdf"]>(),
    [page, setPage] = useState(1),
    [sheet, setSheet] = useState(""),
    [failed, fail] = useState(false);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  useEffect(() => {
    let stopped = false,
      doc: Source["pdf"];
    async function load() {
      const bytes = await get({ token, order: o._id });
      if (stopped) return;
      doc = (await read(new File([bytes], "preview.pdf"), false)).pdf;
      if (!doc) throw Error("Invalid PDF");
      if (stopped) await doc.loadingTask.destroy();
      else setPdf(doc);
    }
    load().catch(() => {
      if (!stopped) fail(true);
    });
    return () => {
      stopped = true;
      void doc?.loadingTask.destroy();
    };
  }, [get, o._id]);
  useEffect(() => {
    if (!pdf) return;
    let stopped = false,
      url = "";
    async function render() {
      const sheet = await pdf!.getPage(page);
      if (stopped) return;
      const viewport = sheet.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await sheet.render({ canvas, viewport }).promise;
      sheet.cleanup();
      canvas.toBlob(
        (blob) => {
          if (stopped) return;
          if (!blob) return fail(true);
          url = URL.createObjectURL(blob);
          setSheet(url);
        },
        "image/jpeg",
        0.94,
      );
    }
    render().catch(() => {
      if (!stopped) fail(true);
    });
    return () => {
      stopped = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [pdf, page]);
  function go(n: number) {
    setSheet("");
    setPage(n);
  }
  return (
    <dialog
      ref={ref}
      className="order-preview"
      aria-label={t("Preview")}
      onClose={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) ref.current?.close();
      }}
    >
      <div>
        <div className="row justify-between">
          <strong>
            {t("Preview")} · #{o.number}
          </strong>
          <button
            aria-label={tr("Close preview", "ಮುಚ್ಚಿ", "बंद करें")}
            onClick={() => ref.current?.close()}
          >
            <X />
          </button>
        </div>
        <div className="sheet-view">
          {failed ? (
            <p role="alert">
              Unable to preview this file. Close and try again.
            </p>
          ) : sheet ? (
            <img src={sheet} alt="Sheet preview" />
          ) : (
            <p role="status">Loading…</p>
          )}
        </div>
        {pdf && pdf.numPages > 1 && (
          <div className="row justify-center">
            <button
              disabled={page === 1 || !sheet}
              aria-label="Previous page"
              onClick={() => go(page - 1)}
            >
              <ChevronLeft />
            </button>
            <span aria-live="polite">
              {page} / {pdf.numPages}
            </span>
            <button
              disabled={page === pdf.numPages || !sheet}
              aria-label="Next page"
              onClick={() => go(page + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}
function Order({ o, shopName, printers, stations, now, setup }) {
  const command = useMutation(api.core.command),
    get = useAction(api.files.download),
    [device, D] = useState(""),
    [preview, showPreview] = useState(false),
    [more, expand] = useState(false),
    [busy, B] = useState(false);
  const s = o.settings,
    ready = ["Pending", "Held"].includes(o.status),
    sent = ["Sent", "Failed", "Uncertain"].includes(o.status);
  const { choices, fallback, reason } = routing(
    stations,
    printers,
    s,
    device,
    now,
  );
  const printable = (ready || sent) && !o.deleted && o.expires > now;
  const canPreview = !o.deleted && o.expires > now;
  const moreLabel = tr("More actions", "ಇನ್ನಷ್ಟು ಆಯ್ಕೆಗಳು", "अन्य विकल्प");
  const manualOnly = !desktop && !!reason;
  const printLabel = ready ? "Print" : "Reprint";
  async function manual() {
    if (
      sent &&
      !confirm("Check the paper and queue. Another copy may print. Continue?")
    )
      return;
    B(true);
    try {
      const order = o._id;
      await manualPrint(
        await get({ token, order }),
        () =>
          command({
            token,
            order,
            op: ready ? "Manual" : "ManualRetry",
            revision: o.printRevision ?? 0,
          }),
        { id: order, expires: o.expires, settings: s },
      );
    } catch (e) {
      error(e);
    } finally {
      B(false);
    }
  }
  function act(op, label = op, primary = false) {
    return (
      <button
        disabled={
          busy ||
          (["Approve", "Reprint"].includes(op) && (!printable || !!reason))
        }
        className={primary ? "primary" : ""}
        onClick={async () => {
          if (
            ["Reprint", "Paid", "Completed", "Cancelled", "Rejected"].includes(
              op,
            ) &&
            !confirm(
              op === "Reprint"
                ? "Check the printer first. A second copy may print. Continue?"
                : op === "Paid"
                  ? "Have you independently verified payment?"
                  : op === "Completed"
                    ? "Confirm physical output and delete document?"
                    : label + "?",
            )
          )
            return;
          B(true);
          try {
            await command({
              token,
              order: o._id,
              op,
              ...(["Approve", "Reprint"].includes(op)
                ? { revision: o.printRevision ?? 0 }
                : {}),
              ...(device ? { printer: device } : {}),
            });
          } catch (e) {
            error(e);
          } finally {
            B(false);
          }
        }}
      >
        {primary && <Printer />}
        {t(label)}
      </button>
    );
  }
  return (
    <section className="panel stack order-card">
      <div className="row justify-between">
        <h2>
          #{o.number} {o.name}{" "}
          <small className={"tag status-" + o.status}>{t(o.status)}</small>
        </h2>
        <strong>
          {money(o.price)} · {o.method}{" "}
          {o.paid
            ? "✓ Paid"
            : ["Cancelled", "Rejected"].includes(o.status)
              ? ""
              : "due"}
        </strong>
      </div>
      <div className="order-details">
        {s.kind} · {o.pages} {o.pages === 1 ? "side" : "sides"} × {s.copies} ·{" "}
        {s.paper} · {s.color ? "Colour" : "B&W"} ·{" "}
        {s.duplex ? "Duplex" : "Single"} ·{" "}
        {s.landscape ? "Landscape" : "Portrait"} ·{" "}
        {new Date(o._creationTime).toLocaleString("en-IN", {
          day: "numeric",
          month: "short",
          hour: "numeric",
          minute: "2-digit",
        })}
        {o.printer && <div>{o.printer}</div>}
      </div>
      {o.note && (
        <div className="customer-note whitespace-pre-wrap [overflow-wrap:anywhere]">
          <strong>{tr("Customer note", "ಗ್ರಾಹಕರ ಸೂಚನೆ", "ग्राहक का नोट")}</strong>
          <br />
          {o.note}
        </div>
      )}
      {preview && canPreview && (
        <OrderPreview
          key={o.printRevision ?? 0}
          o={o}
          close={() => showPreview(false)}
        />
      )}
      {printable && reason && (desktop || stations.length > 0) && (
        <div className="row printer-hint" role="status">
          {reason}
          <button onClick={setup}>Printer setup</button>
        </div>
      )}
      {sent && o.printer === "Manual print" && (
        <p>
          Check the paper output before confirming completion. If you cancelled
          the dialog, check the queue before trying again.
        </p>
      )}
      {(ready || sent) && !o.deleted && !printable && (
        <p>Print file expired. Ask the customer to upload it again.</p>
      )}
      <div className="order-actions">
        {printable &&
          (manualOnly ? (
            <button
              className="primary"
              disabled={busy}
              onClick={manual}
              title={
                ready ? "Print from this device" : "Retry from this device"
              }
            >
              <Printer />
              {t(printLabel)}
            </button>
          ) : (
            act(ready ? "Approve" : "Reprint", printLabel, true)
          ))}
        {canPreview && (
          <button
            className="order-icon"
            aria-haspopup="dialog"
            aria-label={t("Preview")}
            title={t("Preview")}
            disabled={busy}
            onClick={() => showPreview(true)}
          >
            <Eye />
          </button>
        )}
        <button
          className="order-icon"
          aria-label={moreLabel}
          title={moreLabel}
          aria-expanded={more}
          aria-controls={"actions-" + o._id}
          onClick={() => expand(!more)}
        >
          <ChevronDown />
        </button>
      </div>
      <div hidden={!more} id={"actions-" + o._id} className="order-more">
        {ready && !o.paid && canPreview && <Layout o={o} />}
        <div className="row">
          {printable && choices.length > 0 && (
            <select
              aria-label="Printer"
              value={device}
              onChange={(e) => D(e.target.value)}
            >
              <option value="">
                {fallback ? "Default: " + fallback.name : "Select printer"}
              </option>
              {device && !choices.some((p) => p._id === device) && (
                <option disabled value={device}>
                  Unavailable
                </option>
              )}
              {choices.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
          {printable && !desktop && !manualOnly && (
            <button disabled={busy} onClick={manual}>
              <Printer />
              {ready ? "Print from this device" : "Retry from this device"}
            </button>
          )}
          {sent && act("Completed", "Confirm completion")}
          {!o.paid &&
            !["Cancelled", "Rejected"].includes(o.status) &&
            act("Paid", "Mark paid")}
          <Receipt o={{ ...o, shop: shopName }} />
          {ready && o.status !== "Held" && act("Held", "Hold")}
          {ready && act("Rejected", "Reject")}
          {(ready || sent || o.status === "Approved") &&
            act("Cancelled", "Cancel")}
        </div>
      </div>
    </section>
  );
}
function Devices({ stations, printers, online }) {
  const [local, L] = useState<any>(),
    settings = useMutation(api.core.settings);
  useEffect(() => {
    desktop
      ?.devices()
      .then((d) =>
        L({ ...d, printers: d.printers.filter((p) => physical(p.name)) }),
      )
      .catch(error);
  }, []);
  return (
    <section className="panel stack">
      {!desktop && (
        <div className="stack device-setup">
          <h2>Wi-Fi printing from this device</h2>
          <p>
            Connect your phone and printer to the same Wi-Fi network. On
            Android, search Settings for Printing and enable the print service
            for your printer.
          </p>
          <p>
            Tap below, then select your printer at the top of the Android print
            screen. If you see Save as PDF, tap it to change printers.
          </p>
          <button className="primary" onClick={testPrinter}>
            <Printer />
            Choose printer &amp; test
          </button>
          <small>
            Android manages this printer. It will not appear in the Windows
            printer count. For an order, tap Print from this device.
          </small>
        </div>
      )}
      <h2>Windows print stations</h2>
      {!stations.some((s) => s.enabled) && (
        <p>
          Install your physical printer in Windows. Open KLB Smart Xerox on that
          PC, sign in, go to Printers, select the defaults and click Pair this
          computer. Keep the app running.
        </p>
      )}
      {stations.map((s) => (
        <div key={s._id}>
          <div className="line">
            {s.name} ·{" "}
            {s.enabled ? new Date(s.seen).toLocaleTimeString() : "Revoked"}
            {s.enabled && (
              <button
                onClick={() =>
                  settings({ token, op: "revoke", value: s._id }).catch(error)
                }
              >
                Revoke
              </button>
            )}
          </div>
          {printers
            .filter((p) => p.station === s._id)
            .map((p) => (
              <p key={p._id}>
                {p.name} · {online(p) ? "Online" : p.data.error || "Offline"} ·{" "}
                {p.data.color ? "Colour" : "Mono"} {p.data.duplex && "Duplex"} ·{" "}
                {p.data.sizes?.join(", ")}
              </p>
            ))}
        </div>
      ))}
      {local && (
        <>
          <h2>Windows routing</h2>
          {!local.printers.length && (
            <p>
              No physical printer detected. Add one in Windows Settings, then
              reopen Printers.
            </p>
          )}
          {["mono", "colour", "photo"].map((k) => (
            <Field
              key={k}
              label={k}
              options={["", ...local.printers.map((p) => p.name)]}
              value={local.routes[k] || ""}
              onChange={(v) =>
                L({ ...local, routes: { ...local.routes, [k]: v } })
              }
            />
          ))}
          <label className="check">
            <input
              type="checkbox"
              checked={local.start}
              onChange={(e) => L({ ...local, start: e.target.checked })}
            />
            Start with Windows
          </label>
          <button
            className="primary"
            disabled={!local.printers.length}
            onClick={() =>
              desktop
                .pair({
                  token,
                  url: backend,
                  routes: local.routes,
                  start: local.start,
                })
                .then(() => alert("Station paired"))
                .catch(error)
            }
          >
            Pair this computer
          </button>
          {local.printers.map((p) => (
            <button
              key={p.name}
              onClick={() =>
                confirm("Print a physical test page?") &&
                desktop.test(p.name).catch(error)
              }
            >
              Test · {p.name}
            </button>
          ))}
        </>
      )}
    </section>
  );
}
function Settings({ data }) {
  const { shop, role, members } = data,
    [profile, P] = useState(shop.profile),
    [logoError, setLogoError] = useState(""),
    [readingLogo, setReadingLogo] = useState(false),
    [name, N] = useState(shop.name),
    [open, O] = useState(shop.open),
    [rates, R] = useState(shop.rates),
    [message, M] = useState("");
  const settings = useMutation(api.core.settings);
  const upi = profile.upi ?? "";
  const invalidUpi = !validUpi(upi);
  const save = (op, value) =>
    settings({ token, op, value })
      .then(() => alert("Saved"))
      .catch(error);
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <section className="panel stack">
        <h2>Shop details</h2>
        <Field label="Shop name" value={name} onChange={N} />
        <Field
          label="Address"
          value={profile.address}
          onChange={(address) => P({ ...profile, address })}
        />
        <div>
          <Field
            label="UPI ID (optional)"
            value={upi}
            placeholder="shop@bank"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={invalidUpi}
            aria-describedby="upi-help"
            onChange={(upi) => P({ ...profile, upi })}
            onBlur={() => P((prev) => ({ ...prev, upi: upi.trim() }))}
          />
          <small id="upi-help" role={invalidUpi ? "alert" : undefined}>
            {invalidUpi
              ? upiHint
              : "Use your payment ID, not an amount or PIN. Leave blank for cash only."}
          </small>
        </div>
        <Field
          label="Estimated wait · minutes"
          type="number"
          value={profile.wait}
          onChange={(wait) => P({ ...profile, wait })}
        />
        <label>
          Logo · JPG or PNG under 85 KB
          <input
            type="file"
            disabled={readingLogo}
            accept="image/png,image/jpeg"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setLogoError("");
              if (
                !["image/png", "image/jpeg"].includes(f.type) ||
                f.size >= 85 * 1024
              ) {
                e.target.value = "";
                setLogoError(logoHint + " The current logo is unchanged.");
                return;
              }
              const reader = new FileReader();
              setReadingLogo(true);
              reader.onload = () =>
                P((prev) => ({ ...prev, logo: reader.result }));
              reader.onerror = () =>
                setLogoError("Could not read this logo. Choose another file.");
              reader.onloadend = () => setReadingLogo(false);
              reader.readAsDataURL(f);
            }}
          />
        </label>
        {logoError && <small role="alert">{logoError}</small>}
        <label className="check">
          <input type="checkbox" checked={open} onChange={() => O(!open)} />
          Accept orders
        </label>
        <button
          disabled={invalidUpi || readingLogo}
          onClick={() =>
            save("profile", {
              profile: { ...profile, upi: upi.trim() },
              name,
              open,
            })
          }
        >
          Save shop
        </button>
        {role === "Owner" && (
          <>
            <h2>Private storage</h2>
            <p>
              Convex File Storage · Print files expire on completion or within
              24 hours. Orders, payments and related records are removed by the
              daily cleanup after 7 days.
            </p>
          </>
        )}
      </section>
      <section className="panel stack">
        <h2>Service pricing · INR</h2>
        <div className="fields">
          {Object.keys(rates).map((k) => (
            <Field
              key={k}
              label={k}
              type="number"
              value={rates[k]}
              onChange={(v) => R({ ...rates, [k]: v })}
            />
          ))}
        </div>
        <button className="primary" onClick={() => save("rates", rates)}>
          Save prices
        </button>
      </section>
      {role === "Owner" && (
        <section className="panel stack">
          <Account op="staff" token={token} />
          {members.map((m) => (
            <div className="line" key={m._id}>
              {m.login} · {m.role}
              {m.role !== "Owner" && (
                <button onClick={() => save("disable", m._id)}>Disable</button>
              )}
            </div>
          ))}
        </section>
      )}
      <section className="panel stack">
        <h2>Support</h2>
        <Field label="Message" value={message} onChange={M} />
        <button disabled={!message} onClick={() => save("support", message)}>
          Send to admin
        </button>
        <button
          onClick={() =>
            confirm("Request account deletion?") && save("deleteAccount", true)
          }
        >
          Request account deletion
        </button>
      </section>
    </div>
  );
}
