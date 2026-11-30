/**
 * What the server says to the writer agent. The new-deck form replaces the skill's question round
 * (SKILL.md Step 1, the seven questions): every question is answered by the form or given a stated
 * default here, so the agent starts writing at once. The standing rules live in agents/writer.md;
 * each message repeats the deck directory, because it is the only place the agent may write.
 */
import type { Deck } from "./store.ts";

/** About 1.5 minutes a slide, the skill's own rule of thumb (15 min ≈ 10 slides). */
export const minutesFor = (slides: number) => Math.round(slides * 1.5);

export const STYLE_NAME = {
  A: "Style A, magazine × e-ink (assets/template.html, references/themes.md, references/layouts.md)",
  B: "Style B, Swiss International (assets/template-swiss.html, references/themes-swiss.md, references/swiss-layout-lock.md then references/layouts-swiss.md)",
} as const;

export type Upload = { name: string; path: string; kind: "image" | "text" | "pdf" };

const langName = (deck: Deck) => (deck.lang === "zh" ? "Chinese (简体中文)" : "English");
const dirLine = (dir: string) => `Deck directory (absolute; write only here): ${dir}`;
const checkCommand = (deck: Deck, dir: string) => `bun scripts/check-deck.ts ${dir} --style ${deck.style} --target-minutes ${minutesFor(deck.slides)}`;
const request = (text: string) => ["The person's message:", "<<<", text.trim(), ">>>"];
/** The same rules for attached files in every message: build on them, never invent; pictures used faithfully. */
const NO_INVENTING = "Build on what is given; do not invent facts, figures, quotes or names.";
const IMAGES_FAITHFULLY = "use the attached images where they fit, faithfully (screenshot framing in HTML and CSS per references/screenshot-framing.md, no redrawing); copy each one you use into images/ under the skill's naming rule.";
const ATTACHED = "Attached files (absolute paths; read them, do not change them):";
const fileLine = (u: Upload, mark = "") => `- ${u.path} (${u.kind})${mark}`;
/** A follow-up's attachments: the list, then the rules. `all` (a new session) lists the deck's earlier files too, marking the new ones. */
function attachedBlock(files: Upload[], all?: Upload[]): string[] {
  const listed = all ?? files;
  if (!listed.length) return [];
  const fresh = new Set(files.map((f) => f.path));
  const lines = ["", all ? "The deck's attached files (absolute paths; read them, do not change them):" : ATTACHED];
  for (const u of listed) lines.push(fileLine(u, all && fresh.has(u.path) ? " — new with this message" : ""));
  if (files.length) {
    lines.push("", `The person attached ${files.length === 1 ? "a file" : "files"} with this message: use ${files.length === 1 ? "it" : "them"} as source material for the change. ${NO_INVENTING}`);
    if (files.some((f) => f.kind === "image")) lines.push(`Pictures: ${IMAGES_FAITHFULLY}`);
  }
  return lines;
}

export function firstMessage(deck: Deck, dir: string, uploads: Upload[]): string {
  const minutes = minutesFor(deck.slides);
  const lang = langName(deck);
  const lines = [
    "[Web Slides] Write a new slide deck with the guizang-ppt-skill skill. The person filled in the app's form, which replaces the skill's Step 1 questions: do not ask them again, start writing now.",
    "",
    dirLine(dir),
    `The deck: ${dir}/index.html. Copy the skill's assets/motion.min.js to ${dir}/assets/motion.min.js (the template loads ./assets/motion.min.js). Pictures go in ${dir}/images/.`,
    "",
    "The seven questions of Step 1, answered:",
    `1. Style: ${STYLE_NAME[deck.style]}.`,
    `2. Audience and occasion: ${deck.audience.trim() ? deck.audience.trim() : "not given; assume a general professional audience at a talk or sharing session"}.`,
    `3. Length: about ${deck.slides} slides, a talk of about ${minutes} minutes. Plan speaker notes for it and validate with --target-minutes ${minutes}.`,
    `4. Source material: the topic or outline below${uploads.length ? ", and the attached files listed after it" : "; no files were attached"}. ${NO_INVENTING} Where the deck needs a fact the person did not give, write it as a visible placeholder ("${deck.lang === "zh" ? "待补充" : "to be confirmed"}") or leave that slide out.`,
    `5. Pictures: ${uploads.some((u) => u.kind === "image") ? `${IMAGES_FAITHFULLY} ` : ""}No generated pictures in this first version: choose layouts that work without them. If a picture would clearly help, say so in your closing sentences; the person can ask for it.`,
    `6. Theme colour: pick the preset that best fits the content (${deck.style === "A" ? "one of the five in references/themes.md" : "one of the four in references/themes-swiss.md"}) and name it in your closing sentences.`,
    "7. Hard constraints: only those written in the topic below; otherwise none.",
    "",
    `Language of everything the audience sees and of the speaker notes: ${lang}.`,
    "",
    "Topic or outline, as the person wrote it:",
    "<<<",
    deck.topic.trim(),
    ">>>",
  ];
  if (uploads.length) {
    lines.push("", ATTACHED);
    for (const u of uploads) lines.push(fileLine(u));
  }
  lines.push(
    "",
    `When the deck is written, run \`${checkCommand(deck, dir)}\` from your working directory and fix what it reports until it passes. Then end with two or three plain sentences on what you made.`,
  );
  return lines.join("\n");
}

/** A follow-up from the composer, into the same session. */
export function followUpMessage(deck: Deck, dir: string, text: string, files: Upload[] = []): string {
  return [
    `[Web Slides] A change to the deck in ${dir} (the deck is ${dir}/index.html; write only in that directory).`,
    "Read the current index.html before changing it: the person may have asked for other changes since you last saw it.",
    "",
    ...request(text),
    ...attachedBlock(files),
    "",
    afterChange(deck, dir),
  ].join("\n");
}

const afterChange = (deck: Deck, dir: string) =>
  `After the change, run \`${checkCommand(deck, dir)}\` again and fix what it reports. Then end with two or three plain sentences on what changed.`;

/**
 * A follow-up that starts a new session (the person picked a model on another runtime): the agent
 * has none of the conversation, so this says again what the first message and the form said.
 */
export function freshSessionMessage(deck: Deck, dir: string, text: string, files: Upload[] = [], all: Upload[] = files): string {
  return [
    "[Web Slides] A change to an existing slide deck, made with the guizang-ppt-skill skill. This is a new session: you do not have the earlier conversation about this deck, and everything you need is below. Do not ask the form's questions again.",
    "",
    dirLine(dir),
    `The deck: ${dir}/index.html already exists. Change it as asked; do not start again from the skill's template. Read the whole of index.html first, and keep its structure, theme and the slides the person did not ask to change. Pictures are in ${dir}/images/, the person's attachments (if any) in ${dir}/uploads/.`,
    "",
    `Style: ${STYLE_NAME[deck.style]}. Follow those reference files for any slide you add or rework.`,
    `Length: about ${deck.slides} slides, a talk of about ${minutesFor(deck.slides)} minutes.`,
    ...(deck.audience.trim() ? [`Audience and occasion: ${deck.audience.trim()}.`] : []),
    `Language of everything the audience sees and of the speaker notes: ${langName(deck)}.`,
    "",
    "What the person first asked for, for context:",
    "<<<",
    deck.topic.trim(),
    ">>>",
    "",
    ...request(text),
    ...attachedBlock(files, all),
    "",
    afterChange(deck, dir),
  ].join("\n");
}
