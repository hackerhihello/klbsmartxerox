import { expect, test } from "vitest";
import { convexTest } from "convex-test";
import schema from "../convex/schema";
import { api } from "../convex/ref";
import { quote, initial, selectPages, impose } from "../packages/shared";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
const modules = import.meta.glob("../convex/**/*.ts");
test("first administrator requires setup and can sign in after key removal", async () => {
  const t = convexTest(schema, {
    ...modules,
    "../convex/_generated/api.ts": async () => ({}),
  });
  const { vi } = await import("vitest");
  const login = "admin@example.test",
    password = crypto.randomUUID();
  const token = crypto.randomUUID();
  const credentials = { login, password };
  const signIn = () =>
    t.action(api.files.account, { op: "login", ...credentials });
  const setup = () =>
    t.action(api.files.account, { op: "admin", token, ...credentials });
  try {
    vi.stubEnv("BOOTSTRAP_KEY", undefined);
    await expect(signIn()).rejects.toThrow("Invalid credentials");
    await expect(setup()).rejects.toThrow("Setup denied");
    vi.stubEnv("BOOTSTRAP_KEY", token);
    await setup();
    await expect(
      t.action(api.files.account, {
        op: "admin",
        token,
        login: "second@example.test",
        password,
      }),
    ).rejects.toThrow("Access denied");
    vi.stubEnv("BOOTSTRAP_KEY", undefined);
    const session = await signIn();
    expect(session.admin).toBe(true);
    const panel = await t.query(api.core.admin, { token: session.token });
    expect(panel.users).toHaveLength(1);
    await t.mutation(api.core.logout, { token: session.token });
  } finally {
    vi.unstubAllEnvs();
  }
}, 30000);
test("pricing, ordered ranges and booklet", () => {
  expect(quote({ ...initial, duplex: true, copies: 2 }, 3)).toBe(10);
  expect(selectPages("4,2-3", 4)).toEqual([4, 2, 3]);
  expect(() => selectPages("0", 5)).toThrow();
  expect(impose([1, 2, 3, 4], true)).toEqual([4, 1, 2, 3]);
});
async function orderFixture() {
  const t = convexTest(schema, {
    ...modules,
    "../convex/_generated/api.ts": async () => ({}),
  });
  const { core, files } = api;
  const key = "station".repeat(8),
    slug = "sample";
  const owner = async (slug: string) => {
    const login = slug + "@example.test",
      password = crypto.randomUUID();
    await t.action(files.account, {
      op: "register",
      login,
      password,
      info: { slug, name: slug },
    });
    const { token } = await t.action(files.account, {
      op: "login",
      login,
      password,
    });
    await t.run(async (c) => {
      const s = await c.db
        .query("shops")
        .withIndex("slug", (q) => q.eq("slug", slug))
        .unique();
      await c.db.patch(s!._id, { active: true });
    });
    return token;
  };
  const token = await owner(slug),
    other = await owner("other");
  const jpeg = await sharp({
    create: { width: 210, height: 297, channels: 3, background: "white" },
  })
    .jpeg()
    .toBuffer();
  const request = {
    slug,
    settings: initial,
    price: 2,
    images: [new Uint8Array(jpeg).buffer],
    name: "",
    method: "UPI",
  };
  return { t, core, files, token, other, key, request };
}
test("private order from guest to atomic claim, manual completion and deletion", async () => {
  const { t, core, files, token, other, key, request } = await orderFixture();
  await t.mutation(core.pair, { token, key, name: "Test station" });
  await t.mutation(core.heartbeat, {
    key,
    printers: [{ name: "Lab" }],
    routes: { mono: "Lab" },
  });
  await expect(
    t.action(files.submit, { ...request, price: 1 }),
  ).rejects.toThrow();
  await expect(
    t.action(files.submit, {
      ...request,
      settings: { ...initial, extra: "bad" },
    }),
  ).rejects.toThrow();
  await expect(
    t.action(files.submit, { ...request, images: [new ArrayBuffer(50)] }),
  ).rejects.toThrow();
  const guest = await t.action(files.submit, request);
  expect((await t.query(core.track, { key: guest })).paid).toBe(false);
  const order = (await t.query(core.dashboard, { token })).orders[0]._id;
  expect(await t.query(core.queue, { key })).toEqual([]);
  await expect(
    t.action(files.download, { token: other, order }),
  ).rejects.toThrow();
  await expect(
    t.mutation(core.command, { token: other, order, op: "Approve" }),
  ).rejects.toThrow();
  await t.mutation(core.edit, {
    token,
    order,
    angle: 90,
    reverse: true,
    duplex: false,
  });
  expect(
    (await PDFDocument.load(await t.action(files.download, { order, token })))
      .getPage(0)
      .getRotation().angle,
  ).toBe(90);
  await t.mutation(core.command, { token, order, op: "Approve" });
  await expect(
    t.mutation(core.command, { token, order, op: "Approve" }),
  ).rejects.toThrow();
  const [id] = await t.query(core.queue, { key });
  const claim = () => t.mutation(core.job, { key, id, status: "Printing" });
  expect((await Promise.all([claim(), claim()])).filter(Boolean)).toHaveLength(
    1,
  );
  expect(
    (
      await PDFDocument.load(await t.action(files.download, { order, key }))
    ).getPageCount(),
  ).toBe(1);
  await expect(t.action(files.download, { order, key })).rejects.toThrow();
  await t.mutation(core.job, { key, id, status: "Sent" });
  expect((await t.query(core.track, { key: guest })).status).toBe("Sent");
  await t.mutation(core.command, { token, order, op: "Paid" });
  await expect(
    t.mutation(core.command, { token, order, op: "Paid" }),
  ).rejects.toThrow();
  await t.mutation(core.command, { token, order, op: "Completed" });
  await expect(t.action(files.download, { order, token })).rejects.toThrow();
  await new Promise((r) => setTimeout(r, 150));
  expect(await t.run((c) => c.db.query("documents").collect())).toHaveLength(0);
  const guest2 = await t.action(files.submit, request);
  const order2 = (await t.query(core.dashboard, { token })).orders[0]._id;
  await t.mutation(core.command, { token, order: order2, op: "Approve" });
  const [id2] = await t.query(core.queue, { key });
  await t.mutation(core.job, { id: id2, key, status: "Printing" });
  await t.run((c) => c.db.patch(id2, { updated: Date.now() - 400000 }));
  await t.mutation(core.cleanup, {});
  expect((await t.query(core.track, { key: guest2 })).status).toBe("Uncertain");
  expect(await t.query(core.queue, { key })).toEqual([]);
  await t.mutation(core.command, { token, order: order2, op: "Reprint" });
  const [retry] = await t.query(core.queue, { key });
  expect(retry).not.toBe(id2);
  await t.mutation(core.remove, { key: guest2 });
  expect(await t.query(core.queue, { key })).toEqual([]);
  await expect(
    t.action(files.download, { token, order: order2 }),
  ).rejects.toThrow();
  await t.mutation(core.logout, { token });
  await expect(t.query(core.dashboard, { token })).rejects.toThrow();
}, 60000);

test("daily cleanup removes only expired orders and their dependent data", async () => {
  const t = convexTest(schema, {
    ...modules,
    "../convex/_generated/api.ts": async () => ({}),
  });
  const { vi } = await import("vitest");
  vi.useFakeTimers();
  try {
    const day = 86400000,
      now = Date.now();
    vi.setSystemTime(now - 8 * day);
    const shop = await t.run((c) =>
      c.db.insert("shops", {
        name: "Pilot",
        slug: "pilot",
        active: true,
        open: true,
        until: now + day,
        profile: {},
      }),
    );
    const station = await t.run((c) =>
      c.db.insert("printStations", {
        shop,
        key: "test",
        name: "Lab",
        seen: now,
        routes: {},
        enabled: true,
      }),
    );
    const create = async (key: string) =>
      t.run(async (c) => {
        const order = await c.db.insert("orders", {
          shop,
          number: key,
          key,
          name: "sample",
          status: "Completed",
          settings: initial,
          pages: 1,
          price: 2,
          paid: true,
          method: "Cash",
          expires: Date.now() + day,
          deleted: true,
          printer: "Lab",
        });
        await c.db.insert("orderItems", { shop, order, pages: 1 });
        await c.db.insert("customers", { shop, order, name: "Sample" });
        await c.db.insert("payments", {
          shop,
          order,
          amount: 2,
          method: "Cash",
        });
        await c.db.insert("printJobs", {
          shop,
          station,
          order,
          status: "Completed",
          printer: "Lab",
          updated: Date.now(),
        });
        await c.db.insert("notifications", {
          shop,
          order,
          data: { number: key },
        });
        await c.db.insert("auditLogs", {
          shop,
          order,
          data: { op: "Completed" },
        });
        return order;
      });
    const old = await create("old");
    vi.setSystemTime(now - 6 * day);
    const recent = await create("recent");
    vi.setSystemTime(now);
    await t.mutation(api.core.purgeOrders, {});
    await t.mutation(api.core.purgeOrders, {});
    await t.run(async (c) => {
      expect(await c.db.get(old)).toBeNull();
      expect(await c.db.get(recent)).toBeTruthy();
      expect(await c.db.get(shop)).toBeTruthy();
      expect(await c.db.get(station)).toBeTruthy();
      for (const table of [
        "orderItems",
        "customers",
        "payments",
        "printJobs",
        "notifications",
        "auditLogs",
      ] as const) {
        const rows = await c.db.query(table).collect();
        expect(rows.map((r) => r.order)).toEqual([recent]);
      }
    });
  } finally {
    vi.useRealTimers();
  }
});

test("held orders without a station require explicit manual approval and completion", async () => {
  const { t, core, files, token, other, request } = await orderFixture();
  const guest = await t.action(files.submit, request);
  const order = (await t.query(core.dashboard, { token })).orders[0]._id;
  const status = async () => (await t.query(core.track, { key: guest })).status;
  const command = (op: string, revision = 0) =>
    t.mutation(core.command, { token, order, op, revision });
  await command("Held");
  await expect(command("Approve")).rejects.toThrow("Pair a Windows");
  expect(await status()).toBe("Held");
  await expect(
    t.mutation(core.command, {
      token: other,
      order,
      op: "Manual",
      revision: 0,
    }),
  ).rejects.toThrow();
  await command("Manual");
  expect(await status()).toBe("Uncertain");
  await expect(command("Manual")).rejects.toThrow();
  await expect(command("ManualRetry")).rejects.toThrow("Order changed");
  await command("ManualRetry", 1);
  await expect(command("ManualRetry", 1)).rejects.toThrow();
  expect(await t.run((c) => c.db.query("printJobs").collect())).toHaveLength(0);
  await command("Completed");
  expect(await status()).toBe("Completed");
  await expect(t.action(files.download, { token, order })).rejects.toThrow();
  await new Promise((r) => setTimeout(r, 150));
}, 30000);

test("routing excludes virtual, stale, offline and incompatible printers", async () => {
  const { routing } = await import("../packages/shared/printers");
  const station = {
    enabled: true,
    seen: 100000,
    _id: "one",
    routes: { mono: "Lab" },
  };
  const printer = {
    name: "Lab",
    _id: "lab",
    station: "one",
    data: { color: false, duplex: false },
  };
  const route = (p = {}, s = {}, settings = {}, selected = "") =>
    routing(
      [{ ...station, ...s }],
      [{ ...printer, ...p }],
      settings,
      selected,
      100001,
    ).target;
  expect(route()).toEqual(printer);
  expect(
    route({ name: "Microsoft Print to PDF" }, {}, {}, "lab"),
  ).toBeUndefined();
  expect(route({ data: { error: "Offline" } })).toBeUndefined();
  expect(route({}, { seen: 0 })).toBeUndefined();
  expect(route({}, { enabled: false })).toBeUndefined();
  expect(route({}, {}, { duplex: true })).toBeUndefined();
  expect(route({}, {}, { color: true }, "lab")).toBeUndefined();
  expect(route({}, { routes: {} })).toBeUndefined();
  expect(route({}, { routes: {} }, {}, "lab")).toEqual(printer);
});

test("notes are optional, bounded and visible to the shop", async () => {
  const { t, files, core, token, request } = await orderFixture();
  await expect(
    t.action(files.submit, { ...request, note: "a".repeat(501) }),
  ).rejects.toThrow("500");
  await t.action(files.submit, { ...request, note: "  Staple please  " });
  await t.action(files.submit, { ...request, note: "  " });
  const { orders } = await t.query(core.dashboard, { token });
  expect(orders.map((o) => o.note).filter(Boolean)).toEqual(["Staple please"]);
}, 30000);

test("shop settings distinguish a bad payment ID from missing access", async () => {
  const { t, core, token } = await orderFixture();
  const current = async () => (await t.query(core.dashboard, { token })).shop;
  const shop = await current();
  const save = (upi: string, logo = "", session = token) =>
    t.mutation(core.settings, {
      token: session,
      op: "profile",
      value: {
        name: shop.name,
        open: shop.open,
        profile: { ...shop.profile, upi, logo, address: "Test address" },
      },
    });
  await expect(save("1000")).rejects.toThrow("Enter a UPI ID");
  expect((await current()).profile).toEqual(shop.profile);
  await expect(save("", "bad logo")).rejects.toThrow("JPG or PNG");
  await expect(save("", "", "invalid")).rejects.toThrow("Access denied");
  await save("  shop@bank ");
  expect((await current()).profile.upi).toBe("shop@bank");
  await save("  ");
  expect((await current()).profile).toMatchObject({
    upi: "",
    address: "Test address",
  });
}, 30000);

test("reviewed plan changes preserve days and reject duplicate or unpaid submissions", async () => {
  const { t, core, token } = await orderFixture();
  const shop = (await t.query(core.dashboard, { token })).shop;
  const key = crypto.randomUUID();
  await t.run(async (c) => {
    const user = await c.db.insert("users", {
      admin: true,
      disabled: false,
      login: "admin-test",
      hash: "stub",
      seen: 0,
    });
    await c.db.insert("sessions", {
      user,
      key,
      expires: Date.now() + 86400000,
    });
  });
  const renew = (value: any, session = key) =>
    t.mutation(core.manage, {
      token: session,
      op: "plan",
      id: shop._id,
      value,
    });
  const value = {
    plan: "Premium",
    amount: 999,
    days: 30,
    confirmed: true,
    expectedUntil: shop.until,
    paid: true,
  };
  await expect(renew(value, token)).rejects.toThrow();
  await expect(renew("Premium")).rejects.toThrow();
  await expect(renew({ ...value, paid: false })).rejects.toThrow();
  await expect(renew({ ...value, amount: 1 })).rejects.toThrow();
  const until = await renew(value);
  expect(until).toBe(shop.until + 30 * 86400000);
  await expect(renew(value)).rejects.toThrow();
  const extra = {
    plan: "Extension",
    days: 7,
    amount: 0,
    expectedUntil: until,
    confirmed: true,
  };
  await expect(renew({ ...extra, days: -1 })).rejects.toThrow();
  expect(await renew(extra)).toBe(until + 7 * 86400000);
  await t.run((c) => c.db.patch(shop._id, { until: 1 }));
  const now = Date.now();
  expect(await renew({ ...extra, expectedUntil: 1 })).toBeGreaterThanOrEqual(
    now + 7 * 86400000,
  );
  expect(
    (await t.query(core.admin, { token: key })).subs.map((s) => s.data.amount),
  ).toEqual([0, 0, 999]);
}, 30000);

test("only super admin can set a per-shop source file limit", async () => {
  const { t, core, files, token, other, request } = await orderFixture();
  const shop = (await t.query(core.dashboard, { token })).shop;
  const key = crypto.randomUUID();
  await t.run(async (c) => {
    const user = await c.db.insert("users", {
      admin: true,
      disabled: false,
      login: "admin-test",
      hash: "stub",
      seen: 0,
    });
    await c.db.insert("sessions", {
      user,
      key,
      expires: Date.now() + 86400000,
    });
  });

  const save = (value: number, session = key) =>
    t.mutation(core.manage, {
      token: session,
      id: shop._id,
      op: "uploadLimit",
      value,
    });
  expect(shop.uploadMB).toBe(100);
  await expect(save(5, token)).rejects.toThrow("Access denied");
  for (const n of [0, 1.5, 101])
    await expect(save(n)).rejects.toThrow("whole number");
  await save(3);
  expect((await t.query(core.storefront, { slug: shop.slug })).uploadMB).toBe(
    3,
  );
  expect((await t.query(core.dashboard, { token: other })).shop.uploadMB).toBe(
    100,
  );
  await expect(t.action(files.submit, request)).rejects.toThrow("3 MB");
  await expect(
    t.action(files.submit, { ...request, sourceBytes: [1, 3000001] }),
  ).rejects.toThrow("3 MB");
  await t.action(files.submit, { ...request, sourceBytes: [3000000] });
  await save(100);
  expect((await t.query(core.storefront, { slug: shop.slug })).uploadMB).toBe(
    100,
  );
}, 30000);
