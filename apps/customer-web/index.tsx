import { t } from "../../packages/ui/locale";
import { useState } from "react";
import { useAction, useQuery } from "convex/react";
import {
  Files,
  IdCard,
  Image,
  UploadCloud,
  Camera,
  ArrowRight,
  MapPin,
  Clock3,
  Trash2,
  RotateCw,
  Download,
  ShieldCheck,
  ChevronUp,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { api } from "../../convex/ref";
import { initial, defaults, sizes, quote } from "../../packages/shared";
import {
  read,
  compose,
  canvas,
  type Source,
} from "../../packages/document-processing";
import {
  money,
  params,
  backend,
  tr,
  Field,
  Receipt,
  download,
  Preview,
  error,
} from "../../packages/ui/common";
import { useMutation } from "convex/react";
import { pathSlugFrom } from "../../packages/shared/shop-url";
import Crop from "./Crop";
const pathSlug = pathSlugFrom(location.pathname);
const slug = params.get("shop") ?? pathSlug;
const demo = !slug || (slug === "demo" && !backend);
const sample = {
  name: "KLB Print Studio",
  profile: { address: "Jayanagar, Bengaluru", wait: 10, logo: "", upi: "" },
  rates: defaults,
  open: true,
};
async function example(kind) {
  const c = canvas(1000, 720),
    a = c.getContext("2d")!;
  a.fillStyle = "#243857";
  a.fillRect(0, 0, 1000, 720);
  a.translate(500, 360);
  a.rotate(-0.08);
  a.fillStyle = "#fff";
  a.fillRect(-360, -225, 720, 450);
  a.fillStyle = "#fa6b22";
  a.fillRect(-330, -190, 660, 12);
  a.fillStyle = "#102342";
  a.font = "bold 40px sans-serif";
  a.fillText("KLB • SAMPLE", -290, -75);
  a.font = "26px sans-serif";
  a.fillText("Fictional " + kind + " / Preview only", -290, 10);
  a.fillText("The Paper Club", -290, 90);
  const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!)));
  return new File([blob], "Sample.png");
}
function Tracking({ id }) {
  const o = useQuery(api.core.track, { key: id }),
    remove = useMutation(api.core.remove);
  if (!o) return <p>{o === null ? "Order not found" : "Loading…"}</p>;
  return (
    <section className="panel narrow">
      <span className="tag">{o.shop}</span>
      <h1>#{o.number}</h1>
      <h2>{t(o.status)}</h2>
      <p>
        {o.pages} pages × {o.settings.copies} · {money(o.price)} ·{" "}
        {o.paid ? "Paid" : "Payment due"}
      </p>
      <p>Save this private link to track your order.</p>
      <div className="row">
        <Receipt o={o} />
        {!o.deleted ? (
          <button
            onClick={() =>
              confirm("Remove the document and cancel any pending print?") &&
              remove({ key: id }).catch(error)
            }
          >
            {t("Delete document")}
          </button>
        ) : (
          <span>Document access closed</span>
        )}
        <a href={location.pathname + location.search}>{t("New order")}</a>
      </div>
    </section>
  );
}
export default function Customer() {
  const shop = useQuery(api.core.storefront, demo ? "skip" : { slug });
  const id = location.hash.slice(1);
  if (id && backend) return <Tracking id={id} />;
  if (!demo && !backend) return <p>Configure the shop backend first.</p>;
  return demo || shop ? (
    <Studio shop={demo ? sample : shop} />
  ) : (
    <p>Opening shop…</p>
  );
}
export function Studio({ shop }) {
  const [files, set] = useState<Source[]>([]),
    [s, change] = useState(initial),
    [busy, wait] = useState(""),
    [result, preview] = useState<Awaited<ReturnType<typeof compose>>>(),
    [name, N] = useState(""),
    [method, M] = useState("Cash"),
    [crop, C] = useState(-1);
  const send = useAction(api.files.submit);
  const card = s.kind === "ID card",
    photo = s.kind === "Photo";
  const update = (x) => {
    change({ ...s, ...x });
    preview(undefined);
  };
  function replace(next) {
    set(next);
    preview(undefined);
  }
  async function upload(list) {
    if (!list.length) return;
    wait("Preparing documents…");
    try {
      if (files.length + list.length > 20) throw Error("20 files maximum");
      const added: Source[] = [];
      for (const f of list) added.push(await read(f, card));
      replace([...files, ...added]);
      if (card) C(files.length);
    } catch (e) {
      error(e);
    } finally {
      wait("");
    }
  }
  const select = (key, label, options?: any[], type = "number") => (
    <Field
      key={key}
      label={label}
      value={s[key]}
      options={options}
      type={options ? "text" : type}
      onChange={(value) =>
        update({
          [key]: options && typeof s[key] === "number" ? +value : value,
        })
      }
    />
  );
  const toggle = (key, label) => (
    <label className="check">
      <input
        type="checkbox"
        checked={s[key]}
        onChange={(e) => update({ [key]: e.target.checked })}
      />
      {t(label)}
    </label>
  );
  const pages = result?.images.length || 0,
    price =
      pages && Number.isInteger(s.copies) && s.copies >= 1 && s.copies <= 100
        ? quote(s, pages, shop.rates)
        : 0;
  async function action() {
    try {
      if (s.booklet && (!s.landscape || s.n !== 2 || !s.duplex))
        throw Error("Booklet requires landscape, 2 pages per side and duplex");
      if (!result) {
        wait("Building preview…");
        preview(await compose(files, s));
        return;
      }
      if (demo) {
        download(result.pdf, "KLB-preview.pdf");
        return;
      }
      wait("Submitting…");
      const key = await send({
        slug,
        method,
        name,
        settings: s,
        price,
        images: result.images,
      });
      history.replaceState(
        null,
        "",
        location.pathname + location.search + "#" + key,
      );
      if (location.hash === "#" + key) location.reload();
    } catch (e) {
      error(e);
    } finally {
      wait("");
    }
  }
  const input = (camera = false) => (
    <input
      hidden
      type="file"
      multiple={!camera}
      capture={camera ? "environment" : undefined}
      accept={
        camera ? "image/*" : "image/jpeg,image/png,image/webp,application/pdf"
      }
      onChange={(e) => {
        upload(Array.from(e.target.files || []));
        e.target.value = "";
      }}
    />
  );
  const r = shop.rates;
  return (
    <>
      <div className="shop row">
        {shop.profile.logo ? (
          <img width="52" src={shop.profile.logo} />
        ) : (
          <div className="avatar">{shop.name.slice(0, 2).toUpperCase()}</div>
        )}
        <div>
          <h3>
            {shop.name}{" "}
            <small className="tag">{shop.open ? "● Open" : "Closed"}</small>
          </h3>
          <div className="row subtle">
            <MapPin />
            {shop.profile.address}
            <Clock3 />~{shop.profile.wait} min
          </div>
        </div>
        {demo && <span className="ml-auto badge">Demo · Local only</span>}
      </div>
      <h1>
        {tr("What are you printing?", "ಏನು ಮುದ್ರಿಸಬೇಕು?", "क्या प्रिंट करना है?")}
      </h1>
      <div className="workspace">
        <div className="stack">
          <div className="grid grid-cols-3 gap-3">
            {[
              [Files, "Document", tr("Documents", "ದಾಖಲೆಗಳು", "दस्तावेज़"), r.mono],
              [
                IdCard,
                "ID card",
                tr("ID cards", "ಗುರುತಿನ ಚೀಟಿ", "पहचान पत्र"),
                r.card,
              ],
              [Image, "Photo", tr("Photos", "ಫೋಟೋಗಳು", "फ़ोटो"), r.photo],
            ].map(([Icon, k, title, amount]: any) => (
              <button
                key={k}
                className={"service " + (s.kind === k ? "selected" : "")}
                onClick={() => {
                  if (s.kind === k) return;
                  if (
                    files.length &&
                    !confirm("Clear files and switch service?")
                  )
                    return;
                  replace([]);
                  C(-1);
                  change({
                    ...initial,
                    kind: k,
                    color: k === "Photo",
                    ...(k === "Photo" ? { w: 35, h: 45, gap: 3 } : {}),
                  });
                }}
              >
                <Icon />
                <strong>{title}</strong>
                <small>From {money(amount)}</small>
              </button>
            ))}
          </div>
          <fieldset disabled={!!busy} className="panel">
            <h2>
              {card
                ? t("Front & back")
                : tr("Add files", "ಫೈಲ್ ಸೇರಿಸಿ", "फ़ाइल जोड़ें")}
            </h2>
            <div
              className="drop"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                upload(Array.from(e.dataTransfer.files));
              }}
            >
              <UploadCloud />
              <strong>
                {t(
                  card
                    ? "Add front first, then back"
                    : "Drop files here or browse",
                )}
              </strong>
              <small>PDF, JPG, PNG, WebP · Up to 25 MB each</small>
              <div className="row justify-center">
                <label className="btn navy">
                  {input()}
                  {tr("Choose files", "ಫೈಲ್ ಆಯ್ಕೆ", "फ़ाइल चुनें")}
                </label>
                <label className="btn">
                  {input(true)}
                  <Camera />
                  {tr("Camera", "ಕ್ಯಾಮೆರಾ", "कैमरा")}
                </label>
              </div>
              {demo && (
                <button
                  className="link"
                  onClick={async () => upload([await example(s.kind)])}
                >
                  {t("Try a sample file")}
                </button>
              )}
            </div>
            {files.map((f, i) => {
              const edit = (x) =>
                replace(files.map((v, j) => (i === j ? { ...f, ...x } : v)));
              return (
                <div className="file" key={i}>
                  <div className="row">
                    <strong className="truncate max-w-48">{f.name}</strong>
                    {!!i && (
                      <button
                        title="Move up"
                        onClick={() => {
                          const a = [...files];
                          a.splice(i, 1);
                          a.splice(i - 1, 0, f);
                          replace(a);
                        }}
                      >
                        <ChevronUp />
                      </button>
                    )}
                    <button
                      onClick={() => edit({ angle: (f.angle + 90) % 360 })}
                    >
                      <RotateCw />
                      {f.angle}°
                    </button>
                    {f.src && (
                      <button onClick={() => C(crop === i ? -1 : i)}>
                        {t("Crop")}
                      </button>
                    )}
                    <button
                      title="Remove"
                      onClick={() => replace(files.filter((_, j) => i !== j))}
                    >
                      <Trash2 />
                    </button>
                  </div>
                  {f.pdf && (
                    <Field
                      label={f.pdf.numPages + " pages · blank for all"}
                      placeholder="3,1-2"
                      value={f.range}
                      onChange={(range) => edit({ range })}
                    />
                  )}
                  {crop === i && f.src && <Crop file={f} update={edit} />}
                </div>
              );
            })}
          </fieldset>
          <fieldset disabled={!!busy} className="panel">
            <h2>{tr("Print settings", "ಮುದ್ರಣ ಆಯ್ಕೆಗಳು", "प्रिंट सेटिंग्स")}</h2>
            <div className="fields">
              {select("paper", "Paper", Object.keys(sizes))}
              {select("copies", tr("Copies", "ಪ್ರತಿಗಳು", "प्रतियाँ"))}
              <Field
                label="Ink"
                options={["Black & white", "Colour"]}
                value={s.color ? "Colour" : "Black & white"}
                onChange={(v) => update({ color: v === "Colour" })}
              />
              <Field
                label="Orientation"
                options={["Portrait", "Landscape"]}
                value={s.landscape ? "Landscape" : "Portrait"}
                onChange={(v) => update({ landscape: v === "Landscape" })}
              />
              {card &&
                select("layout", "Card layout", [
                  "Vertical",
                  "Horizontal",
                  "Grid",
                  "Single",
                  "Custom",
                ])}
              {card &&
                s.layout === "Custom" && [
                  select("x", "Left (mm)"),
                  select("y", "Top (mm)"),
                ]}
              {(card || photo) && [
                select("w", "Width (mm)"),
                select("h", "Height (mm)"),
              ]}
              {photo && (
                <>
                  {select("count", "Photo count")}
                  {select("bg", "Backdrop fill", undefined, "color")}
                </>
              )}
              {!card && !photo && (
                <>
                  {select("n", "Pages per side", [1, 2, 4, 6, 9])}
                  {select("scale", "Scale", ["Fit", "Actual", "Custom"])}
                  {s.scale === "Custom" && select("percent", "Size (%)")}
                </>
              )}
              {select("margin", "Margin (mm)")}
              {select("gap", "Spacing (mm)")}
              {toggle("auto", "Auto rotate")}
              {toggle("duplex", "Double-sided")}
              {toggle("trim", "Trim white space")}
              {!photo && !card && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={s.booklet}
                    onChange={(e) =>
                      update(
                        e.target.checked
                          ? {
                              booklet: true,
                              n: 2,
                              landscape: true,
                              duplex: true,
                              auto: false,
                            }
                          : {
                              booklet: false,
                              n: 1,
                              duplex: false,
                              landscape: false,
                            },
                      )
                    }
                  />
                  Booklet
                </label>
              )}
            </div>
          </fieldset>
        </div>
        <aside className="panel stack">
          <h2>{tr("Order summary", "ಆರ್ಡರ್ ವಿವರ", "ऑर्डर विवरण")}</h2>
          {result ? (
            <Preview images={result.images} />
          ) : (
            <div className="placeholder">
              <Files />
              <p>{t("Preview your sheets here")}</p>
            </div>
          )}
          <div className="line">
            <span>
              {s.paper} · {s.color ? "Colour" : "B&W"}
            </span>
            <strong>{s.copies}×</strong>
          </div>
          <div className="line">
            <span>{t("Printed sides")}</span>
            <strong>{pages ? pages * s.copies : "—"}</strong>
          </div>
          <div className="line total">
            {tr("Total", "ಒಟ್ಟು", "कुल")}
            <b>{pages ? money(price) : "—"}</b>
          </div>
          {!demo && (
            <>
              <Field
                label="Name (optional)"
                maxLength={60}
                value={name}
                onChange={N}
              />
              <Field
                label="Payment"
                value={method}
                options={shop.profile.upi ? ["Cash", "UPI"] : ["Cash"]}
                onChange={M}
              />
              {method === "UPI" && price > 0 && (
                <>
                  <QRCodeSVG
                    marginSize={3}
                    value={
                      "upi://pay?" +
                      new URLSearchParams({
                        pa: shop.profile.upi,
                        pn: shop.name,
                        am: String(price),
                        cu: "INR",
                      })
                    }
                  />
                  <small>{shop.profile.upi} · Shop verifies payment</small>
                </>
              )}
            </>
          )}
          <button
            className="primary"
            disabled={
              !files.length ||
              !!busy ||
              !shop.open ||
              !Number.isInteger(s.copies) ||
              s.copies < 1 ||
              s.copies > 100
            }
            onClick={action}
          >
            {busy ||
              (!result
                ? tr("Preview sheets", "ಮುನ್ನೋಟ", "पूर्वावलोकन")
                : demo
                  ? t("Download PDF")
                  : tr("Submit order", "ಆರ್ಡರ್ ಕಳುಹಿಸಿ", "ऑर्डर भेजें"))}
            {result && demo ? <Download /> : <ArrowRight />}
          </button>
          <small className="row">
            <ShieldCheck />
            {demo
              ? "Files stay on this device."
              : "Private Convex storage. Files expire on completion or within 24 hours. Order and payment history is removed after 7 days by daily cleanup."}
          </small>
          <details>
            <summary>{t("Shop prices")}</summary>
            {Object.entries(r).map(([k, v]: any) => (
              <div className="line" key={k}>
                {k}
                <b>{v}</b>
              </div>
            ))}
          </details>
        </aside>
      </div>
    </>
  );
}
