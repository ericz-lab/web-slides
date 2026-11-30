/** The new-deck form and the composer, checked before anything is stored. */
import { AppError } from "./errors.ts";
import type { ModelOption } from "./space.ts";
import type { DeckLang, Style } from "./store.ts";

export const LIMITS = {
  topic: 12_000,
  audience: 200,
  message: 8_000,
  files: 8,
  fileBytes: 20 * 1024 * 1024,
  totalBytes: 60 * 1024 * 1024,
} as const;
export const SLIDE_CHOICES = [8, 12, 20] as const;

const KINDS: Record<string, "image" | "text" | "pdf"> = {
  ".png": "image", ".jpg": "image", ".jpeg": "image", ".gif": "image", ".webp": "image", ".svg": "image",
  ".md": "text", ".markdown": "text", ".txt": "text", ".pdf": "pdf",
};

export type FileIn = { name: string; kind: "image" | "text" | "pdf"; file: File };
/** `model`: the person's pick, `runtime/tier`; null: the Space's default. */
export type DeckForm = { topic: string; style: Style; audience: string; slides: number; lang: DeckLang; files: FileIn[]; model: string | null };

/**
 * A model pick: `runtime/tier` of this machine. Narrower than the Space's MODEL_RE (which also takes a
 * bare tier or model id): the picker only ever sends a pair, and `machine:` is refused, because an
 * agent chat runs on the app's own machine.
 */
export const MODEL_PICK = /^[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9._-]*$/;

/** Empty is the default (null); anything else must have the shape, at most 100 characters. */
export function parseModel(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "string" || raw.length > 100 || !MODEL_PICK.test(raw.trim())) throw new AppError("model_invalid");
  return raw.trim();
}

/** With the Space's choices known, a pick must be one of them and pickable now; unknown choices leave it to the Space. */
export function checkModel(model: string | null | undefined, options: ModelOption[]): void {
  if (model == null || !options.length) return;
  if (!options.some((o) => o.value === model && !o.unavailable && !o.machine)) throw new AppError("model_invalid", 400, model);
}

/** A safe file name for uploads/: letters, digits, `.`, `_`, `-`; unique among `taken`. */
export function safeName(raw: string, taken: Set<string>): string {
  const base = raw.split(/[\\/]/).pop() ?? "file";
  const dot = base.lastIndexOf(".");
  const ext = dot > 0 ? base.slice(dot).toLowerCase().replace(/[^a-z0-9.]/g, "") : "";
  let stem = (dot > 0 ? base.slice(0, dot) : base).normalize("NFKD").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 60);
  if (!stem) stem = "file";
  let name = `${stem}${ext}`;
  for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${stem}-${i}${ext}`;
  taken.add(name.toLowerCase());
  return name;
}

export function kindOf(name: string): FileIn["kind"] | null {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? KINDS[name.slice(dot).toLowerCase()] ?? null : null;
}

/**
 * The `files` of a form (the new-deck form, or one composer message): kinds, count and sizes checked,
 * names made safe and unique among `taken` (lower-cased names already used, e.g. the deck's uploads).
 */
export function parseFiles(fd: FormData, taken = new Set<string>()): FileIn[] {
  const raw = fd.getAll("files").filter((f): f is File => typeof f !== "string" && f.size > 0);
  if (raw.length > LIMITS.files) throw new AppError("too_many_files", 400, String(LIMITS.files));
  let total = 0;
  const files: FileIn[] = [];
  for (const f of raw) {
    const kind = kindOf(f.name);
    if (!kind) throw new AppError("file_type", 400, f.name);
    if (f.size > LIMITS.fileBytes) throw new AppError("file_too_large", 400, f.name);
    total += f.size;
    if (total > LIMITS.totalBytes) throw new AppError("file_too_large", 400, "total");
    files.push({ name: safeName(f.name, taken), kind, file: f });
  }
  return files;
}

export function parseDeckForm(fd: FormData): DeckForm {
  const str = (k: string) => {
    const v = fd.get(k);
    return typeof v === "string" ? v : "";
  };
  const topic = str("topic").trim();
  if (!topic) throw new AppError("topic_missing");
  if (topic.length > LIMITS.topic) throw new AppError("topic_too_long", 400, String(LIMITS.topic));
  const style = str("style");
  if (style !== "A" && style !== "B") throw new AppError("style_invalid");
  const audience = str("audience").trim().replace(/\s+/g, " ");
  if (audience.length > LIMITS.audience) throw new AppError("audience_too_long", 400, String(LIMITS.audience));
  const slides = Number(str("slides") || "12");
  if (!(SLIDE_CHOICES as readonly number[]).includes(slides)) throw new AppError("slides_invalid");
  const lang = str("lang") || "en";
  if (lang !== "zh" && lang !== "en") throw new AppError("lang_invalid");
  const files = parseFiles(fd);
  const model = parseModel(str("model"));
  return { topic, style, audience, slides, lang, files, model };
}

export function parseMessage(body: unknown): string {
  const text = body && typeof body === "object" && typeof (body as { text?: unknown }).text === "string" ? (body as { text: string }).text.trim() : "";
  if (!text) throw new AppError("message_empty");
  if (text.length > LIMITS.message) throw new AppError("message_too_long", 400, String(LIMITS.message));
  return text;
}

/** The composer's `model`: undefined when the body has none (the deck keeps its pick), null for "" (back to default). */
export function parseMessageModel(body: unknown): string | null | undefined {
  if (!body || typeof body !== "object" || !("model" in body)) return undefined;
  return parseModel((body as { model?: unknown }).model);
}

/** A first title from the topic, until the deck's own <title> exists. */
export function titleFromTopic(topic: string): string {
  const line = topic.split("\n").map((l) => l.replace(/^[#>*\-\s]+/, "").trim()).find(Boolean) ?? "";
  return line.length > 60 ? `${line.slice(0, 59)}…` : line;
}
