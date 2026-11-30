/**
 * The app's records in one SQLite file under the data directory: the decks (what the form said,
 * the agent's session, the version of index.html last seen) and the messages of each deck's
 * conversation (the person's, and the agent's reply with its steps and run state).
 */
import { Database } from "bun:sqlite";

export type Style = "A" | "B";
export type DeckLang = "zh" | "en";
/** `running`: a turn is going; `done`: the last turn ended (a deck may exist); `failed`: it did not. */
export type DeckStatus = "running" | "done" | "failed";

export type Deck = {
  id: string;
  title: string;
  topic: string;
  style: Style;
  audience: string;
  slides: number;
  lang: DeckLang;
  uploads: string[];
  status: DeckStatus;
  sessionId: string | null;
  /** The person's model pick for this deck (`runtime/tier`); null: the Space's default. */
  model: string | null;
  /** The runtime the current session runs on; null: not known (a deck from before it was recorded). */
  sessionRuntime: string | null;
  /** mtime (ms) of index.html when last seen; 0 before the first version. */
  version: number;
  createdAt: number;
  updatedAt: number;
};

export type MessageStatus = "done" | "running" | "failed" | "stopped";
/** What an agent message shows, in order: its text as written and one line per tool step. */
export type Part = { k: "text" | "step"; v: string };
export type Message = {
  id: number;
  deck: string;
  role: "user" | "agent";
  text: string;
  parts: Part[];
  status: MessageStatus;
  error: string | null;
  detail: string | null;
  runId: string | null;
  lastSeq: number;
  /** On an agent message: the `runtime/tier` the turn was asked to run on; null: the default. */
  model: string | null;
  /** On a user message: the names (in uploads/) of the files attached to it. */
  files: string[];
  createdAt: number;
  finishedAt: number | null;
};

type DeckRow = {
  id: string; title: string; topic: string; style: string; audience: string; slides: number; lang: string;
  uploads: string; status: string; session_id: string | null; version: number; created_at: number; updated_at: number;
  model: string | null; session_runtime: string | null;
};
type MessageRow = {
  id: number; deck: string; role: string; text: string; steps: string; status: string; error: string | null; detail: string | null;
  run_id: string | null; last_seq: number; created_at: number; finished_at: number | null; model: string | null; files: string | null;
};

const deckOf = (r: DeckRow): Deck => ({
  id: r.id, title: r.title, topic: r.topic, style: r.style as Style, audience: r.audience, slides: r.slides, lang: r.lang as DeckLang,
  uploads: JSON.parse(r.uploads) as string[], status: r.status as DeckStatus, sessionId: r.session_id, model: r.model ?? null,
  sessionRuntime: r.session_runtime ?? null, version: r.version, createdAt: r.created_at, updatedAt: r.updated_at,
});
const messageOf = (r: MessageRow): Message => ({
  id: r.id, deck: r.deck, role: r.role as Message["role"], text: r.text, parts: JSON.parse(r.steps) as Part[],
  status: r.status as MessageStatus, error: r.error, detail: r.detail, runId: r.run_id, lastSeq: r.last_seq,
  model: r.model ?? null, files: JSON.parse(r.files || "[]") as string[], createdAt: r.created_at, finishedAt: r.finished_at,
});

export type NewDeck = Pick<Deck, "id" | "title" | "topic" | "style" | "audience" | "slides" | "lang" | "uploads"> & { model?: string | null };

/** Columns added after the first release: added in place to an older file, nothing dropped. */
const ADDED: Record<string, [string, string][]> = {
  decks: [["model", "TEXT"], ["session_runtime", "TEXT"]],
  messages: [["model", "TEXT"], ["files", "TEXT NOT NULL DEFAULT '[]'"]],
};

export class Store {
  readonly db: Database;
  constructor(path: string, private now: () => number = Date.now) {
    this.db = new Database(path, { create: true });
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS decks (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, topic TEXT NOT NULL, style TEXT NOT NULL, audience TEXT NOT NULL,
        slides INTEGER NOT NULL, lang TEXT NOT NULL, uploads TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL,
        session_id TEXT, version INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT, deck TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
        role TEXT NOT NULL, text TEXT NOT NULL, steps TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL,
        error TEXT, detail TEXT, run_id TEXT, last_seq INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL, finished_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS messages_deck ON messages(deck, id);
    `);
    for (const [table, cols] of Object.entries(ADDED)) {
      const have = new Set((this.db.query(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name));
      for (const [name, type] of cols) if (!have.has(name)) this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
    }
  }

  close() {
    this.db.close();
  }

  addDeck(d: NewDeck): Deck {
    const t = this.now();
    this.db
      .query("INSERT INTO decks (id, title, topic, style, audience, slides, lang, uploads, status, model, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'running', ?, ?, ?)")
      .run(d.id, d.title, d.topic, d.style, d.audience, d.slides, d.lang, JSON.stringify(d.uploads), d.model ?? null, t, t);
    return this.deck(d.id)!;
  }

  deck(id: string): Deck | null {
    const r = this.db.query("SELECT * FROM decks WHERE id = ?").get(id) as DeckRow | null;
    return r ? deckOf(r) : null;
  }

  /** Newest first. */
  decks(): Deck[] {
    return (this.db.query("SELECT * FROM decks ORDER BY created_at DESC, rowid DESC").all() as DeckRow[]).map(deckOf);
  }

  patchDeck(id: string, p: Partial<Pick<Deck, "title" | "status" | "sessionId" | "version" | "model" | "sessionRuntime" | "uploads">>): Deck {
    const sets: string[] = [];
    const vals: (string | number | null)[] = [];
    if (p.title !== undefined) sets.push("title = ?"), vals.push(p.title);
    if (p.status !== undefined) sets.push("status = ?"), vals.push(p.status);
    if (p.sessionId !== undefined) sets.push("session_id = ?"), vals.push(p.sessionId);
    if (p.version !== undefined) sets.push("version = ?"), vals.push(p.version);
    if (p.model !== undefined) sets.push("model = ?"), vals.push(p.model);
    if (p.sessionRuntime !== undefined) sets.push("session_runtime = ?"), vals.push(p.sessionRuntime);
    if (p.uploads !== undefined) sets.push("uploads = ?"), vals.push(JSON.stringify(p.uploads));
    sets.push("updated_at = ?");
    vals.push(this.now());
    this.db.query(`UPDATE decks SET ${sets.join(", ")} WHERE id = ?`).run(...vals, id);
    const d = this.deck(id);
    if (!d) throw new Error(`no deck ${id}`);
    return d;
  }

  removeDeck(id: string) {
    this.db.query("DELETE FROM decks WHERE id = ?").run(id);
  }

  addMessage(m: { deck: string; role: Message["role"]; text: string; status: MessageStatus; model?: string | null; files?: string[] }): Message {
    const r = this.db
      .query("INSERT INTO messages (deck, role, text, status, model, files, created_at, finished_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id")
      .get(m.deck, m.role, m.text, m.status, m.model ?? null, JSON.stringify(m.files ?? []), this.now(), m.status === "running" ? null : this.now()) as { id: number };
    return this.message(r.id)!;
  }

  message(id: number): Message | null {
    const r = this.db.query("SELECT * FROM messages WHERE id = ?").get(id) as MessageRow | null;
    return r ? messageOf(r) : null;
  }

  messages(deck: string): Message[] {
    return (this.db.query("SELECT * FROM messages WHERE deck = ? ORDER BY id").all(deck) as MessageRow[]).map(messageOf);
  }

  running(deck?: string): Message[] {
    const rows = deck
      ? this.db.query("SELECT * FROM messages WHERE status = 'running' AND deck = ? ORDER BY id").all(deck)
      : this.db.query("SELECT * FROM messages WHERE status = 'running' ORDER BY id").all();
    return (rows as MessageRow[]).map(messageOf);
  }

  patchMessage(id: number, p: Partial<Pick<Message, "text" | "parts" | "runId" | "lastSeq">>): Message {
    const sets: string[] = [];
    const vals: (string | number | null)[] = [];
    if (p.text !== undefined) sets.push("text = ?"), vals.push(p.text);
    if (p.parts !== undefined) sets.push("steps = ?"), vals.push(JSON.stringify(p.parts));
    if (p.runId !== undefined) sets.push("run_id = ?"), vals.push(p.runId);
    if (p.lastSeq !== undefined) sets.push("last_seq = ?"), vals.push(p.lastSeq);
    if (sets.length) this.db.query(`UPDATE messages SET ${sets.join(", ")} WHERE id = ?`).run(...vals, id);
    return this.message(id)!;
  }

  finishMessage(id: number, status: Exclude<MessageStatus, "running">, error?: string, detail?: string): Message {
    this.db
      .query("UPDATE messages SET status = ?, error = ?, detail = ?, finished_at = ? WHERE id = ?")
      .run(status, error ?? null, detail ? detail.slice(0, 1000) : null, this.now(), id);
    return this.message(id)!;
  }
}
