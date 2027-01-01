import { defaults } from "../packages/shared";
import { test, expect } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";

const server = createServer(async (req, res) => {
  const path =
    req.url === "/?app=admin" ||
    req.url === "/?app=owner" ||
    req.url === "/sample-shop" ||
    req.url === "/"
      ? "/index.html"
      : req.url || "";
  const types = {
    ".html": "text/html",
    ".css": "text/css",
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".svg": "image/svg+xml",
  };
  try {
    if (!/^\/(assets\/)?[\w.-]+$/.test(path) || !types[extname(path)])
      throw Error();
    const file = await readFile("release/customer" + path);
    res.writeHead(200, { "Content-Type": types[extname(path)] });
    res.end(file);
  } catch {
    res.writeHead(404).end();
  }
});
test.beforeAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(5201, "127.0.0.1", resolve);
  });
});
test.afterAll(() => {
  server.closeAllConnections();
  server.close();
});
test("phone card crop, proof and export", async ({ page }) => {
  page.on("dialog", async (d) => {
    console.log(d.message());
    await d.dismiss();
  });
  page.on("pageerror", (e) => console.error(e.message));
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto("/");
  await page.getByText("ID cards").click();
  await page.getByText("Try a sample file").click();
  await expect(page.getByText(/Edges detected/)).toBeVisible({
    timeout: 45000,
  });
  await page.getByText("Try a sample file").click();
  await expect(page.getByText("Sample.png")).toHaveCount(2);
  await page.getByText("Preview sheets", { exact: true }).click();
  await expect(page.getByAltText("Sheet preview")).toBeVisible({
    timeout: 20000,
  });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page
    .getByAltText("Sheet preview")
    .screenshot({ path: "test-results/card.png" });
  const dl = page.waitForEvent("download");
  await page.getByText("Download PDF").click();
  expect((await dl).suggestedFilename()).toBe("KLB-preview.pdf");
});
test("PDF page selection and optional customer note", async ({ page }) => {
  page.on("dialog", async (d) => {
    console.log(d.message());
    await d.dismiss();
  });
  await page.goto("/");
  await page.screenshot({ path: "test-results/home.png" });
  const pdf = await PDFDocument.create();
  for (let i = 0; i < 4; i++) pdf.addPage().drawText("Fictional page " + i);
  await page
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name: "sample.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(await pdf.save()),
    });
  await page.getByPlaceholder("3,1-2").fill("4,2");
  await expect(page.getByText("Print settings")).toHaveCount(0);
  const note = page.getByLabel("Note (optional)");
  await note.fill("Please staple the pages");
  await page.getByText("Preview sheets", { exact: true }).click();
  await expect(note).toHaveValue("Please staple the pages");
  await expect(page.getByText("1 / 2")).toBeVisible({ timeout: 20000 });
});
test("Hindi and Kannada service controls", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Language").selectOption("hi");
  await expect(page.getByText("दस्तावेज़", { exact: true })).toBeVisible();
  await page.getByLabel("Language").selectOption("kn");
  await expect(page.getByText("ಗುರುತಿನ ಚೀಟಿ", { exact: true })).toBeVisible();
});

test("device print isolates both pages and only prints after approval", async ({
  page,
}) => {
  const { createServer } = await import("vite");
  const vite = await createServer({
    configFile: false,
    server: { host: "127.0.0.1", port: 0 },
    logLevel: "error",
  });
  try {
    await vite.listen();
    const pdf = await PDFDocument.create();
    pdf.addPage([144, 216]).drawText("First");
    pdf.addPage([144, 216]).drawText("Second");
    const bytes = Array.from(await pdf.save());
    await page.goto(vite.resolvedUrls!.local[0] + "@vite/client");
    await page.setContent('<div id="root">Private dashboard</div>');
    const files = await (
      await import("node:fs/promises")
    ).readdir("release/customer/assets");
    await page.addStyleTag({
      path: "release/customer/assets/" + files.find((f) => f.endsWith(".css")),
    });
    const events = await page.evaluate(async (bytes) => {
      const path = "/apps/owner-dashboard/manual.ts";
      const { manualPrint } = await import(path);
      const result: string[] = [];
      window.print = () =>
        result.push(
          "print " + document.querySelectorAll(".print-pages img").length,
        );
      const run = (ok: boolean) =>
        manualPrint(
          new Uint8Array(bytes).buffer,
          async () => {
            if (!ok) throw Error("denied");
            result.push("approved");
          },
          {
            id: "test",
            expires: Date.now() + 60000,
            settings: { paper: "A4", copies: 1 },
          },
        );
      await run(false).catch((e) => result.push(e.message));
      await run(true);
      return result;
    }, bytes);
    expect(events).toEqual(["denied", "approved", "print 2"]);
    await expect(page.getByText("Private dashboard")).toBeHidden();
    await page.emulateMedia({ media: "print" });
    await expect(page.locator(".print-tools")).toBeHidden();
    const output = await page.pdf({
      preferCSSPageSize: true,
      path: "test-results/phone-print.pdf",
    });
    expect((await PDFDocument.load(output)).getPageCount()).toBe(2);
    await page.emulateMedia({ media: "screen" });
    await page.getByText("Back to orders").click();
    await expect(page.locator("#device-print")).toHaveCount(0);
    await expect(page.getByText("Private dashboard")).toBeVisible();
  } finally {
    await vite.close();
  }
});

test("QR shop accepts a file in one submit and downloads its receipt", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const shop = {
    name: "Sample Shop",
    profile: { wait: 5, address: "Main Road", upi: "test@example" },
    open: true,
    rates: defaults,
  };
  const submissions: any[] = [];
  await page.routeWebSocket(/.*/, (ws) => {
    let version = { querySet: 0, ts: "AAAAAAAAAAA=", identity: 0 };
    ws.onMessage((raw) => {
      const m = JSON.parse(String(raw));
      if (m.type === "ModifyQuerySet") {
        const endVersion = { ...version, querySet: m.newVersion };
        const modifications = m.modifications.map((q) => ({
          type: "QueryUpdated",
          queryId: q.queryId,
          logLines: [],
          value: q.udfPath.includes("track")
            ? {
                ...submissions[0],
                shop: shop.name,
                number: "TESTORDER",
                _creationTime: Date.now(),
                pages: 1,
                paid: true,
                status: "Completed",
                deleted: true,
              }
            : shop,
        }));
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
      if (m.type === "Action") {
        submissions.push(m.args[0]);
        ws.send(
          JSON.stringify({
            type: "ActionResponse",
            requestId: m.requestId,
            success: true,
            result: "sample-key",
            logLines: [],
          }),
        );
      }
    });
  });
  await page.goto("/sample-shop");
  await expect(page.getByText("Sample Shop", { exact: false })).toBeVisible({
    timeout: 10000,
  });
  await expect(
    page.getByText(/Order summary|Preview sheets|Printed sides/),
  ).toHaveCount(0);
  const submit = page.getByRole("button", { name: "Submit order" });
  await expect(submit).toBeDisabled();
  const doc = await PDFDocument.create();
  doc.addPage().drawText("Test");
  await page
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name: "test.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(await doc.save()),
    });
  await page.getByLabel("Note (optional)").fill("Staple");
  await expect(submit).toBeEnabled();
  await page.screenshot({ path: "test-results/shop-form.png", fullPage: true });
  await page.getByRole("button", { name: "UPI" }).click();
  await submit.click();
  await expect(page.getByText("#TESTORDER")).toBeVisible({ timeout: 15000 });
  expect(submissions).toHaveLength(1);
  expect(submissions[0]).toMatchObject({
    note: "Staple",
    method: "UPI",
    price: 2,
    slug: "sample-shop",
  });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Receipt" }).click();
  const bill = await download;
  await bill.saveAs("test-results/shop-receipt.pdf");
  const receipt = await PDFDocument.load(
    await readFile("test-results/shop-receipt.pdf"),
  );
  expect(receipt.getAuthor()).toBe(shop.name);
  expect(receipt.getPageCount()).toBe(1);
});

test("shop settings flag invalid UPI locally without losing changes", async ({
  page,
}) => {
  await mockOwner(page);
  await page
    .getByRole("button", { name: "Settings" })
    .click({ timeout: 10000 });
  const upi = page.getByLabel("UPI ID (optional)");
  const save = page.getByRole("button", { name: "Save shop" });
  await page.getByLabel("Address").fill("Main Road");
  await upi.fill("1000");
  await expect(save).toBeDisabled();
  await expect(page.getByRole("alert")).toContainText("Enter a UPI ID");
  await upi.fill(" shop@bank ");
  await upi.blur();
  await expect(upi).toHaveValue("shop@bank");
  await expect(save).toBeEnabled();
  await upi.fill("");
  await expect(save).toBeEnabled();
  await expect(page.getByLabel("Address")).toHaveValue("Main Road");
});

test("admin can review and cancel without a popup, download or sale", async ({
  page,
}) => {
  const calls: any[] = [];
  await page.addInitScript(() => (sessionStorage.admin = "test"));
  page.on("dialog", (d) => {
    calls.push("popup");
    void d.dismiss();
  });
  page.on("download", () => calls.push("download"));
  await page.routeWebSocket(/.*/, (ws) =>
    ws.onMessage((raw) => {
      const m = JSON.parse(String(raw));
      if (m.type === "Mutation") calls.push(m);
      if (m.type !== "ModifyQuerySet") return;
      const version = { ts: "AAAAAAAAAAA=", identity: 0 };
      ws.send(
        JSON.stringify({
          type: "Transition",
          startVersion: { ...version, querySet: m.baseVersion },
          endVersion: { ...version, querySet: m.newVersion },
          modifications: m.modifications.map((q) => ({
            type: "QueryUpdated",
            queryId: q.queryId,
            logLines: [],
            value: {
              plans: {
                Trial: 0,
                days: 14,
                Premium: 999,
                Basic: 299,
                Professional: 599,
              },
              shops: [
                {
                  _id: "one",
                  slug: "sample",
                  name: "Sample",
                  active: true,
                  until: Date.now() + 86400000,
                  _creationTime: Date.now(),
                },
              ],
              users: [],
              support: [],
              subs: [
                {
                  _id: "entry",
                  shop: "one",
                  _creationTime: Date.now(),
                  data: { plan: "Premium", amount: 999, voided: true },
                },
              ],
              bytes: 0,
              shop: {
                name: "Sample",
                profile: { upi: "", wait: 10, address: "", logo: "" },
                open: true,
                active: true,
                rates: defaults,
                slug: "sample",
              },
              role: "Owner",
              orders: [],
              stations: [],
              printers: [],
              members: [],
            },
          })),
        }),
      );
    }),
  );

  await page.goto("/?app=admin");
  await page
    .getByRole("button", { name: "Manage plan" })
    .click({ timeout: 10000 });
  await expect(page.getByText("Plan sales")).toContainText("0");
  const selector = page.getByLabel("Plan or extension");
  await selector.selectOption("Premium");
  await page.getByText("Review changes", { exact: true }).click();
  const save = page.getByText("Confirm & record sale");
  await expect(save).toBeDisabled();
  await page.getByRole("checkbox").check();
  await expect(save).toBeEnabled();
  await page.getByText("Cancel", { exact: true }).click();
  await page.getByRole("button", { name: "Manage plan" }).click();
  await selector.selectOption("Extension");
  await page.getByLabel("Days to add").fill("12");
  await page.getByText("Review changes", { exact: true }).click();
  await expect(page.getByText("Confirm extension")).toBeEnabled();
  expect(calls).toEqual([]);
  await page.getByText("Confirm extension").click();
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0].args[0].value).toMatchObject({
    days: 12,
    amount: 0,
    confirmed: true,
  });
});

async function mockOwner(page: import("@playwright/test").Page) {
  await page.addInitScript(() => (sessionStorage.owner = "mock-session"));
  await page.routeWebSocket(/.*/, (ws) =>
    ws.onMessage((raw) => {
      const m = JSON.parse(String(raw));
      if (m.type !== "ModifyQuerySet") return;
      const version = { ts: "AAAAAAAAAAA=", identity: 0 };
      ws.send(
        JSON.stringify({
          type: "Transition",
          startVersion: { ...version, querySet: m.baseVersion },
          endVersion: { ...version, querySet: m.newVersion },
          modifications: m.modifications.map((q) => ({
            type: "QueryUpdated",
            queryId: q.queryId,
            logLines: [],
            value: {
              shop: {
                name: "Sample",
                profile: { upi: "", wait: 10, address: "", logo: "" },
                open: true,
                active: true,
                rates: defaults,
                slug: "sample",
              },
              role: "Owner",
              orders: [],
              stations: [],
              printers: [],
              members: [],
            },
          })),
        }),
      );
    }),
  );
  await page.goto("/?app=owner");
}

test("phone Wi-Fi setup offers a test page without Windows or an order", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    window.print = () => {
      document.body.dataset.printed = "yes";
    };
  });
  await mockOwner(page);
  await page
    .getByRole("button", { name: "Printers", exact: true })
    .click({ timeout: 10000 });
  await page.getByText("Choose printer & test").click();
  await expect(page.locator("body")).toHaveAttribute("data-printed", "yes");
  await expect(page.getByText("Wi-Fi printer test")).toBeVisible();
  await page.screenshot({ path: "test-results/phone-test.png" });
  await page.getByText("Back to printers").click();
  await expect(page.getByText("Choose printer & test")).toBeVisible();
});
