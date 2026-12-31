import { t } from "./locale";
import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Download, Printer } from "lucide-react";
export const desktop = (window as any).station;
export const backend =
  import.meta.env.VITE_CONVEX_URL || localStorage.getItem("klbBackend");
export const customerOrigin = new URL(
  import.meta.env.VITE_CUSTOMER_URL ||
    localStorage.getItem("klbCustomer") ||
    location.href,
).origin;
export const urlFor = (slug: string) =>
  customerOrigin + "/" + encodeURIComponent(slug);
export const params = new URLSearchParams(location.search);
export const jump = (query: string) =>
  location.assign(location.pathname + query);
export const money = (n: number) =>
  "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
export const lang = localStorage.getItem("language") || "en";
export const tr = (en: string, kn: string, hi: string) =>
  lang === "kn" ? kn : lang === "hi" ? hi : en;
export function error(e) {
  alert(e.message || String(e));
}
export function Field({
  label,
  value,
  onChange,
  options,
  type = "text",
  ...rest
}: any) {
  const attrs = {
    value,
    onChange: (e) =>
      onChange(type === "number" ? Number(e.target.value) : e.target.value),
    ...rest,
  };
  return (
    <label>
      {t(label)}
      {options ? (
        <select {...attrs}>
          {options.map((o) => (
            <option value={o} key={o}>
              {t(String(o))}
            </option>
          ))}
        </select>
      ) : (
        <input {...attrs} type={type} />
      )}
    </label>
  );
}
export function ShopQR({ slug }) {
  const url = urlFor(slug);
  return (
    <div className="qr">
      <QRCodeSVG value={url} size={148} marginSize={3} />
      <a href={url}>{url}</a>
      <button type="button" onClick={() => window.print()}>
        <Printer />
        Print QR
      </button>
    </div>
  );
}
export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export function Preview({ images }: { images: ArrayBuffer[] }) {
  const [page, set] = useState(0),
    [url, show] = useState("");
  useEffect(() => {
    const u = URL.createObjectURL(
      new Blob([images[page]], { type: "image/jpeg" }),
    );
    show(u);
    return () => URL.revokeObjectURL(u);
  }, [images, page]);
  return (
    <div className="preview">
      <img src={url} alt="Sheet preview" />
      <div className="row justify-center">
        <button disabled={!page} onClick={() => set(page - 1)}>
          ←
        </button>
        {page + 1} / {images.length}
        <button
          disabled={page === images.length - 1}
          onClick={() => set(page + 1)}
        >
          →
        </button>
      </div>
    </div>
  );
}
export async function invoice(o) {
  const { PDFDocument } = await import("pdf-lib"),
    pdf = await PDFDocument.create(),
    p = pdf.addPage([420, 430]);
  const lines = [
    "KLB SMART XEROX",
    o.shop || "Print invoice",
    "Order " + o.number,
    new Date(o._creationTime).toLocaleString("en-IN"),
    o.settings.kind +
      " / " +
      o.settings.paper +
      " / " +
      (o.settings.color ? "Colour" : "B&W"),
    o.pages + " sides x " + o.settings.copies + " copies",
    "INR " + o.price.toFixed(2) + " incl. applicable tax",
    o.method + " - " + (o.paid ? "Paid" : "Payment due"),
  ];
  lines.forEach((l, i) =>
    p.drawText(l.replace(/[^\x20-\x7e]/g, ""), {
      x: 30,
      y: 375 - 42 * i,
      size: i ? 14 : 21,
    }),
  );
  download(
    new Blob([new Uint8Array(await pdf.save())], { type: "application/pdf" }),
    o.number + ".pdf",
  );
}
export function Receipt({ o }) {
  return (
    <button onClick={() => invoice(o)}>
      <Download />
      {t("Receipt")}
    </button>
  );
}
