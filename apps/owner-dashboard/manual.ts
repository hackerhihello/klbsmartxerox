import { read, canvas } from "../../packages/document-processing";

// Keep the dashboard and its print styles out of the document.
export async function manualPrint(
  bytes: ArrayBuffer,
  approve: () => Promise<unknown>,
) {
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;left:-10000px;top:0;border:none";
  frame.setAttribute("aria-hidden", "true");
  document.body.append(frame);
  const urls: string[] = [];
  const cleanup = () => {
    frame.remove();
    urls.forEach((url) => URL.revokeObjectURL(url));
  };
  try {
    const doc = frame.contentDocument!,
      win = frame.contentWindow!;
    const { pdf } = await read(new File([bytes], "order.pdf"), false);
    if (!pdf || !win.print)
      throw Error(
        "Open the owner dashboard in a browser that supports printing.",
      );
    try {
      for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n);
        const viewport = page.getViewport({ scale: 210 / 72 });
        if (n === 1) {
          const w = (viewport.width * 25.4) / 210,
            h = (viewport.height * 25.4) / 210;
          const style = doc.createElement("style");
          style.textContent =
            "@page{size:" +
            w +
            "mm " +
            h +
            "mm;margin:0}body{margin:0}img{display:block;width:100%;height:100vh;object-fit:contain}img+img{break-before:page}";
          doc.head.append(style);
        }
        const c = canvas(viewport.width, viewport.height);
        await page.render({ canvas: c, viewport }).promise;
        page.cleanup();
        const blob = await new Promise<Blob | null>((resolve) =>
          c.toBlob(resolve, "image/jpeg", 0.98),
        );
        c.width = 0;
        if (!blob) throw Error("Unable to prepare this page for printing.");
        const image = doc.createElement("img");
        urls.push((image.src = URL.createObjectURL(blob)));
        doc.body.append(image);
        await image.decode();
      }
    } finally {
      await pdf.loadingTask.destroy();
    }
    await approve();
    win.addEventListener("afterprint", cleanup, { once: true });
    setTimeout(cleanup, 300000);
    win.print();
  } catch (e) {
    cleanup();
    throw e;
  }
}
