/**
 * The app's HTTP surface, relative to its own origin: the JSON API under api/, the page's event
 * stream api/live, and the decks' files under decks/<id>/ (sandboxed, see src/deckfiles.ts).
 */
import { AppError, errorResponse } from "./errors.ts";
import { type FileIn, parseDeckForm, parseFiles, parseMessage, parseMessageModel, parseModel } from "./form.ts";
import { DECK_ID, downloadHtml, serveDeckFile } from "./deckfiles.ts";
import type { LiveEvent, Slides } from "./slides.ts";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });

/** Writes come from the app's own page only: never from a sandboxed deck (Origin: null) or another site. */
export function sameOrigin(req: Request): boolean {
  if (req.method === "GET" || req.method === "HEAD") return true;
  const origin = req.headers.get("origin");
  if (origin === "null") return false;
  if (origin) {
    try {
      return new URL(origin).host === (req.headers.get("host") ?? new URL(req.url).host);
    } catch {
      return false;
    }
  }
  const site = req.headers.get("sec-fetch-site");
  return !site || site === "same-origin" || site === "none";
}

type Handler = (req: Request & { params: Record<string, string> }) => Response | Promise<Response>;
const wrap = (fn: Handler): Handler => async (req) => {
  try {
    if (!sameOrigin(req)) throw new AppError("cross_origin", 403);
    return await fn(req);
  } catch (e) {
    return errorResponse(e);
  }
};

/** A file name for the download: the title in ASCII, else "deck". */
export function downloadName(title: string): string {
  const ascii = title.normalize("NFKD").replace(/[^\x20-\x7e]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).toLowerCase();
  return `${ascii || "deck"}.html`;
}

/**
 * The real title as a file name, for `filename*=UTF-8''…`: characters no file system allows and
 * runs of space become "-", a separator of only punctuation (" · ") one "-", at most 60 characters.
 */
export function downloadNameUtf8(title: string): string {
  const trim = (s: string) => s.replace(/^[.\-\s]+|[.\-\s]+$/g, "");
  const tidy = title
    .normalize("NFC")
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-[\p{P}-]*-/gu, "-");
  // Array.from counts code points, so the cut never splits a surrogate pair.
  const name = trim(Array.from(trim(tidy)).slice(0, 60).join(""));
  return `${name || "deck"}.html`;
}

/** RFC 5987 value: encodeURIComponent leaves ' ( ) * as they are, which the attribute does not allow. */
const rfc5987 = (s: string) => encodeURIComponent(s).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export function liveStream(slides: Slides, signal: AbortSignal, keepaliveMs = 20_000): Response {
  const enc = new TextEncoder();
  let off = () => {};
  let timer: ReturnType<typeof setInterval> | undefined;
  const body = new ReadableStream<Uint8Array>({
    start(ctrl) {
      const send = (s: string) => {
        try {
          ctrl.enqueue(enc.encode(s));
        } catch {
          close();
        }
      };
      const close = () => {
        off();
        if (timer) clearInterval(timer);
        try {
          ctrl.close();
        } catch {
          // already closed
        }
      };
      send(": hello\n\n");
      off = slides.subscribe((e: LiveEvent) => send(`data: ${JSON.stringify(e)}\n\n`));
      timer = setInterval(() => send(": keepalive\n\n"), keepaliveMs);
      signal.addEventListener("abort", close);
    },
    cancel() {
      off();
      if (timer) clearInterval(timer);
    },
  });
  return new Response(body, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}

export function apiRoutes(slides: Slides) {
  return {
    "/api/decks": {
      GET: wrap(() => json({ ok: true, decks: slides.store.decks() })),
      POST: wrap(async (req) => {
        let fd: FormData;
        try {
          fd = await req.formData();
        } catch {
          throw new AppError("bad_request");
        }
        const { deck, message } = await slides.create(parseDeckForm(fd));
        return json({ ok: true, deck, message }, 202);
      }),
    },
    "/api/decks/:id": {
      GET: wrap((req) => {
        const deck = slides.must(req.params.id!);
        return json({ ok: true, deck, messages: slides.store.messages(deck.id) });
      }),
      DELETE: wrap(async (req) => {
        await slides.remove(req.params.id!);
        return json({ ok: true });
      }),
    },
    "/api/models": {
      GET: wrap(async () => json({ ok: true, ...(await slides.models()) })),
    },
    "/api/decks/:id/messages": {
      // JSON { text, model? }, or multipart (text, model?, files…) when the message carries attachments.
      POST: wrap(async (req) => {
        const deck = slides.must(req.params.id!);
        let text: string;
        let model: string | null | undefined;
        let files: FileIn[] = [];
        if ((req.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) {
          let fd: FormData;
          try {
            fd = await req.formData();
          } catch {
            throw new AppError("bad_request");
          }
          const v = fd.get("text");
          text = parseMessage({ text: typeof v === "string" ? v : "" });
          const m = fd.get("model");
          model = m === null ? undefined : parseModel(m);
          files = parseFiles(fd, new Set(deck.uploads.map((n) => n.toLowerCase())));
        } else {
          const body = await req.json().catch(() => null);
          text = parseMessage(body);
          model = parseMessageModel(body);
        }
        const message = await slides.send(req.params.id!, text, model, files);
        return json({ ok: true, message }, 202);
      }),
    },
    "/api/decks/:id/stop": {
      POST: wrap(async (req) => json({ ok: true, stopped: await slides.stop(req.params.id!) })),
    },
    "/api/decks/:id/download": {
      GET: wrap(async (req) => {
        const deck = slides.must(req.params.id!);
        const html = await downloadHtml(slides.dir(deck.id));
        if (html === null) throw new AppError("no_deck", 404);
        return new Response(html, {
          headers: {
            "content-type": "text/html; charset=utf-8",
            "content-disposition": `attachment; filename="${downloadName(deck.title)}"; filename*=UTF-8''${rfc5987(downloadNameUtf8(deck.title))}`,
            "cache-control": "no-store",
          },
        });
      }),
    },
    "/api/live": { GET: (req: Request) => liveStream(slides, req.signal) },
  };
}

const DECK_PATH = /^\/(decks|present)\/([^/]+)(?:\/(.*))?$/;

/** decks/<id>/<path> (the sandboxed view) and present/<id>/<path> (the Present tab): the deck directory's files, nothing else. */
export async function deckFiles(slides: Slides, req: Request): Promise<Response | null> {
  const url = new URL(req.url);
  const m = DECK_PATH.exec(url.pathname);
  if (!m) return null;
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
  const id = m[2]!;
  if (!DECK_ID.test(id) || !slides.store.deck(id)) return new Response("Not found", { status: 404 });
  // decks/<id> without the slash would resolve the deck's relative links one level up.
  if (m[3] === undefined) return new Response(null, { status: 301, headers: { location: `${id}/${url.search}` } });
  return serveDeckFile(slides.dir(id), m[3], req.method, m[1] === "present" ? "present" : "view");
}
