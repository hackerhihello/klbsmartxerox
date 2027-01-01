import { read, canvas } from "../../packages/document-processing";

type LocalJob = {
  id: string;
  expires: number;
  settings: { copies: number; color: boolean; duplex: boolean; paper: string };
};
let session: { id?: string; close: () => void } | undefined;

export function checkPrintAccess(orders, now: number) {
  const id = session?.id;
  if (id && !orders.some((o) => o._id === id && !o.deleted && o.expires > now))
    session?.close();
}
export function closePrint() {
  session?.close();
}

function element<K extends keyof HTMLElementTagNameMap>(name: K, text = "") {
  const node = document.createElement(name);
  node.textContent = text;
  return node;
}

// Print the top-level document so Chrome's own Share > Print works too.
function openSheet(job?: LocalJob) {
  if (session) throw Error("Close the current print view first.");
  const sheet = element("div"),
    toolbar = element("div"),
    pages = element("div"),
    style = element("style");
  const urls: string[] = [];
  const root = document.getElementById("root");
  const prevFocus = document.activeElement;
  const previousScroll = window.scrollY;
  sheet.id = "device-print";
  toolbar.className = "print-tools";
  pages.className = "print-pages";
  const back = element("button", job ? "Back to orders" : "Back to printers");
  const hint = element("p", "Preparing pages…");
  const print = element("button", "Open print dialog");
  print.className = "primary";
  print.hidden = true;
  const keys = (event: KeyboardEvent) => {
    if (event.key === "Escape") close();
  };
  let timer: number | undefined;
  function close() {
    if (session?.close !== close) return;
    session = undefined;
    clearTimeout(timer);
    window.removeEventListener("pagehide", close);
    window.removeEventListener("keydown", keys);
    sheet.remove();
    urls.forEach((url) => URL.revokeObjectURL(url));
    if (root) root.inert = false;
    if (prevFocus instanceof HTMLElement)
      prevFocus.focus({ preventScroll: true });
    window.scrollTo(0, previousScroll);
  }
  session = { id: job?.id, close };
  const current = () => session?.close === close;
  back.onclick = close;
  toolbar.append(print, back, hint);
  sheet.append(toolbar, pages, style);
  document.body.append(sheet);
  if (root) root.inert = true;
  window.scrollTo(0, 0);
  back.focus();
  window.addEventListener("pagehide", close);
  window.addEventListener("keydown", keys);
  timer = window.setTimeout(
    close,
    Math.min(300000, job ? Math.max(0, job.expires - Date.now()) : 300000),
  );
  function show(width: number, height: number) {
    if (!current()) return;
    style.textContent = "@page{size:" + width + "mm " + height + "mm;margin:0}";
    const s = job?.settings;
    const options = s
      ? [
          s.paper,
          s.copies + " " + (s.copies === 1 ? "copy" : "copies"),
          s.color ? "colour" : "black & white",
          s.duplex ? "double-sided" : "single-sided",
        ].join(" · ")
      : "A4 test page";
    hint.textContent =
      options +
      ". Select your printer and tap Print. Check the queue before printing again.";
    print.hidden = false;
    sheet.classList.add("ready");
    print.onclick = () => {
      if (current()) window.print();
    };
    window.print();
  }
  return { close, current, pages, show, urls, back, hint };
}

export function testPrinter() {
  const view = openSheet();
  const test = element("div");
  test.className = "printer-test";
  test.append(
    element("h1", "KLB Smart Xerox"),
    element("h2", "Wi-Fi printer test"),
    element(
      "p",
      "If you can read this page, your device sent the print successfully.",
    ),
    element("p", "0123456789   ABCDEFGHIJKLMNOPQRSTUVWXYZ"),
  );
  view.pages.append(test);
  view.show(210, 297);
}

export async function manualPrint(
  bytes: ArrayBuffer,
  approve: () => Promise<unknown>,
  job?: LocalJob,
) {
  const view = openSheet(job);
  try {
    const { pdf } = await read(new File([bytes], "order.pdf"), false);
    if (!pdf) throw Error("Unable to read the order PDF.");
    let w = 0,
      h = 0;
    try {
      for (let n = 1; n <= pdf.numPages; n++) {
        if (!view.current()) return;
        view.hint.textContent = "Preparing page " + n + " of " + pdf.numPages;
        const page = await pdf.getPage(n);
        const viewport = page.getViewport({ scale: 210 / 72 });
        if (n === 1) {
          w = (viewport.width * 25.4) / 210;
          h = (viewport.height * 25.4) / 210;
        }
        const c = canvas(viewport.width, viewport.height);
        await page.render({ canvas: c, viewport }).promise;
        page.cleanup();
        const blob = await new Promise<Blob | null>((resolve) =>
          c.toBlob(resolve, "image/jpeg", 0.98),
        );
        c.width = 0;
        if (!view.current()) return;
        if (!blob) throw Error("Unable to prepare this page for printing.");
        const image = element("img");
        view.urls.push((image.src = URL.createObjectURL(blob)));
        image.alt = "Print page " + n;
        view.pages.append(image);
        await image.decode();
      }
    } finally {
      await pdf.loadingTask.destroy();
    }
    if (!view.current()) return;
    view.back.disabled = true;
    await approve();
    view.back.disabled = false;
    view.show(w, h);
  } catch (e) {
    if (!view.current()) return;
    view.close();
    throw e;
  }
}
