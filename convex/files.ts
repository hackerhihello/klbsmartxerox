"use node";
import {
  actionGeneric as action,
  internalActionGeneric as internal,
} from "convex/server";
import { v } from "convex/values";
import bcrypt from "bcryptjs";
import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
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
    await auth({
      op: a.op,
      hash: await bcrypt.hash(a.password, 12),
      token: a.token ?? "",
      info: a.info ?? {},
    });
    return null;
  },
});
const env = process.env,
  redirect = () => env.CONVEX_SITE_URL + "/drive";
const db = (c, op, args) => c.runMutation(api.core.storage, { op, ...args });
function seal(text: string, open = false) {
  const key = Buffer.from(env.DRIVE_KEY || "", "base64");
  if (open) {
    const bytes = Buffer.from(text, "base64"),
      d = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
    d.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([d.update(bytes.subarray(28)), d.final()]).toString();
  }
  const iv = randomBytes(12),
    e = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([e.update(text), e.final()]);
  return Buffer.concat([iv, e.getAuthTag(), enc]).toString("base64");
}
async function oauth(fields) {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID!,
      client_secret: env.GOOGLE_CLIENT_SECRET!,
      ...fields,
    }),
  });
  if (!r.ok) throw Error("Reconnect Google Drive");
  return r.json();
}
async function drive(access, path, options: any = {}, upload = false) {
  const r = await fetch(
    "https://www.googleapis.com/" +
      (upload ? "upload/" : "") +
      "drive/v3/" +
      path,
    {
      ...options,
      headers: { Authorization: "Bearer " + access, ...options.headers },
    },
  );
  if (!r.ok && !(options.method === "DELETE" && r.status === 404))
    throw Error("Drive request failed. Check storage quota and reconnect.");
  return r;
}
async function connection(c, shop) {
  const d = await db(c, "connection", { shop });
  if (!d) throw Error("Drive unavailable");
  const { access_token } = await oauth({
    refresh_token: seal(d.refresh, true),
    grant_type: "refresh_token",
  });
  return { ...d, access: access_token };
}
export const google = action({
  args: { token: str, disconnect: v.boolean() },
  handler: async (c, { token, disconnect }) => {
    if (disconnect) {
      const old = await db(c, "disconnect", { token });
      if (old)
        await fetch("https://oauth2.googleapis.com/revoke", {
          method: "POST",
          body: new URLSearchParams({ token: seal(old.refresh, true) }),
        });
      return "";
    }
    if (!env.GOOGLE_CLIENT_ID || !env.DRIVE_KEY)
      throw Error("Configure Drive credentials first");
    const key = rand();
    await db(c, "begin", { token, key });
    return (
      "https://accounts.google.com/o/oauth2/v2/auth?" +
      new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID,
        redirect_uri: redirect(),
        scope: "https://www.googleapis.com/auth/drive.file",
        access_type: "offline",
        prompt: "consent",
        response_type: "code",
        state: key,
      })
    );
  },
});
export const callback = internal(async (c: any, { key, code }: any) => {
  const shop = await db(c, "redeem", { key }),
    g = await oauth({
      code,
      redirect_uri: redirect(),
      grant_type: "authorization_code",
    });
  const old = await db(c, "connection", { shop });
  const about = await (
    await drive(g.access_token, "about?fields=user(permissionId),storageQuota")
  ).json();
  if (old && old.account !== about.user.permissionId)
    throw Error("Disconnect previous account first");
  const folder = async (name, parent?) =>
    (
      await (
        await drive(g.access_token, "files", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            mimeType: "application/vnd.google-apps.folder",
            parents: parent ? [parent] : undefined,
          }),
        })
      ).json()
    ).id;
  const root = old?.root ?? (await folder("KLB Smart Xerox")),
    folders = old?.folders ?? {};
  for (const name of ["Pending", "Approved", "Printing", "Temporary"])
    folders[name] ??= await folder(name, root);
  await db(c, "save", {
    shop,
    value: {
      root,
      folders,
      account: about.user.permissionId,
      refresh: seal(g.refresh_token),
      quota: about.storageQuota,
    },
  });
});
export const submit = action({
  args: {
    slug: str,
    settings: v.any(),
    images: v.array(v.bytes()),
    name: str,
    method: str,
    price: v.number(),
  },
  handler: async (c, a) => {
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
    const { shop, mode } = await c.runMutation(api.core.gate, { slug });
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
    let access;
    try {
      if (mode === "Drive") {
        const d = await connection(c, shop);
        access = d.access;
        const b = rand(),
          body = new Blob([
            "--" +
              b +
              "\r\nContent-Type: application/json\r\n\r\n" +
              JSON.stringify({
                name: rand() + ".pdf",
                parents: [d.folders.Pending],
              }) +
              "\r\n--" +
              b +
              "\r\nContent-Type: application/pdf\r\n\r\n",
            blob,
            "\r\n--" + b + "--",
          ]);
        storage.drive = (
          await (
            await drive(
              access,
              "files?uploadType=multipart",
              {
                method: "POST",
                headers: { "Content-Type": "multipart/related; boundary=" + b },
                body,
              },
              true,
            )
          ).json()
        ).id;
      } else storage.file = await c.storage.store(blob);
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
      if (storage.drive)
        await drive(access, "files/" + storage.drive, { method: "DELETE" });
      throw e;
    }
  },
});
export const download = action({
  args: { order: v.id("orders"), token: v.optional(str), key: v.optional(str) },
  handler: async (c, a) => {
    const d = await c.runMutation(api.core.access, a);
    const data = d.file
      ? await (await c.storage.get(d.file))!.arrayBuffer()
      : await (
          await drive(
            (await connection(c, d.shop)).access,
            "files/" + d.drive + "?alt=media",
          )
        ).arrayBuffer();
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
    if (d.drive)
      await drive((await connection(c, d.shop)).access, "files/" + d.drive, {
        method: "DELETE",
      });
    await db(c, "done", { order });
  } catch {
    await db(c, "retry", { order });
  }
});
