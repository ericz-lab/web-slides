// The app's server: the page, its API and the decks' files on the port ai-space gives it, loopback
// only. Bun only, no dependencies to install: `space app build` packs these files as they are.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import page from "./public/index.html";
import { apiRoutes, deckFiles } from "./src/api.ts";
import { Slides } from "./src/slides.ts";
import { spaceClient } from "./src/space.ts";
import { Store } from "./src/store.ts";

const port = Number(process.env.PORT) || 8710;
const dataDir = process.env.SPACE_APP_DATA_DIR || join(import.meta.dir, "data");
await mkdir(join(dataDir, "decks"), { recursive: true });

const store = new Store(join(dataDir, "web-slides.db"));
const api = process.env.SPACE_API_URL;
const token = process.env.SPACE_APP_TOKEN;
const space = api && token ? spaceClient(api, token, process.env.SPACE_APP || "web-slides") : null;
const slides = new Slides(store, dataDir, space, "writer");
const resumed = slides.resume();

const server = Bun.serve({
  hostname: "127.0.0.1",
  port,
  // Bun closes a request idle for 10 s by default; the event stream and a long upload can be quiet longer.
  idleTimeout: 255,
  // Without this Bun serves the page in development mode, whose hot-reload socket stays open while
  // the page is; the Space counts that as use and refuses to upgrade or stop the app.
  development: false,
  maxRequestBodySize: 80 * 1024 * 1024,
  routes: {
    "/": page,
    "/healthz": new Response("ok"),
    ...apiRoutes(slides),
  },
  async fetch(req) {
    return (await deckFiles(slides, req)) ?? new Response("Not found", { status: 404 });
  },
});

console.log(`web-slides listening on http://127.0.0.1:${port}${space ? "" : " (no Space: decks cannot be written)"}${resumed ? `, attached again to ${resumed} run(s)` : ""}`);

const shutdown = async () => {
  server.stop(true);
  store.close();
  process.exit(0);
};
process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
