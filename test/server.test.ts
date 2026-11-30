import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, mkdir, rm, symlink, writeFile, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { apiRoutes, deckFiles, downloadName, downloadNameUtf8, sameOrigin } from "../src/api.ts";
import { ANIM_GUARD, DECK_CSP, PRESENT_CSP, WHEEL_GUARD, inlineDeck, resolveInside, serveDeckFile, titleOf, withShim } from "../src/deckfiles.ts";
import { AppError } from "../src/errors.ts";
import { checkModel, parseDeckForm, parseMessage, parseMessageModel, safeName, titleFromTopic } from "../src/form.ts";
import { firstMessage, followUpMessage, freshSessionMessage, minutesFor } from "../src/prompt.ts";
import { Slides } from "../src/slides.ts";
import { choicesOf, parseEvent, sseEvents, spaceClient, toolLine, SpaceError, type ChatStart, type ModelChoices, type RunStream, type Space } from "../src/space.ts";
import { Store } from "../src/store.ts";
import { escapeHtml, renderMarkdown } from "../public/md.ts";

let tmp: string;
beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), "web-slides-test-"));
});
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

const stream = (chunks: string[]) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      for (const s of chunks) c.enqueue(new TextEncoder().encode(s));
      c.close();
    },
  });

async function collect<T>(it: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const x of it) out.push(x);
  return out;
}

describe("SSE and events", () => {
  test("sseEvents splits blocks across chunks and keeps ids", async () => {
    const evs = await collect(sseEvents(stream(["id: 1\ndata: {\"a\":1}\n\n: keep", "alive\n\nid: 2\nda", "ta: {\"b\":2}\n\n"])));
    expect(evs).toEqual([
      { seq: 1, data: '{"a":1}' },
      { seq: 2, data: '{"b":2}' },
    ]);
  });

  test("parseEvent reads init, assistant text and tools, result, error, done", () => {
    expect(parseEvent('{"type":"system","subtype":"init","session_id":"s1"}')).toEqual({ session: "s1" });
    const a = parseEvent(JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: " Hello " }, { type: "tool_use", id: "t1", name: "Write", input: { file_path: "/x/decks/abc/index.html" } }] } }));
    expect(a).toEqual({ text: "Hello", step: "Writing index.html", stepId: "t1" });
    expect(parseEvent('{"type":"result","session_id":"s2","is_error":false,"result":"done"}')).toEqual({ session: "s2", result: "done" });
    expect(parseEvent('{"type":"result","is_error":true,"result":""}').error).toBe("the runtime reported an error");
    expect(parseEvent('{"type":"error","error":"boom","status":"stopped"}')).toEqual({ error: "boom", status: "stopped" });
    expect(parseEvent('{"type":"done"}')).toEqual({ done: true });
    expect(parseEvent("not json")).toEqual({});
  });

  test("toolLine reads as a person would", () => {
    expect(toolLine("Read", { file_path: "/a/b/SKILL.md" })).toBe("Reading SKILL.md");
    expect(toolLine("Edit", { file_path: "/a/index.html" })).toBe("Editing index.html");
    expect(toolLine("Bash", { command: "zsh -lc 'cat skills/guizang-ppt-skill/SKILL.md'" })).toBe("Running cat skills/guizang-ppt-skill/SKILL.md");
    expect(toolLine("Bash", { command: "bun scripts/check-deck.ts /data/decks/abc --style B" })).toBe("Running bun scripts/check-deck.ts abc --style B");
    expect(toolLine("Glob", { pattern: "**/*.md" })).toBe("Searching **/*.md");
  });
});

describe("form", () => {
  const fd = (o: Record<string, string>, files: File[] = []) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(o)) f.set(k, v);
    for (const file of files) f.append("files", file);
    return f;
  };
  const code = (fn: () => unknown) => {
    try {
      fn();
    } catch (e) {
      return (e as AppError).code;
    }
    return null;
  };

  test("accepts a complete form and names files safely", () => {
    const form = parseDeckForm(fd({ topic: " Why write ", style: "B", slides: "8", lang: "en", audience: "  team   offsite " }, [new File(["x"], "My Notes (1).md"), new File(["y"], "../../etc/a.PNG")]));
    expect(form).toMatchObject({ topic: "Why write", style: "B", slides: 8, lang: "en", audience: "team offsite" });
    expect(form.files.map((f) => [f.name, f.kind])).toEqual([["My-Notes-1.md", "text"], ["a.png", "image"]]);
  });

  test("refuses what is missing or wrong, by code", () => {
    expect(code(() => parseDeckForm(fd({ style: "A" })))).toBe("topic_missing");
    expect(code(() => parseDeckForm(fd({ topic: "x", style: "C" })))).toBe("style_invalid");
    expect(code(() => parseDeckForm(fd({ topic: "x", style: "A", slides: "9" })))).toBe("slides_invalid");
    expect(code(() => parseDeckForm(fd({ topic: "x", style: "A", lang: "fr" })))).toBe("lang_invalid");
    expect(code(() => parseDeckForm(fd({ topic: "x".repeat(12_001), style: "A" })))).toBe("topic_too_long");
    expect(code(() => parseDeckForm(fd({ topic: "x", style: "A" }, [new File(["x"], "run.exe")])))).toBe("file_type");
    expect(code(() => parseDeckForm(fd({ topic: "x", style: "A" }, Array.from({ length: 9 }, (_, i) => new File(["x"], `${i}.txt`)))))).toBe("too_many_files");
    expect(code(() => parseMessage({ text: "  " }))).toBe("message_empty");
    expect(code(() => parseMessage({ text: "x".repeat(8001) }))).toBe("message_too_long");
    expect(parseMessage({ text: " shorter " })).toBe("shorter");
  });

  test("safeName dedupes and titleFromTopic takes the first line", () => {
    const taken = new Set<string>();
    expect([safeName("a.md", taken), safeName("A.md", taken), safeName("图.png", taken)]).toEqual(["a.md", "A-2.md", "file.png"]);
    expect(titleFromTopic("# Why small teams\nmore")).toBe("Why small teams");
  });
});

describe("prompt", () => {
  const deck = { id: "abcdefghijkl", title: "t", topic: "Why small teams should write things down", style: "B" as const, audience: "", slides: 8, lang: "en" as const, uploads: [], status: "running" as const, sessionId: null, model: null, sessionRuntime: null, version: 0, createdAt: 0, updatedAt: 0 };
  test("the first message answers all seven questions and names the directory", () => {
    const m = firstMessage(deck, "/data/decks/abcdefghijkl", [{ name: "a.png", path: "/data/decks/abcdefghijkl/uploads/a.png", kind: "image" }]);
    for (const n of [1, 2, 3, 4, 5, 6, 7]) expect(m).toContain(`\n${n}. `);
    expect(m).toContain("Deck directory (absolute; write only here): /data/decks/abcdefghijkl");
    expect(m).toContain("/data/decks/abcdefghijkl/uploads/a.png");
    expect(m).toContain(`--style B --target-minutes ${minutesFor(8)}`);
    expect(m).toContain("English");
    expect(m.length).toBeLessThan(20_000);
  });
  test("a follow-up carries the directory again", () => {
    const m = followUpMessage(deck, "/data/decks/abcdefghijkl", "make the cover title shorter");
    expect(m).toContain("/data/decks/abcdefghijkl/index.html");
    expect(m).toContain("make the cover title shorter");
  });
});

describe("deck files", () => {
  test("resolveInside refuses traversal, absolute paths and symlinks out", async () => {
    const deck = join(tmp, "deck");
    await mkdir(join(deck, "images"), { recursive: true });
    await writeFile(join(deck, "index.html"), "<p>hi</p>");
    await writeFile(join(deck, "images", "a.png"), "png");
    await writeFile(join(tmp, "secret.txt"), "secret");
    await symlink(join(tmp, "secret.txt"), join(deck, "link.txt"));
    expect(await resolveInside(deck, "index.html")).toBeTruthy();
    expect(await resolveInside(deck, "images/a.png")).toBeTruthy();
    for (const bad of ["../secret.txt", "images/../../secret.txt", "%2e%2e/secret.txt", "..%2fsecret.txt", "/etc/passwd", "link.txt", "images", "a\\..\\b", "x%00"]) {
      expect(await resolveInside(deck, bad)).toBeNull();
    }
  });

  test("inlineDeck turns local files into data URLs and leaves remote ones", async () => {
    const deck = join(tmp, "deck");
    await mkdir(join(deck, "assets"), { recursive: true });
    await mkdir(join(deck, "images"), { recursive: true });
    await writeFile(join(deck, "assets", "motion.min.js"), "export const animate=1");
    await writeFile(join(deck, "images", "01-cover.png"), "PNG");
    const html = `<link rel="stylesheet" href="https://fonts.googleapis.com/x"><img src="images/01-cover.png"><div style="background:url('./images/01-cover.png')"></div><script type="module">m=await import('./assets/motion.min.js');n=await import('https://cdn.jsdelivr.net/npm/motion')</script><img src="images/missing.png"><img src="../secret.png">`;
    const out = await inlineDeck(deck, html);
    expect(out).toContain('href="https://fonts.googleapis.com/x"');
    expect(out).toContain(`src="data:image/png;base64,${btoa("PNG")}"`);
    expect(out).toContain(`url('data:image/png;base64,${btoa("PNG")}')`);
    expect(out).toContain(`import('data:text/javascript;base64,${btoa("export const animate=1")}')`);
    expect(out).toContain("import('https://cdn.jsdelivr.net/npm/motion')");
    expect(out).toContain('src="images/missing.png"');
    expect(out).toContain('src="../secret.png"');
  });

  test("served decks are sandboxed, shimmed and refuse paths out", async () => {
    const deck = join(tmp, "deck");
    await mkdir(deck, { recursive: true });
    await writeFile(join(deck, "index.html"), "<html><head><title>T</title></head><body></body></html>");
    const res = await serveDeckFile(deck, "", "GET");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-security-policy")).toBe(DECK_CSP);
    expect(DECK_CSP).not.toContain("allow-same-origin");
    const text = await res.text();
    expect(text.indexOf('data-web-slides="storage"')).toBeGreaterThan(text.indexOf("<head>"));
    expect((await serveDeckFile(deck, "../x", "GET")).status).toBe(404);
    expect(withShim("<p>x</p>").startsWith("<script")).toBe(true);
  });

  test("the wheel guard lets one page turn through per gesture", () => {
    const body = /^<script data-web-slides="wheel">([\s\S]*)<\/script>$/.exec(WHEEL_GUARD)![1]!;
    let now = 0;
    let nextId = 1;
    const timers = new Map<number, { at: number; fn: () => void }>();
    const advance = (ms: number) => {
      const end = now + ms;
      for (;;) {
        let id = 0, at = Infinity;
        for (const [k, t] of timers) if (t.at <= end && t.at < at) (id = k), (at = t.at);
        if (!id) break;
        const t = timers.get(id)!;
        timers.delete(id);
        now = t.at;
        t.fn();
      }
      now = end;
    };
    let handler: ((e: unknown) => void) | null = null;
    let opts: unknown;
    const fakeWindow = {
      addEventListener: (type: string, fn: (e: unknown) => void, o: unknown) => {
        expect(type).toBe("wheel");
        handler = fn;
        opts = o;
      },
      setTimeout: (fn: () => void, ms: number) => {
        const id = nextId++;
        timers.set(id, { at: now + ms, fn });
        return id;
      },
      clearTimeout: (id: number | null) => {
        if (id != null) timers.delete(id);
      },
    };
    new Function("window", body)(fakeWindow);
    expect(opts).toEqual({ capture: true, passive: true });
    const wheel = (deltaY: number) => {
      let stopped = false;
      handler!({ deltaY, deltaX: 0, stopImmediatePropagation: () => (stopped = true), preventDefault: () => { throw new Error("preventDefault"); } });
      return !stopped;
    };
    // One swipe with inertia: 20 events of 10, 16 ms apart. 10..60: the 6th crosses 50 and passes.
    const passed: boolean[] = [];
    for (let i = 0; i < 20; i++) {
      if (i) advance(16);
      passed.push(wheel(10));
    }
    expect(passed).toEqual([...Array(6).fill(true), ...Array(14).fill(false)]);
    // A new swipe after a pause goes through at once, and again turns only once.
    advance(250);
    const again: boolean[] = [];
    for (let i = 0; i < 8; i++) {
      if (i) advance(16);
      again.push(wheel(-10));
    }
    expect(again).toEqual([...Array(6).fill(true), false, false]);
  });

  test("the animation guard hides the incoming slide's animated elements when the page turn starts", () => {
    expect(ANIM_GUARD).toContain("html:not(.ws-anim-shown) body:not(.motion-ready):not(.low-power) [data-anim]{opacity:0}");
    const body = /<script data-web-slides="anim">([\s\S]*)<\/script>$/.exec(ANIM_GUARD)![1]!;
    const classes = (...init: string[]) => {
      const s = new Set(init);
      return { contains: (c: string) => s.has(c), add: (c: string) => void s.add(c), remove: (c: string) => void s.delete(c) };
    };
    let cancelled = 0;
    const el = () => ({
      style: { opacity: "1", transform: "none" },
      getAnimations: () => [{ cancel: () => cancelled++ }],
    });
    const slides = [0, 1, 2].map(() => {
      const els = [el(), el()];
      return { els, querySelectorAll: (sel: string) => (sel === "[data-anim]" ? els : []) };
    });
    const html = classes();
    const doc = {
      body: { classList: classes() },
      documentElement: { classList: html },
      querySelectorAll: (sel: string) => (sel === ".slide" ? slides : []),
    };
    const timers: { ms: number; fn: () => void }[] = [];
    const w: Record<string, unknown> = { document: doc, setTimeout: (fn: () => void, ms: number) => timers.push({ ms, fn }) };
    new Function("window", body)(w);
    const touched = (i: number) => slides[i]!.els.some((e) => e.style.opacity === "" || e.style.transform === "");

    // Before Motion is ready (the deck's first go()): nothing is touched, the value reads back.
    expect(w.__currentSlideIndex).toBeUndefined();
    w.__currentSlideIndex = 0;
    expect(w.__currentSlideIndex).toBe(0);
    expect(touched(0)).toBe(false);

    doc.body.classList.add("motion-ready");
    w.__currentSlideIndex = 1;
    expect(w.__currentSlideIndex).toBe(1);
    expect(slides[1]!.els.map((e) => e.style)).toEqual([{ opacity: "", transform: "" }, { opacity: "", transform: "" }]);
    expect(cancelled).toBe(2);
    expect(touched(0) || touched(2)).toBe(false);

    // The same index again (→ on the last slide) leaves the slide as it is.
    slides[1]!.els.forEach((e) => (e.style = { opacity: "1", transform: "none" }));
    w.__currentSlideIndex = 1;
    expect(touched(1)).toBe(false);
    expect(cancelled).toBe(2);

    // Low power, by class or by flag: nothing touched.
    doc.body.classList.add("low-power");
    w.__currentSlideIndex = 2;
    expect(w.__currentSlideIndex).toBe(2);
    expect(touched(2)).toBe(false);
    doc.body.classList.remove("low-power");
    w.__lowPowerMode = true;
    w.__currentSlideIndex = 0;
    expect(touched(0)).toBe(false);
    expect(cancelled).toBe(2);
    w.__lowPowerMode = false;

    // An index with no slide does not throw.
    w.__currentSlideIndex = 9;
    expect(w.__currentSlideIndex).toBe(9);

    // The safety timer lifts the pre-Motion hiding after 4 s.
    expect(timers.map((t) => t.ms)).toEqual([4000]);
    expect(html.contains("ws-anim-shown")).toBe(false);
    timers[0]!.fn();
    expect(html.contains("ws-anim-shown")).toBe(true);
  });

  test("titleOf skips the template placeholder", () => {
    expect(titleOf("<title>Write it down · Team</title>")).toBe("Write it down · Team");
    expect(titleOf("<title>[必填] 替换为 PPT 标题 · Deck Title</title>")).toBeNull();
    expect(titleOf("<p>none</p>")).toBeNull();
  });
});

describe("api helpers", () => {
  test("sameOrigin refuses sandboxed and cross-site writes", () => {
    const req = (method: string, headers: Record<string, string>) => new Request("http://app.localhost/api/decks", { method, headers: { host: "app.localhost", ...headers } });
    expect(sameOrigin(req("GET", { origin: "null" }))).toBe(true);
    expect(sameOrigin(req("POST", { origin: "null" }))).toBe(false);
    expect(sameOrigin(req("POST", { origin: "http://evil.example" }))).toBe(false);
    expect(sameOrigin(req("POST", { origin: "http://app.localhost" }))).toBe(true);
    expect(sameOrigin(req("POST", { "sec-fetch-site": "cross-site" }))).toBe(false);
    expect(sameOrigin(req("DELETE", { "sec-fetch-site": "same-origin" }))).toBe(true);
  });
  test("downloadName is ASCII", () => {
    expect(downloadName("Why Small Teams · Write")).toBe("why-small-teams-write.html");
    expect(downloadName("为什么写下来")).toBe("deck.html");
  });
  test("downloadNameUtf8 keeps the real title, tidied", () => {
    expect(downloadNameUtf8("番茄工作法 · 给新同事的午间分享")).toBe("番茄工作法-给新同事的午间分享.html");
    expect(downloadNameUtf8("Why Small Teams · Write")).toBe("Why-Small-Teams-Write.html");
    expect(downloadNameUtf8('a/b:c*d?"e"<f>|g\\h\u0001i')).toBe("a-b-c-d-e-f-g-h-i.html");
    expect(downloadNameUtf8("  ..--Q&A - notes--..  ")).toBe("Q&A-notes.html");
    expect(downloadNameUtf8("")).toBe("deck.html");
    expect(downloadNameUtf8(" / * ? ")).toBe("deck.html");
    // 59 letters then an emoji (a surrogate pair) then more: the cut keeps the emoji whole.
    const long = downloadNameUtf8(`${"a".repeat(59)}😀${"b".repeat(10)}`);
    expect(long).toBe(`${"a".repeat(59)}😀.html`);
    expect(Array.from(downloadNameUtf8("长".repeat(100))).length).toBe(60 + ".html".length);
  });
});

describe("markdown", () => {
  test("escapes HTML and renders the common blocks", () => {
    const html = renderMarkdown("# Title\n\nSome **bold** and `<b>code</b>` <script>x</script>\n\n- one\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n[ok](https://x.example) [bad](javascript:alert(1))");
    expect(html).toContain("<h3>Title</h3>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<code>&lt;b&gt;code&lt;/b&gt;</code>");
    expect(html).toContain("&lt;script&gt;x&lt;/script&gt;");
    expect(html).toContain("<ul><li>one</li><li>two</li></ul>");
    expect(html).toContain("<td>1</td>");
    expect(html).toContain('<a href="https://x.example"');
    expect(html).not.toContain("javascript:");
    expect(escapeHtml(`"'&`)).toBe("&quot;&#39;&amp;");
  });
});

// ---- the runner, against a Space that plays back scripted runs ----
type Scripted = { body: ChatStart; events: string[] };
const CHOICES: ModelChoices = {
  defaultRuntime: "claude",
  options: [
    { value: "claude/intermediate", runtime: "claude", tier: "intermediate", model: "claude-sonnet" },
    { value: "claude/advanced", runtime: "claude", tier: "advanced", model: "claude-opus" },
    { value: "codex/intermediate", runtime: "codex", tier: "intermediate", model: "gpt-5" },
    { value: "codex/advanced", runtime: "codex", tier: "advanced", model: "gpt-5-pro", unavailable: "signed-out" },
  ],
};
function fakeSpace(script: (body: ChatStart, n: number) => string[] | Error, models: () => ModelChoices | Error = () => CHOICES): Space & { calls: Scripted[]; stopped: string[]; modelCalls: number } {
  const calls: Scripted[] = [];
  const stopped: string[] = [];
  const toStream = (lines: string[]): RunStream["events"] => (async function* () {
    let seq = 0;
    for (const data of lines) {
      await Bun.sleep(5);
      yield { seq: ++seq, data };
    }
  })();
  const space = {
    calls,
    stopped,
    modelCalls: 0,
    async models() {
      space.modelCalls++;
      const r = models();
      if (r instanceof Error) throw r;
      return r;
    },
    async chat(_agent: string, body: ChatStart) {
      const r = script(body, calls.length);
      if (r instanceof Error) throw r;
      calls.push({ body, events: r });
      return { runId: `run-${calls.length}`, events: toStream(r) };
    },
    async attach() {
      throw new SpaceError(404, "gone");
    },
    async stop(_a: string, runId: string) {
      stopped.push(runId);
    },
  };
  return space;
}

const ev = {
  init: (s: string) => JSON.stringify({ type: "system", subtype: "init", session_id: s }),
  text: (t: string) => JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: t }] } }),
  write: (path: string) => JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id: path, name: "Write", input: { file_path: path } }] } }),
  result: (s: string) => JSON.stringify({ type: "result", session_id: s, is_error: false, result: "ok" }),
  done: JSON.stringify({ type: "done" }),
};

async function settle(slides: Slides) {
  while (slides.pending.size) await Promise.all([...slides.pending]);
}

describe("runner", () => {
  const form = (o: Partial<{ topic: string }> = {}) => ({ topic: o.topic ?? "Why small teams should write things down", style: "B" as const, audience: "", slides: 8, lang: "en" as const, files: [new File(["# notes"], "notes.md")].map((f) => ({ name: "notes.md", kind: "text" as const, file: f })), model: null });

  test("create, write, finish; a follow-up goes to the same session", async () => {
    const store = new Store(join(tmp, "db.sqlite"));
    let dir = "";
    const space = fakeSpace((body, n) => {
      dir = /Deck directory \(absolute; write only here\): (\S+)/.exec(body.message)?.[1] ?? /in (\S+) \(the deck is/.exec(body.message)?.[1] ?? dir;
      return n === 0 ? [ev.init("sess-1"), ev.text("Reading the skill."), ev.write(`${dir}/index.html`), ev.text("Made an 8-slide Swiss deck."), ev.result("sess-1"), ev.done] : [ev.init("sess-1"), ev.text("Shortened the cover title."), ev.done];
    });
    const slides = new Slides(store, tmp, space, "writer", { pollMs: 5 });
    const seen: string[] = [];
    slides.subscribe((e) => seen.push(e.type));
    // The agent "writes" the deck while the run streams.
    const { deck } = await slides.create(form());
    expect(space.calls[0]!.body.permissionMode).toBe("bypassPermissions");
    expect(space.calls[0]!.body.sessionId).toBeUndefined();
    expect(await Bun.file(join(tmp, "decks", deck.id, "uploads", "notes.md")).text()).toBe("# notes");
    await writeFile(join(tmp, "decks", deck.id, "index.html"), "<title>Write It Down</title>");
    await settle(slides);
    let d = store.deck(deck.id)!;
    expect(d.status).toBe("done");
    expect(d.sessionId).toBe("sess-1");
    expect(d.version).toBeGreaterThan(0);
    expect(d.title).toBe("Write It Down");
    const msgs = store.messages(deck.id);
    expect(msgs.map((m) => [m.role, m.status])).toEqual([["user", "done"], ["agent", "done"]]);
    expect(msgs[1]!.parts).toEqual([{ k: "text", v: "Reading the skill." }, { k: "step", v: "Writing index.html" }, { k: "text", v: "Made an 8-slide Swiss deck." }]);
    expect(msgs[1]!.lastSeq).toBe(6);

    const before = d.version;
    const m = await slides.send(deck.id, "make the cover title shorter");
    expect(m.status).toBe("running");
    expect(space.calls[1]!.body.sessionId).toBe("sess-1");
    expect(space.calls[1]!.body.message).toContain(`${dir}/index.html`);
    const later = new Date(before + 5000);
    await writeFile(join(tmp, "decks", deck.id, "index.html"), "<title>Write It</title>");
    await utimes(join(tmp, "decks", deck.id, "index.html"), later, later);
    await settle(slides);
    d = store.deck(deck.id)!;
    expect(d.version).not.toBe(before);
    expect(d.title).toBe("Write It");
    expect(seen).toContain("deck");
    expect(seen).toContain("message");
    store.close();
  });

  test("a finished turn without index.html fails with no_deck; a busy deck refuses a second turn", async () => {
    const store = new Store(join(tmp, "db.sqlite"));
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const space: Space = {
      async chat() {
        return {
          runId: "r1",
          events: (async function* () {
            yield { seq: 1, data: ev.init("s") };
            await gate;
            yield { seq: 2, data: ev.done };
          })(),
        };
      },
      async attach() {
        throw new SpaceError(404, "gone");
      },
      async stop() {},
      async models() {
        return CHOICES;
      },
    };
    const slides = new Slides(store, tmp, space, "writer", { pollMs: 5 });
    const { deck } = await slides.create(form());
    await expect(slides.send(deck.id, "again")).rejects.toMatchObject({ code: "busy", status: 409 });
    release();
    await settle(slides);
    const agent = store.messages(deck.id).find((m) => m.role === "agent")!;
    expect(agent.status).toBe("failed");
    expect(agent.error).toBe("no_deck");
    expect(store.deck(deck.id)!.status).toBe("failed");
    store.close();
  });

  test("a Space that refuses the turn leaves a failed message with the reason", async () => {
    const store = new Store(join(tmp, "db.sqlite"));
    const slides = new Slides(store, tmp, fakeSpace(() => new SpaceError(501, "runtime codex is not configured")), "writer");
    const { message } = await slides.create(form());
    expect(message.status).toBe("failed");
    expect(message.error).toBe("chat_failed");
    expect(message.detail).toContain("not configured");
    store.close();
  });

  test("without a Space nothing is created; remove deletes files and rows", async () => {
    const store = new Store(join(tmp, "db.sqlite"));
    const none = new Slides(store, tmp, null);
    await expect(none.create(form())).rejects.toMatchObject({ code: "space_unavailable" });
    const slides = new Slides(store, tmp, fakeSpace(() => [ev.done]), "writer");
    const { deck } = await slides.create(form());
    await settle(slides);
    await slides.remove(deck.id);
    expect(store.deck(deck.id)).toBeNull();
    expect(await Bun.file(join(tmp, "decks", deck.id, "uploads", "notes.md")).exists()).toBe(false);
    expect(() => slides.must("../../etc")).toThrow();
    store.close();
  });

  test("the HTTP routes: list, read, download, deck files, error codes", async () => {
    const store = new Store(join(tmp, "db.sqlite"));
    const slides = new Slides(store, tmp, fakeSpace(() => [ev.done]), "writer");
    const { deck } = await slides.create(form());
    await settle(slides);
    await writeFile(join(tmp, "decks", deck.id, "index.html"), '<html><head><title>Notes</title></head><body><img src="images/x.png"></body></html>');
    await mkdir(join(tmp, "decks", deck.id, "images"));
    await writeFile(join(tmp, "decks", deck.id, "images", "x.png"), "PNG");
    const routes = apiRoutes(slides) as unknown as Record<string, Record<string, (r: Request) => Promise<Response>>>;
    const call = (path: string, method: string, params: Record<string, string> = {}, init: RequestInit = {}) => {
      const req = Object.assign(new Request(`http://app.localhost${path}`, { method, ...init, headers: { host: "app.localhost", ...(init.headers as Record<string, string> | undefined) } }), { params });
      const key = Object.keys(routes).find((k) => new RegExp(`^${k.replace(/:[a-z]+/g, "[^/]+")}$`).test(path))!;
      return routes[key]![method]!(req);
    };
    expect(((await (await call("/api/decks", "GET")).json()) as { decks: unknown[] }).decks.length).toBe(1);
    expect((await call("/api/decks/zzzzzzzzzzzz", "GET", { id: "zzzzzzzzzzzz" })).status).toBe(404);
    const dl = await call(`/api/decks/${deck.id}/download`, "GET", { id: deck.id });
    expect(dl.headers.get("content-disposition")).toContain("attachment");
    expect(await dl.text()).toContain(`src="data:image/png;base64,${btoa("PNG")}"`);
    const bad = await call(`/api/decks/${deck.id}/messages`, "POST", { id: deck.id }, { body: JSON.stringify({ text: "" }), headers: { "content-type": "application/json" } });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ ok: false, error: "message_empty" });
    const sandboxed = await call(`/api/decks/${deck.id}`, "DELETE", { id: deck.id }, { headers: { origin: "null" } });
    expect(sandboxed.status).toBe(403);
    const file = await deckFiles(slides, new Request(`http://app.localhost/decks/${deck.id}/images/x.png`));
    expect(file!.headers.get("content-security-policy")).toBe(DECK_CSP);
    expect((await deckFiles(slides, new Request(`http://app.localhost/decks/${deck.id}`)))!.status).toBe(301);
    // The URL parser already folds plain dot segments: such a request never reaches a deck.
    expect((await deckFiles(slides, new Request(`http://app.localhost/decks/${deck.id}/uploads/../../../db.sqlite`)))?.status ?? 404).toBe(404);
    expect((await deckFiles(slides, new Request(`http://app.localhost/decks/${deck.id}/..%2f..%2fdb.sqlite`)))!.status).toBe(404);
    expect(await deckFiles(slides, new Request("http://app.localhost/other"))).toBeNull();
    // The Present tab: the app's origin (presenter mode needs it), fetches limited to the CDNs, no shim.
    const present = await deckFiles(slides, new Request(`http://app.localhost/present/${deck.id}/?mode=audience`));
    expect(present!.headers.get("content-security-policy")).toBe(PRESENT_CSP);
    expect(PRESENT_CSP).not.toContain("sandbox");
    expect(PRESENT_CSP).toContain("connect-src https://fonts.googleapis.com");
    const ptext = await present!.text();
    expect(ptext).not.toContain('data-web-slides="storage"');
    expect(ptext).not.toContain('data-web-slides="bridge"');
    expect(ptext).toContain(`src="data:image/png;base64,${btoa("PNG")}"`);
    store.close();
  });

  test("the view gets the bridge; Present and the download do not; ?slide is left to the deck", async () => {
    const store = new Store(join(tmp, "db.sqlite"));
    const slides = new Slides(store, tmp, fakeSpace(() => [ev.done]), "writer");
    const { deck } = await slides.create(form());
    await settle(slides);
    store.patchDeck(deck.id, { title: "番茄工作法 · 给新同事的午间分享" });
    const html = '<html><head><title>番茄工作法 · 给新同事的午间分享</title></head><body><div id="hint"></div><div id="nav"></div></body></html>';
    await writeFile(join(tmp, "decks", deck.id, "index.html"), html);
    const view = await deckFiles(slides, new Request(`http://app.localhost/decks/${deck.id}/?v=1&slide=3`));
    expect(view!.status).toBe(200);
    const vtext = await view!.text();
    expect(vtext).toContain('<script data-web-slides="bridge">');
    expect(vtext).toContain("@media (max-width:1100px){#hint{display:none!important}}");
    expect(vtext).toContain('type:"slide"');
    expect(vtext.indexOf('data-web-slides="bridge"')).toBeLessThan(vtext.indexOf("<title>"));
    // The server does not act on ?slide: the deck's own script reads it.
    expect(vtext).toContain('<div id="hint"></div><div id="nav"></div>');
    expect(vtext).not.toContain("slide=3");
    expect(vtext).toContain('data-web-slides="storage"');
    expect(vtext).toContain('<script data-web-slides="wheel">');
    expect(vtext.indexOf('data-web-slides="wheel"')).toBeLessThan(vtext.indexOf("<title>"));
    expect(vtext).toContain('<style data-web-slides="anim">');
    expect(vtext).toContain('<script data-web-slides="anim">');
    expect(vtext.indexOf('data-web-slides="anim"')).toBeLessThan(vtext.indexOf("<title>"));
    const present = await deckFiles(slides, new Request(`http://app.localhost/present/${deck.id}/?slide=3`));
    const ptext = await present!.text();
    expect(ptext).toContain('<script data-web-slides="wheel">');
    expect(ptext.indexOf('data-web-slides="wheel"')).toBeLessThan(ptext.indexOf("<title>"));
    expect(ptext).toContain('<style data-web-slides="anim">');
    expect(ptext).toContain('<script data-web-slides="anim">');
    expect(ptext.indexOf('data-web-slides="anim"')).toBeLessThan(ptext.indexOf("<title>"));
    expect(ptext).not.toContain('data-web-slides="bridge"');
    expect(ptext).not.toContain('data-web-slides="storage"');
    const routes = apiRoutes(slides) as unknown as Record<string, Record<string, (r: Request) => Promise<Response>>>;
    const dl = await routes["/api/decks/:id/download"]!.GET!(Object.assign(new Request(`http://app.localhost/api/decks/${deck.id}/download`, { headers: { host: "app.localhost" } }), { params: { id: deck.id } }));
    expect(await dl.text()).not.toContain("data-web-slides");
    const cd = dl.headers.get("content-disposition")!;
    const title = store.deck(deck.id)!.title;
    expect(cd).toContain(`filename="${downloadName(title)}"`);
    expect(cd).toContain(`filename*=UTF-8''${encodeURIComponent(downloadNameUtf8(title))}`);
    store.close();
  });
});

// ---- model picks and attachments with a follow-up ----
describe("models", () => {
  const form = (model: string | null = null) => ({ topic: "Why small teams should write things down", style: "B" as const, audience: "", slides: 8, lang: "en" as const, files: [], model });
  /** Each call starts or continues a session: a new one is sess-<n>. */
  const sessions = (body: ChatStart, n: number) => [ev.init(body.sessionId ?? `sess-${n + 1}`), ev.text("ok"), ev.done];
  type Routes = Record<string, Record<string, (r: Request) => Promise<Response>>>;
  const caller = (slides: Slides) => {
    const routes = apiRoutes(slides) as unknown as Routes;
    return (path: string, method: string, params: Record<string, string> = {}, init: RequestInit = {}) => {
      const req = Object.assign(new Request(`http://app.localhost${path}`, { method, ...init, headers: { host: "app.localhost", ...(init.headers as Record<string, string> | undefined) } }), { params });
      const key = Object.keys(routes).find((k) => new RegExp(`^${k.replace(/:[a-z]+/g, "[^/]+")}$`).test(path))!;
      return routes[key]![method]!(req);
    };
  };
  const jsonBody = (o: unknown): RequestInit => ({ body: JSON.stringify(o), headers: { "content-type": "application/json" } });
  /** A deck with a written index.html and a session, after its first turn. */
  async function written(slides: Slides, model: string | null = null) {
    const { deck } = await slides.create(form(model));
    await writeFile(join(tmp, "decks", deck.id, "index.html"), "<title>Notes</title>");
    await settle(slides);
    return slides.store.deck(deck.id)!;
  }

  test("choicesOf takes this app's agent on this machine; the client asks /api/agents with the app token", async () => {
    const body = {
      agents: [
        { id: "studio/web-slides/writer", peer: "studio", runtime: "codex", modelOptions: [{ value: "codex/basic", runtime: "codex", tier: "basic", model: "x" }] },
        { id: "web-slides/writer", runtime: "claude", modelOptions: [...CHOICES.options, { value: "studio:codex/basic", runtime: "codex", tier: "basic", model: "x", machine: "studio" }] },
      ],
    };
    expect(choicesOf(body, "web-slides/writer")).toEqual(CHOICES);
    expect(choicesOf({ agents: [] }, "web-slides/writer")).toEqual({ options: [], defaultRuntime: null });
    expect(() => choicesOf({}, "web-slides/writer")).toThrow(SpaceError);
    let seen: { url: string; auth: string | null } | null = null;
    const fetcher = (async (url: string, init: RequestInit) => {
      seen = { url, auth: new Headers(init.headers).get("authorization") };
      return Response.json(body);
    }) as unknown as typeof fetch;
    const got = await spaceClient("http://space.local/", "tok", "web-slides", fetcher).models("writer");
    expect(got.defaultRuntime).toBe("claude");
    expect(seen!).toEqual({ url: "http://space.local/api/agents?icons=manifest", auth: "Bearer tok" });
  });

  test("api/models: options through and cached; empty without a Space; stale when the Space fails", async () => {
    const store = new Store(join(tmp, "db.sqlite"));
    let t = 0;
    const space = fakeSpace(sessions);
    const call = caller(new Slides(store, tmp, space, "writer", { now: () => t }));
    expect(await (await call("/api/models", "GET")).json()).toEqual({ ok: true, ...CHOICES });
    await call("/api/models", "GET");
    expect(space.modelCalls).toBe(1);
    t = 31_000;
    await call("/api/models", "GET");
    expect(space.modelCalls).toBe(2);
    expect(await (await caller(new Slides(store, tmp, null))("/api/models", "GET")).json()).toEqual({ ok: true, options: [], defaultRuntime: null });
    const failing = caller(new Slides(store, tmp, fakeSpace(sessions, () => new SpaceError(0, "the Space is not answering"))));
    const r = await failing("/api/models", "GET");
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, options: [], defaultRuntime: null, stale: true });
    store.close();
  });

  test("a pick is refused by shape, machine prefix, unknown or unavailable: model_invalid", async () => {
    const code = (fn: () => unknown) => {
      try {
        fn();
      } catch (e) {
        return (e as AppError).code;
      }
      return null;
    };
    const fd = (model: string) => {
      const f = new FormData();
      f.set("topic", "x");
      f.set("style", "A");
      f.set("model", model);
      return f;
    };
    for (const bad of ["claude", "Claude/advanced", "studio:codex/basic", "codex/", "/x", "a/b/c", "codex/adv anced"]) expect(code(() => parseDeckForm(fd(bad)))).toBe("model_invalid");
    expect(parseDeckForm(fd("")).model).toBeNull();
    expect(parseDeckForm(fd("codex/intermediate")).model).toBe("codex/intermediate");
    expect(parseMessageModel({ text: "x" })).toBeUndefined();
    expect(parseMessageModel({ text: "x", model: "" })).toBeNull();
    expect(code(() => parseMessageModel({ text: "x", model: 3 }))).toBe("model_invalid");
    expect(code(() => checkModel("codex/basic", CHOICES.options))).toBe("model_invalid");
    expect(code(() => checkModel("codex/advanced", CHOICES.options))).toBe("model_invalid");
    expect(code(() => checkModel("codex/basic", []))).toBeNull();

    const store = new Store(join(tmp, "db.sqlite"));
    const space = fakeSpace(sessions);
    const slides = new Slides(store, tmp, space, "writer", { pollMs: 5 });
    const call = caller(slides);
    const created = await call("/api/decks", "POST", {}, { body: fd("codex/advanced") });
    expect(created.status).toBe(400);
    expect(await created.json()).toEqual({ ok: false, error: "model_invalid", detail: "codex/advanced" });
    expect(store.decks().length).toBe(0);
    const deck = await written(slides);
    for (const model of ["studio:codex/intermediate", "codex/basic", "codex/advanced"]) {
      const r = await call(`/api/decks/${deck.id}/messages`, "POST", { id: deck.id }, jsonBody({ text: "x", model }));
      expect(r.status).toBe(400);
      expect(((await r.json()) as { error: string }).error).toBe("model_invalid");
    }
    expect(store.messages(deck.id).length).toBe(2);
    expect(space.calls.length).toBe(1);
    store.close();
  });

  test("the chat carries the pick; the deck and the agent message keep it; a tier of the same runtime keeps the session", async () => {
    const store = new Store(join(tmp, "db.sqlite"));
    const space = fakeSpace(sessions);
    const slides = new Slides(store, tmp, space, "writer", { pollMs: 5 });
    const deck = await written(slides, "claude/intermediate");
    expect(space.calls[0]!.body.model).toBe("claude/intermediate");
    expect(deck).toMatchObject({ model: "claude/intermediate", sessionRuntime: "claude", sessionId: "sess-1" });
    expect(store.messages(deck.id)[1]!.model).toBe("claude/intermediate");
    const call = caller(slides);
    expect((await call(`/api/decks/${deck.id}/messages`, "POST", { id: deck.id }, jsonBody({ text: "shorter", model: "claude/advanced" }))).status).toBe(202);
    await settle(slides);
    expect(space.calls[1]!.body).toMatchObject({ model: "claude/advanced", sessionId: "sess-1" });
    expect(space.calls[1]!.body.message).toContain("The person's message:");
    expect(store.deck(deck.id)).toMatchObject({ model: "claude/advanced", sessionId: "sess-1", sessionRuntime: "claude" });
    // No model in the body: the pick stays. An empty one: back to the default, sent without a model.
    await slides.send(deck.id, "again");
    await settle(slides);
    expect(space.calls[2]!.body.model).toBe("claude/advanced");
    await call(`/api/decks/${deck.id}/messages`, "POST", { id: deck.id }, jsonBody({ text: "default", model: "" }));
    await settle(slides);
    expect(space.calls[3]!.body.model).toBeUndefined();
    expect(space.calls[3]!.body.sessionId).toBe("sess-1");
    const msgs = store.messages(deck.id).filter((m) => m.role === "agent");
    expect(msgs.map((m) => m.model)).toEqual(["claude/intermediate", "claude/advanced", "claude/advanced", null]);
    expect(store.deck(deck.id)!.model).toBeNull();
    store.close();
  });

  test("another runtime starts a new session with the restating message", async () => {
    const store = new Store(join(tmp, "db.sqlite"));
    const space = fakeSpace(sessions);
    const slides = new Slides(store, tmp, space, "writer", { pollMs: 5 });
    const deck = await written(slides);
    expect(deck).toMatchObject({ model: null, sessionRuntime: "claude", sessionId: "sess-1" });
    await slides.send(deck.id, "make the cover title shorter", "codex/intermediate");
    const body = space.calls[1]!.body;
    expect(body.sessionId).toBeUndefined();
    expect(body.model).toBe("codex/intermediate");
    const dir = join(tmp, "decks", deck.id);
    expect(body.message).toContain(`Deck directory (absolute; write only here): ${dir}`);
    expect(body.message).toContain("new session");
    expect(body.message).toContain("do not start again from the skill's template");
    expect(body.message).toContain("make the cover title shorter");
    expect(body.message).toContain("--style B --target-minutes 12");
    // Until the new session names itself, the deck has none; its runtime is known at once.
    expect(store.deck(deck.id)).toMatchObject({ sessionId: null, sessionRuntime: "codex" });
    await settle(slides);
    expect(store.deck(deck.id)).toMatchObject({ sessionId: "sess-2", sessionRuntime: "codex", model: "codex/intermediate" });
    // Back to the default (claude): a new session again.
    await slides.send(deck.id, "back", null);
    expect(space.calls[2]!.body.sessionId).toBeUndefined();
    expect(space.calls[2]!.body.model).toBeUndefined();
    await settle(slides);
    expect(store.deck(deck.id)).toMatchObject({ sessionId: "sess-3", sessionRuntime: "claude" });
    store.close();
  });

  test("an older deck: no pick keeps its session and learns the runtime; a pick starts a new one; a refused switch is retried as new", async () => {
    const store = new Store(join(tmp, "db.sqlite"));
    let refuse = false;
    const space = fakeSpace((body, n) => (refuse && body.sessionId ? new SpaceError(400, "start a new conversation to switch runtimes") : sessions(body, n)));
    const slides = new Slides(store, tmp, space, "writer", { pollMs: 5 });
    const deck = await written(slides);
    store.patchDeck(deck.id, { sessionRuntime: null });
    await slides.send(deck.id, "one");
    await settle(slides);
    expect(space.calls[1]!.body.sessionId).toBe("sess-1");
    expect(store.deck(deck.id)!.sessionRuntime).toBe("claude");
    store.patchDeck(deck.id, { sessionRuntime: null });
    await slides.send(deck.id, "two", "claude/advanced");
    await settle(slides);
    expect(space.calls[2]!.body.sessionId).toBeUndefined();
    expect(store.deck(deck.id)).toMatchObject({ sessionRuntime: "claude", sessionId: "sess-3" });
    // The app thinks the session is on claude; the Space knows better and refuses: one retry, new session.
    refuse = true;
    const m = await slides.send(deck.id, "three", "claude/intermediate");
    expect(m.status).toBe("running");
    expect(space.calls.length).toBe(4);
    expect(space.calls[3]!.body.sessionId).toBeUndefined();
    expect(space.calls[3]!.body.message).toContain("new session");
    expect(space.calls[3]!.body.message).toContain("three");
    await settle(slides);
    expect(store.messages(deck.id).at(-1)!.status).toBe("done");
    expect(store.deck(deck.id)!.sessionId).toBe("sess-4");
    store.close();
  });

  test("a database of the old schema opens, keeps its rows and takes the new columns", async () => {
    const path = join(tmp, "old.sqlite");
    const { Database } = await import("bun:sqlite");
    const old = new Database(path, { create: true });
    old.exec(`
      CREATE TABLE decks (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, topic TEXT NOT NULL, style TEXT NOT NULL, audience TEXT NOT NULL,
        slides INTEGER NOT NULL, lang TEXT NOT NULL, uploads TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL,
        session_id TEXT, version INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      );
      CREATE TABLE messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT, deck TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
        role TEXT NOT NULL, text TEXT NOT NULL, steps TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL,
        error TEXT, detail TEXT, run_id TEXT, last_seq INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL, finished_at INTEGER
      );
      CREATE INDEX messages_deck ON messages(deck, id);
      INSERT INTO decks VALUES ('aaaaaaaaaaaa', 'Old', 'topic', 'A', '', 12, 'zh', '["a.md"]', 'done', 'sess-old', 5, 1, 1);
      INSERT INTO messages (deck, role, text, status, created_at, finished_at) VALUES ('aaaaaaaaaaaa', 'user', 'topic', 'done', 1, 1);
    `);
    old.close();
    for (let i = 0; i < 2; i++) {
      const store = new Store(path);
      const d = store.deck("aaaaaaaaaaaa")!;
      expect(d).toMatchObject({ title: "Old", sessionId: "sess-old", uploads: ["a.md"], model: i ? "codex/advanced" : null, sessionRuntime: i ? "codex" : null });
      expect(store.messages(d.id)[0]).toMatchObject({ text: "topic", model: null, files: [] });
      if (!i) {
        store.patchDeck(d.id, { model: "codex/advanced", sessionRuntime: "codex" });
        expect(store.addMessage({ deck: d.id, role: "user", text: "x", status: "done", files: ["b.png"] }).files).toEqual(["b.png"]);
      }
      store.close();
    }
  });

  test("a follow-up with attachments: stored under unique names, added to uploads, on the message, in the prompt", async () => {
    const store = new Store(join(tmp, "db.sqlite"));
    const space = fakeSpace(sessions);
    const slides = new Slides(store, tmp, space, "writer", { pollMs: 5 });
    const { deck: d0 } = await slides.create({ ...form(), files: [{ name: "notes.md", kind: "text" as const, file: new File(["# a"], "notes.md") }] });
    await writeFile(join(tmp, "decks", d0.id, "index.html"), "<title>Notes</title>");
    await settle(slides);
    const call = caller(slides);
    const fd = new FormData();
    fd.set("text", "use these");
    fd.set("model", "claude/advanced");
    fd.append("files", new File(["# b"], "Notes.md"));
    fd.append("files", new File(["PNG"], "chart.png"));
    const r = await call(`/api/decks/${d0.id}/messages`, "POST", { id: d0.id }, { body: fd });
    expect(r.status).toBe(202);
    const dir = join(tmp, "decks", d0.id);
    expect(await Bun.file(join(dir, "uploads", "Notes-2.md")).text()).toBe("# b");
    expect(await Bun.file(join(dir, "uploads", "chart.png")).text()).toBe("PNG");
    expect(store.deck(d0.id)!.uploads).toEqual(["notes.md", "Notes-2.md", "chart.png"]);
    expect(store.deck(d0.id)!.model).toBe("claude/advanced");
    const user = store.messages(d0.id).filter((m) => m.role === "user").at(-1)!;
    expect(user.files).toEqual(["Notes-2.md", "chart.png"]);
    const msg = space.calls[1]!.body.message;
    expect(space.calls[1]!.body.sessionId).toBe("sess-1");
    expect(msg).toContain(`- ${join(dir, "uploads", "Notes-2.md")} (text)`);
    expect(msg).toContain(`- ${join(dir, "uploads", "chart.png")} (image)`);
    expect(msg).not.toContain(join(dir, "uploads", "notes.md"));
    expect(msg).toContain("do not invent facts");
    expect(msg).toContain("faithfully");
    await settle(slides);
    // The restating message lists every upload of the deck, the new ones marked.
    const fresh = freshSessionMessage(store.deck(d0.id)!, dir, "x", slides.uploads(store.deck(d0.id)!).slice(2), slides.uploads(store.deck(d0.id)!));
    expect(fresh).toContain(`- ${join(dir, "uploads", "notes.md")} (text)\n`);
    expect(fresh).toContain(`- ${join(dir, "uploads", "chart.png")} (image) — new with this message`);
    // A plain JSON follow-up still works, and lists no files.
    expect((await call(`/api/decks/${d0.id}/messages`, "POST", { id: d0.id }, jsonBody({ text: "plain" }))).status).toBe(202);
    expect(space.calls[2]!.body.message).not.toContain("Attached files");
    expect(store.messages(d0.id).at(-2)!.files).toEqual([]);
    await settle(slides);
    store.close();
  });

  test("attachments that break the limits, or come while a turn runs, are refused and nothing is written", async () => {
    const store = new Store(join(tmp, "db.sqlite"));
    let release = () => {};
    let gated = false;
    const space = fakeSpace((body, n) => sessions(body, n));
    const slides = new Slides(store, tmp, space, "writer", { pollMs: 5 });
    const deck = await written(slides);
    const call = caller(slides);
    const post = (files: File[], text = "x") => {
      const fd = new FormData();
      fd.set("text", text);
      for (const f of files) fd.append("files", f);
      return call(`/api/decks/${deck.id}/messages`, "POST", { id: deck.id }, { body: fd });
    };
    const cases: [File[], string, string?][] = [
      [Array.from({ length: 9 }, (_, i) => new File(["x"], `${i}.txt`)), "too_many_files"],
      [[new File(["x"], "run.exe")], "file_type"],
      [[new File([new Uint8Array(20 * 1024 * 1024 + 1)], "big.pdf")], "file_too_large"],
      [[new File(["x"], "a.md")], "message_empty", " "],
    ];
    for (const [files, code, text] of cases) {
      const r = await post(files, text);
      expect(r.status).toBe(400);
      expect(((await r.json()) as { error: string }).error).toBe(code);
    }
    const uploads = async () => Array.from(new Bun.Glob("*").scanSync(join(tmp, "decks", deck.id, "uploads")));
    expect(await uploads()).toEqual([]);
    expect(store.messages(deck.id).length).toBe(2);
    // A turn that runs: the next message with a file is busy, and its file is not written.
    const gate = new Promise<void>((r) => (release = r));
    const slow: Space = {
      ...space,
      async chat() {
        gated = true;
        return { runId: "r9", events: (async function* () { yield { seq: 1, data: ev.init("sess-1") }; await gate; yield { seq: 2, data: ev.done }; })() };
      },
    };
    const busySlides = new Slides(store, tmp, slow, "writer", { pollMs: 5 });
    await busySlides.send(deck.id, "first");
    expect(gated).toBe(true);
    const r = await caller(busySlides)(`/api/decks/${deck.id}/messages`, "POST", { id: deck.id }, { body: (() => { const f = new FormData(); f.set("text", "x"); f.append("files", new File(["x"], "late.md")); return f; })() });
    expect(r.status).toBe(409);
    expect(await uploads()).toEqual([]);
    expect(store.deck(deck.id)!.uploads).toEqual([]);
    release();
    await settle(busySlides);
    store.close();
  });
});
