export const sizes = {
  A4: [210, 297],
  A3: [297, 420],
  A5: [148, 210],
  "4x6": [101.6, 152.4],
};
export const defaults = {
  mono: 2,
  colour: 10,
  duplex: 3,
  card: 5,
  photo: 40,
  A3: 10,
  A5: 2,
  "4x6": 20,
  min: 0,
  bulk: 100,
  discount: 0,
  gst: 0,
};
export const initial = {
  kind: "Document",
  paper: "A4" as keyof typeof sizes,
  color: false,
  duplex: false,
  landscape: false,
  copies: 1,
  n: 1,
  scale: "Fit",
  percent: 100,
  layout: "Vertical",
  w: 85.6,
  h: 53.98,
  gap: 6,
  margin: 8,
  x: 10,
  y: 10,
  count: 4,
  bg: "#ffffff",
  trim: false,
  booklet: false,
  auto: true,
};
export type Settings = typeof initial;
export function quote(s: Settings, pages: number, r = defaults) {
  if (
    !Number.isInteger(pages) ||
    pages < 1 ||
    pages > 300 ||
    !Number.isInteger(s.copies) ||
    s.copies < 1 ||
    s.copies > 100 ||
    !Object.hasOwn(sizes, s.paper) ||
    !["Document", "ID card", "Photo"].includes(s.kind)
  )
    throw Error("Invalid print options");
  const qty = pages * s.copies;
  let rate =
    s.kind === "Photo"
      ? r.photo
      : s.kind === "ID card"
        ? r.card
        : s.color
          ? r.colour
          : s.paper === "A4"
            ? r.mono
            : r[s.paper];
  const base =
    s.duplex && !s.color && s.paper === "A4" && s.kind === "Document"
      ? (Math.floor(pages / 2) * r.duplex + (pages % 2) * rate) * s.copies
      : qty * rate;
  return (
    Math.round(
      Math.max(r.min, base * (qty >= r.bulk ? 1 - r.discount / 100 : 1)) *
        (100 + r.gst),
    ) / 100
  );
}
export function selectPages(input: string, total: number) {
  const pages: number[] = [];
  for (const part of (input.trim() || "1-" + total).split(",")) {
    const m = part.trim().match(/^(\d+)(?:-(\d+))?$/);
    if (!m) throw Error("Use page numbers like 3,1-2");
    const a = +m[1],
      b = +(m[2] || a);
    if (a < 1 || b < a || b > total || pages.length + b - a >= 300)
      throw Error("Check page range (300 page maximum)");
    for (let i = a; i <= b; i++) pages.push(i);
  }
  return pages;
}
export function impose<T>(pages: T[], book: boolean) {
  if (!book) return pages;
  const p: (T | null)[] = [...pages],
    out: (T | null)[] = [];
  while (p.length % 4) p.push(null);
  while (p.length) out.push(p.pop()!, p.shift()!, p.shift()!, p.pop()!);
  return out;
}
export const ttl = 24 * 3600000;
