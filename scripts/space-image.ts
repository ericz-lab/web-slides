#!/usr/bin/env bun
/**
 * The only way a deck gets a generated or edited picture: ai-space's POST /api/model/image, with
 * this app's token (SPACE_API_URL and SPACE_APP_TOKEN are in the agent's environment). No model is
 * named; the Space picks the picture model for the app and the tag.
 *
 *   bun scripts/space-image.ts --out <deck dir>/images/03-team.png --prompt "…" [--image <file>]…
 *
 * --image sends a picture to edit or to work from (up to 8; png, jpeg, gif or webp).
 * --out must end in .png, .jpg, .jpeg or .webp; the folder is made if needed. The picture is
 * written as the Space returned it; when its type differs from the name's extension, the
 * extension is changed to match. It prints the path it saved: use that path in the deck.
 *
 * On failure it prints one line starting with "IMAGE FAILED:" and exits 1. Then say so to the
 * person and use the skill's layouts that need no picture; do not try any other way to make one.
 */
import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const args = process.argv.slice(2);
const values = (name: string) => args.flatMap((a, i) => (a === name && args[i + 1] !== undefined ? [args[i + 1]!] : []));
const prompt = values("--prompt").join("\n").trim();
const out = values("--out")[0];
const inputs = values("--image");

const fail = (why: string): never => {
  console.error(`IMAGE FAILED: ${why}`);
  process.exit(1);
};

if (!prompt || !out) fail("usage: bun scripts/space-image.ts --out <file.png> --prompt <text> [--image <file>]");
if (!/\.(png|jpe?g|webp)$/i.test(out!)) fail("--out must end in .png, .jpg, .jpeg or .webp");
if (inputs.length > 8) fail("at most 8 --image files");
const api = process.env.SPACE_API_URL;
const token = process.env.SPACE_APP_TOKEN;
if (!api || !token) fail("SPACE_API_URL and SPACE_APP_TOKEN are not set: this runs only inside an ai-space agent turn");

const images: { data: string }[] = [];
for (const p of inputs) {
  const f = Bun.file(p);
  if (!(await f.exists())) fail(`no such file: ${p}`);
  if (f.size > 5 * 1024 * 1024) fail(`${p} is larger than 5 MB`);
  images.push({ data: Buffer.from(await f.arrayBuffer()).toString("base64") });
}

let res: Response;
try {
  res = await fetch(new URL("/api/model/image", api), {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ prompt, tag: "deck-image", ...(images.length ? { images } : {}) }),
    // A picture can take minutes; Bun's fetch would drop the quiet connection after five.
    timeout: false,
  } as RequestInit);
} catch (e) {
  fail(`the Space is not answering: ${(e as Error).message}`);
}
const body = (await res!.json().catch(() => null)) as { ok?: boolean; error?: string; images?: { type?: string; data?: string }[] } | null;
if (!res!.ok || !body?.ok) {
  const why = body?.error ?? `HTTP ${res!.status}`;
  // 400 means the Space has no picture model for this app: the owner sets one in Settings.
  fail(res!.status === 400 ? `no picture model is set up for this Space (Settings → Models, the app's "deck-image" tag, or Settings → Gateway → Pictures): ${why}` : why);
}
const first = body!.images?.find((i) => typeof i.data === "string" && i.data.length > 0);
if (!first) fail("the Space answered without a picture");
const EXT: Record<string, string> = { "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/gif": ".gif" };
const want = EXT[first!.type ?? ""];
let file = resolve(out!);
if (want && !(want === ".jpg" ? /\.jpe?g$/i : new RegExp(`\\${want}$`, "i")).test(file)) file = file.replace(/\.[a-z]+$/i, want);
await mkdir(dirname(file), { recursive: true });
await Bun.write(file, Buffer.from(first!.data!, "base64"));
console.log(`IMAGE SAVED: ${file} (${first!.type ?? "image"})`);
