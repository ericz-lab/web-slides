// Relative URLs only: ai-space serves the app under an origin of its own.
import { escapeHtml, renderMarkdown } from "./md.ts";

// Every visible string, in Chinese and English (docs/app-spec.md#app-pages in ai-space). Add a key
// to both dictionaries; mark fixed text in index.html with data-i18n="key".
const MESSAGES = {
  en: {
    title: "Web Slides",
    language: "Language",
    theme_system: "Theme: system",
    theme_light: "Theme: light",
    theme_dark: "Theme: dark",
    themeNext: "click to change",
    theme_short_system: "System",
    theme_short_light: "Light",
    theme_short_dark: "Dark",
    tab_convo: "Conversation",
    open_menu: "Decks",
    close_menu: "Close the deck list",
    close_convo: "Close the conversation",
    search_label: "Search decks by title",
    search_ph: "Search",
    deck_count: "{n} decks",
    deck_count_one: "1 deck",
    group_today: "Today",
    group_earlier: "Earlier",
    no_match: "No deck has that in its title",
    new: "New deck",
    list_empty: "No decks yet",
    loading: "Loading…",
    present: "Present",
    present_hint: "Open the deck in a new tab to present it (P: presenter view)",
    download: "Download",
    download_hint: "Save the deck as one HTML file",
    delete: "Delete",
    delete_ask: "Delete this deck?",
    delete_yes: "Delete",
    cancel: "Cancel",
    writing: "The agent is writing the deck",
    writing_note: "Usually a minute or two; more slides take longer.",
    changing: "The agent is changing the deck; the preview follows",
    no_deck: "There is no deck yet: the agent did not write one. See the conversation.",
    deck_frame: "Slide deck",
    form_title: "New deck",
    form_sub: "Describe the talk; the agent writes a deck you can present, in a magazine or a Swiss style.",
    f_topic: "Topic or outline",
    f_topic_ph: "What the talk is about: the points you want to make, the outline, any facts or figures to use.",
    f_style: "Style",
    style_a: "Magazine",
    style_a_note: "Serif headlines, warm paper colours, a quiet fluid background. For stories, culture, industry views.",
    style_b: "Swiss",
    style_b_note: "Sans-serif type on a strict grid with one strong accent colour. For products, data, engineering.",
    f_audience: "Audience and occasion (optional)",
    f_audience_ph: "For example: our product team, a 15-minute internal sharing",
    f_slides: "Slides",
    slides_8: "about 8",
    slides_12: "about 12",
    slides_20: "about 20",
    f_lang: "Language of the deck",
    f_files: "Attachments (optional)",
    f_files_note: "Images, Markdown, text or PDF; up to 8 files, 20 MB each.",
    f_files_remove: "Remove {name}",
    f_files_pick: "Choose files",
    f_submit: "Write the deck",
    f_sending: "Starting…",
    you: "You",
    agent: "Slides Writer",
    steps: "{n} steps",
    meta_style_A: "Magazine",
    meta_style_B: "Swiss",
    meta_slides: "about {n} slides",
    meta_zh: "Chinese",
    meta_en: "English",
    working: "Working…",
    stopped: "Stopped. What was changed before the stop stays, so the deck may be half changed; say how to go on.",
    composer_ph: "Ask for a change, for example: make the cover title shorter",
    composer_wait: "Wait for the agent to finish, or stop it.",
    composer_hint: "Enter to send · Shift+Enter for a new line",
    attach: "Attach files",
    model: "Model",
    model_default: "Default (the Space's choice)",
    model_default_short: "Default",
    model_gone: "(not available)",
    model_unavail: "(not available: {reason})",
    model_signed_out: "not signed in",
    model_offline: "offline",
    model_switch_note: "Changing the runtime starts a new session: the agent will not remember this conversation; the deck itself is unaffected.",
    tier_basic: "Basic",
    tier_junior: "Junior",
    tier_intermediate: "Intermediate",
    tier_advanced: "Advanced",
    mark_running: "Writing",
    mark_failed: "Unfinished",
    mark_changing: "Changing",
    failed_continue: "Continue in the conversation",
    send: "Send",
    stop: "Stop",
    pick_style: "Choose a style.",
    just_now: "just now",
    err_bad_request: "The request was malformed.",
    err_topic_missing: "Write the topic or an outline.",
    err_topic_too_long: "The topic is too long (at most {detail} characters).",
    err_style_invalid: "Choose a style.",
    err_slides_invalid: "Choose a number of slides.",
    err_lang_invalid: "Choose the language of the deck.",
    err_audience_too_long: "The audience line is too long (at most {detail} characters).",
    err_too_many_files: "Too many attachments (at most {detail}).",
    err_file_too_large: "An attachment is too large: {detail}.",
    err_file_type: "This kind of file cannot be attached: {detail}. Use images, Markdown, text or PDF.",
    err_message_empty: "Write a message first.",
    err_message_too_long: "The message is too long (at most {detail} characters).",
    err_model_invalid: "This model cannot be used here. Choose another one, or Default.",
    err_not_found: "This deck no longer exists.",
    err_busy: "The agent is still working on this deck. Wait for it to finish, or stop it.",
    err_space_unavailable: "This app needs ai-space to write decks: open it from your Space.",
    err_chat_failed: "The agent could not finish this turn. {detail}",
    err_interrupted: "The run was interrupted before it finished.",
    err_no_deck: "The agent finished without writing index.html.",
    err_cross_origin: "That request was refused.",
    err_internal: "Something went wrong in the app.",
    err_network: "The app is not answering. Check the connection and try again.",
  },
  zh: {
    title: "网页幻灯片",
    language: "语言",
    theme_system: "主题：跟随系统",
    theme_light: "主题：浅色",
    theme_dark: "主题：深色",
    themeNext: "点击切换",
    theme_short_system: "跟随系统",
    theme_short_light: "浅色",
    theme_short_dark: "深色",
    tab_convo: "对话",
    open_menu: "幻灯片列表",
    close_menu: "关闭幻灯片列表",
    close_convo: "关闭对话",
    search_label: "按标题搜索幻灯片",
    search_ph: "搜索",
    deck_count: "{n} 份幻灯片",
    deck_count_one: "1 份幻灯片",
    group_today: "今天",
    group_earlier: "更早",
    no_match: "没有标题含这些字的幻灯片",
    new: "新建",
    list_empty: "还没有幻灯片",
    loading: "加载中…",
    present: "放映",
    present_hint: "在新标签页打开幻灯片放映（按 P 进入演讲者视图）",
    download: "下载",
    download_hint: "把幻灯片存成一个 HTML 文件",
    delete: "删除",
    delete_ask: "删除这份幻灯片？",
    delete_yes: "删除",
    cancel: "取消",
    writing: "智能体正在写幻灯片",
    writing_note: "通常一两分钟，页数多会更久。",
    changing: "智能体正在改，预览会跟着更新",
    no_deck: "还没有幻灯片：智能体没有写出来，请看对话。",
    deck_frame: "幻灯片",
    form_title: "新建幻灯片",
    form_sub: "说说你要讲什么，智能体按杂志风或瑞士风写一份可以直接放映的网页幻灯片。",
    f_topic: "主题或大纲",
    f_topic_ph: "这次讲什么：想讲清楚的几点、大纲、要用到的事实或数字。",
    f_style: "风格",
    style_a: "杂志风",
    style_a_note: "衬线大标题、暖色纸张、安静的流体背景。适合故事、人文、行业观察。",
    style_b: "瑞士风",
    style_b_note: "无衬线字体、严格网格、一个醒目的强调色。适合产品、数据、工程。",
    f_audience: "受众和场合（可不填）",
    f_audience_ph: "例如：产品团队，15 分钟的内部分享",
    f_slides: "页数",
    slides_8: "约 8 页",
    slides_12: "约 12 页",
    slides_20: "约 20 页",
    f_lang: "幻灯片的语言",
    f_files: "附件（可不填）",
    f_files_note: "图片、Markdown、文本或 PDF；最多 8 个，每个不超过 20 MB。",
    f_files_remove: "移除 {name}",
    f_files_pick: "选择文件",
    f_submit: "开始写",
    f_sending: "正在开始…",
    you: "你",
    agent: "幻灯片写手",
    steps: "{n} 个步骤",
    meta_style_A: "杂志风",
    meta_style_B: "瑞士风",
    meta_slides: "约 {n} 页",
    meta_zh: "中文",
    meta_en: "英文",
    working: "正在处理…",
    stopped: "已停止。停下之前的改动会留着，幻灯片可能只改了一半；可以接着说怎么改。",
    composer_ph: "说说要改什么，例如：封面标题短一点",
    composer_wait: "等智能体做完，或者先停下它。",
    composer_hint: "Enter 发送 · Shift+Enter 换行",
    attach: "添加附件",
    model: "模型",
    model_default: "默认（跟随 Space 设置）",
    model_default_short: "默认",
    model_gone: "（不可用）",
    model_unavail: "（不可用：{reason}）",
    model_signed_out: "未登录",
    model_offline: "离线",
    model_switch_note: "换运行时会开一个新会话：智能体不记得之前的对话，幻灯片本身不受影响。",
    tier_basic: "基础",
    tier_junior: "初级",
    tier_intermediate: "中级",
    tier_advanced: "高级",
    mark_running: "正在写",
    mark_failed: "没写完",
    mark_changing: "正在改",
    failed_continue: "去对话里继续",
    send: "发送",
    stop: "停止",
    pick_style: "请选一个风格。",
    just_now: "刚刚",
    err_bad_request: "请求格式不对。",
    err_topic_missing: "请写下主题或大纲。",
    err_topic_too_long: "主题太长了（最多 {detail} 个字符）。",
    err_style_invalid: "请选一个风格。",
    err_slides_invalid: "请选页数。",
    err_lang_invalid: "请选幻灯片的语言。",
    err_audience_too_long: "受众一栏太长了（最多 {detail} 个字符）。",
    err_too_many_files: "附件太多了（最多 {detail} 个）。",
    err_file_too_large: "有附件太大：{detail}。",
    err_file_type: "这类文件不能作为附件：{detail}。请用图片、Markdown、文本或 PDF。",
    err_message_empty: "先写点什么。",
    err_message_too_long: "消息太长了（最多 {detail} 个字符）。",
    err_model_invalid: "这个模型在这里用不了，请换一个，或选默认。",
    err_not_found: "这份幻灯片已经不存在。",
    err_busy: "智能体还在处理这份幻灯片。等它做完，或者先停下它。",
    err_space_unavailable: "这个应用要在 ai-space 里才能写幻灯片：请从你的 Space 打开它。",
    err_chat_failed: "智能体这一轮没能完成。{detail}",
    err_interrupted: "这次运行在完成前被中断了。",
    err_no_deck: "智能体结束了，但没有写出 index.html。",
    err_cross_origin: "这个请求被拒绝了。",
    err_internal: "应用内部出了点问题。",
    err_network: "应用没有响应，请检查连接后再试。",
  },
} as const;
type Lang = keyof typeof MESSAGES;
type Key = keyof (typeof MESSAGES)["en"];
type Theme = "system" | "light" | "dark";

type Deck = {
  id: string; title: string; topic: string; style: "A" | "B"; audience: string; slides: number; lang: "zh" | "en";
  uploads: string[]; status: "running" | "done" | "failed"; sessionId: string | null; version: number; createdAt: number; updatedAt: number;
  /** The person's pick (`runtime/tier`), null: default; the runtime the current session is on, null: not known. */
  model: string | null; sessionRuntime: string | null;
};
type Part = { k: "text" | "step"; v: string };
type Message = {
  id: number; deck: string; role: "user" | "agent"; text: string; parts: Part[]; status: "done" | "running" | "failed" | "stopped";
  error: string | null; detail: string | null; runId: string | null; createdAt: number; finishedAt: number | null;
  /** Agent: the pick the turn was asked to run on. User: the files attached to it. */
  model: string | null; files: string[];
};
/** One runtime/tier pair of this machine (GET api/models). `machine` is for picks on other machines, none yet. */
type ModelOption = { value: string; runtime: string; tier: string; model: string; unavailable?: string; machine?: string };

const root = document.documentElement;
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const save = (key: string, value: string) => {
  try { localStorage.setItem(key, value); } catch { /* private mode: the choice lasts this visit */ }
};
// The inline script in index.html already chose both before the first paint.
let lang: Lang = root.lang.startsWith("zh") ? "zh" : "en";
let theme: Theme = (root.dataset.theme as Theme | undefined) ?? "system";
if (new URLSearchParams(location.search).get("lang")) save("web-slides.lang", lang);

const t = (key: Key, vars: Record<string, string | number> = {}) =>
  (MESSAGES[lang][key] as string).replace(/\{(\w+)\}/g, (m, k: string) => (vars[k] !== undefined ? String(vars[k]) : m));
const errText = (code: string | null | undefined, detail?: string | null) => {
  const key = `err_${code ?? "internal"}` as Key;
  const known = key in MESSAGES.en;
  return t(known ? key : "err_internal", { detail: detail ?? "" }).trim();
};

const ICONS: Record<Theme, string> = {
  system: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  light: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  dark: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/>',
};

// ---- state ----
const S = {
  decks: [] as Deck[],
  loaded: false,
  current: null as string | null,
  messages: [] as Message[],
  confirming: false,
  formError: "" as string,
  formErrorDetail: "" as string,
  composerError: "" as string,
  composerErrorDetail: "" as string,
  /** A one-time line above the form (an error code, shown muted): "this deck no longer exists". */
  notice: "" as string,
  sending: false,
  frameVersion: 0,
  frameDeck: null as string | null,
  /** The slide the preview shows (0-based, reported by the deck's bridge), so a reload comes back to it. */
  slide: 0,
};
/** The attachments picked so far; the file input is kept in step with this list. */
let chosen: File[] = [];
/** The composer's attachments for the next message. */
let cFiles: File[] = [];
/** The Space's model choices for the writer, when they were loaded (0: not yet). */
const M = { options: [] as ModelOption[], defaultRuntime: null as string | null, at: 0 };
/** The chip's value per deck until it goes out with a message (the deck's own `model` after that). */
const picks = new Map<string, string>();
/** The new-deck form's pick: the last one submitted, kept in storage. */
let formModel = (() => {
  try {
    return localStorage.getItem("web-slides.model") ?? "";
  } catch {
    return "";
  }
})();
/** The notice to show once the redirect to the form has happened. */
let pendingNotice = "";
/** The deck this page is deleting: its "gone" event is not news. */
let deleting: string | null = null;

const coarse = () => matchMedia("(pointer: coarse)").matches;
const runningMessage = () => [...S.messages].reverse().find((m) => m.role === "agent" && m.status === "running") ?? null;
const clock = (since: number) => {
  const s = Math.max(0, Math.floor((Date.now() - since) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
// Elapsed timers: a 1 s tick rewrites only the [data-since] texts, and runs only while one is shown.
let ticker: ReturnType<typeof setInterval> | null = null;
function tick() {
  for (const el of document.querySelectorAll<HTMLElement>("[data-since]")) el.textContent = clock(Number(el.dataset.since));
}
function setTicker(on: boolean) {
  if (on && !ticker) ticker = setInterval(tick, 1000);
  else if (!on && ticker) {
    clearInterval(ticker);
    ticker = null;
  }
}

class ApiError extends Error {
  constructor(readonly code: string, readonly detail?: string) {
    super(code);
  }
}
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new ApiError("network");
  }
  const body = (await res.json().catch(() => null)) as ({ ok?: boolean; error?: string; detail?: string } & T) | null;
  if (!res.ok || !body || body.ok === false) throw new ApiError(body?.error ?? "internal", body?.detail);
  return body;
}

const deckOf = (id: string | null) => S.decks.find((d) => d.id === id) ?? null;

function relTime(ms: number): string {
  const diff = (ms - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 45) return t("just_now");
  const rtf = new Intl.RelativeTimeFormat(lang === "zh" ? "zh-CN" : "en", { numeric: "auto" });
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), "day");
  return new Date(ms).toLocaleDateString(lang === "zh" ? "zh-CN" : "en");
}

/** Which finished messages have their steps unfolded, kept across repaints. */
const openSteps = new Set<number>();

// ---- painting ----
function paintChrome() {
  root.lang = lang === "zh" ? "zh-CN" : "en";
  document.title = t("title");
  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n]")) el.textContent = t(el.dataset.i18n as Key);
  const langs = $("#langs");
  langs.setAttribute("aria-label", t("language"));
  for (const b of langs.querySelectorAll<HTMLElement>("[data-lang]")) b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
  const button = $<HTMLButtonElement>("#theme");
  button.title = `${t(`theme_${theme}`)} (${t("themeNext")})`;
  button.setAttribute("aria-label", button.title);
  button.innerHTML = `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[theme]}</svg><span>${escapeHtml(t(`theme_short_${theme}`))}</span>`;
  const label = (sel: string, key: Key) => {
    const el = $(sel);
    el.setAttribute("aria-label", t(key));
    el.title = t(key);
  };
  label("#menu", "open_menu");
  label("#side-close", "close_menu");
  label("#m-convo", "tab_convo");
  label("#convo-close", "close_convo");
  label("#c-send", "send");
  $("#side").setAttribute("aria-label", t("open_menu"));
  $<HTMLInputElement>("#search").placeholder = t("search_ph");
  $<HTMLTextAreaElement>("#f-topic").placeholder = t("f_topic_ph");
  $<HTMLInputElement>("#f-audience").placeholder = t("f_audience_ph");
  $<HTMLTextAreaElement>("#c-text").placeholder = t("composer_ph");
  $<HTMLTextAreaElement>("#c-text").setAttribute("aria-label", t("composer_ph"));
  $("#present").title = t("present_hint");
  $("#download").title = t("download_hint");
  $<HTMLIFrameElement>("#frame").title = t("deck_frame");
  paintFiles();
}

const X_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
/** Chosen files as chips, each with its own remove button (`data-i`): the form's and the composer's. */
function paintChips(ul: HTMLElement, files: File[]) {
  ul.hidden = !files.length;
  ul.innerHTML = files
    .map((f, i) => `<li class="chip"><span class="name" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</span><button type="button" data-i="${i}" aria-label="${escapeHtml(t("f_files_remove", { name: f.name }))}">${X_ICON}</button></li>`)
    .join("");
}
function paintFiles() {
  paintChips($("#f-files-list"), chosen);
  paintChips($("#c-files-list"), cFiles);
}
/** Adds files to a list; the same file twice counts once. */
function addFiles(list: File[], files: Iterable<File>) {
  const key = (f: File) => `${f.name}\0${f.size}\0${f.lastModified}`;
  const have = new Set(list.map(key));
  for (const f of files) if (!have.has(key(f))) (have.add(key(f)), list.push(f));
}

// ---- model choices ----
const TIERS = ["basic", "junior", "intermediate", "advanced"];
const tierName = (tier: string) => (TIERS.includes(tier) ? t(`tier_${tier}` as Key) : tier);
const runtimeName = (r: string) => r.charAt(0).toUpperCase() + r.slice(1);
const after = (s: string) => (lang === "zh" ? s : ` ${s}`);
const offered = (v: string) => M.options.some((o) => o.value === v && !o.unavailable);
/** "Codex · 中级" for `codex/intermediate`; "默认" for none. A machine, when picks get one, goes first. */
function pickLabel(v: string): string {
  if (!v) return t("model_default_short");
  const o = M.options.find((x) => x.value === v);
  const at = v.indexOf("/");
  const words = `${runtimeName(o?.runtime ?? v.slice(0, at))} · ${tierName(o?.tier ?? v.slice(at + 1))}`;
  return o?.machine ? `${o.machine} · ${words}` : words;
}
const reasonText = (r: string) => (r === "signed-out" ? t("model_signed_out") : r === "offline" ? t("model_offline") : r);
/** Default first, then one group per runtime (a machine would prefix it); a pick no longer listed stays, marked. */
function modelOptionsHtml(selected: string): string {
  const opt = (value: string, text: string, disabled = false) => `<option value="${escapeHtml(value)}"${value === selected ? " selected" : ""}${disabled ? " disabled" : ""}>${escapeHtml(text)}</option>`;
  let html = opt("", t("model_default"));
  const groups = new Map<string, ModelOption[]>();
  for (const o of M.options) {
    const g = o.machine ? `${o.machine} · ${runtimeName(o.runtime)}` : runtimeName(o.runtime);
    groups.set(g, [...(groups.get(g) ?? []), o]);
  }
  for (const [label, list] of groups) {
    html += `<optgroup label="${escapeHtml(label)}">${list.map((o) => opt(o.value, `${tierName(o.tier)}${o.model ? ` · ${o.model}` : ""}${o.unavailable ? after(t("model_unavail", { reason: reasonText(o.unavailable) })) : ""}`, !!o.unavailable)).join("")}</optgroup>`;
  }
  if (selected && !M.options.some((o) => o.value === selected)) html += opt(selected, `${pickLabel(selected)}${M.options.length ? after(t("model_gone")) : ""}`);
  return html;
}
/** One chip: its options (rewritten only when they change, so an open picker is left alone), value, label. */
function paintModelChip(sel: HTMLSelectElement, value: string, disabled: boolean) {
  const html = modelOptionsHtml(value);
  if (sel.dataset.sig !== html) {
    sel.innerHTML = html;
    sel.dataset.sig = html;
  }
  if (sel.value !== value) sel.value = value;
  sel.disabled = disabled;
  sel.setAttribute("aria-label", t("model"));
  const chip = sel.parentElement!;
  chip.classList.toggle("disabled", disabled);
  const gone = !!value && M.options.length > 0 && !offered(value);
  chip.querySelector(".model-label")!.textContent = `${pickLabel(value)}${gone ? after(t("model_gone")) : ""}`;
  chip.title = t("model");
}
/** The form's pick: the stored one while it is offered, else Default. */
const formPick = () => (formModel && offered(formModel) ? formModel : "");
const chipPick = (d: Deck) => picks.get(d.id) ?? d.model ?? "";

let modelsLoading: Promise<void> | null = null;
function loadModels(): Promise<void> {
  if (modelsLoading) return modelsLoading;
  modelsLoading = (async () => {
    try {
      const r = await api<{ options?: ModelOption[]; defaultRuntime?: string | null }>("api/models");
      M.options = (r.options ?? []).filter((o) => !o.machine);
      M.defaultRuntime = r.defaultRuntime ?? null;
    } catch {
      // the choices stay as they were; Default always works
    }
    M.at = Date.now();
    paintResult();
    paintConvo();
  })().finally(() => (modelsLoading = null));
  return modelsLoading;
}

/** Put the list into the file input, so new FormData(form) carries exactly these files. */
function syncFiles() {
  try {
    const dt = new DataTransfer();
    for (const f of chosen) dt.items.add(f);
    $<HTMLInputElement>("#f-files").files = dt.files;
  } catch {
    // no DataTransfer constructor: the submit handler sends the list itself
  }
}

/** The selected style card, for browsers without :has(). */
function paintChoices() {
  for (const l of document.querySelectorAll<HTMLElement>("#form .choice")) l.classList.toggle("checked", !!l.querySelector<HTMLInputElement>("input")?.checked);
}

type Field = "topic" | "style" | "audience" | "files" | "model";
const FIELD_OF: Record<string, Field> = {
  topic_missing: "topic", topic_too_long: "topic", style_invalid: "style", audience_too_long: "audience",
  too_many_files: "files", file_too_large: "files", file_type: "files", model_invalid: "model",
};
const controlOf = (f: Field): HTMLElement => (f === "style" ? $("#f-style") : f === "files" ? $("#f-files") : $(`#f-${f}`));

/** Each error under its own field; any other code beside the submit button. */
function paintFormErrors() {
  const field = FIELD_OF[S.formError];
  const text = S.formError ? errText(S.formError, S.formErrorDetail) : "";
  for (const f of ["topic", "style", "audience", "files", "model"] as Field[]) {
    const el = $(`#e-${f}`);
    const on = field === f;
    el.hidden = !on;
    el.textContent = on ? text : "";
    const ctl = controlOf(f);
    if (on) ctl.setAttribute("aria-invalid", "true");
    else ctl.removeAttribute("aria-invalid");
  }
  $("#f-files-pick").classList.toggle("invalid", field === "files");
  $("#f-model").parentElement!.classList.toggle("invalid", field === "model");
  const general = $("#form-error");
  general.hidden = !text || !!field;
  general.textContent = text && !field ? text : "";
  $("#form-notice").hidden = !S.notice;
  $("#form-notice-text").textContent = S.notice ? errText(S.notice) : "";
}

function showFormError(code: string, detail = "") {
  S.formError = code;
  S.formErrorDetail = detail;
  paintResult();
  const field = FIELD_OF[code];
  const target = field === "style" ? document.querySelector<HTMLInputElement>('#form input[name="style"]') : field ? controlOf(field) : $("#form-error");
  if (!target) return;
  if (field) target.focus({ preventScroll: true });
  (field === "style" ? $("#f-style") : field === "files" ? $("#f-files-pick") : target).scrollIntoView({ block: "center" });
}

function clearFormError() {
  if (!S.formError && !S.notice) return;
  S.formError = "";
  S.formErrorDetail = "";
  S.notice = "";
  paintFormErrors();
}

/** A deck's time in the list: the hour today, the day before that. */
function shortTime(ms: number): string {
  const loc = lang === "zh" ? "zh-CN" : "en";
  const d = new Date(ms);
  if (d.toDateString() === new Date().toDateString()) return d.toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit", hour12: false });
  return d.toLocaleDateString(loc, { month: "numeric", day: "numeric" });
}

/** The decks as navigation, under 今天 / 更早, filtered by the search field; the count under the brand. */
function paintList() {
  const n = S.decks.length;
  $("#deck-count").textContent = S.loaded ? t(n === 1 ? "deck_count_one" : "deck_count", { n }) : "";
  const q = $<HTMLInputElement>("#search").value.trim().toLowerCase();
  const list = q ? S.decks.filter((d) => (d.title || "").toLowerCase().includes(q)) : S.decks;
  const box = $("#decks");
  if (!list.length) {
    box.innerHTML = `<p class="side-empty">${escapeHtml(!S.loaded ? t("loading") : q ? t("no_match") : t("list_empty"))}</p>`;
    return;
  }
  const today = new Date().toDateString();
  const item = (d: Deck) => {
    // Every state with its word: running in ink, failed in red; a finished deck shows its time.
    const st =
      d.status === "running" ? `<span class="st run"><span class="sp-dot run" aria-hidden="true"></span>${escapeHtml(t("mark_running"))}</span>`
      : d.status === "failed" ? `<span class="st bad"><span class="sp-dot bad" aria-hidden="true"></span>${escapeHtml(t("mark_failed"))}</span>`
      : `<span class="st">${escapeHtml(shortTime(d.createdAt))}</span>`;
    const title = d.title || "…";
    return `<li><a class="sp-nitem" href="#/d/${d.id}" data-id="${d.id}" aria-current="${d.id === S.current}"><span class="nl" title="${escapeHtml(title)}">${escapeHtml(title)}</span>${st}</a></li>`;
  };
  const groups: [Key, Deck[]][] = [
    ["group_today", list.filter((d) => new Date(d.createdAt).toDateString() === today)],
    ["group_earlier", list.filter((d) => new Date(d.createdAt).toDateString() !== today)],
  ];
  box.innerHTML = groups
    .filter(([, ds]) => ds.length)
    .map(([key, ds]) => `<div class="sp-ngroup"><div class="sp-nlabel" id="g-${key}">${escapeHtml(t(key))}</div><ul aria-labelledby="g-${key}">${ds.map(item).join("")}</ul></div>`)
    .join("");
}

/** The shell: the conversation column exists only with a deck; the centre fills the window's height then. */
function paintShell() {
  const deck = deckOf(S.current);
  $("#work").classList.toggle("has-aside", !!deck);
  $("#convo").hidden = !deck;
  $("#main").classList.toggle("deck", !!deck);
  $("#m-convo").hidden = !deck;
  if (!deck && document.body.classList.contains("sp-open-aside")) closeDrawers(false);
}

/** The heading: the deck's title, one muted line with its state, the actions (or the delete question). */
function paintHead(deck: Deck | null, running: boolean, since: number) {
  const title = $("#head-title");
  const sub = $("#head-sub");
  if (!deck) {
    title.textContent = t("form_title");
    sub.innerHTML = `<span>${escapeHtml(t("form_sub"))}</span>`;
    // The sentence is the form's, not a name for the system bar.
    delete sub.dataset.spaceItem;
    $("#actions").hidden = true;
    $("#confirm").hidden = true;
    return;
  }
  title.textContent = deck.title || "…";
  const bits = [t(`meta_style_${deck.style}` as Key), t("meta_slides", { n: deck.slides }), t(`meta_${deck.lang}` as Key), relTime(deck.updatedAt)];
  const has = deck.version > 0;
  const badge = running
    ? `<span class="sp-badge run" title="${escapeHtml(has ? t("changing") : t("writing"))}">${escapeHtml(t(has ? "mark_changing" : "mark_running"))} · <span data-since="${since}">${clock(since)}</span></span>`
    : deck.status === "failed" ? `<span class="sp-badge bad">${escapeHtml(t("mark_failed"))}</span>` : "";
  sub.dataset.spaceItem = "";
  sub.innerHTML = `<span>${escapeHtml(bits.join(" · "))}</span>${badge}`;
  const present = $<HTMLAnchorElement>("#present");
  const download = $<HTMLAnchorElement>("#download");
  for (const a of [present, download]) a.setAttribute("aria-disabled", String(!has));
  // A link has no `disabled` the system bar could follow: until there is a deck it is not told of them.
  if (has) { present.dataset.spaceItem = "main"; download.dataset.spaceItem = ""; }
  else for (const a of [present, download]) delete a.dataset.spaceItem;
  present.href = has ? `present/${deck.id}/` : "#";
  download.href = has ? `api/decks/${deck.id}/download` : "#";
  $("#actions").hidden = S.confirming;
  $("#confirm").hidden = !S.confirming;
}

const ICON_PEN = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 19.5 5.5 15 15.5 5a2.1 2.1 0 0 1 3 3l-10 10Z"/><path d="M13.5 7l3 3"/></svg>';
const ICON_ALERT = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 8v4.5M12 16v.01"/></svg>';

function paintResult() {
  const deck = deckOf(S.current);
  const form = $("#form");
  const box = $("#stage-box");
  const frame = $<HTMLIFrameElement>("#frame");
  const note = $("#stage-note");
  if (!deck) {
    form.hidden = false;
    box.hidden = true;
    paintHead(null, false, 0);
    if (frame.src) frame.removeAttribute("src");
    S.frameVersion = 0;
    S.frameDeck = null;
    setTicker(false);
    paintFormErrors();
    paintModelChip($<HTMLSelectElement>("#f-model"), formPick(), S.sending);
    const submit = $<HTMLButtonElement>("#f-submit");
    submit.disabled = S.sending;
    submit.textContent = S.sending ? t("f_sending") : t("f_submit");
    return;
  }
  form.hidden = true;
  box.hidden = false;
  const has = deck.version > 0;
  const run = runningMessage();
  const running = deck.status === "running" || !!run;
  const since = run?.createdAt ?? deck.createdAt;
  paintHead(deck, running, since);
  if (has) {
    note.hidden = true;
    note.innerHTML = "";
    frame.hidden = false;
    if (S.frameVersion !== deck.version) {
      // A new version of the deck already shown: come back to the slide the person was on.
      const same = S.frameDeck === deck.id && S.frameVersion > 0 && S.slide > 0;
      S.frameVersion = deck.version;
      S.frameDeck = deck.id;
      frame.src = `decks/${deck.id}/?v=${deck.version}${same ? `&slide=${S.slide + 1}` : ""}`;
    }
  } else {
    frame.hidden = true;
    if (frame.src) frame.removeAttribute("src");
    S.frameVersion = 0;
    S.frameDeck = deck.id;
    note.hidden = false;
    if (running) {
      const parts = run?.parts ?? [];
      const last = parts.length ? parts[parts.length - 1]!.v.replace(/\s+/g, " ").trim() : "";
      note.innerHTML = `<div class="sp-state"><span class="ico">${ICON_PEN}</span><h2>${escapeHtml(t("writing"))}</h2><p class="sp-fig" data-since="${since}">${clock(since)}</p><p>${escapeHtml(t("writing_note"))}</p>${last ? `<p class="last" title="${escapeHtml(last)}">${escapeHtml(last)}</p>` : ""}</div>`;
    } else {
      // No deck: what the agent's last turn said went wrong, and a way back into the conversation.
      const failed = [...S.messages].reverse().find((m) => m.role === "agent" && m.status === "failed");
      const why = failed ? errText(failed.error, failed.detail) : "";
      note.innerHTML = `<div class="sp-state"><div class="sp-banner bad">${ICON_ALERT}<p class="grow">${escapeHtml(t("no_deck"))}${why ? `<span class="why">${escapeHtml(why)}</span>` : ""}</p><button type="button" class="sp-btn sm" data-act="continue">${escapeHtml(t("failed_continue"))}</button></div></div>`;
    }
  }
  setTicker(running);
}

function metaLine(deck: Deck): string {
  const bits = [t(`meta_style_${deck.style}` as Key), t("meta_slides", { n: deck.slides }), t(`meta_${deck.lang}` as Key)];
  if (deck.audience) bits.push(deck.audience);
  // The form's own attachments: files sent later with a message show under that message.
  const later = new Set(S.messages.flatMap((m) => m.files ?? []));
  const first = deck.uploads.filter((n) => !later.has(n));
  if (first.length) bits.push(first.join(", "));
  return bits.join(" · ");
}

function messageHtml(m: Message, deck: Deck, first: boolean): string {
  if (m.role === "user") {
    const files = !first && m.files?.length ? `<div class="files">${escapeHtml(m.files.join(", "))}</div>` : "";
    return `<div class="msg user"><span class="sp-sr">${escapeHtml(t("you"))}</span><div class="sp-msg-me">${escapeHtml(m.text)}</div>${first ? `<div class="meta">${escapeHtml(metaLine(deck))}</div>` : ""}${files}</div>`;
  }
  const running = m.status === "running";
  let body = "";
  if (running) {
    body = m.parts.map((p) => (p.k === "text" ? `<div class="md">${renderMarkdown(p.v)}</div>` : `<div class="step">${escapeHtml(p.v)}</div>`)).join("");
    if (!m.parts.length || m.parts[m.parts.length - 1]!.k === "text") body += `<div class="step">${escapeHtml(t("working"))}</div>`;
  } else {
    // Finished: the steps fold away; the text stays as written, the last part (the summary) last.
    const steps = m.parts.filter((p) => p.k === "step");
    const texts = m.parts.filter((p) => p.k === "text");
    const earlier = texts.slice(0, -1);
    const last = texts[texts.length - 1];
    if (steps.length || earlier.length) {
      const inner = m.parts.filter((p) => p !== last).map((p) => (p.k === "text" ? `<div class="md">${renderMarkdown(p.v)}</div>` : `<div class="step">${escapeHtml(p.v)}</div>`)).join("");
      body += `<details data-id="${m.id}"${openSteps.has(m.id) ? " open" : ""}><summary>${escapeHtml(t("steps", { n: steps.length }))}</summary>${inner}</details>`;
    }
    if (last) body += `<div class="md">${renderMarkdown(last.v)}</div>`;
    if (m.status === "stopped") body += `<div class="note">${escapeHtml(t("stopped"))}</div>`;
    if (m.status === "failed") body += `<div class="note bad">${escapeHtml(errText(m.error, m.detail))}</div>`;
  }
  // "幻灯片写手 · codex · 中级": what the turn was asked to run on.
  const at = m.model ? m.model.indexOf("/") : -1;
  const on = m.model && at > 0 ? ` · ${m.model.slice(0, at)} · ${tierName(m.model.slice(at + 1))}` : "";
  return `<div class="msg agent"><div class="who">${escapeHtml(t("agent") + on)}</div>${body}</div>`;
}

function paintConvo() {
  const deck = deckOf(S.current);
  if (!deck) return;
  const box = $("#messages");
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  box.innerHTML = S.messages.map((m, i) => messageHtml(m, deck, i === 0)).join("");
  if (atBottom) box.scrollTop = box.scrollHeight;
  const running = S.messages.some((m) => m.status === "running");
  $("#c-stop").hidden = !running;
  const send = $<HTMLButtonElement>("#c-send");
  send.disabled = running || S.sending;
  // One line at a time: the error, else "wait or stop", else the key hint (not on touch screens).
  const busyNow = running || S.sending;
  const value = chipPick(deck);
  paintModelChip($<HTMLSelectElement>("#c-model"), value, busyNow);
  // A runtime other than the session's: the next turn starts a new session.
  const rt = value ? value.slice(0, value.indexOf("/")) : M.defaultRuntime;
  const note = $("#c-model-note");
  note.hidden = !(deck.sessionId && deck.sessionRuntime && rt && rt !== deck.sessionRuntime);
  note.textContent = note.hidden ? "" : t("model_switch_note");
  const attach = $("#c-attach");
  attach.classList.toggle("disabled", busyNow);
  $<HTMLInputElement>("#c-files").disabled = busyNow;
  attach.title = `${t("attach")} · ${t("f_files_note")}`;
  $("#c-files").setAttribute("aria-label", t("attach"));
  for (const b of $("#c-files-list").querySelectorAll<HTMLButtonElement>("button[data-i]")) b.disabled = busyNow;
  const err = $("#c-error");
  const errLine = S.composerError ? errText(S.composerError, S.composerErrorDetail) : "";
  err.hidden = !errLine;
  err.textContent = errLine;
  const hint = $("#c-hint");
  const hintLine = errLine ? "" : running ? t("composer_wait") : coarse() ? "" : t("composer_hint");
  hint.hidden = !hintLine;
  hint.textContent = hintLine;
}

function paint() {
  paintChrome();
  paintList();
  paintShell();
  paintResult();
  paintConvo();
}

// ---- data ----
async function loadDecks() {
  try {
    const r = await api<{ decks: Deck[] }>("api/decks");
    S.decks = r.decks;
  } catch {
    // the list stays as it was; the next live event or reload fills it
  }
  S.loaded = true;
}

/** Back to the form with "this deck no longer exists" shown once there. */
function leaveGoneDeck() {
  pendingNotice = "not_found";
  location.hash = "#/";
}

async function openDeck(id: string | null) {
  // Another deck: its own slide, and the composer's attachments are not carried over.
  if (id !== S.current) (S.slide = 0), (cFiles = []);
  S.current = id;
  S.confirming = false;
  S.composerError = "";
  S.messages = [];
  // A notice lasts until the next navigation; the redirect that brings it is not that navigation.
  S.notice = pendingNotice;
  pendingNotice = "";
  // A deck already in the list shows at once (a new one: its running state), messages follow.
  if (id && deckOf(id)) paint();
  if (id) {
    try {
      const r = await api<{ deck: Deck; messages: Message[] }>(`api/decks/${id}`);
      if (S.current !== id) return;
      upsertDeck(r.deck);
      S.messages = r.messages;
    } catch (e) {
      if (e instanceof ApiError && e.code === "not_found" && S.current === id) {
        S.decks = S.decks.filter((d) => d.id !== id);
        leaveGoneDeck();
        return;
      }
    }
  }
  paint();
  const box = $("#messages");
  box.scrollTop = box.scrollHeight;
}

/**
 * Catch up with the server without what a navigation does (no reset of the delete question or the
 * composer error, no scroll): after the event stream reconnects, while a run goes, on coming back.
 */
let refreshing: Promise<void> | null = null;
function refresh(): Promise<void> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    await loadDecks();
    const id = S.current;
    if (id) {
      try {
        const r = await api<{ deck: Deck; messages: Message[] }>(`api/decks/${id}`);
        if (S.current === id) {
          upsertDeck(r.deck);
          S.messages = r.messages;
        }
      } catch (e) {
        if (e instanceof ApiError && e.code === "not_found" && S.current === id) leaveGoneDeck();
      }
    }
    paintList();
    paintShell();
    paintResult();
    paintConvo();
  })().finally(() => (refreshing = null));
  return refreshing;
}

function upsertDeck(d: Deck) {
  const i = S.decks.findIndex((x) => x.id === d.id);
  if (i >= 0) S.decks[i] = d;
  else S.decks.unshift(d);
  S.decks.sort((a, b) => b.createdAt - a.createdAt);
}

function upsertMessage(m: Message) {
  if (m.deck !== S.current) return;
  const i = S.messages.findIndex((x) => x.id === m.id);
  if (i >= 0) S.messages[i] = m;
  else S.messages.push(m);
}

function route() {
  const m = /^#\/d\/([a-z0-9]{12})$/.exec(location.hash);
  const id = m ? m[1]! : null;
  if (id !== S.current || !id) void openDeck(id);
}

let live: EventSource | null = null;
let liveRetry: ReturnType<typeof setTimeout> | null = null;
function openLive() {
  live = new EventSource("api/live");
  // EventSource retries by itself, but gives up for good on a non-200 answer (the Space's gateway
  // says 502 while the app restarts): then start a new one.
  live.onerror = () => {
    if (!live || live.readyState !== EventSource.CLOSED || liveRetry) return;
    live.close();
    liveRetry = setTimeout(() => {
      liveRetry = null;
      openLive();
    }, 3000);
  };
  live.onmessage = (e) => {
    let ev: { type: string; deck?: Deck; message?: Message; id?: string };
    try {
      ev = JSON.parse(e.data);
    } catch {
      return;
    }
    if (ev.type === "deck" && ev.deck) upsertDeck(ev.deck);
    else if (ev.type === "message" && ev.message) upsertMessage(ev.message);
    else if (ev.type === "gone" && ev.id) {
      S.decks = S.decks.filter((d) => d.id !== ev.id);
      if (S.current === ev.id) {
        if (deleting === ev.id) location.hash = "#/";
        else leaveGoneDeck();
      }
    }
    paintList();
    paintShell();
    paintResult();
    paintConvo();
  };
  // After a dropped connection (the app restarted), catch up on what was missed.
  live.onopen = () => void refresh();
}

// The event stream can be down without the page knowing: while something runs, look every 10 s,
// and look again when the person comes back to the tab or the network returns.
const busy = () => S.decks.some((d) => d.status === "running") || S.messages.some((m) => m.status === "running");
setInterval(() => {
  if (busy()) void refresh();
}, 10_000);
let wakeTimer: ReturnType<typeof setTimeout> | null = null;
const wake = () => {
  if (wakeTimer) clearTimeout(wakeTimer);
  wakeTimer = setTimeout(() => {
    wakeTimer = null;
    void refresh();
  }, 250);
};
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") wake();
});
window.addEventListener("online", wake);
window.addEventListener("focus", wake);

// ---- events ----
$("#langs").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-lang]");
  if (!b) return;
  lang = b.dataset.lang as Lang;
  save("web-slides.lang", lang);
  paint();
});
$("#theme").addEventListener("click", () => {
  theme = ({ system: "light", light: "dark", dark: "system" } as const)[theme];
  if (theme === "system") delete root.dataset.theme;
  else root.dataset.theme = theme;
  save("web-slides.theme", theme);
  paintChrome();
});
// The kit's drawers (docs/ui-kit.md): the decks below 960px, the conversation below 1200px (a bottom
// sheet below 760px). Esc and the scrim close them; the focus goes back to the button that opened one.
type Drawer = "sp-open-nav" | "sp-open-aside";
const body = document.body;
let opener: HTMLElement | null = null;
function openDrawer(cls: Drawer, from: HTMLElement | null, focus?: HTMLElement) {
  body.classList.remove("sp-open-nav", "sp-open-aside");
  body.classList.add(cls, "sp-sheet-open");
  opener = from;
  (focus ?? $(cls === "sp-open-nav" ? "#side-close" : "#convo-close")).focus({ preventScroll: true });
}
function closeDrawers(restore = true) {
  if (!body.classList.contains("sp-sheet-open")) return;
  body.classList.remove("sp-open-nav", "sp-open-aside", "sp-sheet-open");
  if (restore && opener?.isConnected && opener.offsetParent) opener.focus({ preventScroll: true });
  opener = null;
}
const isDrawer = (cls: Drawer) => !matchMedia(cls === "sp-open-nav" ? "(min-width: 960px)" : "(min-width: 1200px)").matches;
$("#menu").addEventListener("click", (e) => openDrawer("sp-open-nav", e.currentTarget as HTMLElement));
$("#m-convo").addEventListener("click", (e) => openDrawer("sp-open-aside", e.currentTarget as HTMLElement));
$("#convo-toggle").addEventListener("click", (e) => openDrawer("sp-open-aside", e.currentTarget as HTMLElement));
$("#side-close").addEventListener("click", () => closeDrawers());
$("#convo-close").addEventListener("click", () => closeDrawers());
$("#scrim").addEventListener("click", () => closeDrawers());
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !e.isComposing && body.classList.contains("sp-sheet-open")) {
    e.preventDefault();
    closeDrawers();
  }
});
// A window made wider than a drawer's breakpoint shows that column inline: drop the drawer and its scrim.
for (const q of ["(min-width: 960px)", "(min-width: 1200px)"]) {
  matchMedia(q).addEventListener("change", () => {
    if ((body.classList.contains("sp-open-nav") && !isDrawer("sp-open-nav")) || (body.classList.contains("sp-open-aside") && !isDrawer("sp-open-aside"))) closeDrawers(false);
  });
}
$("#new").addEventListener("click", () => {
  closeDrawers(false);
  if (location.hash === "#/" || !location.hash) void openDeck(null);
  else location.hash = "#/";
  $<HTMLTextAreaElement>("#f-topic").focus({ preventScroll: true });
});
$("#decks").addEventListener("click", (e) => {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a[data-id]");
  if (a) closeDrawers(false);
});
// The search field filters the decks by title; Esc empties it.
$("#search").addEventListener("input", () => paintList());
$("#search").addEventListener("keydown", (e) => {
  const input = e.target as HTMLInputElement;
  if (e.key === "Escape" && input.value) {
    e.stopPropagation();
    input.value = "";
    paintList();
  }
});
// A deck with none written: into the conversation, to tell the agent how to go on.
$("#stage-note").addEventListener("click", (e) => {
  if (!(e.target as HTMLElement).closest('[data-act="continue"]')) return;
  const text = $<HTMLTextAreaElement>("#c-text");
  if (isDrawer("sp-open-aside")) openDrawer("sp-open-aside", e.target as HTMLElement, text);
  else text.focus();
});
// Picking again adds to the list (the same file twice counts once); each chip removes its own file.
$("#f-files").addEventListener("change", () => {
  addFiles(chosen, Array.from($<HTMLInputElement>("#f-files").files ?? []));
  syncFiles();
  paintFiles();
});
$("#f-files-list").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-i]");
  if (!b) return;
  const i = Number(b.dataset.i);
  chosen.splice(i, 1);
  syncFiles();
  paintFiles();
  clearFormError();
  // Keep the focus in the list: the chip that took this place, else the one before, else the picker.
  const next = $("#f-files-list").querySelectorAll<HTMLButtonElement>("button[data-i]");
  (next[Math.min(i, next.length - 1)] ?? $("#f-files")).focus();
});
// Editing the form answers the error (and the notice) shown on it.
for (const type of ["input", "change"]) {
  $("#form").addEventListener(type, () => {
    clearFormError();
    paintChoices();
  });
}

// The deck's bridge (src/deckfiles.ts) reports the slide shown; nothing else may talk to the page.
window.addEventListener("message", (e) => {
  const frame = $<HTMLIFrameElement>("#frame");
  const d = e.data as { webSlides?: unknown; type?: unknown; index?: unknown } | null;
  if (!frame.contentWindow || e.source !== frame.contentWindow || !d || d.webSlides !== 1 || d.type !== "slide") return;
  if (typeof d.index === "number" && Number.isInteger(d.index) && d.index >= 0 && S.frameDeck === S.current) S.slide = d.index;
});

// Paging keys work without clicking into the preview first: forwarded to the deck's bridge.
const PAGE_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"]);
document.addEventListener("keydown", (e) => {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
  const target = e.target as HTMLElement;
  const space = e.key === " " && target === document.body;
  if (!PAGE_KEYS.has(e.key) && !space) return;
  const frame = $<HTMLIFrameElement>("#frame");
  if (!frame.contentWindow || frame.hidden || $("#stage-box").hidden || !$("#form").hidden) return;
  if (body.classList.contains("sp-sheet-open")) return;
  if (target.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"]), summary')) return;
  e.preventDefault();
  frame.contentWindow.postMessage({ webSlides: 1, type: "key", key: e.key }, "*");
});
$("#messages").addEventListener("toggle", (e) => {
  const d = e.target as HTMLDetailsElement;
  const id = Number(d.dataset.id);
  if (d.open) openSteps.add(id);
  else openSteps.delete(id);
}, true);

$<HTMLFormElement>("#form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (S.sending) return;
  const form = e.target as HTMLFormElement;
  const fd = new FormData(form);
  // Our list, not whatever the input holds (where DataTransfer is missing they can differ).
  fd.delete("files");
  for (const f of chosen) fd.append("files", f);
  S.notice = "";
  const local = !String(fd.get("topic") ?? "").trim() ? "topic_missing" : !fd.get("style") ? "style_invalid" : "";
  if (local) return showFormError(local);
  S.formError = "";
  S.sending = true;
  paintResult();
  try {
    const r = await api<{ deck: Deck; message?: Message }>("api/decks", { method: "POST", body: fd });
    save("web-slides.style", String(fd.get("style")));
    formModel = String(fd.get("model") ?? "");
    save("web-slides.model", formModel);
    upsertDeck(r.deck);
    form.reset();
    chosen = [];
    setFormDefaults();
    S.sending = false;
    // openDeck paints the deck (running) at once, from the list, before its messages arrive.
    location.hash = `#/d/${r.deck.id}`;
  } catch (err) {
    S.sending = false;
    showFormError(err instanceof ApiError ? err.code : "internal", err instanceof ApiError ? err.detail ?? "" : "");
  }
});

$<HTMLFormElement>("#composer").addEventListener("submit", async (e) => {
  e.preventDefault();
  const box = $<HTMLTextAreaElement>("#c-text");
  const text = box.value.trim();
  if (!S.current || S.sending) return;
  if (!text) {
    S.composerError = "message_empty";
    paintConvo();
    return;
  }
  const id = S.current;
  // The chip's value goes with every message ("" = back to default); files make it multipart.
  const model = $<HTMLSelectElement>("#c-model").value;
  let body: BodyInit;
  const headers: Record<string, string> = {};
  if (cFiles.length) {
    const fd = new FormData();
    fd.set("text", text);
    fd.set("model", model);
    for (const f of cFiles) fd.append("files", f, f.name);
    body = fd;
  } else {
    headers["content-type"] = "application/json";
    body = JSON.stringify({ text, model });
  }
  S.sending = true;
  S.composerError = "";
  S.composerErrorDetail = "";
  paintConvo();
  try {
    const r = await api<{ message: Message }>(`api/decks/${id}/messages`, { method: "POST", headers, body });
    upsertMessage(r.message);
    box.value = "";
    if (S.current === id) cFiles = [];
    picks.delete(id);
    const d = deckOf(id);
    if (d) d.model = model || null;
    paintFiles();
  } catch (err) {
    S.composerError = err instanceof ApiError ? err.code : "internal";
    S.composerErrorDetail = err instanceof ApiError ? err.detail ?? "" : "";
  }
  S.sending = false;
  paintConvo();
});
// Enter sends, Shift+Enter is a new line, Cmd/Ctrl+Enter always sends. Never mid-IME (Chinese
// input confirms with Enter); on touch screens Enter stays a new line and the button sends.
$<HTMLTextAreaElement>("#c-text").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
  const force = e.metaKey || e.ctrlKey;
  if (!force && (e.shiftKey || e.altKey || coarse())) return;
  e.preventDefault();
  if (!$<HTMLButtonElement>("#c-send").disabled) $<HTMLFormElement>("#composer").requestSubmit();
});
// The composer's model chip and attachments: picked, dropped, or pasted into the text box.
$<HTMLSelectElement>("#c-model").addEventListener("change", (e) => {
  if (S.current) picks.set(S.current, (e.target as HTMLSelectElement).value);
  paintConvo();
});
$<HTMLSelectElement>("#f-model").addEventListener("change", (e) => {
  formModel = (e.target as HTMLSelectElement).value;
  paintModelChip(e.target as HTMLSelectElement, formModel, S.sending);
});
// Choices older than 30 s are asked for again when a picker is about to open.
for (const sel of ["#f-model", "#c-model"]) {
  for (const type of ["focus", "pointerdown"]) $(sel).addEventListener(type, () => {
    if (Date.now() - M.at > 30_000) void loadModels();
  });
}
const composerBusy = () => S.sending || S.messages.some((m) => m.status === "running");
function addComposerFiles(files: File[]) {
  if (!files.length || composerBusy()) return;
  addFiles(cFiles, files);
  S.composerError = "";
  paintFiles();
  paintConvo();
}
$("#c-files").addEventListener("change", () => {
  const input = $<HTMLInputElement>("#c-files");
  addComposerFiles(Array.from(input.files ?? []));
  input.value = "";
});
$("#c-files-list").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-i]");
  if (!b) return;
  const i = Number(b.dataset.i);
  cFiles.splice(i, 1);
  paintFiles();
  paintConvo();
  const next = $("#c-files-list").querySelectorAll<HTMLButtonElement>("button[data-i]");
  (next[Math.min(i, next.length - 1)] ?? $("#c-text")).focus();
});
let pasted = 0;
const IMAGE_EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "image/svg+xml": "svg" };
$<HTMLTextAreaElement>("#c-text").addEventListener("paste", (e) => {
  const items = Array.from(e.clipboardData?.items ?? []);
  const images = items.filter((it) => it.kind === "file" && IMAGE_EXT[it.type]).map((it) => it.getAsFile()).filter((f): f is File => !!f);
  if (!images.length || composerBusy()) return;
  // Text in the clipboard as well (a copied table, a slide): the text is pasted, the picture attached too.
  if (!e.clipboardData?.types.includes("text/plain")) e.preventDefault();
  addComposerFiles(images.map((f) => new File([f], `pasted-${++pasted}.${IMAGE_EXT[f.type]}`, { type: f.type, lastModified: Date.now() + pasted })));
});
const composer = $("#composer");
const hasFiles = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes("Files");
composer.addEventListener("dragover", (e) => {
  if (!hasFiles(e) || composerBusy()) return;
  e.preventDefault();
  composer.classList.add("drop");
});
composer.addEventListener("dragleave", (e) => {
  if (!composer.contains(e.relatedTarget as Node | null)) composer.classList.remove("drop");
});
composer.addEventListener("drop", (e) => {
  composer.classList.remove("drop");
  if (!hasFiles(e)) return;
  e.preventDefault();
  addComposerFiles(Array.from(e.dataTransfer!.files));
});
$("#c-stop").addEventListener("click", async () => {
  if (!S.current) return;
  await api(`api/decks/${S.current}/stop`, { method: "POST" }).catch(() => {});
});
$("#delete").addEventListener("click", () => {
  S.confirming = true;
  paintResult();
  $<HTMLButtonElement>("#delete-no").focus();
});
$("#delete-no").addEventListener("click", () => {
  S.confirming = false;
  paintResult();
});
$("#delete-yes").addEventListener("click", async () => {
  const id = S.current;
  if (!id) return;
  deleting = id;
  try {
    await api(`api/decks/${id}`, { method: "DELETE" });
    S.decks = S.decks.filter((d) => d.id !== id);
    location.hash = "#/";
  } catch (err) {
    deleting = null;
    S.confirming = false;
    S.composerError = err instanceof ApiError ? err.code : "internal";
    paint();
  }
});

function setFormDefaults() {
  const langInput = document.querySelector<HTMLInputElement>(`#form input[name="lang"][value="${lang}"]`);
  if (langInput) langInput.checked = true;
  // The last style used, if any; with none stored the choice stays the person's to make.
  let style: string | null = null;
  try {
    style = localStorage.getItem("web-slides.style");
  } catch {
    // storage blocked: nothing preselected
  }
  const styleInput = style === "A" || style === "B" ? document.querySelector<HTMLInputElement>(`#form input[name="style"][value="${style}"]`) : null;
  if (styleInput) styleInput.checked = true;
  paintChoices();
  paintFiles();
}
// In the system bar the panel's language and theme hold, and change while the page is open; they are not saved.
addEventListener("space-bar", (e) => {
  const panel = (e as CustomEvent<{ lang: Lang; theme: Theme }>).detail;
  const turned = lang !== panel.lang;
  lang = panel.lang;
  theme = panel.theme;
  if (turned) paint();
  else paintChrome();
});

window.addEventListener("hashchange", route);
setInterval(paintList, 60_000);
setFormDefaults();
paint();
void loadModels();
await loadDecks();
route();
if (!location.hash.startsWith("#/d/")) paint();
openLive();
