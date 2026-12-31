import { defaults } from "../packages/shared";
import { test, expect } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";

const server = createServer(async (req, res) => {
  const path =
    req.url === "/?app=owner" || req.url === "/sample-shop" || req.url === "/"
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

test("manual print prepares two pages, requires approval, then clears the frame", async ({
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
    const events = await page.evaluate(async (bytes) => {
      const path = "/apps/owner-dashboard/manual.ts";
      const { manualPrint } = await import(path);
      const result: string[] = [];
      const approve = async (ok: boolean) => {
        const frame = document.querySelector("iframe")!.contentWindow!;
        frame.print = () => {
          result.push("print " + frame.document.images.length);
          frame.dispatchEvent(new Event("afterprint"));
        };
        if (!ok) throw Error("denied");
        result.push("approved");
      };
      await manualPrint(new Uint8Array(bytes).buffer, () =>
        approve(false),
      ).catch((e) => result.push(e.message));
      await manualPrint(new Uint8Array(bytes).buffer, () => approve(true));
      result.push("frames " + document.querySelectorAll("iframe").length);
      return result;
    }, bytes);
    expect(events).toEqual(["denied", "approved", "print 2", "frames 0"]);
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
