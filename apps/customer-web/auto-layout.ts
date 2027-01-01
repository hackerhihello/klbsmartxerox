import { initial } from "../../packages/shared";
import {
  detect,
  full,
  type Source,
  type Point,
} from "../../packages/document-processing";

export type Upload = Source & { layout?: "ID card" | "Photo" };
const cardRatio = initial.w / initial.h;
function matchesCard(points: Point[]) {
  const side = (i: number, j: number) =>
    Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]);
  const a = side(0, 1),
    b = side(1, 2),
    c = side(2, 3),
    d = side(3, 0);
  const ratio = Math.max(a + c, b + d) / Math.min(a + c, b + d);
  return (
    Math.abs(ratio - cardRatio) < 0.065 &&
    Math.abs(a - c) < a * 0.18 &&
    Math.abs(b - d) < b * 0.18
  );
}

// Use local hints only. A phone snapshot can be a bill, so a JPEG alone
// must never trigger the four-photo layout.
export async function inferUpload(file: Source): Promise<Upload> {
  const image = file.src;
  if (!image) return file;
  const name = file.name.toLowerCase().replace(/[^a-z0-9]+/g, " ");
  const ratio = image.width / image.height;
  const cardName =
    /\b(id ?card|aadhaar|aadhar|pan ?card|voter ?id|driving licen[cs]e)\b/.test(
      name,
    );
  const photoName =
    /\b(passport( size)? ?(photo|pic)|35 ?x ?45|photo ?35)\b/.test(name);
  const whole = full(image);
  if (cardName) {
    try {
      const points = await detect(image);
      if (points && matchesCard(points))
        return { ...file, layout: "ID card", points, detected: true };
    } catch {
      /* A failed edge scan must not block upload. */
    }
  }
  const aspect = Math.max(ratio, 1 / ratio);
  if (Math.abs(aspect - cardRatio) < (cardName ? 0.065 : 0.009) && !photoName)
    return { ...file, layout: "ID card", points: whole };
  if (
    !cardName &&
    ((photoName && ratio >= 0.6 && ratio <= 1) ||
      Math.abs(ratio - 35 / 45) < 0.003)
  )
    return { ...file, layout: "Photo" };
  return file;
}

export function layoutFor(files: Upload[], fullPage: boolean) {
  const kind = files[0]?.layout;
  if (fullPage || !kind || !files.every((f) => f.layout === kind))
    return initial;
  return kind === "Photo"
    ? { ...initial, kind, color: true, w: 35, h: 45, gap: 3 }
    : { ...initial, kind };
}

// Never reuse an inferred card crop in a full-page or mixed order.
export function sheetsFor(files: Upload[], card: boolean) {
  return files.map((f) =>
    !card && f.layout === "ID card" && f.src
      ? { ...f, points: full(f.src), angle: 0 }
      : f,
  );
}
