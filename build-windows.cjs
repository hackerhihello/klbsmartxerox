const fs = require("fs");
fs.mkdirSync("desktop-build", { recursive: true });
require("esbuild").buildSync({
  entryPoints: ["apps/windows-print-agent/main.cjs"],
  bundle: true,
  external: ["electron"],
  platform: "node",
  outfile: "desktop-build/main.cjs",
});
fs.copyFileSync(
  "apps/windows-print-agent/preload.cjs",
  "desktop-build/preload.cjs",
);
fs.cpSync("dist", "desktop-build/dist", { recursive: true });
fs.writeFileSync(
  "desktop-build/package.json",
  JSON.stringify({
    name: "klb-smart-xerox",
    version: "1.0.2",
    main: "main.cjs",
    description: "Windows print station",
    author: "KLB",
  }),
);
require("electron-builder")
  .build({
    targets: require("electron-builder").Platform.WINDOWS.createTarget(
      "nsis",
      require("electron-builder").Arch.x64,
    ),
    config: {
      appId: "in.klb.smartxerox",
      productName: "KLB Smart Xerox",
      electronVersion: require("electron/package.json").version,
      directories: { app: "desktop-build", output: "release" },
      files: ["main.cjs", "preload.cjs", "dist/**/*", "!node_modules/**/*"],
      compression: "normal",
      npmRebuild: false,
      extraResources: [
        {
          from: "node_modules/pdf-to-printer/dist/SumatraPDF-3.4.6-32.exe",
          to: "printer.exe",
        },
      ],
      win: { icon: "public/icon.ico", signExecutable: false },
      nsis: { oneClick: false, allowToChangeInstallationDirectory: true },
    },
  })
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
