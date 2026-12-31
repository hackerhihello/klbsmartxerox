import { expect, test } from "vitest";
import { convexTest } from "convex-test";
import schema from "../convex/schema";
import { api } from "../convex/ref";
import { slugFromName, pathSlugFrom } from "../packages/shared/shop-url";
test("customer addresses use names and exclude file paths", () => {
  expect(slugFromName("My Xerox")).toBe("myxerox");
  expect(pathSlugFrom("/MyXerox/")).toBe("myxerox");
  expect(pathSlugFrom("/index.html")).toBe("");
  expect(slugFromName("ಕನ್ನಡ")).toBe("shop");
  expect(slugFromName("owner")).toBe("shop-owner");
});
test("two shops can register concurrently without supplying addresses", async () => {
  const t = convexTest(schema, {
    ...import.meta.glob("../convex/**/*.ts"),
    "../convex/_generated/api.ts": async () => ({}),
  });
  const results = await Promise.all(
    ["one", "two"].map((name) =>
      t.action(api.files.account, {
        op: "register",
        login: name + "@example.test",
        password: crypto.randomUUID(),
        info: { name: "My Xerox" },
      }),
    ),
  );
  expect(results.map((r) => r.slug).sort()).toEqual(["myxerox", "myxerox-2"]);
  for (const { slug } of results)
    expect((await t.query(api.core.storefront, { slug })).name).toBe(
      "My Xerox",
    );
}, 30000);
