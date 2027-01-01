import { defineSchema, defineTable as t } from "convex/server";
import { v } from "convex/values";
const str = v.string(),
  num = v.number(),
  data = v.any(),
  shop = v.id("shops"),
  user = v.id("users"),
  order = v.id("orders"),
  station = v.id("printStations");
const scoped = () => t({ shop, data }).index("shop", ["shop"]);
export default defineSchema({
  users: t({
    login: str,
    hash: str,
    admin: v.boolean(),
    disabled: v.boolean(),
    seen: num,
  }).index("login", ["login"]),
  sessions: t({ user, key: str, expires: num })
    .index("key", ["key"])
    .index("expires", ["expires"]),
  limits: t({ key: str, time: num, count: num })
    .index("key", ["key"])
    .index("time", ["time"]),
  shops: t({
    uploadMB: v.optional(num),
    slug: str,
    name: str,
    active: v.boolean(),
    open: v.boolean(),
    until: num,
    profile: data,
  }).index("slug", ["slug"]),
  shopMembers: t({ shop, user, role: str })
    .index("user", ["user"])
    .index("shop", ["shop"]),
  customers: t({ shop, order, name: str })
    .index("order", ["order"])
    .index("shop", ["shop"]),
  orders: t({
    shop,
    number: str,
    key: str,
    name: str,
    note: v.optional(str),
    status: str,
    settings: data,
    pages: num,
    price: num,
    paid: v.boolean(),
    method: str,
    expires: num,
    deleted: v.boolean(),
    printer: str,
    printRevision: v.optional(num),
    job: v.optional(v.id("printJobs")),
  })
    .index("shop", ["shop"])
    .index("key", ["key"])
    .index("expires", ["deleted", "expires"]),
  orderItems: t({ shop, order, pages: num }).index("order", ["order"]),
  documents: t({
    shop,
    order,
    file: v.id("_storage"),
    bytes: num,
  })
    .index("order", ["order"])
    .index("shop", ["shop"]),
  printJobs: t({
    shop,
    order,
    station,
    printer: str,
    status: str,
    fetched: v.optional(v.boolean()),
    updated: num,
  })
    .index("order", ["order"])
    .index("state", ["status", "updated"])
    .index("station", ["station", "status"])
    .index("shop", ["shop"]),
  printers: t({ shop, station, name: str, data })
    .index("station", ["station"])
    .index("shop", ["shop"]),
  printStations: t({
    shop,
    key: str,
    name: str,
    seen: num,
    routes: data,
    enabled: v.boolean(),
  })
    .index("key", ["key"])
    .index("shop", ["shop"]),
  servicePricing: scoped(),
  payments: t({ shop, order, amount: num, method: str })
    .index("shop", ["shop"])
    .index("order", ["order"]),
  subscriptions: scoped(),
  notifications: t({ shop, order, data })
    .index("order", ["order"])
    .index("shop", ["shop"]),
  auditLogs: t({ shop, order, data })
    .index("order", ["order"])
    .index("shop", ["shop"]),
  shopSettings: scoped(),
  documentDeletionJobs: t({ shop, order, time: num, attempts: num, error: str })
    .index("time", ["time"])
    .index("order", ["order"]),
  platform: t({ data }),
  support: scoped(),
});
