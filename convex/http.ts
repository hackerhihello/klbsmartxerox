import { httpRouter, httpActionGeneric } from "convex/server";
import { api } from "./ref";
const http = httpRouter();
http.route({
  path: "/drive",
  method: "GET",
  handler: httpActionGeneric(async (c, r) => {
    const p = new URL(r.url).searchParams;
    try {
      await c.runAction(api.files.callback, {
        key: p.get("state"),
        code: p.get("code"),
      });
      return new Response(
        "Drive connected. Return to the shop dashboard to select Drive storage.",
      );
    } catch {
      return new Response(
        "Connection failed. Please reconnect from the dashboard.",
        { status: 400 },
      );
    }
  }),
});
export default http;
