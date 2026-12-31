import { test, expect } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";

const server = createServer(async (req, res) => {
  const path = req.url === "/" ? "/index.html" : req.url || "";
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
