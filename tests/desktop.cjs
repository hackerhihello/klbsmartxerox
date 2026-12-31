const { _electron } = require("@playwright/test");
(async () => {
  const app = await _electron.launch({
    executablePath: require("node:path").resolve(process.argv[2]),
    args: [
      "--user-data-dir=" +
        require("node:path").resolve(
          "test-results/desktop-profile-" + Date.now(),
        ),
    ],
    timeout: 30000,
  });
  try {
    const win = await app.firstWindow({ timeout: 20000 });
    await win
      .getByText(/Connect this device|Shop sign in/)
      .waitFor({ timeout: 15000 });
    if (!(await win.evaluate(() => typeof window.station?.pair === "function")))
      throw Error("Station bridge unavailable");
    console.log("Windows setup and secure preload loaded");
  } finally {
    await app.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
