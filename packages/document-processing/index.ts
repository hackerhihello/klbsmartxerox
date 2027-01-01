import * as pdfjs from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { PDFDocument } from "pdf-lib";
import { impose, selectPages, sizes, type Settings } from "../shared";
pdfjs.GlobalWorkerOptions.workerSrc = worker;
type Canvas = HTMLCanvasElement;
export type Point = [number, number];
import { checkSources, maxUploadMB } from "../shared/uploads";
export type Source = {
  sourceBytes: number;
  name: string;
  src?: Canvas;
  pdf?: pdfjs.PDFDocumentProxy;
  range: string;
  angle: number;
  points?: Point[];
  detected?: boolean;
};
export function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.round(w);
  c.height = Math.round(h);
  return c;
}
const ctx = (c: Canvas) => c.getContext("2d", { willReadFrequently: true })!;
export const full = (c: Canvas): Point[] => [
  [0, 0],
  [c.width, 0],
  [c.width, c.height],
  [0, c.height],
];
let lib: any;
async function cvlib() {
  return (lib ??= await (await import("@techstark/opencv-js")).default);
}
export async function detect(src: Canvas): Promise<Point[] | undefined> {
  const cv = await cvlib(),
    ratio = Math.min(1, 1100 / Math.max(src.width, src.height)),
    small = canvas(src.width * ratio, src.height * ratio);
  ctx(small).drawImage(src, 0, 0, small.width, small.height);
  const img = cv.imread(small),
    gray = new cv.Mat(),
    edges = new cv.Mat(),
    hier = new cv.Mat(),
    contours = new cv.MatVector(),
    kernel = cv.Mat.ones(5, 5, cv.CV_8U);
  try {
    cv.cvtColor(img, gray, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0);
    cv.Canny(gray, edges, 25, 90);
    cv.morphologyEx(edges, edges, cv.MORPH_CLOSE, kernel);
    cv.findContours(
      edges,
      contours,
      hier,
      cv.RETR_LIST,
      cv.CHAIN_APPROX_SIMPLE,
    );
    let best = small.width * small.height * 0.12,
      found: Point[] | undefined;
    for (let i = 0; i < contours.size(); i++) {
      const cnt = contours.get(i),
        p = new cv.Mat();
      try {
        const area = cv.contourArea(cnt);
        if (area <= best) continue;
        cv.approxPolyDP(cnt, p, 0.025 * cv.arcLength(cnt, true), true);
        if (p.rows !== 4 || !cv.isContourConvex(p)) continue;
        const corners: Point[] = Array.from({ length: 4 }, (_, k) => [
          p.data32S[k * 2] / ratio,
          p.data32S[k * 2 + 1] / ratio,
        ]);
        const sum = ([x, y]) => x + y;
        const first = corners.indexOf(
          corners.reduce((a, b) => (sum(a) < sum(b) ? a : b)),
        );
        const ordered = [...corners.slice(first), ...corners.slice(0, first)];
        const [a, b, d] = ordered;
        if ((b[0] - a[0]) * (d[1] - a[1]) < (b[1] - a[1]) * (d[0] - a[0]))
          ordered.push(...ordered.splice(1).reverse());
        found = ordered;
        best = area;
      } finally {
        cnt.delete();
        p.delete();
      }
    }
    return found;
  } finally {
    for (const m of [img, gray, edges, hier, contours, kernel]) m.delete();
  }
}
async function warp(c: Canvas, p: Point[]) {
  const cv = await cvlib(),
    dist = (a, b) => Math.hypot(p[a][0] - p[b][0], p[a][1] - p[b][1]);
  const w = Math.round(Math.max(dist(0, 1), dist(2, 3))),
    h = Math.round(Math.max(dist(1, 2), dist(3, 0)));
  if (w < 30 || h < 30) throw Error("Move the corners apart");
  const a = cv.matFromArray(4, 1, cv.CV_32FC2, p.flat()),
    b = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, w, 0, w, h, 0, h]),
    m = cv.getPerspectiveTransform(a, b),
    src = cv.imread(c),
    out = new cv.Mat(),
    result = canvas(w, h);
  try {
    cv.warpPerspective(
      src,
      out,
      m,
      new cv.Size(w, h),
      cv.INTER_CUBIC,
      cv.BORDER_REPLICATE,
    );
    cv.imshow(result, out);
    return result;
  } finally {
    for (const t of [a, b, m, src, out]) t.delete();
  }
}
export async function read(
  file: File,
  crop: boolean,
  limit = maxUploadMB,
): Promise<Source> {
  checkSources([file.size], limit);
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer()),
    base = { sourceBytes: file.size, name: file.name, range: "", angle: 0 };
  if (String.fromCharCode(...head.slice(0, 5)) === "%PDF-") {
    const pdf = await pdfjs.getDocument({
      data: await file.arrayBuffer(),
      maxImageSize: 24000000,
      stopAtErrors: true,
    }).promise;
    return { ...base, pdf };
  }
  if (!(
    (head[0] === 255 && head[1] === 216) ||
    (head[0] === 137 && head[1] === 80) ||
    String.fromCharCode(...head.slice(8)) === "WEBP"
  ))
    throw Error("Choose PDF, JPEG, PNG or WebP");
  const image = await createImageBitmap(file),
    r = Math.min(1, 3200 / Math.max(image.width, image.height)),
    src = canvas(image.width * r, image.height * r);
  ctx(src).drawImage(image, 0, 0, src.width, src.height);
  image.close();
  const points = crop ? await detect(src) : undefined;
  return { ...base, src, points: points ?? full(src), detected: !!points };
}
function rotate(c: Canvas, angle: number) {
  if (!angle) return c;
  const swap = angle % 180,
    out = canvas(swap ? c.height : c.width, swap ? c.width : c.height),
    g = ctx(out);
  g.translate(out.width / 2, out.height / 2);
  g.rotate((angle * Math.PI) / 180);
  g.drawImage(c, -c.width / 2, -c.height / 2);
  return out;
}
function trim(c: Canvas) {
  const { width: w, height: h } = c,
    data = ctx(c).getImageData(0, 0, w, h).data;
  let l = w,
    r = 0,
    t = h,
    b = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (
        data[i + 3] > 20 &&
        Math.min(data[i], data[i + 1], data[i + 2]) < 235
      ) {
        l = Math.min(l, x);
        r = Math.max(r, x);
        t = Math.min(t, y);
        b = Math.max(b, y);
      }
    }
  if (l >= r || t >= b) return c;
  const out = canvas(r - l + 5, b - t + 5);
  ctx(out).drawImage(c, 2 - l, 2 - t);
  return out;
}
export async function compose(inputs: Source[], s: Settings) {
  const card = s.kind === "ID card",
    photo = s.kind === "Photo",
    dpi = 210,
    px = dpi / 25.4;
  let [W, H] = sizes[s.paper];
  if (s.landscape) [W, H] = [H, W];
  const { margin: m, gap: g, w, h } = s;
  if (
    m < 0 ||
    g < 0 ||
    w < 5 ||
    h < 5 ||
    m * 2 >= Math.min(W, H) ||
    s.count < 1 ||
    s.count > 100 ||
    !Number.isInteger(s.count)
  )
    throw Error("Check dimensions and count");
  const entries = inputs.flatMap((src) =>
    selectPages(src.range, src.pdf?.numPages ?? 1).map((n) => ({ src, n })),
  );
  if (!entries.length || entries.length * (photo ? s.count : 1) > 300)
    throw Error("Select 1–300 pages");
  const items = impose(
    photo ? entries.flatMap((e) => Array(s.count).fill(e)) : entries,
    s.booklet,
  );
  const fitX = Math.floor((W - 2 * m + g) / (w + g)),
    fitY = Math.floor((H - 2 * m + g) / (h + g));
  let cols = s.n === 1 ? 1 : s.n === 9 ? 3 : 2,
    rows = s.n / cols;
  if ((s.landscape && rows > cols) || (s.landscape && s.n === 2))
    [cols, rows] = [Math.max(cols, rows), Math.min(cols, rows)];
  else if (!s.landscape && s.n === 2) [cols, rows] = [1, 2];
  if (photo || card) {
    cols =
      photo || s.layout === "Grid" ? fitX : s.layout === "Horizontal" ? 2 : 1;
    rows =
      photo || s.layout === "Grid"
        ? fitY
        : s.layout === "Vertical" || s.layout === "Custom"
          ? 2
          : 1;
    if (cols > fitX || rows > fitY || cols * rows === 0)
      throw Error("Layout does not fit. Reduce margins or change paper.");
  }
  const cw = card || photo ? w : (W - 2 * m - (cols - 1) * g) / cols,
    ch = card || photo ? h : (H - 2 * m - (rows - 1) * g) / rows;
  if (cw <= 0 || ch <= 0) throw Error("Reduce spacing");
  const result: ArrayBuffer[] = [],
    pdf = await PDFDocument.create();
  let bytes = 0;
  for (let start = 0; start < items.length; start += cols * rows) {
    const sheet = canvas(W * px, H * px),
      a = ctx(sheet);
    a.fillStyle = "white";
    a.fillRect(0, 0, sheet.width, sheet.height);
    a.scale(px, px);
    const batch = items.slice(start, start + cols * rows);
    for (const [i, item] of batch.entries()) {
      if (!item) continue;
      const { src: f, n } = item;
      let c: Canvas,
        mm = 25.4 / 300;
      if (f.pdf) {
        const page = await f.pdf.getPage(n),
          unit = page.getViewport({ scale: 1 }),
          scale = Math.min(dpi / 72, 3400 / Math.max(unit.width, unit.height)),
          viewport = page.getViewport({ scale });
        mm = 25.4 / 72 / scale;
        c = canvas(viewport.width, viewport.height);
        await page.render({ canvas: c, viewport }).promise;
        page.cleanup();
      } else
        c =
          f.points && JSON.stringify(f.points) !== JSON.stringify(full(f.src))
            ? await warp(f.src, f.points)
            : f.src;
      if (s.trim) c = trim(c);
      if (s.auto && cw > ch !== c.width > c.height && !photo) c = rotate(c, 90);
      c = rotate(c, f.angle);
      const custom = card && s.layout === "Custom";
      const x =
        (custom ? s.x : (W - Math.min(batch.length, cols) * (cw + g) + g) / 2) +
        (i % cols) * (cw + g);
      const y =
        (custom
          ? s.y
          : (H - Math.ceil(batch.length / cols) * (ch + g) + g) / 2) +
        Math.floor(i / cols) * (ch + g);
      if (x < -0.01 || y < -0.01 || x + cw > W + 0.01 || y + ch > H + 0.01)
        throw Error("Position outside paper");
      a.save();
      a.beginPath();
      a.rect(x, y, cw, ch);
      a.clip();
      if (photo) {
        a.fillStyle = s.bg;
        a.fillRect(x, y, cw, ch);
      }
      const factor =
        s.scale === "Fit" || photo
          ? Math.min(cw / c.width, ch / c.height)
          : mm * (s.scale === "Custom" ? s.percent / 100 : 1);
      const dw = card ? cw : c.width * factor,
        dh = card ? ch : c.height * factor;
      if (card) a.filter = "contrast(103%)";
      a.drawImage(c, x + (cw - dw) / 2, y + (ch - dh) / 2, dw, dh);
      a.restore();
      if (photo) {
        a.lineWidth = 0.12;
        a.strokeStyle = "#888";
        a.setLineDash([1, 1]);
        a.strokeRect(x, y, cw, ch);
      }
    }
    if (!s.color) {
      const im = a.getImageData(0, 0, sheet.width, sheet.height),
        d = im.data;
      for (let i = 0; i < d.length; i += 4)
        d[i] =
          d[i + 1] =
          d[i + 2] =
            0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      a.putImageData(im, 0, 0);
    }
    const jpeg = await new Promise<Blob>((resolve, reject) =>
      sheet.toBlob(
        (b) => (b ? resolve(b) : reject(Error("Page too large"))),
        "image/jpeg",
        0.94,
      ),
    );
    bytes += jpeg.size;
    if (bytes > 14000000)
      throw Error(
        "Prepared sheets exceed 14 MB. Split the files into smaller orders.",
      );
    const buf = await jpeg.arrayBuffer();
    result.push(buf);
    const width = (W * 72) / 25.4,
      height = (H * 72) / 25.4;
    pdf
      .addPage([width, height])
      .drawImage(await pdf.embedJpg(buf), { width, height });
  }
  return {
    images: result,
    pdf: new Blob([new Uint8Array(await pdf.save())], {
      type: "application/pdf",
    }),
  };
}
