/**
 * The decks and their conversations with the writer agent: create a deck from the form, send a
 * follow-up into the same session, read each run's events into its message, watch index.html while
 * a run is going, stop, delete, and attach again at boot to runs that were going.
 * Everything that changes goes out to the page's event stream through `subscribe`.
 */
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { AppError } from "./errors.ts";
import { checkModel, type DeckForm, type FileIn, titleFromTopic } from "./form.ts";
import { deckVersion, titleOf, DECK_ID } from "./deckfiles.ts";
import { firstMessage, followUpMessage, freshSessionMessage, type Upload } from "./prompt.ts";
import { parseEvent, SpaceError, type ModelChoices, type RunStream, type Space } from "./space.ts";
import type { Deck, Message, Part, Store } from "./store.ts";

export type LiveEvent = { type: "deck"; deck: Deck } | { type: "message"; message: Message } | { type: "gone"; id: string };

const MAX_PARTS = 400;

/** The runtime of a `runtime/tier` pick. */
const runtimeOf = (model: string) => model.slice(0, model.indexOf("/"));

/** One turn's call: the session to continue (none: a new one), the pick, its runtime, and the message for a new session. */
type Turn = { sessionId?: string; model: string | null; runtime: string | null; restate?: () => string };

export function newId(): string {
  const a = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => a[b % a.length]).join("");
}

export class Slides {
  private listeners = new Set<(e: LiveEvent) => void>();
  private reading = new Set<number>();
  readonly pending = new Set<Promise<void>>();
  private pollMs: number;
  private retryMs: number;
  private modelTtlMs: number;
  private clock: () => number;
  private modelCache: { at: number; value: ModelChoices } | null = null;
  private modelLoad: Promise<ModelChoices & { stale?: true }> | null = null;

  constructor(
    readonly store: Store,
    readonly dataDir: string,
    readonly space: Space | null,
    readonly agent = "writer",
    opts: { pollMs?: number; retryMs?: number; modelTtlMs?: number; now?: () => number } = {},
  ) {
    this.pollMs = opts.pollMs ?? 1500;
    this.retryMs = opts.retryMs ?? 1000;
    this.modelTtlMs = opts.modelTtlMs ?? 30_000;
    this.clock = opts.now ?? Date.now;
  }

  /**
   * The writer's model choices on this machine, as the Space lists them, kept 30 s. Without a Space:
   * none. When the Space does not answer: none, marked `stale` (the page then offers only Default,
   * and a pick is left for the Space to judge).
   */
  async models(): Promise<ModelChoices & { stale?: true }> {
    if (!this.space) return { options: [], defaultRuntime: null };
    const c = this.modelCache;
    if (c && this.clock() - c.at < this.modelTtlMs) return c.value;
    if (this.modelLoad) return this.modelLoad;
    const space = this.space;
    this.modelLoad = (async () => {
      try {
        const value = await space.models(this.agent);
        this.modelCache = { at: this.clock(), value };
        return value;
      } catch {
        return { options: [], defaultRuntime: null, stale: true as const };
      } finally {
        this.modelLoad = null;
      }
    })();
    return this.modelLoad;
  }

  dir(id: string): string {
    if (!DECK_ID.test(id)) throw new AppError("not_found", 404);
    return join(this.dataDir, "decks", id);
  }

  subscribe(fn: (e: LiveEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(e: LiveEvent) {
    for (const fn of this.listeners) {
      try {
        fn(e);
      } catch {
        // a closed stream
      }
    }
  }

  private emitDeck(d: Deck) {
    this.emit({ type: "deck", deck: d });
  }
  private emitMessage(m: Message) {
    this.emit({ type: "message", message: m });
  }

  must(id: string): Deck {
    const d = DECK_ID.test(id) ? this.store.deck(id) : null;
    if (!d) throw new AppError("not_found", 404);
    return d;
  }

  uploads(deck: Deck): Upload[] {
    const dir = this.dir(deck.id);
    return deck.uploads.map((name) => {
      const ext = name.slice(name.lastIndexOf(".")).toLowerCase();
      const kind = [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"].includes(ext) ? "image" : ext === ".pdf" ? "pdf" : "text";
      return { name, path: join(dir, "uploads", name), kind } as Upload;
    });
  }

  async create(form: DeckForm): Promise<{ deck: Deck; message: Message }> {
    if (!this.space) throw new AppError("space_unavailable", 503);
    const choices = await this.models();
    checkModel(form.model, choices.options);
    const id = newId();
    const dir = join(this.dataDir, "decks", id);
    await mkdir(join(dir, "uploads"), { recursive: true });
    for (const f of form.files) await Bun.write(join(dir, "uploads", f.name), f.file);
    let deck = this.store.addDeck({
      id,
      title: titleFromTopic(form.topic),
      topic: form.topic,
      style: form.style,
      audience: form.audience,
      slides: form.slides,
      lang: form.lang,
      uploads: form.files.map((f) => f.name),
      model: form.model ?? null,
    });
    this.store.addMessage({ deck: id, role: "user", text: form.topic, status: "done" });
    const reply = this.store.addMessage({ deck: id, role: "agent", text: "", status: "running", model: deck.model });
    this.emitDeck(deck);
    const message = firstMessage(deck, dir, this.uploads(deck));
    const m = await this.start(deck, reply, message, { model: deck.model, runtime: deck.model ? runtimeOf(deck.model) : choices.defaultRuntime });
    deck = this.store.deck(id)!;
    return { deck, message: m };
  }

  /**
   * A follow-up. `model`: undefined keeps the deck's pick, null clears it (the Space's default), a
   * `runtime/tier` sets it. A session stays on one runtime (the Space refuses a switch), so a turn
   * whose runtime differs from the session's starts a new session with a message that says again
   * what the agent needs; the deck itself is not touched.
   */
  async send(id: string, text: string, model?: string | null, files: FileIn[] = []): Promise<Message> {
    if (!this.space) throw new AppError("space_unavailable", 503);
    this.must(id);
    if (this.store.running(id).length) throw new AppError("busy", 409);
    const choices = await this.models();
    if (model !== undefined) checkModel(model, choices.options);
    let deck = this.must(id);
    if (this.store.running(id).length) throw new AppError("busy", 409);
    if (model !== undefined && model !== deck.model) deck = this.store.patchDeck(id, { model });
    const dir = this.dir(id);
    // Attachments: written only now (the turn is not refused), names already unique among the deck's uploads.
    if (files.length) {
      await mkdir(join(dir, "uploads"), { recursive: true });
      for (const f of files) await Bun.write(join(dir, "uploads", f.name), f.file);
      deck = this.store.patchDeck(id, { uploads: [...deck.uploads, ...files.map((f) => f.name)] });
    }
    const added = new Set(files.map((f) => f.name));
    const all = this.uploads(deck);
    const newFiles = all.filter((u) => added.has(u.name));
    const user = this.store.addMessage({ deck: id, role: "user", text, status: "done", files: files.map((f) => f.name) });
    this.emitMessage(user);
    const reply = this.store.addMessage({ deck: id, role: "agent", text: "", status: "running", model: deck.model });
    this.emitDeck(this.store.patchDeck(id, { status: "running" }));
    const runtime = deck.model ? runtimeOf(deck.model) : choices.defaultRuntime;
    // A known session runtime that differs: a new session. An unknown one (a deck from before it was
    // recorded) with an explicit pick: a new session too, to be safe; with no pick, the same session.
    const fresh = !!deck.sessionId && (deck.sessionRuntime ? !!runtime && runtime !== deck.sessionRuntime : !!deck.model);
    const restate = () =>
      deck.version > 0
        ? freshSessionMessage(deck, dir, text, newFiles, all)
        : // No deck yet (the first turn failed before writing one): the form again.
          `${firstMessage(deck, dir, this.uploads(deck))}\n\nThe person also wrote, after the form:\n<<<\n${text}\n>>>`;
    const sessionId = fresh ? undefined : deck.sessionId ?? undefined;
    const message = sessionId ? followUpMessage(deck, dir, text, newFiles) : restate();
    return this.start(deck, reply, message, { sessionId, model: deck.model, runtime, restate });
  }

  private async start(deck: Deck, reply: Message, message: string, turn: Turn): Promise<Message> {
    this.emitMessage(reply);
    const body = (msg: string, sessionId?: string) => ({ message: msg, ...(sessionId ? { sessionId } : {}), ...(turn.model ? { model: turn.model } : {}), permissionMode: "bypassPermissions" });
    let run: RunStream;
    let fresh = !turn.sessionId;
    try {
      try {
        run = await this.space!.chat(this.agent, body(message, turn.sessionId));
      } catch (e) {
        // The session is on another runtime than we knew: once more, as a new session.
        if (!(turn.sessionId && turn.restate && e instanceof SpaceError && e.status === 400 && /switch runtimes/i.test(e.message))) throw e;
        fresh = true;
        run = await this.space!.chat(this.agent, body(turn.restate()));
      }
    } catch (e) {
      const busy = e instanceof SpaceError && e.status === 409;
      const done = this.store.finishMessage(reply.id, "failed", busy ? "busy" : "chat_failed", (e as Error).message);
      this.emitMessage(done);
      this.emitDeck(this.store.patchDeck(deck.id, { status: deck.version ? "done" : "failed" }));
      return done;
    }
    // A new session has no id until its init event; its runtime is known now. An older session learns its runtime here.
    const cur = this.store.deck(deck.id);
    if (cur) {
      const p: Parameters<Store["patchDeck"]>[1] = {};
      if (fresh) {
        if (cur.sessionId) p.sessionId = null;
        if (cur.sessionRuntime !== turn.runtime) p.sessionRuntime = turn.runtime;
      } else if (!cur.sessionRuntime && turn.runtime) p.sessionRuntime = turn.runtime;
      if (Object.keys(p).length) this.emitDeck(this.store.patchDeck(deck.id, p));
    }
    const m = this.store.patchMessage(reply.id, { runId: run.runId });
    this.emitMessage(m);
    this.read(m.id, run);
    return m;
  }

  private read(id: number, first: RunStream | null) {
    if (this.reading.has(id)) return;
    this.reading.add(id);
    const p = this.consume(id, first).finally(() => {
      this.reading.delete(id);
      this.pending.delete(p);
    });
    this.pending.add(p);
  }

  /** index.html's mtime against the deck's version; a change updates the title and tells the page. */
  async look(id: string): Promise<Deck | null> {
    const d = this.store.deck(id);
    if (!d) return null;
    const v = await deckVersion(this.dir(id));
    if (v === d.version) return d;
    let title: string | null = null;
    if (v) title = titleOf(await Bun.file(join(this.dir(id), "index.html")).text().catch(() => ""));
    const next = this.store.patchDeck(id, { version: v, ...(title ? { title } : {}) });
    this.emitDeck(next);
    return next;
  }

  private async consume(id: number, first: RunStream | null): Promise<void> {
    const start = this.store.message(id);
    if (!start) return;
    const deckId = start.deck;
    const watch = setInterval(() => void this.look(deckId).catch(() => {}), this.pollMs);
    const seen = new Set<string>();
    let run = first;
    let error = "";
    let status = "";
    let ended = false;
    try {
      for (let attempt = 0; attempt < 5 && !ended; attempt++) {
        const m = this.store.message(id);
        if (!m || m.status !== "running" || !m.runId) return;
        if (!run) {
          if (attempt > 0) await Bun.sleep(this.retryMs * attempt);
          try {
            run = await this.space!.attach(this.agent, m.runId, m.lastSeq);
          } catch (e) {
            if (e instanceof SpaceError && e.status === 404) {
              error = "interrupted";
              break;
            }
            continue;
          }
        }
        try {
          for await (const ev of run.events) {
            const cur = this.store.message(id);
            if (!cur) return;
            const p = parseEvent(ev.data);
            const patch: Parameters<Store["patchMessage"]>[1] = {};
            if (ev.seq !== null) patch.lastSeq = ev.seq;
            if (p.session) {
              const d = this.store.deck(deckId);
              if (d && d.sessionId !== p.session) this.store.patchDeck(deckId, { sessionId: p.session });
            }
            let parts: Part[] | null = null;
            if (p.text) {
              parts = [...cur.parts, { k: "text", v: p.text }];
              patch.text = cur.text ? `${cur.text}\n\n${p.text}` : p.text;
            }
            if (p.step && !(p.stepId && seen.has(p.stepId))) {
              if (p.stepId) seen.add(p.stepId);
              parts = [...(parts ?? cur.parts), { k: "step", v: p.step }];
            }
            if (p.result && !cur.text && !patch.text) {
              parts = [...(parts ?? cur.parts), { k: "text", v: p.result }];
              patch.text = p.result;
            }
            if (parts) patch.parts = parts.slice(-MAX_PARTS);
            if (p.error) {
              error = p.error;
              status = p.status ?? status;
            }
            if (p.done) ended = true;
            const keys = Object.keys(patch);
            if (keys.length === 1 && keys[0] === "lastSeq") this.store.patchMessage(id, patch);
            else if (keys.length) this.emitMessage(this.store.patchMessage(id, patch));
          }
        } catch {
          // the stream broke; attach again below
        }
        run = null;
      }
    } finally {
      clearInterval(watch);
    }
    const m = this.store.message(id);
    if (!m || m.status !== "running") return;
    const deck = (await this.look(deckId)) ?? this.store.deck(deckId);
    let done: Message;
    if (ended && !error) done = this.store.finishMessage(id, "done");
    else if (status === "stopped") done = this.store.finishMessage(id, "stopped");
    else if (error === "interrupted") done = this.store.finishMessage(id, "failed", "interrupted");
    else done = this.store.finishMessage(id, "failed", "chat_failed", error || "the event stream closed before the run ended");
    // A turn that ended well but left no index.html is a failure the page names.
    if (done.status === "done" && deck && !deck.version) done = this.store.finishMessage(id, "failed", "no_deck");
    this.emitMessage(done);
    // The list mark: a deck that exists is done, whatever the last turn did; none yet is failed.
    if (deck) this.emitDeck(this.store.patchDeck(deckId, { status: deck.version ? "done" : "failed" }));
  }

  /** At boot: attach again to the runs that were going when the process stopped. */
  resume(): number {
    let n = 0;
    for (const m of this.store.running()) {
      if (!this.space || !m.runId) {
        this.emitMessage(this.store.finishMessage(m.id, "failed", this.space ? "interrupted" : "space_unavailable"));
        const d = this.store.deck(m.deck);
        if (d) this.store.patchDeck(d.id, { status: d.version ? "done" : "failed" });
        continue;
      }
      this.read(m.id, null);
      n++;
    }
    return n;
  }

  async stop(id: string): Promise<boolean> {
    this.must(id);
    const m = this.store.running(id)[0];
    if (!m) return false;
    if (this.space && m.runId) {
      try {
        await this.space.stop(this.agent, m.runId);
        return true;
      } catch {
        // the run is gone: close the message here
      }
    }
    this.emitMessage(this.store.finishMessage(m.id, "stopped"));
    const d = this.store.deck(id)!;
    this.emitDeck(this.store.patchDeck(id, { status: d.version ? "done" : "failed" }));
    return true;
  }

  async remove(id: string): Promise<void> {
    this.must(id);
    await this.stop(id).catch(() => false);
    this.store.removeDeck(id);
    await rm(this.dir(id), { recursive: true, force: true });
    this.emit({ type: "gone", id });
  }
}
