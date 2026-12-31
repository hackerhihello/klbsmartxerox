import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

type Bill = {
  shop: string;
  number: string;
  _creationTime: number;
  method: string;
  paid: boolean;
  price: number;
  pages: number;
  status?: string;
  settings: {
    kind: string;
    paper: string;
    color: boolean;
    duplex: boolean;
    copies: number;
  };
};

const ink = rgb(0.063, 0.137, 0.255),
  slate = rgb(0.32, 0.39, 0.48),
  orange = rgb(1, 0.43, 0.14),
  white = rgb(1, 1, 1),
  line = rgb(0.84, 0.88, 0.92),
  green = rgb(0.02, 0.4, 0.29);

export async function billingPdf(o: Bill) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([420, 490]);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const closed = ["Cancelled", "Rejected"].includes(o.status ?? "");
  const title = closed ? "Order summary" : o.paid ? "Receipt" : "Bill";
  doc.setTitle(o.shop + " - " + title + " " + o.number);
  doc.setAuthor(o.shop);
  const rect = (x, y, width, height, color) =>
    page.drawRectangle({ x, y: 490 - y - height, width, height, color });
  const text = (
    value: string,
    x: number,
    y: number,
    size = 10,
    strong = false,
    color = ink,
    right = false,
    max = 360,
  ) => {
    const font = strong ? bold : regular;
    const width = font.widthOfTextAtSize(value, size);
    size *= Math.min(1, max / width);
    page.drawText(value, {
      x: right ? x - font.widthOfTextAtSize(value, size) : x,
      y: 490 - y,
      size,
      font,
      color,
    });
  };
  const label = (s, x, y, right = false) =>
    text(s, x, y, 8, true, slate, right);
  const money = (
    amount: number,
    y: number,
    size: number,
    color = ink,
    end = 390,
    max = 135,
  ) => {
    const value = amount.toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    size = Math.min(size, max / (bold.widthOfTextAtSize(value, 1) + 0.7));
    text(value, end, y, size, true, color, true);
    // Standard PDF fonts lack the rupee glyph. Draw it as a scalable outline.
    page.drawSvgPath(
      "M0 0H59L53 10H38Q43 14 44 20H59L53 30H44Q41 50 17 53L51 91H34L0 52V44H9Q27 44 30 30H0L6 20H29Q25 10 10 10H0Z",
      {
        x: end - bold.widthOfTextAtSize(value, size) - size * 0.57,
        y: 490 - y + size * 0.72,
        scale: size / 126,
        color,
      },
    );
  };
  rect(0, 0, 420, 5, ink);
  rect(0, 0, 100, 5, orange);
  const mark = (path, color) =>
    page.drawSvgPath(path, { x: 30, y: 461, scale: 0.75, color });
  mark("M15 0H41Q56 0 56 15V41Q56 56 41 56H15Q0 56 0 41V15Q0 0 15 0Z", ink);
  mark("M12 13h9v30h-9zm11 14L35 13h11L32 28l14 15H35L23 30z", white);
  mark("M30 27l9-10h9L37 29l11 11h-9L30 30z", orange);
  const name = o.shop.replace(/\s+/g, " ").trim() || "KLB Smart Xerox";
  if (/^[\x20-\x7e]+$/.test(name) && bold.widthOfTextAtSize(name, 13) < 172) {
    text(name, 83, 49, 19, true, ink, false, 172);
  } else {
    // Let the browser shape local scripts, including Kannada and Hindi.
    const canvas = document.createElement("canvas");
    canvas.width = 1032;
    canvas.height = 216;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#102341";
    ctx.font = "bold 108px sans-serif";
    ctx.textBaseline = "middle";
    ctx.fillText(name, 0, 108, 1032);
    const logo = await doc.embedPng(canvas.toDataURL("image/png"));
    page.drawImage(logo, { x: 83, y: 430, width: 172, height: 36 });
  }
  label("KLB SMART XEROX", 83, 65);
  text(title, 390, 48, 21, true, ink, true, 128);
  const status = closed
    ? o.status!.toUpperCase()
    : o.paid
      ? "PAID"
      : "PAYMENT DUE";
  const badge = bold.widthOfTextAtSize(status, 8) + 22;
  rect(
    390 - badge,
    55,
    badge,
    17,
    o.paid && !closed ? rgb(0.87, 0.97, 0.93) : rgb(1, 0.94, 0.88),
  );
  text(
    status,
    379,
    66.5,
    8,
    true,
    o.paid && !closed ? green : rgb(0.64, 0.26, 0.04),
    true,
  );
  rect(30, 92, 360, 0.8, line);
  label("ORDER NO.", 30, 116);
  label("ORDER DATE", 158, 116);
  label("PAYMENT METHOD", 390, 116, true);
  text(o.number, 30, 134, 10.5, true);
  const when = new Date(o._creationTime),
    timeZone = "Asia/Kolkata";
  text(
    when.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone,
    }),
    158,
    134,
    10.5,
    true,
  );
  text(
    when
      .toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit",
        timeZone,
      })
      .replace(/\s/g, " ") + " IST",
    158,
    148,
    8.5,
    false,
    slate,
  );
  text(o.method, 390, 134, 10.5, true, ink, true);
  rect(30, 170, 360, 29, ink);
  for (const [name, x] of [
    ["SERVICE", 41],
    ["SIDES", 216],
    ["COPIES", 276],
    ["AMOUNT", 379],
  ] as const)
    text(name, x, 188, 8.5, true, white, x !== 41);
  const s = o.settings;
  text(s.kind + " printing", 41, 221, 11, true);
  text(
    [
      s.paper,
      s.color ? "Colour" : "Black & white",
      s.duplex ? "Double-sided" : "Single-sided",
    ].join(" · "),
    41,
    238,
    9,
    false,
    slate,
    false,
    143,
  );
  text(String(o.pages), 216, 221, 11, false, ink, true);
  text(String(s.copies), 276, 221, 11, false, ink, true);
  money(o.price, 221, 11, ink, 379, 91);
  rect(30, 256, 360, 0.8, line);
  text("Order total", 30, 283, 11, true);
  money(o.price, 283, 13);
  text("Includes applicable tax", 30, 298, 9, false, slate);
  text(
    o.paid && !closed ? "Balance due" : "Amount paid",
    30,
    324,
    10,
    false,
    slate,
  );
  money(o.paid && closed ? o.price : 0, 324, 11);
  rect(30, 344, 360, 49, rgb(0.94, 0.96, 0.99));
  rect(30, 344, 3, 49, orange);
  text(
    closed ? "Order status" : o.paid ? "Amount paid" : "Balance due",
    44,
    374,
    13,
    true,
  );
  if (closed) text(o.status!, 377, 374, 13, true, ink, true);
  else money(o.price, 375, 19, o.paid ? green : ink, 377);
  rect(30, 414, 360, 0.8, line);
  text("Thank you for choosing us!", 30, 441, 12, true);
  text(
    "Please keep your order number for any questions about this bill.",
    30,
    458,
    9,
    false,
    slate,
  );
  return doc.save();
}
