import { t } from "../../packages/ui/locale";
import { useState, useRef } from "react";
import { useAction, useQuery } from "convex/react";
import {
  Files,
  FileText,
  FolderOpen,
  CircleCheck,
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
import { initial, defaults, quote } from "../../packages/shared";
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
function Tracking({ id, shop }) {
  const o = useQuery(api.core.track, { key: id }),
    remove = useMutation(api.core.remove);
  if (!o) return <p>{o === null ? "Order not found" : "Loading…"}</p>;
  return (
    <section className="panel narrow">
      <span className="tag">{o.shop}</span>
      <h1>#{o.number}</h1>
      <h2>{t(o.status)}</h2>
      <p>
        {money(o.price)} ·{" "}
        {o.paid
          ? "Paid"
          : ["Cancelled", "Rejected"].includes(o.status)
            ? "Closed"
            : "Payment due"}
      </p>
      {o.method === "UPI" &&
        !o.paid &&
        o.price > 0 &&
        !["Rejected", "Cancelled"].includes(o.status) &&
        shop?.profile.upi && (
          <>
            <QRCodeSVG
              marginSize={3}
              value={
                "upi://pay?" +
                new URLSearchParams({
                  pa: shop.profile.upi,
                  pn: shop.name,
                  am: String(o.price),
                  cu: "INR",
                })
              }
            />
            <small>{shop.profile.upi} · Shop verifies payment</small>
          </>
        )}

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
  if (id && backend) return <Tracking id={id} shop={shop} />;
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
    [note, setNote] = useState(""),
    [method, M] = useState("Cash"),
    [crop, C] = useState(-1);
  const [problem, issue] = useState("");
  const picker = useRef<HTMLInputElement>(null),
    cameraPicker = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const send = useAction(api.files.submit);
  const card = s.kind === "ID card";
  function replace(next) {
    set(next);
    preview(undefined);
  }
  async function upload(list) {
    if (!shop.open || busy || !list.length) return;
    issue("");
    wait("Preparing documents…");
    try {
      if (files.length + list.length > 20) throw Error("20 files maximum");
      const added: Source[] = [];
      for (const f of list) added.push(await read(f, card));
      replace([...files, ...added]);
      if (card && demo) C(files.length);
    } catch (e) {
      issue(e instanceof Error ? e.message : "Unable to open this file.");
    } finally {
      wait("");
    }
  }
  async function action() {
    if (submitting.current || busy || !files.length || !shop.open) return;
    submitting.current = true;
    issue("");
    try {
      if (demo) {
        if (result) download(result.pdf, "KLB-preview.pdf");
        else {
          wait("Building preview…");
          preview(await compose(files, s));
        }
        return;
      }
      wait(tr("Submitting…", "ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ…", "भेज रहे हैं…"));
      const { images } = await compose(files, s);
      const price = quote(s, images.length, shop.rates);
      const key = await send({
        slug,
        method,
        name: "",
        ...(note.trim() ? { note: note.trim() } : {}),
        settings: s,
        price,
        images,
      });
      history.replaceState(
        null,
        "",
        location.pathname + location.search + "#" + key,
      );
      if (location.hash === "#" + key) {
        location.reload();
        return;
      }
    } catch (e) {
      issue(
        e instanceof Error && !e.message.includes("CONVEX")
          ? e.message
          : "Order could not be confirmed. Check with the shop before retrying.",
      );
    } finally {
      if (!location.hash) submitting.current = false;
      wait("");
    }
  }
  const input = (camera = false) => (
    <input
      hidden
      ref={camera ? cameraPicker : picker}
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
    <div className={demo ? "" : "quick-order"}>
      <div className="shop row">
        {shop.profile.logo ? (
          <img width="52" alt="" src={shop.profile.logo} />
        ) : (
          <div className="avatar">{shop.name.slice(0, 2).toUpperCase()}</div>
        )}
        <div>
          <h3>
            {shop.name}{" "}
            <small className={shop.open ? "tag" : "tag closed"}>
              {shop.open ? "● Open" : "Closed"}
            </small>
          </h3>
          <div className="row subtle">
            {shop.profile.address && (
              <>
                <MapPin />
                {shop.profile.address}
              </>
            )}
            <Clock3 />~{shop.profile.wait} min
          </div>
        </div>
        {demo && <span className="ml-auto badge">Demo · Local only</span>}
      </div>
      {demo && (
        <h1>
          {tr("What are you printing?", "ಏನು ಮುದ್ರಿಸಬೇಕು?", "क्या प्रिंट करना है?")}
        </h1>
      )}
      {!shop.open ? (
        <section className="panel stack">
          <Clock3 />
          <h2>{tr("This shop is closed", "ಈ ಅಂಗಡಿ ಮುಚ್ಚಿದೆ", "दुकान बंद है")}</h2>
          <p>Please check with the shop before uploading.</p>
        </section>
      ) : (
        <div className={demo ? "workspace" : "stack upload-panel"}>
          <div className="stack">
            <div className="grid grid-cols-3 gap-3 services">
              {[
                [
                  Files,
                  "Document",
                  tr("Documents", "ದಾಖಲೆಗಳು", "दस्तावेज़"),
                  r.mono,
                ],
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
                  disabled={!!busy}
                  aria-pressed={s.kind === k}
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
                  {demo && <small>From {money(amount)}</small>}
                </button>
              ))}
            </div>
            <fieldset disabled={!!busy} className="panel">
              {demo && (
                <h2>
                  {card
                    ? t("Front & back")
                    : tr("Add files", "ಫೈಲ್ ಸೇರಿಸಿ", "फ़ाइल जोड़ें")}
                </h2>
              )}
              <div
                className={files.length && !demo ? "drop has-files" : "drop"}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  upload(Array.from(e.dataTransfer.files));
                }}
              >
                {demo ? (
                  <UploadCloud />
                ) : (
                  !files.length && (
                    <>
                      <img className="upload-art" src="./upload.svg" alt="" />
                      <h1>
                        {tr(
                          "Send files to print",
                          "ಮುದ್ರಿಸಲು ಫೈಲ್ ಕಳುಹಿಸಿ",
                          "प्रिंट के लिए फ़ाइल भेजें",
                        )}
                      </h1>
                    </>
                  )
                )}
                {(demo || card) && (
                  <strong>
                    {t(
                      card
                        ? "Add front first, then back"
                        : "Drop files here or browse",
                    )}
                  </strong>
                )}
                {(!files.length || demo) && (
                  <small>
                    PDF, JPG, PNG, WebP ·{" "}
                    {tr(
                      "Up to 25 MB each",
                      "ತಲಾ 25 MB ವರೆಗೆ",
                      "हर फ़ाइल 25 MB तक",
                    )}
                  </small>
                )}
                {input()}
                {input(true)}
                <div className="row justify-center pick-buttons">
                  <button
                    className={!demo && !files.length ? "primary" : "navy"}
                    onClick={() => picker.current?.click()}
                  >
                    <FolderOpen />
                    {tr("Choose files", "ಫೈಲ್ ಆಯ್ಕೆ", "फ़ाइल चुनें")}
                  </button>
                  <button onClick={() => cameraPicker.current?.click()}>
                    <Camera />
                    {tr("Take photo", "ಫೋಟೋ ತೆಗೆಯಿರಿ", "फ़ोटो लें")}
                  </button>
                </div>
                {!demo && !files.length && (
                  <small className="drag-help">
                    {tr(
                      "or drop files here",
                      "ಅಥವಾ ಫೈಲ್‌ಗಳನ್ನು ಇಲ್ಲಿ ಬಿಡಿ",
                      "या यहाँ फ़ाइलें छोड़ें",
                    )}
                  </small>
                )}
                {demo && (
                  <button
                    className="link"
                    onClick={async () => upload([await example(s.kind)])}
                  >
                    {t("Try a sample file")}
                  </button>
                )}
              </div>
              {problem && (
                <p className="upload-error" role="alert">
                  {problem}
                </p>
              )}
              {!demo && !!files.length && (
                <h2 className="row files-ready">
                  <CircleCheck />
                  {tr("Ready to send", "ಕಳುಹಿಸಲು ಸಿದ್ಧ", "भेजने के लिए तैयार")} (
                  {files.length})
                </h2>
              )}
              {files.map((f, i) => {
                const edit = (x) =>
                  replace(files.map((v, j) => (i === j ? { ...f, ...x } : v)));
                return (
                  <div className="file" key={i}>
                    <div className="row">
                      {!demo && <FileText />}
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
                      {(demo || (card && f.src)) && (
                        <button
                          onClick={() => edit({ angle: (f.angle + 90) % 360 })}
                        >
                          <RotateCw />
                          {f.angle}°
                        </button>
                      )}
                      {f.src && (demo || card) && (
                        <button onClick={() => C(crop === i ? -1 : i)}>
                          {t("Crop")}
                        </button>
                      )}
                      <button
                        className="ml-auto"
                        title="Remove"
                        onClick={() => replace(files.filter((_, j) => i !== j))}
                      >
                        <Trash2 />
                      </button>
                    </div>
                    {demo && f.pdf && f.pdf.numPages > 1 && (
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
            {(demo || !!files.length) && (
              <fieldset disabled={!!busy} className="panel note-field">
                <h2>
                  <label htmlFor="order-note" className="normal-case">
                    {tr("Note (optional)", "ಸೂಚನೆ (ಐಚ್ಛಿಕ)", "नोट (वैकल्पिक)")}
                  </label>
                </h2>
                <textarea
                  id="order-note"
                  rows={2}
                  maxLength={500}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={tr(
                    "Add instructions for the shop",
                    "ಅಂಗಡಿಗೆ ಸೂಚನೆಗಳನ್ನು ನೀಡಿ",
                    "दुकान के लिए निर्देश लिखें",
                  )}
                />
              </fieldset>
            )}
          </div>
          <div className={demo ? "panel stack" : "stack"}>
            {demo && result && <Preview images={result.images} />}
            {!demo && !!files.length && shop.profile.upi && (
              <div className="row">
                <small className="mr-auto">
                  {tr("Payment", "ಪಾವತಿ", "भुगतान")}
                </small>
                {["Cash", "UPI"].map((m) => (
                  <button
                    key={m}
                    disabled={!!busy}
                    aria-pressed={method === m}
                    className={method === m ? "navy" : ""}
                    onClick={() => M(m)}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
            {demo || !!files.length ? (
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
                  (demo && !result
                    ? tr("Preview sheets", "ಮುನ್ನೋಟ", "पूर्वावलोकन")
                    : demo
                      ? t("Download PDF")
                      : tr("Submit order", "ಆರ್ಡರ್ ಕಳುಹಿಸಿ", "ऑर्डर भेजें"))}
                {result && demo ? <Download /> : <ArrowRight />}
              </button>
            ) : (
              busy && <p role="status">{busy}</p>
            )}
            <small className="row privacy-note">
              <ShieldCheck />
              {demo
                ? "Files stay on this device."
                : tr(
                    "Files are deleted after printing or within 24 hours.",
                    "ಮುದ್ರಿಸಿದ ನಂತರ ಅಥವಾ 24 ಗಂಟೆಗಳಲ್ಲಿ ಫೈಲ್‌ಗಳನ್ನು ಅಳಿಸಲಾಗುತ್ತದೆ.",
                    "प्रिंट के बाद या 24 घंटे के अंदर फ़ाइलें मिट जाती हैं।",
                  )}
            </small>
          </div>
        </div>
      )}
    </div>
  );
}
