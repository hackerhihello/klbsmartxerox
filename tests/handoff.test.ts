import { test, expect } from "vitest";
import { chromium } from "playwright";
import { convexTest } from "convex-test";
import { convexToJson, jsonToConvex } from "convex/values";
import { PDFDocument } from "pdf-lib";
import schema from "../convex/schema";
import { api } from "../convex/ref";

// Use built production views, with all database traffic redirected to an isolated Convex fixture.
test("Shop QR to phone upload to desktop print queue to customer receipt", async () => {
  const db = convexTest(schema, {
    ...import.meta.glob("../convex/**/*.ts"),
    "../convex/_generated/api.ts": async () => ({}),
  });
  const { core, files } = api;
  const user = { login: "print@fixture.test", password: crypto.randomUUID() };
  const { slug } = await db.action(files.account, {
    op: "register",
    ...user,
    info: { name: "Local Print" },
  });
  const { token } = await db.action(files.account, { op: "login", ...user });
  const shop = (await db.query(core.dashboard, { token })).shop;
  await db.run((c) => c.db.patch(shop._id, { active: true }));
  const key = crypto.randomUUID() + crypto.randomUUID();
  await db.mutation(core.pair, { token, key, name: "Test station" });
  await db.mutation(core.heartbeat, {
    key,
    printers: [{ name: "QA Mono", duplex: true, color: false }],
    routes: { mono: "QA Mono" },
  });
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const session = await browser.newContext({ serviceWorkers: "block" });
    session.setDefaultTimeout(15000);
    const base = "http://127.0.0.1:5318";
    await session.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      const path = url.pathname;
      if (path === "/" || path === "/" + slug)
        return route.fulfill({ path: "release/customer/index.html" });
      if (/^\/(assets\/)?[a-zA-Z0-9._-]+$/.test(path))
        return route.fulfill({ path: "release/customer" + path });
      return route.abort();
    });
    const errors: string[] = [];
    await session.routeWebSocket(/.*/, (ws) => {
      let version = { querySet: 0, identity: 0, ts: "AAAAAAAAAAA=" };
      let subscribed: any[] = [];
      ws.onMessage(async (raw) => {
        const m = JSON.parse(String(raw));
        try {
          if (m.type === "ModifyQuerySet") {
            subscribed = m.modifications;
            const endVersion = { ...version, querySet: m.newVersion };
            const modifications = await Promise.all(
              m.modifications.map(async (q) => {
                const [mod, name] = q.udfPath.split(":");
                const value = await db.query(
                  api[mod][name] as any,
                  jsonToConvex(q.args[0]) as any,
                );
                return {
                  type: "QueryUpdated",
                  queryId: q.queryId,
                  value: convexToJson(value),
                  logLines: [],
                };
              }),
            );
            ws.send(
              JSON.stringify({
                type: "Transition",
                startVersion: version,
                endVersion,
                modifications,
              }),
            );
            version = endVersion;
          }
          if (["Action", "Mutation"].includes(m.type)) {
            const [mod, name] = m.udfPath.split(":");
            const args = jsonToConvex(m.args[0]) as any;
            const result =
              m.type === "Action"
                ? await db.action(api[mod][name] as any, args)
                : await db.mutation(api[mod][name] as any, args);
            ws.send(
              JSON.stringify({
                type: m.type + "Response",
                requestId: m.requestId,
                success: true,
                result: convexToJson(result ?? null),
                logLines: [],
                ts: version.ts,
              }),
            );
            if (m.type === "Mutation") {
              const modifications = await Promise.all(
                subscribed.map(async (q) => {
                  const [module, name] = q.udfPath.split(":");
                  return {
                    type: "QueryUpdated",
                    queryId: q.queryId,
                    value: convexToJson(
                      await db.query(
                        api[module][name] as any,
                        jsonToConvex(q.args[0]) as any,
                      ),
                    ),
                    logLines: [],
                  };
                }),
              );
              ws.send(
                JSON.stringify({
                  type: "Transition",
                  startVersion: version,
                  endVersion: version,
                  modifications,
                }),
              );
            }
          }
        } catch (e) {
          errors.push(String(e));
          console.error(e);
        }
      });
    });
    const owner = await session.newPage();
    await owner.addInitScript((token) => (sessionStorage.owner = token), token);
    await owner.goto(base + "/?app=owner");
    const link = await owner.locator(".qr a").getAttribute("href");
    expect(new URL(link!).pathname).toBe("/" + slug);
    const customer = await session.newPage();
    await customer.setViewportSize({ width: 375, height: 812 });
    await customer.goto(base + "/" + slug);
    const pdf = await PDFDocument.create();
    for (const name of ["First page", "Second page"])
      pdf.addPage().drawText(name, { x: 45, y: 690 });
    await customer
      .locator("input[type=file]")
      .first()
      .setInputFiles({
        name: "print-test.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from(await pdf.save()),
      });
    await customer.getByLabel("Note (optional)").fill("Staple please");
    await customer.getByText("Submit order", { exact: true }).click();
    await customer.getByText("Pending", { exact: true }).waitFor();
    const guest = new URL(customer.url()).hash.slice(1);
    expect(await db.query(core.track, { key: guest })).toMatchObject({
      pages: 2,
      price: 4,
      paid: false,
    });
    await owner.reload();
    await owner.getByText("Staple please", { exact: false }).waitFor();
    await owner.getByRole("button", { name: "Preview", exact: true }).click();
    await owner.getByAltText("Sheet preview").waitFor();
    await owner.screenshot({ path: "test-results/owner-preview.png" });
    const popup = owner.getByRole("dialog", { name: "Preview" });
    await popup.getByRole("button", { name: "Next page" }).click();
    await popup.getByText("2 / 2").waitFor();
    await popup.getByAltText("Sheet preview").waitFor();
    await popup.getByRole("button", { name: "Close preview" }).click();
    await popup.waitFor({ state: "hidden" });
    await owner
      .locator(".order-actions")
      .getByRole("button", { name: "Print", exact: true })
      .click();
    await expect
      .poll(async () => (await db.query(core.queue, { key })).length)
      .toBe(1);
    const [id] = await db.query(core.queue, { key });
    const job = await db.mutation(core.job, { key, id, status: "Printing" });
    expect(job.printer).toBe("QA Mono");
    const printed = await db.action(files.download, { order: job.order, key });
    expect((await PDFDocument.load(printed)).getPageCount()).toBe(2);
    await db.mutation(core.job, { key, id, status: "Sent" });
    await owner.reload();
    owner.on("dialog", (d) => d.accept());
    await owner.getByRole("button", { name: "Reprint", exact: true }).waitFor();
    await owner.getByRole("button", { name: "More actions" }).click();
    await owner.getByText("Mark paid", { exact: true }).click();
    await expect
      .poll(async () => (await db.query(core.track, { key: guest })).paid)
      .toBe(true);
    await owner.getByText("Confirm completion", { exact: true }).click();
    await expect
      .poll(async () => (await db.query(core.track, { key: guest })).deleted)
      .toBe(true);
    await customer.reload();
    await customer.getByText("Completed", { exact: true }).waitFor();
    const dl = customer.waitForEvent("download");
    await customer.getByRole("button", { name: "Receipt" }).click();
    expect((await dl).suggestedFilename()).toMatch(/.pdf$/);
    await expect(
      db.action(files.download, { order: job.order, token }),
    ).rejects.toThrow();
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 120000);
