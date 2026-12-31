const sharp = require("sharp"),
  fs = require("fs");
(async () => {
  const source = () => sharp("public/mark.svg", { density: 1000 });
  const root = "android/app/src/main/res/";
  for (const [key, n] of Object.entries({
    mdpi: 48,
    hdpi: 72,
    xhdpi: 96,
    xxhdpi: 144,
    xxxhdpi: 192,
  })) {
    const dir = root + "mipmap-" + key + "/";
    for (const file of ["ic_launcher", "ic_launcher_round"])
      await source()
        .resize(n, n)
        .png()
        .toFile(dir + file + ".png");
    const pad = Math.round(n * 0.625);
    await source()
      .resize(n, n)
      .extend({
        top: pad,
        bottom: pad,
        left: pad,
        right: pad,
        background: "#102341",
      })
      .png()
      .toFile(dir + "ic_launcher_foreground.png");
  }
  for (const dir of fs
    .readdirSync(root)
    .filter((d) => d.startsWith("drawable"))) {
    const file = root + dir + "/splash.png";
    if (!fs.existsSync(file)) continue;
    const { width, height } = await sharp(file).metadata();
    const logo = await source()
      .resize(Math.round(Math.min(width, height) * 0.22))
      .png()
      .toBuffer();
    await sharp({
      create: { width, height, channels: 3, background: "#102341" },
    })
      .composite([{ input: logo }])
      .png()
      .toFile(file);
  }
  const png = await source().resize(256).png().toBuffer(),
    header = Buffer.alloc(22);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(22, 18);
  fs.writeFileSync("public/icon.ico", Buffer.concat([header, png]));
})();
