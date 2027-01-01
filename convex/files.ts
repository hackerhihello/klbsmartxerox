"use node";
import {
  actionGeneric as action,
  internalActionGeneric as internal,
} from "convex/server";
import { v } from "convex/values";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { PDFDocument, degrees } from "pdf-lib";
import { sizes, initial, quote } from "../packages/shared";
import { api } from "./ref";
const str = v.string(),
  rand = () => randomBytes(32).toString("hex");
export const account = action({
  args: {
    op: str,
    login: str,
    password: str,
    token: v.optional(str),
    info: v.optional(v.any()),
  },
  handler: async (c, a) => {
    const login = a.login.trim().toLowerCase(),
      auth = (x) => c.runMutation(api.core.auth, { login, ...x });
    if (
      !/^(\+?\d{10,15}|[^\s@]+@[^\s@]+\.[^\s@]+)$/.test(login) ||
      login.length > 128 ||
      a.password.length < 10 ||
      Buffer.byteLength(a.password) > 72
    )
      throw Error("Use email or phone and a 10–72 byte password");
    if (a.op === "login") {
      const u = await auth({ op: "lookup" });
      if (!u || u.disabled || !(await bcrypt.compare(a.password, u.hash)))
        throw Error("Invalid credentials");
      const token = rand(),
        admin = await auth({ op: "session", token, hash: u.hash });
      return { token, admin };
    }
    if (
      a.op === "admin" &&
      (!process.env.BOOTSTRAP_KEY || a.token !== process.env.BOOTSTRAP_KEY)
    )
      throw Error("Setup denied");
    const result = await auth({
      op: a.op,
      hash: await bcrypt.hash(a.password, 12),
      token: a.token ?? "",
      info: a.info ?? {},
    });
    if (
      (a.op === "register" || a.op === "create") &&
      a.info?.slug === undefined
    )
      return { slug: result.slug };
    return null;
  },
});
const db = (c, op, args) => c.runMutation(api.core.storage, { op, ...args });
export const submit = action({
  args: {
    slug: str,
    settings: v.any(),
    images: v.array(v.bytes()),
    sourceBytes: v.optional(v.array(v.number())),
    name: str,
    note: v.optional(str),
    method: str,
    price: v.number(),
  },
  handler: async (c, a) => {
    if ((a.note?.length ?? 0) > 500) throw Error("Note exceeds 500 characters");
    const { images, settings: s, slug, ...rest } = a;
    if (
      !s ||
      Object.keys(s).length !== Object.keys(initial).length ||
      Object.keys(initial).some(
        (k) =>
          typeof s[k] !== typeof initial[k] ||
          (typeof s[k] === "string" && s[k].length > 30),
      ) ||
      !["Fit", "Custom", "Actual"].includes(s.scale) ||
      !["Vertical", "Horizontal", "Grid", "Single", "Custom"].includes(
        s.layout,
      ) ||
      !/^#[a-f0-9]{6}$/i.test(s.bg)
    )
      throw Error("Invalid settings");
    quote(s, images.length);
    if (
      !images.length ||
      images.length > 300 ||
      images.reduce((a, b) => a + b.byteLength, 0) > 14000000 ||
      !Object.hasOwn(sizes, s.paper)
    )
      throw Error("Maximum 14 MB of processed sheets");
    await c.runMutation(api.core.gate, {
      slug,
      ...(a.sourceBytes ? { sourceBytes: a.sourceBytes } : {}),
    });
    const pdf = await PDFDocument.create();
    const dims = sizes[s.paper].map((n) => (n * 72) / 25.4);
    if (s.landscape) dims.reverse();
    for (const image of images) {
      if (new Uint8Array(image)[0] !== 255 || new Uint8Array(image)[1] !== 216)
        throw Error("JPEG required");
      const src = sharp(Buffer.from(image), { limitInputPixels: 12000000 });
      const m = await src.metadata();
      if (
        m.format !== "jpeg" ||
        Math.abs(m.width / m.height - dims[0] / dims[1]) > 0.01
      )
        throw Error("Invalid sheet");
      const jpg = await pdf.embedJpg(
        await src.greyscale(!s.color).jpeg({ quality: 96 }).toBuffer(),
      );
      pdf.addPage(dims).drawImage(jpg, { width: dims[0], height: dims[1] });
    }
    const bytes = await pdf.save(),
      blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
    if (blob.size > 14500000) throw Error("Split into smaller orders");
    const storage: any = { bytes: blob.size },
      key = rand();
    try {
      storage.file = await c.storage.store(blob);
      await c.runMutation(api.core.add, {
        slug,
        key,
        settings: s,
        pages: images.length,
        storage,
        ...rest,
      });
      return key;
    } catch (e) {
      if (storage.file) await c.storage.delete(storage.file);
      throw e;
    }
  },
});
export const download = action({
  args: { order: v.id("orders"), token: v.optional(str), key: v.optional(str) },
  handler: async (c, a) => {
    const d = await c.runMutation(api.core.access, a);
    const data = await (await c.storage.get(d.file))!.arrayBuffer();
    if (!d.edit) return data;
    const pdf = await PDFDocument.load(data);
    for (const page of pdf.getPages()) page.setRotation(degrees(d.edit.angle));
    if (d.edit.reverse) {
      const target = await PDFDocument.create();
      for (const p of await target.copyPages(
        pdf,
        pdf.getPageIndices().reverse(),
      ))
        target.addPage(p);
      return new Uint8Array(await target.save()).buffer;
    }
    return new Uint8Array(await pdf.save()).buffer;
  },
});
export const erase = internal(async (c: any, { order }: any) => {
  const d = await db(c, "read", { order });
  if (!d) return;
  try {
    if (d.file && (await c.storage.get(d.file))) await c.storage.delete(d.file);
    await db(c, "done", { order });
  } catch {
    await db(c, "retry", { order });
  }
});
