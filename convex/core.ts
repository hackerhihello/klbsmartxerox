import { checkSources, maxUploadMB } from "../packages/shared/uploads";
import { validUpi, upiHint, logoHint } from "../packages/shared/shop-profile";
import { routing } from "../packages/shared/printers";
import { slugFromName } from "../packages/shared/shop-url";
import {
  queryGeneric as query,
  mutationGeneric as mutation,
  internalMutationGeneric as internal,
} from "convex/server";
import { v } from "convex/values";
import { defaults, quote, ttl } from "../packages/shared";
import { api } from "./ref";
const str = v.string(),
  data = v.any(),
  oid = v.id("orders");
const idx = (c, t, k, x) => c.db.query(t).withIndex(k, (q) => q.eq(k, x));
const one = (c, t, k, x) => idx(c, t, k, x).unique();
function check(b, msg = "Access denied") {
  if (!b) throw Error(msg);
}
async function who(c, token, roles?: string[]) {
  const s = await one(c, "sessions", "key", token);
  check(s && s.expires > Date.now());
  const u = await c.db.get(s.user);
  check(u && !u.disabled);
  if (!roles) {
    check(u.admin);
    return { user: u._id };
  }
  const m = await one(c, "shopMembers", "user", s.user);
  check(m && roles.includes(m.role));
  return m;
}
const team = ["Owner", "Manager", "Staff"],
  boss = ["Owner", "Manager"];
async function limit(c, key, max) {
  const l = await one(c, "limits", "key", key);
  if (!l) return c.db.insert("limits", { key, count: 1, time: Date.now() });
  if (l.time < Date.now() - 60000)
    return c.db.patch(l._id, { count: 1, time: Date.now() });
  check(l.count < max, "Please wait one minute");
  await c.db.patch(l._id, { count: l.count + 1 });
}
const plans = {
  Trial: 0,
  Basic: 299,
  Professional: 599,
  Premium: 999,
  days: 14,
};
const platform = async (c) =>
  (await c.db.query("platform").first())?.data ?? plans;
async function put(c, t, shop, data) {
  const old = await one(c, t, "shop", shop);
  if (old) await c.db.patch(old._id, { data });
  else await c.db.insert(t, { shop, data });
}
export const auth = internal(
  async (c: any, { op, login, hash, token, info }: any) => {
    if (op === "lookup") {
      await limit(c, "login:" + login, 6);
      return one(c, "users", "login", login);
    }
    if (op === "session") {
      const u = await one(c, "users", "login", login);
      check(u && !u.disabled && hash === u.hash);
      await c.db.patch(u._id, { seen: Date.now() });
      await c.db.insert("sessions", {
        user: u._id,
        key: token,
        expires: Date.now() + ttl / 2,
      });
      return u.admin;
    }
    let shop,
      assignedSlug,
      role = "Owner";
    if (op === "staff") {
      shop = (await who(c, token, ["Owner"])).shop;
      check(["Manager", "Staff"].includes(info.role));
      role = info.role;
    } else if (op === "admin") {
      check(
        !(await c.db
          .query("users")
          .filter((q) => q.eq(q.field("admin"), true))
          .first()),
      );
    } else {
      check(op === "register" || op === "create");
      if (op === "create") await who(c, token);
      await limit(c, "signup", 8);
      check(
        typeof info?.name === "string" &&
          info.name.trim() &&
          info.name.length <= 80,
        "Enter a shop name",
      );
      const base = slugFromName(info.name);
      assignedSlug = base;
      // Indexed reads and insert share one transaction, including concurrent registrations.
      for (let i = 2; await one(c, "shops", "slug", assignedSlug); i++) {
        const suffix = "-" + i;
        assignedSlug = base.slice(0, 48 - suffix.length) + suffix;
      }
      shop = await c.db.insert("shops", {
        slug: assignedSlug,
        name: info.name.trim(),
        active: op === "create",
        open: true,
        until: Date.now() + ttl * (await platform(c)).days,
        profile: { address: "", upi: "", logo: "", wait: 10 },
      });
      await put(c, "servicePricing", shop, defaults);
    }
    check(!(await one(c, "users", "login", login)), "Account exists");
    const user = await c.db.insert("users", {
      login,
      hash,
      disabled: false,
      admin: op === "admin",
      seen: 0,
    });
    if (shop) await c.db.insert("shopMembers", { shop, user, role });
    if (assignedSlug) return { slug: assignedSlug };
  },
);
export const logout = mutation({
  args: { token: str },
  handler: async (c, { token }) => {
    const s = await one(c, "sessions", "key", token);
    if (s) await c.db.delete(s._id);
  },
});
const live = (s) => s.active && s.until > Date.now();
async function shopInfo(c, slug) {
  const s = await one(c, "shops", "slug", slug);
  check(s, "Shop not found");
  return {
    ...s,
    uploadMB: s.uploadMB ?? maxUploadMB,
    open: live(s) && s.open,
    rates: (await one(c, "servicePricing", "shop", s._id)).data,
    mode: "Convex",
  };
}
export const storefront = query({
  args: { slug: str },
  handler: (c, { slug }) => shopInfo(c, slug),
});
export const track = query({
  args: { key: str },
  handler: async (c, { key }) => {
    const o = await one(c, "orders", "key", key);
    if (!o) return null;
    const {
      status,
      price,
      pages,
      number,
      paid,
      method,
      deleted,
      settings,
      _creationTime,
    } = o;
    return {
      status,
      price,
      pages,
      number,
      paid,
      method,
      deleted,
      settings,
      _creationTime,
      shop: (await c.db.get(o.shop)).name,
    };
  },
});
function validateUpload(limit: number, sizes?: number[]) {
  // Older clients only accepted 25 MB. Require an updated client for custom limits.
  if (sizes === undefined && limit === maxUploadMB) return;
  checkSources(sizes ?? [], limit);
}
export const gate = internal(async (c: any, { slug, sourceBytes }: any) => {
  const s = await shopInfo(c, slug);
  check(s.open, "Shop closed");
  validateUpload(s.uploadMB, sourceBytes);
  await limit(c, "upload:" + slug, 20);
  return { shop: s._id, mode: s.mode };
});
export const add = internal(
  async (
    c: any,
    {
      slug,
      sourceBytes,
      key,
      settings,
      pages,
      price,
      name,
      note,
      method,
      storage,
    }: any,
  ) => {
    const s = await shopInfo(c, slug),
      shop = s._id;
    validateUpload(s.uploadMB, sourceBytes);
    check(storage.file && !storage.drive, "Convex storage required");
    check(
      s.open && price === quote(settings, pages, s.rates),
      "Price or availability changed",
    );
    check(
      ["Cash", "UPI"].includes(method) &&
        name.length <= 60 &&
        key.length >= 32 &&
        !(await one(c, "orders", "key", key)),
    );
    const number = key.slice(0, 12).toUpperCase();
    const order = await c.db.insert("orders", {
      shop,
      key,
      number,
      name,
      ...(note?.trim() ? { note: note.trim() } : {}),
      settings,
      pages,
      price,
      method,
      status: "Pending",
      paid: false,
      deleted: false,
      expires: Date.now() + ttl,
      printer: "",
    });
    await c.db.insert("documents", { shop, order, ...storage });
    if (name) await c.db.insert("customers", { shop, order, name });
    await c.db.insert("orderItems", { shop, order, pages });
    await c.db.insert("notifications", { shop, order, data: { number } });
    return number;
  },
);
async function expire(c, o) {
  if (o.deleted) return;
  const old = await one(c, "documentDeletionJobs", "order", o._id);
  if (!old)
    await c.db.insert("documentDeletionJobs", {
      shop: o.shop,
      order: o._id,
      time: Date.now(),
      attempts: 0,
      error: "",
    });
  await c.db.patch(o._id, {
    deleted: true,
    ...(["Pending", "Held", "Approved"].includes(o.status)
      ? { status: "Cancelled" }
      : {}),
  });
  if (o.status === "Approved") await c.db.patch(o.job, { status: "Cancelled" });
  await c.scheduler.runAfter(0, api.files.erase, { order: o._id });
}
export const remove = mutation({
  args: { key: str },
  handler: async (c, { key }) => {
    const o = await one(c, "orders", "key", key);
    check(o);
    await expire(c, o);
  },
});
export const dashboard = query({
  args: { token: str },
  handler: async (c: any, { token }) => {
    const { shop, role } = await who(c, token, team);
    const list = (t) => idx(c, t, "shop", shop).order("desc").take(500);
    const s = await c.db.get(shop);
    const members =
      role === "Owner"
        ? await Promise.all(
            (await list("shopMembers")).map(async (m) => ({
              ...m,
              login: (await c.db.get(m.user)).login,
            })),
          )
        : [];
    return {
      role,
      members,
      shop: { ...(await shopInfo(c, s.slug)), open: s.open },
      orders: (await list("orders")).map(({ key, ...o }) => o),
      stations: (await list("printStations")).map(({ key, ...s }) => s),
      printers: await list("printers"),
      support: await list("support"),
    };
  },
});
export const settings = mutation({
  args: { token: str, op: str, value: data },
  handler: async (c: any, { token, op, value: x }) => {
    const { shop, user, role } = await who(
      c,
      token,
      op === "support" ? team : boss,
    );
    if (op === "support" || op === "deleteAccount")
      await c.db.insert("support", {
        shop,
        data: {
          message:
            op === "support"
              ? String(x).slice(0, 1000)
              : "Account deletion requested by " + user,
        },
      });
    else if (op === "profile") {
      const { address, logo, upi, wait } = x.profile;
      check(
        !logo ||
          (/^data:image\/(png|jpeg);base64,/.test(logo) &&
            logo.length < 120000),
        logoHint,
      );
      check(validUpi(upi ?? ""), upiHint);
      await c.db.patch(shop, {
        profile: { address, logo, upi: (upi ?? "").trim(), wait },
        name: x.name,
        open: x.open,
      });
    } else if (op === "rates") {
      for (const k of Object.keys(defaults))
        check(Number.isFinite(x[k]) && x[k] >= 0 && x[k] <= 100000);
      check(x.discount <= 100 && x.gst <= 100);
      await put(c, "servicePricing", shop, x);
    } else if (op === "disable") {
      check(c.db.normalizeId("shopMembers", x));
      const m = await c.db.get(x);
      check(
        role === "Owner" && m.shop === shop && m.role !== "Owner" && m.user,
      );
      await c.db.patch(m.user, { disabled: true });
    } else if (op === "revoke") {
      check(c.db.normalizeId("printStations", x));
      const st = await c.db.get(x);
      check(st.shop === shop && st.routes);
      await c.db.patch(x, { enabled: false });
    } else throw Error("Unknown setting");
  },
});
async function station(c, key) {
  const s = await one(c, "printStations", "key", key);
  check(s?.enabled && live(await c.db.get(s.shop)));
  return s;
}
export const pair = mutation({
  args: { token: str, key: str, name: str },
  handler: async (c, { token, key, name }) => {
    const { shop } = await who(c, token, boss);
    check(key.length >= 32 && !(await one(c, "printStations", "key", key)));
    await c.db.insert("printStations", {
      shop,
      key,
      name,
      enabled: true,
      seen: 0,
      routes: {},
    });
  },
});
export const heartbeat = mutation({
  args: { key: str, printers: v.array(data), routes: data },
  handler: async (c, { key, printers, routes }) => {
    const st = await station(c, key);
    await c.db.patch(st._id, { seen: Date.now(), routes });
    const old = await idx(c, "printers", "station", st._id).collect();
    for (const p of old)
      if (!printers.some((a) => a.name === p.name)) await c.db.delete(p._id);
    for (const p of printers) {
      const prev = old.find((a) => a.name === p.name);
      if (!prev)
        await c.db.insert("printers", {
          shop: st.shop,
          station: st._id,
          name: p.name,
          data: p,
        });
      else if (JSON.stringify(prev.data) !== JSON.stringify(p))
        await c.db.patch(prev._id, { data: p });
    }
  },
});
export const edit = mutation({
  args: {
    order: oid,
    token: str,
    angle: v.number(),
    reverse: v.boolean(),
    duplex: v.boolean(),
  },
  handler: async (c: any, { order, token, angle, reverse, duplex }) => {
    const { shop, user } = await who(c, token, team),
      o = await c.db.get(order);
    check(
      o?.shop === shop &&
        !o.deleted &&
        !o.paid &&
        ["Pending", "Held"].includes(o.status) &&
        [0, 90, 180, 270].includes(angle),
    );
    const before = o.settings.edit?.angle ?? 0;
    const settings = {
      ...o.settings,
      duplex,
      landscape:
        before % 180 === angle % 180
          ? o.settings.landscape
          : !o.settings.landscape,
      edit: { angle, reverse },
    };
    const price = quote(
      settings,
      o.pages,
      (await one(c, "servicePricing", "shop", shop)).data,
    );
    await c.db.patch(order, {
      settings,
      price,
      status: "Held",
      printRevision: (o.printRevision ?? 0) + 1,
    });
    await c.db.insert("auditLogs", {
      order,
      shop,
      data: { order, user, op: "Layout edited", price },
    });
  },
});
export const command = mutation({
  args: {
    token: str,
    order: oid,
    op: str,
    revision: v.optional(v.number()),
    printer: v.optional(v.id("printers")),
  },
  handler: async (c: any, { token, order, op, printer, revision }) => {
    const { shop, user } = await who(c, token, team),
      o = await c.db.get(order);
    check(o?.shop === shop);
    const ready = ["Pending", "Held"].includes(o.status);
    if (op === "Paid") {
      check(!["Rejected", "Cancelled"].includes(o.status));
      check(!o.paid);
      await c.db.patch(order, { paid: true });
      await c.db.insert("payments", {
        shop,
        order,
        amount: o.price,
        method: o.method,
      });
    } else if (["Approve", "Reprint", "Manual", "ManualRetry"].includes(op)) {
      check(
        !o.deleted &&
          o.expires > Date.now() &&
          live(await c.db.get(shop)) &&
          (op === "Approve" || op === "Manual"
            ? ready
            : ["Uncertain", "Failed", "Sent"].includes(o.status)),
        "Order cannot be printed",
      );
      const printRevision = (o.printRevision ?? 0) + 1;
      if (revision !== undefined || op.startsWith("Manual"))
        check(
          revision === printRevision - 1,
          "Order changed. Review it again before printing.",
        );
      if (op.startsWith("Manual")) {
        await c.db.patch(order, {
          printRevision,
          job: undefined,
          status: "Uncertain",
          printer: "Manual print",
        });
      } else {
        const stations = await idx(c, "printStations", "shop", shop).collect();
        const ps = await idx(c, "printers", "shop", shop).collect();
        const { target: p, reason } = routing(
          stations,
          ps,
          o.settings,
          printer,
          Date.now(),
        );
        check(p, reason);
        const job = await c.db.insert("printJobs", {
          shop,
          order,
          printer: p.name,
          station: p.station,
          status: "Approved",
          updated: Date.now(),
        });
        await c.db.patch(order, {
          printRevision,
          job,
          status: "Approved",
          printer: p.name,
        });
      }
    } else {
      check(
        (ready && ["Held", "Rejected", "Cancelled"].includes(op)) ||
          (o.status === "Approved" && op === "Cancelled") ||
          (["Sent", "Uncertain", "Failed"].includes(o.status) &&
            ["Completed", "Cancelled"].includes(op)),
      );
      if (o.job) await c.db.patch(o.job, { status: op });
      await c.db.patch(order, { status: op });
      if (op !== "Held") await expire(c, { ...o, status: op });
    }
    await c.db.insert("auditLogs", { order, shop, data: { user, order, op } });
  },
});
export const queue = query({
  args: { key: str },
  handler: async (c, { key }) => {
    const s = await station(c, key);
    return (
      await c.db
        .query("printJobs")
        .withIndex("station", (q) =>
          (q.eq("station", s._id) as any).eq("status", "Approved"),
        )
        .take(20)
    ).map((j) => j._id);
  },
});
export const job = mutation({
  args: { key: str, id: v.id("printJobs"), status: str },
  handler: async (c: any, { key, id, status }) => {
    const s = await station(c, key),
      j = await c.db.get(id);
    check(j?.station === s._id);
    const o = await c.db.get(j.order);
    if (status === "Printing") {
      if (
        j.status !== "Approved" ||
        o.job !== id ||
        o.deleted ||
        o.expires < Date.now()
      )
        return null;
    } else
      check(
        j.status === "Printing" &&
          ["Failed", "Sent", "Uncertain"].includes(status) &&
          o.job === id,
      );
    await c.db.patch(id, { status, updated: Date.now() });
    await c.db.patch(o._id, { status });
    return {
      order: o._id,
      settings: o.settings,
      printer: j.printer,
      number: o.number,
    };
  },
});
export const access = internal(async (c: any, { token, key, order }: any) => {
  const o = await c.db.get(order);
  check(o && !o.deleted && o.expires > Date.now(), "Document expired");
  if (key) {
    const s = await station(c, key),
      j = await c.db.get(o.job);
    check(j.station === s._id && j.status === "Printing" && !j.fetched);
    await c.db.patch(o.job, { fetched: true });
  } else check((await who(c, token, team)).shop === o.shop);
  await c.db.insert("auditLogs", {
    order,
    shop: o.shop,
    data: { order, op: key ? "Print download" : "Preview" },
  });
  return {
    ...(await one(c, "documents", "order", order)),
    edit: o.settings.edit ?? null,
  };
});
export const admin = query({
  args: { token: str },
  handler: async (c: any, { token }) => {
    await who(c, token);
    const list = (t) => c.db.query(t).order("desc").take(1000);
    return {
      plans: await platform(c),
      shops: await list("shops"),
      users: (await list("users")).map(({ hash, ...u }) => u),
      members: await list("shopMembers"),
      orders: (await list("orders")).length,
      stations: (await list("printStations")).map(({ key, ...s }) => s),
      bytes: (await list("documents")).reduce((a, d) => a + d.bytes, 0),
      support: await list("support"),
      subs: await list("subscriptions"),
    };
  },
});
export const manage = mutation({
  args: { token: str, op: str, id: v.optional(str), value: data },
  handler: async (c: any, { token, op, id, value }) => {
    const admin = await who(c, token);
    if (op === "uploadLimit") {
      check(c.db.normalizeId("shops", id));
      check(
        Number.isSafeInteger(value) && value >= 1 && value <= maxUploadMB,
        "Enter a whole number from 1 to 100 MB",
      );
      await c.db.patch(id, { uploadMB: value });
    } else if (op === "plans") {
      for (const k of Object.keys(plans))
        check(Number.isFinite(value[k]) && value[k] >= 0);
      const old = await c.db.query("platform").first();
      if (old) await c.db.patch(old._id, { data: value });
      else await c.db.insert("platform", { data: value });
    } else if (op === "active" || op === "plan") {
      check(c.db.normalizeId("shops", id));
      if (op === "active") await c.db.patch(id, { active: !!value });
      else {
        const current = await c.db.get(id);
        check(
          current &&
            value?.confirmed === true &&
            current.until === value.expectedUntil,
          "Subscription changed or already saved. Review the current expiry before continuing.",
        );
        const p = await platform(c);
        const extension = value.plan === "Extension";
        check(
          extension ||
            (Object.hasOwn(plans, value.plan) && value.plan !== "days"),
          "Select a plan",
        );
        const days = extension
          ? value.days
          : value.plan === "Trial"
            ? p.days
            : 30;
        const amount = extension ? 0 : p[value.plan];
        check(
          Number.isSafeInteger(days) &&
            days > 0 &&
            days === value.days &&
            amount === value.amount &&
            (amount === 0 || value.paid === true),
          "Review the current plan price, days and payment before saving.",
        );
        const until = Math.max(current.until, Date.now()) + days * ttl;
        check(
          Number.isSafeInteger(until) && until <= 8640000000000000,
          "Invalid expiry",
        );
        await c.db.patch(id, { until });
        await c.db.insert("subscriptions", {
          shop: id,
          data: {
            plan: value.plan,
            amount,
            days,
            previousUntil: current.until,
            until,
            recordedBy: admin._id,
          },
        });
        return until;
      }
    } else if (op === "disable") {
      check(c.db.normalizeId("users", id) && !(await c.db.get(id)).admin);
      await c.db.patch(id, { disabled: !!value });
    } else if (op === "close") {
      check(c.db.normalizeId("support", id));
      await c.db.delete(id);
    }
  },
});
export const cleanup = internal(async (c: any) => {
  const now = Date.now();
  for (const o of await c.db
    .query("orders")
    .withIndex("expires", (q) => q.eq("deleted", false).lt("expires", now))
    .take(25))
    await expire(c, o);
  for (const d of await c.db
    .query("documentDeletionJobs")
    .withIndex("time", (q) => q.lt("time", now))
    .take(25))
    await c.scheduler.runAfter(0, api.files.erase, { order: d.order });
  for (const j of await c.db
    .query("printJobs")
    .withIndex("state", (q) =>
      q.eq("status", "Printing").lt("updated", now - 300000),
    )
    .take(50)) {
    await c.db.patch(j._id, { status: "Uncertain" });
    await c.db.patch(j.order, { status: "Uncertain" });
  }
  for (const [t, k] of [
    ["sessions", "expires"],
    ["limits", "time"],
  ])
    for (const d of await c.db
      .query(t)
      .withIndex(k, (q) => q.lt(k, now - 60000))
      .take(100))
      await c.db.delete(d._id);
});
export const storage = internal(async (c: any, { op, order }: any) => {
  const d = await one(c, "documents", "order", order),
    j = await one(c, "documentDeletionJobs", "order", order);
  if (!j) return null;
  if (op === "read") return d;
  if (op === "done") {
    if (d) await c.db.delete(d._id);
    await c.db.delete(j._id);
  } else
    await c.db.patch(j._id, {
      attempts: j.attempts + 1,
      error: "Deletion failed",
      time: Date.now() + Math.min(3600000, 60000 * 2 ** j.attempts),
    });
});

// Keep the file deletion queue independent so failed storage operations
// can still retry after the related order has left the dashboard.
export const purgeOrders = internal({
  args: { cutoff: v.optional(v.number()) },
  handler: async (c: any, { cutoff }) => {
    const before = Math.min(cutoff ?? Infinity, Date.now() - 7 * ttl);
    const orders = await c.db
      .query("orders")
      .withIndex("by_creation_time", (q) => q.lt("_creationTime", before))
      .take(15);
    let again = orders.length === 15;
    for (const o of orders) {
      if (!o.deleted) await expire(c, o);
      let remaining = false;
      for (const table of [
        "auditLogs",
        "printJobs",
        "payments",
        "customers",
        "notifications",
        "orderItems",
      ]) {
        const rows = await idx(c, table, "order", o._id).take(32);
        for (const row of rows) {
          check(row.shop === o.shop);
          await c.db.delete(row._id);
        }
        if (rows.length === 32) remaining = true;
      }
      if (remaining) again = true;
      else await c.db.delete(o._id);
    }
    if (again)
      await c.scheduler.runAfter(0, api.core.purgeOrders, { cutoff: before });
  },
});
