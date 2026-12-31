const { execFile } = require("node:child_process"),
  { promisify } = require("node:util");
const fs = require("node:fs/promises"),
  path = require("node:path"),
  { randomUUID } = require("node:crypto");
const { print } = require("pdf-to-printer");
const { ConvexClient } = require("convex/browser"),
  { anyApi: api } = require("convex/server");
async function inventory() {
  const script = `
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
Add-Type -AssemblyName System.Drawing
$rows = @(Get-CimInstance Win32_Printer | ForEach-Object {
$p=New-Object System.Drawing.Printing.PrinterSettings
$p.PrinterName=$_.Name
[pscustomobject]@{ name=$_.Name; color=$p.SupportsColor; duplex=$p.CanDuplex; sizes=@($p.PaperSizes | ForEach-Object {$_.PaperName}); error=if($_.WorkOffline -or $_.PrinterStatus -eq 7){'Offline'}elseif($_.DetectedErrorState -eq 4){'Paper empty'}elseif($_.DetectedErrorState -in 6,7,8,9,10,11){'Check printer'}else{''} }
})
ConvertTo-Json -InputObject $rows -Compress
`;
  const { stdout } = await promisify(execFile)(
    path.join(
      process.env.SystemRoot,
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe",
    ),
    ["-NoProfile", "-NonInteractive", "-Command", script],
    { windowsHide: true, timeout: 18000 },
  );
  return JSON.parse(stdout);
}
function connect(config, folder, exe, notify) {
  const { key, url } = config,
    client = new ConvexClient(url);
  let running = false,
    pending = [],
    stopped = false;
  async function beat() {
    try {
      await client.mutation(api.core.heartbeat, {
        key,
        routes: config.routes,
        printers: await inventory(),
      });
    } catch {
      notify("Station unavailable. Check connection and authorization.");
    }
  }
  const timer = setInterval(beat, 25000);
  beat();
  async function drain() {
    if (running) return;
    running = true;
    try {
      while (pending.length && !stopped) {
        const id = pending.shift(),
          job = await client.mutation(api.core.job, {
            key,
            id,
            status: "Printing",
          });
        if (!job) continue;
        const file = path.join(folder, randomUUID() + ".pdf");
        let status = "Failed";
        try {
          const p = (await inventory()).find((p) => p.name === job.printer),
            s = job.settings;
          if (
            !p ||
            p.error ||
            (s.color && !p.color) ||
            (s.duplex && !p.duplex) ||
            /print to pdf|xps|onenote|fax/i.test(p.name)
          )
            throw Error("Check printer");
          const bytes = Buffer.from(
            await client.action(api.files.download, { key, order: job.order }),
          );
          if (bytes.subarray(0, 5).toString() !== "%PDF-")
            throw Error("Invalid format");
          await fs.writeFile(file, bytes, { flag: "wx" });
          status = "Uncertain";
          await print(file, {
            printer: p.name,
            silent: true,
            sumatraPdfPath: exe,
            scale: "noscale",
            paperSize: s.paper,
            orientation: s.landscape ? "landscape" : "portrait",
            side: s.duplex
              ? s.booklet
                ? "duplexshort"
                : "duplexlong"
              : "simplex",
            monochrome: !s.color,
            copies: s.copies,
          });
          status = "Sent";
        } catch {
        } finally {
          await fs.unlink(file).catch((e) => {
            if (e.code !== "ENOENT") notify("Temporary file cleanup failed");
          });
        }
        await client.mutation(api.core.job, { key, id, status });
        notify("#" + job.number + " · " + status + " · Check physical output");
      }
    } catch {
      notify("Connection interrupted. Review claimed jobs before retrying.");
    } finally {
      running = false;
    }
  }
  client.onUpdate(
    api.core.queue,
    { key },
    (ids) => {
      pending = [...ids];
      drain();
    },
    () => notify("Station authorization failed"),
  );
  return () => {
    stopped = true;
    clearInterval(timer);
    return client.close();
  };
}
module.exports = { inventory, connect };
