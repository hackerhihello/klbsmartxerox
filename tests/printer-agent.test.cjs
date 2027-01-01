// Exercise the actual agent with isolated fake OS, queue, filesystem and spooler.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { runInNewContext } = require("node:vm");
const { readFileSync } = require("node:fs");
const source = readFileSync(
  require.resolve("../packages/printing/agent.cjs"),
  "utf8",
);

for (const [name, driver, settings, want, mode] of [
  ["USB mono", {}, {}, "Sent"],
  [
    "Office LAN",
    { color: true, duplex: true },
    { color: true, duplex: true, copies: 3, landscape: true },
    "Sent",
  ],
  ["WiFi Photo", { color: true }, { color: true, paper: "4x6" }, "Sent"],
  ["Bluetooth without Windows queue", {}, {}, "Failed", "missing"],
  ["No paper", { error: "Paper empty" }, {}, "Failed"],
  ["Offline", { error: "Offline" }, {}, "Failed"],
  ["Mono cannot print colour", {}, { color: true }, "Failed"],
  ["Simplex cannot print duplex", {}, { duplex: true }, "Failed"],
  ["Microsoft Print to PDF", {}, {}, "Failed"],
  ["Document invalid", {}, {}, "Failed", "corrupt"],
  ["Spooler rejects job", {}, {}, "Uncertain", "reject"],
]) {
  test(name, { timeout: 5000 }, async () => {
    const calls = [],
      disk = new Map(),
      states = [];
    let done, failed;
    const finished = new Promise((resolve, reject) => {
      done = resolve;
      failed = reject;
    });
    const options = { copies: 1, paper: "A4", ...settings };
    const printer = { name, ...driver };
    class Client {
      onUpdate(_fn, _args, queue) {
        queue(["one"]);
      }
      async mutation(fn, params) {
        if (fn === "beat") return;
        states.push(params.status);
        if (params.status === "Printing")
          return {
            printer: name,
            settings: options,
            order: "sample",
            number: "TEST",
          };
        done();
      }
      async action() {
        return Buffer.from(mode === "corrupt" ? "bad" : "%PDF-1.7");
      }
      close() {}
    }
    const modules = {
      "node:child_process": {
        execFile: (_exe, _args, _opts, cb) =>
          cb(null, {
            stdout: JSON.stringify(mode === "missing" ? [] : [printer]),
          }),
      },
      "node:fs/promises": {
        writeFile: async (f, data) => disk.set(f, data),
        unlink: async (f) => disk.delete(f),
      },
      "node:util": require("node:util"),
      "node:path": require("node:path"),
      "node:crypto": require("node:crypto"),
      "convex/browser": { ConvexClient: Client },
      "convex/server": {
        anyApi: { core: { heartbeat: "beat", job: "job" }, files: {} },
      },
      "pdf-to-printer": {
        print: async (f, opts) => {
          calls.push({ ...opts, bytes: disk.get(f) });
          if (mode === "reject") throw Error("mock driver failure");
        },
      },
    };
    const sandbox = {
      module: { exports: {} },
      require: (id) => {
        if (!Object.hasOwn(modules, id)) throw Error(id);
        return modules[id];
      },
      process: { env: { SystemRoot: "test" } },
      Buffer,
      setInterval,
      clearInterval,
    };
    runInNewContext(source, sandbox);
    const close = sandbox.module.exports.connect(
      { key: "mock", url: "local", routes: {} },
      "memory",
      "fake",
      (msg) => {
        if (!msg.startsWith("#")) failed(Error(msg));
      },
    );
    try {
      await finished;
      assert.deepEqual(states, ["Printing", want]);
      assert.equal(calls.length, want === "Failed" ? 0 : 1);
      assert.equal(disk.size, 0);
      if (calls.length) {
        const result = calls[0];
        assert.equal(result.silent, true);
        assert.equal(result.printer, name);
        assert.equal(result.monochrome, !options.color);
        assert.equal(result.paperSize, options.paper);
        assert.equal(result.side, options.duplex ? "duplexlong" : "simplex");
        assert.equal(result.copies, options.copies);
        assert.equal(
          result.orientation,
          options.landscape ? "landscape" : "portrait",
        );
        assert.equal(result.bytes.toString(), "%PDF-1.7");
      }
    } finally {
      close();
    }
  });
}
