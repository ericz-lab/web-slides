/**
 * A deck's files on disk: `decks/<id>/` under the data directory. The app serves them twice:
 *
 * - `decks/<id>/…`, the view inside the app's page: `Content-Security-Policy: sandbox
 *   allow-scripts …` without allow-same-origin (and the iframe's own sandbox attribute), so the
 *   deck runs in an opaque origin and cannot read the app's API, storage or page, nor navigate it.
 *   An opaque document cannot load the app origin's files through the Space's package gateway (it
 *   refuses cross-site requests and its SameSite=Strict session cookie is not sent), so index.html
 *   is served with its local files inlined as data: URLs, the same self-contained file the
 *   Download button gives. The skill's runtime reads localStorage without try/catch, which throws
 *   in an opaque origin, so this copy also gets a small in-memory stand-in.
 * - `present/<id>/…`, the Present tab: on the app's origin, not sandboxed, because presenter mode
 *   opens preview iframes and an audience window on the deck's own URL, and those navigations
 *   carry the gateway's Strict cookie only from a same-origin document. Its CSP limits what the
 *   deck can fetch to the CDNs the skill uses (`connect-src`), forbids form posts and <base>, and
 *   lets only the app frame it. A deck script there could still open an app page of the same
 *   origin; see AGENTS.md, "Isolation".
 *
 * First thing in <head>, the view gets STORAGE_SHIM + VIEW_BRIDGE + the guards, Present gets only
 * the guards: WHEEL_GUARD (one page per trackpad swipe) and ANIM_GUARD (a slide's animated elements
 * stay hidden until their entrance plays: no flash before Motion loads, none when returning to a
 * slide). The download gets nothing added.
 */
import { lstat, realpath, readdir } from "node:fs/promises";
import { join, relative, resolve, sep, extname } from "node:path";

export const DECK_ID = /^[a-z0-9]{12}$/;

export const DECK_CSP = "sandbox allow-scripts allow-popups allow-modals allow-downloads; frame-ancestors 'self'";
/** The CDNs a deck made with the skill reaches by fetch (fonts, Lucide, Motion One, MapLibre tiles). */
export const PRESENT_CSP =
  "connect-src https://fonts.googleapis.com https://fonts.gstatic.com https://unpkg.com https://cdn.jsdelivr.net https://*.openstreetmap.org data: blob:; form-action 'none'; base-uri 'none'; frame-ancestors 'self'";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".pdf": "application/pdf",
};
export const typeOf = (path: string) => TYPES[extname(path).toLowerCase()] ?? "application/octet-stream";

/**
 * The absolute path of `rel` inside `dir`, or null when it would leave the directory: `..`
 * segments, absolute paths, backslashes, NUL, encoded separators, and symlinks pointing out.
 */
export async function resolveInside(dir: string, rel: string): Promise<string | null> {
  let path: string;
  try {
    path = decodeURIComponent(rel);
  } catch {
    return null;
  }
  if (!path || path.includes("\0") || path.includes("\\") || path.startsWith("/")) return null;
  const segs = path.split("/");
  if (segs.some((s) => s === ".." || s === ".")) return null;
  const root = resolve(dir);
  const full = resolve(root, path);
  if (full !== root && !full.startsWith(root + sep)) return null;
  try {
    const [realRoot, realFull] = await Promise.all([realpath(root), realpath(full)]);
    if (realFull !== realRoot && !realFull.startsWith(realRoot + sep)) return null;
    if (!(await lstat(realFull)).isFile()) return null;
    return realFull;
  } catch {
    return null;
  }
}

/** A reference a deck makes to one of its own files: not a URL with a scheme, not root-relative, not a fragment. */
const isLocalRef = (ref: string) => !!ref && !/^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#)/i.test(ref.trim());

const MAX_INLINE = 25 * 1024 * 1024;

async function dataUrl(dir: string, ref: string, cache: Map<string, string | null>): Promise<string | null> {
  const clean = ref.trim().replace(/[?#].*$/, "").replace(/^\.\//, "");
  if (cache.has(clean)) return cache.get(clean)!;
  let out: string | null = null;
  const file = await resolveInside(dir, clean);
  if (file && !/\.html?$/i.test(file)) {
    const f = Bun.file(file);
    if (f.size <= MAX_INLINE) out = `data:${typeOf(file).replace(/; charset=utf-8$/, "")};base64,${Buffer.from(await f.arrayBuffer()).toString("base64")}`;
  }
  cache.set(clean, out);
  return out;
}

async function replaceAsync(text: string, re: RegExp, fn: (...m: string[]) => Promise<string>): Promise<string> {
  const jobs: Promise<string>[] = [];
  text.replace(re, (...m) => {
    jobs.push(fn(...(m.slice(0, -2) as string[])));
    return "";
  });
  const done = await Promise.all(jobs);
  let i = 0;
  return text.replace(re, () => done[i++]!);
}

/**
 * index.html with the deck's own files inlined: `src=` / `poster=` anywhere, `href=` on `<link>`,
 * CSS `url(...)`, and `import('./…')` (the template's local Motion One copy). Remote URLs stay as
 * they are: fonts and libraries come from CDNs by the skill's design.
 */
export async function inlineDeck(dir: string, html: string): Promise<string> {
  const cache = new Map<string, string | null>();
  const swap = async (whole: string, ref: string) => {
    if (!isLocalRef(ref)) return whole;
    const url = await dataUrl(dir, ref, cache);
    return url ? whole.replace(ref, () => url) : whole;
  };
  let out = await replaceAsync(html, /\s(?:src|poster)\s*=\s*(["'])([^"']+)\1/gi, (whole, _q, ref) => swap(whole, ref!));
  out = await replaceAsync(out, /<link\b[^>]*>/gi, async (tag) => {
    const m = /\shref\s*=\s*(["'])([^"']+)\1/i.exec(tag!);
    return m ? tag!.replace(m[0], await swap(m[0], m[2]!)) : tag!;
  });
  out = await replaceAsync(out, /url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (whole, _q, ref) => swap(whole, ref!));
  out = await replaceAsync(out, /\bimport\(\s*(["'])([^"']+)\1\s*\)/g, (whole, _q, ref) => swap(whole, ref!));
  return out;
}

/** In an opaque origin localStorage throws; the skill's runtime does not catch it. */
export const STORAGE_SHIM =
  `<script data-web-slides="storage">(function(){function mem(){var m={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null},setItem:function(k,v){m[k]=String(v)},removeItem:function(k){delete m[k]},clear:function(){m={}},key:function(i){return Object.keys(m)[i]||null},get length(){return Object.keys(m).length}}}["localStorage","sessionStorage"].forEach(function(n){try{window[n].getItem("x")}catch(e){try{Object.defineProperty(window,n,{value:mem(),configurable:true})}catch(e2){}}})})();</script>`;

/**
 * The view's link to the app page, which cannot read the sandboxed frame: it reports the slide
 * shown (the templates keep `window.__currentSlideIndex`) so a reload can come back to it with
 * `?slide=N`, and plays paging keys the page forwards (the deck listens on `window`). In the narrow
 * in-page frame the shortcut hint covers the page dots, so it is hidden there.
 */
export const VIEW_BRIDGE =
  `<style data-web-slides="bridge">@media (max-width:1100px){#hint{display:none!important}}</style>` +
  `<script data-web-slides="bridge">(function(){var last=-1,keys=["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","PageUp","PageDown","Home","End"," "];setInterval(function(){var i=window.__currentSlideIndex;if(typeof i==="number"&&i!==last){last=i;try{parent.postMessage({webSlides:1,type:"slide",index:i},"*")}catch(e){}}},300);addEventListener("message",function(e){var d=e.data;if(e.source!==parent||!d||d.webSlides!==1||d.type!=="key"||keys.indexOf(d.key)<0)return;dispatchEvent(new KeyboardEvent("keydown",{key:d.key,bubbles:true,cancelable:true}))})})();</script>`;

/**
 * One trackpad swipe, one page. The templates turn a page when their wheel sum passes 50 and lock
 * `go()` for 700 ms, but a trackpad's inertia outlasts the lock and turns a second page. This
 * listener runs before the deck's (both on window, this one first in <head>, capture): it mirrors
 * the deck's sum, lets the event that crosses 50 through, then swallows every wheel event until
 * 200 ms pass without one. Passive, no preventDefault: the overview layer keeps scrolling. It
 * reads its timers from `window` so a test can run it against a stand-in.
 */
export const WHEEL_GUARD =
  `<script data-web-slides="wheel">(function(w){var acc=0,fired=false,accTO=null,quietTO=null;w.addEventListener("wheel",function(e){w.clearTimeout(quietTO);quietTO=w.setTimeout(function(){fired=false},200);if(fired){e.stopImmediatePropagation();return}acc+=e.deltaY+e.deltaX;w.clearTimeout(accTO);accTO=w.setTimeout(function(){acc=0},150);if(Math.abs(acc)>50){fired=true;acc=0}},{capture:true,passive:true})})(window);</script>`;

/**
 * A slide's animated elements stay hidden until their entrance plays. The templates' `go()` moves
 * the deck at once but plays the entrance 450 ms later, and an entrance that already ran leaves
 * inline `opacity:1`, so a slide seen before slid in fully shown, then blanked and animated.
 * `go()` sets `window.__currentSlideIndex` synchronously; this accessor (the getter returns the
 * value, so the bridge and the deck read it as before) puts the incoming slide's `[data-anim]`
 * back in its before-entrance state at that moment: animations cancelled, inline opacity and
 * transform cleared, the templates' CSS hides them (`.15` in a pipeline). Only on a change of
 * index, with `motion-ready` and without low power. The Swiss template also animates elements
 * without `data-anim` (`.tl-node`, `.row-fill`…) that have no CSS hidden state; they are left alone.
 * The style hides `[data-anim]` before Motion loads (the templates show them until `motion-ready`
 * and then hide them): not in low power, and a timer lifts it after 4 s in case Motion never loads
 * (its own failure fallback sets inline `opacity:1`, which wins anyway). It reads `document` and
 * timers from `window` so a test can run it against a stand-in.
 */
export const ANIM_GUARD =
  `<style data-web-slides="anim">html:not(.ws-anim-shown) body:not(.motion-ready):not(.low-power) [data-anim]{opacity:0}</style>` +
  `<script data-web-slides="anim">(function(w){var d=w.document,v;function hide(i){var b=d.body;if(typeof i!=="number"||!b||!b.classList.contains("motion-ready")||b.classList.contains("low-power")||w.__lowPowerMode===true)return;var s=d.querySelectorAll(".slide")[i];if(!s)return;var a=s.querySelectorAll("[data-anim]");for(var k=0;k<a.length;k++){var el=a[k];if(el.getAnimations)el.getAnimations().forEach(function(x){x.cancel()});el.style.opacity="";el.style.transform=""}}try{Object.defineProperty(w,"__currentSlideIndex",{configurable:true,enumerable:true,get:function(){return v},set:function(n){var p=v;v=n;if(n!==p){try{hide(n)}catch(e){}}}})}catch(e){}try{w.setTimeout(function(){try{d.documentElement.classList.add("ws-anim-shown")}catch(e){}},4000)}catch(e){}})(window);</script>`;

/** `add` first thing in <head> (or at the very start when there is no <head>). */
function intoHead(html: string, add: string): string {
  const m = /<head\b[^>]*>/i.exec(html);
  if (m) return html.slice(0, m.index + m[0].length) + add + html.slice(m.index + m[0].length);
  return add + html;
}

/** What both served copies get: the wheel guard and the animation guard. */
const GUARDS = WHEEL_GUARD + ANIM_GUARD;

/** The in-page view: the storage stand-in, the bridge, then the guards. */
export function withShim(html: string): string {
  return intoHead(html, STORAGE_SHIM + VIEW_BRIDGE + GUARDS);
}

/** The Present tab: only the guards (same origin, no stand-in or bridge needed). */
export function withGuards(html: string): string {
  return intoHead(html, GUARDS);
}

const BASE_HEADERS = { "cache-control": "no-cache", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };

/**
 * GET decks/<id>/<rest> (`view`: sandboxed, shimmed) or present/<id>/<rest> (`present`): a file of
 * the deck directory; HTML is served with the deck's local files inlined.
 */
export async function serveDeckFile(dir: string, rest: string, method: string, mode: "view" | "present" = "view"): Promise<Response> {
  const path = rest === "" ? "index.html" : rest;
  const file = await resolveInside(dir, path);
  if (!file) return new Response("Not found", { status: 404, headers: BASE_HEADERS });
  const headers = { ...BASE_HEADERS, "content-type": typeOf(file), "content-security-policy": mode === "view" ? DECK_CSP : PRESENT_CSP };
  if (/\.html?$/i.test(file)) {
    const inlined = await inlineDeck(dirOf(file), await Bun.file(file).text());
    const html = mode === "view" ? withShim(inlined) : withGuards(inlined);
    return new Response(method === "HEAD" ? null : html, { headers });
  }
  return new Response(method === "HEAD" ? null : Bun.file(file), { headers });
}

const dirOf = (file: string) => file.slice(0, file.lastIndexOf(sep));

/** The deck as one HTML file to save: local files inlined, no shim or bridge (a saved file has its own origin and no app around it). */
export async function downloadHtml(dir: string): Promise<string | null> {
  const file = await resolveInside(dir, "index.html");
  if (!file) return null;
  return inlineDeck(dir, await Bun.file(file).text());
}

/** mtime of index.html in ms, 0 when there is none yet. */
export async function deckVersion(dir: string): Promise<number> {
  try {
    const s = await lstat(join(dir, "index.html"));
    return s.isFile() ? Math.floor(s.mtimeMs) : 0;
  } catch {
    return 0;
  }
}

/** The deck's <title>, cleaned; null when it has none or still carries the template's placeholder. */
export function titleOf(html: string): string | null {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  if (!m) return null;
  const t = m[1]!.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
  if (!t || t.includes("[必填]")) return null;
  return t.slice(0, 120);
}

/** Every file under a directory, relative paths, for tests and checks. */
export async function listFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (d: string) => {
    for (const e of await readdir(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) await walk(p);
      else if (e.isFile()) out.push(relative(dir, p));
    }
  };
  await walk(dir).catch(() => {});
  return out.sort();
}
