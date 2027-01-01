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
  await expect(page.getByText("ID cards")).toHaveCount(0);
  await page.getByText("Try a sample file").click();
  await expect(page.getByText(/Edges detected/)).toBeVisible({
    timeout: 45000,
  });
  await page.getByText("Try a sample file").click();
  await expect(page.getByText("Sample ID card.png")).toHaveCount(2);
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
  await expect(page.getByText("फ़ाइल जोड़ें", { exact: true })).toBeVisible();
  await page.getByLabel("Language").selectOption("kn");
  await expect(page.getByText("ಫೈಲ್ ಸೇರಿಸಿ", { exact: true })).toBeVisible();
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
  const submissions = await mockShop(page);
  await expect(page.getByText("Sample Shop", { exact: false })).toBeVisible({
    timeout: 10000,
  });
  await expect(
    page.getByText(/Order summary|Preview sheets|Printed sides/),
  ).toHaveCount(0);
  const submit = page.getByRole("button", { name: "Submit order" });
  await expect(submit).toHaveCount(0);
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
  expect(receipt.getAuthor()).toBe("Sample Shop");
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

async function mockOwner(
  page: import("@playwright/test").Page,
  fixtures: Record<string, any> = {},
) {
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
              ...fixtures,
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

async function mockShop(
  page: import("@playwright/test").Page,
  open = true,
  uploadMB = 100,
) {
  const shop = {
    name: "Sample Shop",
    uploadMB,
    profile: { wait: 5, address: "Main Road", upi: "test@example" },
    open,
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

  return submissions;
}
async function checkWidth(
  page: import("@playwright/test").Page,
  width: number,
) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(width);
}

for (const width of [320, 390, 768, 1366]) {
  test(
    "QR customer at " + width + "px handles bad files, camera and removal",
    async ({ page }) => {
      await page.setViewportSize({ width, height: 860 });
      await mockShop(page);
      await expect(
        page.getByRole("button", { name: "Choose files" }),
      ).toBeVisible();
      await page.screenshot({
        path: "test-results/customer-" + width + ".png",
        fullPage: true,
      });
      await checkWidth(page, width);
      await expect(page.getByText("Print settings")).toHaveCount(0);
      await page
        .locator("input[type=file]")
        .first()
        .setInputFiles({
          name: "bad.pdf",
          mimeType: "application/pdf",
          buffer: Buffer.from("invalid"),
        });
      await expect(page.getByRole("alert")).toBeVisible();
      const picker = page.waitForEvent("filechooser");
      await page.getByText("Take photo").click();
      const f = await picker;
      expect(await f.element().getAttribute("capture")).toBe("environment");
      await f.setFiles({
        name: "A-very-long-camera-filename-on-a-phone-for-qa.png",
        mimeType: "image/png",
        buffer: await page.screenshot(),
      });
      await expect(
        page.getByRole("button", { name: "Submit order" }),
      ).toBeEnabled();
      await expect(page.getByRole("alert")).toHaveCount(0);
      await checkWidth(page, width);
      await page.getByTitle("Remove").click();
      await expect(
        page.getByRole("button", { name: "Submit order" }),
      ).toHaveCount(0);
    },
  );
  test(
    "Owner at " + width + "px has print controls and usable tabs",
    async ({ page }) => {
      await page.setViewportSize({ width, height: 860 });
      const order = {
        _id: "test",
        number: "A23CD4",
        _creationTime: Date.now(),
        expires: Date.now() + 86400000,
        status: "Pending",
        method: "Cash",
        settings: { kind: "Document", paper: "A4", copies: 1 },
        pages: 4,
        price: 8,
        note: "Please staple the pages.",
      };
      await mockOwner(page, { orders: [order] });
      const row = page.locator(".order-actions");
      await expect(
        row.getByRole("button", { name: "Print", exact: true }),
      ).toBeEnabled();
      await expect(row.getByRole("button", { name: "Preview" })).toHaveText("");
      const arrow = row.getByRole("button", { name: "More actions" });
      const paid = page.getByRole("button", { name: "Mark paid" });
      await expect(paid).toBeHidden();
      expect(
        await row
          .locator("button")
          .evaluateAll(
            (btns) =>
              new Set(btns.map((b) => b.getBoundingClientRect().top)).size,
          ),
      ).toBe(1);
      await arrow.click();
      await expect(paid).toBeVisible();
      await checkWidth(page, width);
      await arrow.click();
      await expect(paid).toBeHidden();
      await expect(
        page.getByText("Approve & print", { exact: true }),
      ).toHaveCount(0);
      await page.screenshot({
        path: "test-results/owner-" + width + ".png",
        fullPage: true,
      });
      await checkWidth(page, width);
      for (const name of [
        "Reports",
        "Printers",
        "Shop QR",
        "Settings",
        "Orders",
      ]) {
        await page.getByRole("button", { name, exact: true }).click();
        await checkWidth(page, width);
      }
      await page.getByLabel("Theme").click();
      await checkWidth(page, width);
      await page.screenshot({
        path: "test-results/owner-dark-" + width + ".png",
        fullPage: true,
      });
    },
  );
}
test("closed shop blocks file selection", async ({ page }) => {
  await mockShop(page, false);
  await expect(page.getByText("This shop is closed")).toBeVisible();
  await expect(page.locator("input[type=file]")).toHaveCount(0);
});
test("colour orders route only to ready colour devices", async ({ page }) => {
  const station = {
    _id: "st",
    enabled: true,
    seen: Date.now(),
    routes: { colour: "Colour WiFi" },
  };
  const printers = [
    "Mono USB",
    "Colour WiFi",
    "Offline LAN",
    "Microsoft Print to PDF",
  ].map((name, i) => ({
    _id: "p" + i,
    name,
    station: "st",
    data: { color: i !== 0, error: i === 2 ? "Offline" : "" },
  }));
  const order = {
    _id: "test",
    number: "DEMO",
    _creationTime: Date.now(),
    expires: Date.now() + 86400000,
    status: "Pending",
    method: "Cash",
    settings: { kind: "Document", paper: "A4", copies: 1, color: true },
    pages: 1,
    price: 10,
  };
  await mockOwner(page, { orders: [order], printers, stations: [station] });
  await expect(
    page
      .locator(".order-actions")
      .getByRole("button", { name: "Print", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "More actions" }).click();
  await expect(page.locator('select[aria-label="Printer"] option')).toHaveText([
    "Default: Colour WiFi",
    "Colour WiFi",
  ]);
});

for (const [format, service, price] of [
  ["jpeg", "Documents", 2],
  ["png", "ID cards", 5],
  ["webp", "Photos", 40],
] as const) {
  test(
    "mobile " + format + " selection and " + service + " submission",
    async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 812 });
      const orders = await mockShop(page);
      await expect(
        page.getByRole("button", { name: service, exact: true }),
      ).toHaveCount(0);
      const { default: sharp } = await import("sharp");
      const image = await sharp({
        create: {
          width: format === "png" ? 856 : format === "webp" ? 350 : 580,
          height: format === "png" ? 540 : format === "webp" ? 450 : 380,
          channels: 3,
          background: "white",
        },
      })
        .toFormat(format)
        .toBuffer();
      await page
        .locator("input[type=file]")
        .first()
        .setInputFiles({
          name: "sample." + format,
          mimeType: "image/" + format,
          buffer: image,
        });
      await page
        .getByRole("button", { name: "Submit order" })
        .click({ timeout: 40000 });
      await expect(page.getByText("#TESTORDER")).toBeVisible({
        timeout: 15000,
      });
      expect(orders).toHaveLength(1);
      expect(orders[0]).toMatchObject({ method: "Cash", price });
      expect(orders[0].images).toHaveLength(1);
    },
  );
}
test("file limits reject oversized or excessive selections locally", async ({
  page,
}) => {
  const submissions = await mockShop(page);
  const input = page.locator("input[type=file]").first();
  await input.evaluate((el) => {
    const files = new DataTransfer();
    files.items.add(new File([new Uint8Array(100000001)], "oversize.pdf"));
    (el as HTMLInputElement).files = files.files;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(page.getByRole("alert")).toContainText("100 MB");
  await input.setInputFiles(
    Array.from({ length: 21 }, (_, i) => ({
      name: i + ".pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("test"),
    })),
  );
  await expect(page.getByRole("alert")).toContainText("20 files");
  expect(submissions).toEqual([]);
});

for (const limit of [3, 100])
  test("shop upload boundary " + limit + " MB", async ({ page }) => {
    const orders = await mockShop(page, true, limit);
    await expect(
      page.getByText("Up to " + limit + " MB each", { exact: false }),
    ).toBeVisible();
    const input = page.locator("input[type=file]").first();
    async function choose(size: number) {
      await input.evaluate(async (el, n) => {
        const canvas = document.createElement("canvas");
        canvas.width = 350;
        canvas.height = 450;
        const b = await new Promise<Blob>((resolve) =>
          canvas.toBlob((x) => resolve(x!)),
        );
        const files = new DataTransfer();
        files.items.add(
          new File([b, new Uint8Array(n - b.size)], "photo.png", {
            type: "image/png",
          }),
        );
        (el as HTMLInputElement).files = files.files;
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }, size);
    }
    await choose(limit * 1000000 + 1);
    await expect(page.getByRole("alert")).toContainText(limit + " MB");
    await choose(limit * 1000000);
    await page.getByText("Use full page").click();
    await page.getByRole("button", { name: "Submit order" }).click();
    await expect(page.getByText("#TESTORDER")).toBeVisible();
    expect(orders[0]).toMatchObject({
      sourceBytes: [limit * 1000000],
      price: 2,
    });
  });

test("sent manual orders keep reprint without the printer details or reminder", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await mockOwner(page, {
    orders: [
      {
        _id: "sent",
        number: "B23CD4",
        _creationTime: Date.now(),
        expires: Date.now() + 86400000,
        status: "Sent",
        printer: "Manual print",
        method: "Cash",
        settings: { kind: "Document", paper: "A4", copies: 1 },
        pages: 1,
        price: 2,
      },
    ],
  });
  const card = page.locator(".order-card");
  await expect(
    card.getByRole("button", { name: "Reprint", exact: true }),
  ).toBeEnabled();
  await expect(card).not.toContainText(
    /Manual print|Check the paper output|Portrait|Document ·/,
  );
  await expect(card.getByRole("button", { name: "Preview" })).toBeVisible();
});
