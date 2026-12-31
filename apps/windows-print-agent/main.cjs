const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  Notification,
  ipcMain,
  safeStorage,
  nativeImage,
} = require("electron");
const path = require("node:path"),
  fs = require("node:fs"),
  os = require("node:os"),
  crypto = require("node:crypto");
const { ConvexHttpClient } = require("convex/browser"),
  { anyApi } = require("convex/server");
const { inventory, connect } = require("../../packages/printing/agent.cjs");
let win,
  tray,
  quitting = false,
  config,
  stop;
if (!app.requestSingleInstanceLock()) app.quit();
else
  app.whenReady().then(async () => {
    const folder = path.join(app.getPath("userData"), "print-temp"),
      cfg = path.join(app.getPath("userData"), "station.bin");
    fs.mkdirSync(folder, { recursive: true });
    for (const name of fs.readdirSync(folder))
      if (/^[a-f0-9-]{36}\.pdf$/.test(name))
        fs.unlinkSync(path.join(folder, name));
    const notify = (body) =>
      new Notification({ title: "KLB Smart Xerox", body }).show();
    function run() {
      stop?.();
      stop = connect(
        config,
        folder,
        path.join(process.resourcesPath, "printer.exe"),
        notify,
      );
    }
    if (fs.existsSync(cfg))
      try {
        config = JSON.parse(safeStorage.decryptString(fs.readFileSync(cfg)));
        run();
      } catch {
        notify("Please pair the station again");
      }
    win = new BrowserWindow({
      width: 1260,
      height: 860,
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        sandbox: true,
        nodeIntegration: false,
        contextIsolation: true,
      },
    });
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.on("close", (e) => {
      if (!quitting) {
        e.preventDefault();
        win.hide();
      }
    });
    app.on("before-quit", () => (quitting = true));
    app.on("second-instance", () => win.show());
    tray = new Tray(
      (await app.getFileIcon(process.execPath)).resize({
        width: 16,
        height: 16,
      }),
    );
    tray.setToolTip("KLB Smart Xerox");
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: "Dashboard", click: () => win.show() },
        { label: "Quit", click: () => app.quit() },
      ]),
    );
    tray.on("click", () => win.show());
    ipcMain.handle("devices", async () => ({
      printers: await inventory(),
      routes: config?.routes || {},
      paired: !!config,
      start: app.getLoginItemSettings().openAtLogin,
    }));
    ipcMain.handle("pair", async (_, opts) => {
      const { token, url, routes, start } = opts;
      if (!/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)?\.convex\.cloud$/.test(url))
        throw Error("Invalid backend");
      const key = crypto.randomBytes(32).toString("hex");
      await new ConvexHttpClient(url).mutation(anyApi.core.pair, {
        key,
        token,
        name: os.hostname(),
      });
      config = { key, url, routes };
      fs.writeFileSync(cfg, safeStorage.encryptString(JSON.stringify(config)));
      app.setLoginItemSettings({ openAtLogin: start });
      run();
    });
    ipcMain.handle("test", async (_, name) => {
      if (!(await inventory()).some((p) => p.name === name && !p.error))
        throw Error("Unavailable printer");
      const page = new BrowserWindow({
        show: false,
        webPreferences: { sandbox: true },
      });
      await page.loadURL(
        "data:text/html,<h1>KLB Smart Xerox</h1><p>Printer configuration test</p>",
      );
      return new Promise((ok, fail) =>
        page.webContents.print(
          { silent: true, deviceName: name },
          (success, reason) => {
            page.destroy();
            if (success) ok(true);
            else fail(Error(reason));
          },
        ),
      );
    });
    await win.loadFile(path.join(__dirname, "dist", "index.html"));
  });
