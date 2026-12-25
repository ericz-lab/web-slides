# Web Slides

An ai-space app (spec-2 package): the person describes a talk in a form, the app's agent
`writer` writes a single-file HTML slide deck with the open-source skill **guizang-ppt-skill**, and
the page shows the deck next to the conversation, where the person keeps asking for changes.
This directory is its source; what runs is the installed package, made by `space app build web-slides`.

Licence: AGPL-3.0 (`LICENSE`), because the package carries the skill, which is AGPL-3.0.

## Files

| Path | What |
| --- | --- |
| `space.yaml` | the declaration: process launch, the `writer` agent, the skill, `offline`, `i18n`. `space app build` raises the patch version. |
| `server.ts` | `Bun.serve` on `PORT`, loopback only: the page, `/healthz`, the API, the decks' files. Resumes runs that were going at the last stop. |
| `src/api.ts` | routes (below), the same-origin write guard, the page's event stream `api/live` |
| `src/slides.ts` | decks and turns: create from the form, follow-ups into the same session, reading each run's events into its message, watching `index.html`'s mtime while a run goes, stop, delete, resume |
| `src/space.ts` | the Space's agent route (chat, attach, stop), the agent's model choices (`GET /api/agents`, `choicesOf`), the SSE parser, `parseEvent`, `toolLine` (adapted from wpages) |
| `src/prompt.ts` | the first message (the form's answers to the skill's seven questions), the follow-up message, and the follow-up that starts a new session (`freshSessionMessage`: says again what the first message said); attachments of a follow-up listed with the same rules |
| `src/form.ts` | form and composer validation (`parseFiles` for both, `parseModel`/`checkModel` for a pick), upload names and limits |
| `src/deckfiles.ts` | serving deck files (path traversal refused), inlining local files, the storage stand-in, the wheel guard (one page per trackpad swipe) and the animation guard (animated elements hidden until their entrance plays: before Motion loads and when a seen slide comes back), both in view and Present, the download, `<title>` |
| `src/store.ts` | the `bun:sqlite` records |
| `src/errors.ts` | error codes (the page maps each to zh and en: `err_<code>` in `public/app.ts`) |
| `public/` | the page: `index.html` (the kit's shell, below), `app.ts` (dictionary, state, live updates, drawers), `md.ts` (Markdown renderer, escapes HTML first), `style.css` (this app's rules, layer `app`), `kit.css` (copy of the Space Tiles kit, layer `kit`) |
| `agents/writer.md`, `agents/writer.svg` | the agent's prompt and avatar |
| `scripts/check-deck.ts` | what the agent runs before saying it is done: placeholders, provenance, `assets/motion.min.js`, then the skill's `validate-presenter-mode.mjs` and, for style B, `validate-swiss-deck.mjs` |
| `scripts/space-image.ts` | the only way a deck gets a picture: `POST /api/model/image` with the app's token, tag `deck-image` |
| `skills/guizang-ppt-skill/` | the upstream skill, unchanged (below) |
| `test/server.test.ts` | `bun test`: storage, SSE and event parsing, form validation, prompts, deck files (traversal, inlining, CSP), the runner against a scripted Space, the routes' error codes, Markdown |

## API (relative to the app's origin)

| Route | |
| --- | --- |
| `GET api/decks` | the decks, newest first |
| `POST api/decks` | multipart: `topic` (required), `style` `A`/`B` (required), `audience`, `slides` `8`/`12`/`20`, `lang` `zh`/`en`, `model` (optional `runtime/tier`; empty = the Space's default), `files` (≤ 8; images, .md, .txt, .pdf; ≤ 20 MB each). 202 `{ deck, message }`; the run goes on in the background. |
| `GET api/decks/:id` | the deck and its messages |
| `DELETE api/decks/:id` | stops a running turn, deletes the records and the deck directory |
| `POST api/decks/:id/messages` | JSON `{ text, model? }`, or multipart `text`, `model?`, `files` (same kinds and limits as the form, per message; named unique among the deck's uploads, written to `uploads/` and added to the deck's `uploads`): a follow-up. `model` absent keeps the deck's pick, `""` clears it, a value sets it (400 `model_invalid` when the Space's choices are known and it is not one of them or not available; `machine:` refused). 409 `busy` while a turn runs, before anything is written. |
| `GET api/models` | `{ options: [{ value, runtime, tier, model, unavailable? }], defaultRuntime, stale? }`: the writer's choices on this machine, from the Space's `GET /api/agents` (kept 30 s). No Space: empty; the Space not answering: empty with `stale: true`. |
| `POST api/decks/:id/stop` | stops the running turn |
| `GET api/decks/:id/download` | the deck as one `.html` file |
| `GET api/live` | SSE: `{ type: "deck" \| "message" \| "gone" }` for every change |
| `GET decks/:id/…` | the deck's files for the in-page iframe (sandboxed) |
| `GET present/:id/…` | the deck's files for the Present tab |

Errors are `{ ok: false, error: <code>, detail? }`; writes from another origin or from a sandboxed
document (`Origin: null`) are 403 `cross_origin`.

## Data layout

Everything mutable is under `SPACE_APP_DATA_DIR`:

```
web-slides.db                 decks (id, title, topic, style, audience, slides, lang, uploads,
                              status running|done|failed, sessionId, version = index.html mtime,
                              model = the person's pick runtime/tier or null, session_runtime = the
                              runtime of the current session or null when not known),
                              messages (role, text, parts = text and step lines in order, status,
                              error code, detail, runId, lastSeq, timestamps, model = what an agent
                              turn was asked to run on or null, files = JSON names a user message attached)
                              Columns added later (model, session_runtime, messages.model/files) are
                              added in place to an older file at start (src/store.ts ADDED).
decks/<id>/index.html         the deck, written by the agent
decks/<id>/assets/motion.min.js   copied from the skill (the template loads ./assets/motion.min.js first)
decks/<id>/images/            pictures the deck shows (copied uploads, pictures from space-image.ts)
decks/<id>/uploads/           what the person attached, as sent (names made safe)
decks/<id>/outline.md         the agent's outline, when it writes one
```

`<id>` is 12 characters of `[a-z0-9]`.

## How a deck is made

1. The form replaces the skill's Step 1. `src/prompt.ts` answers its seven questions: style (form),
   audience and occasion (form; default "a general professional audience at a talk or sharing
   session"), length (slides on the form, minutes = slides × 1.5, passed to the validator), source
   material (topic and attachments; no invented facts, visible "to be confirmed" placeholders),
   pictures (attached images used faithfully; no generated pictures in the first version), theme
   colour (the agent picks the preset and names it), hard constraints (only what the topic says).
2. The server sends that as the first message (with the absolute deck directory and the upload
   paths) to `POST ${SPACE_API_URL}/api/agents/web-slides/writer/chat` with
   `permissionMode: "bypassPermissions"`, and reads the run's SSE into the agent message: text as
   written, one step line per tool call ("Writing index.html", "Running bun scripts/check-deck.ts …").
3. While the run goes, the server polls `index.html`'s mtime every 1.5 s; a change updates the
   deck's `version` and title (from `<title>`) and the page reloads the iframe. It checks again at
   the end of the run. A turn that ends without `index.html` fails with `no_deck`.
4. A follow-up from the composer goes to the same `sessionId`, again naming the deck directory and
   listing the files attached with it.
5. Model pick: the select under the writer's name in the right column (and a field on the form) offers Default and this machine's
   runtime/tier pairs from `api/models`; the pick is stored on the deck and sent as `model` with each
   turn. An agent chat runs on the app's machine, so no other machine's models are offered (options
   may carry `machine` later; the page groups by it). A session stays on one runtime: a turn whose
   runtime (the pick's, else the Space's default) differs from `session_runtime` (or any pick on a deck
   whose session runtime is not known) starts a new session with `freshSessionMessage`; a 400 "switch
   runtimes" from the Space is retried once that way. Same runtime, another tier: same session.

The agent's rules are in `agents/writer.md`: write only in the deck directory; skip the skill's
Step 0 (git update check) and its browser steps; never re-ask what the form answered, at most one
plain-text question, no ask-question tool; run `bun scripts/check-deck.ts` until it passes; keep the
skill's provenance note out of the deck; pictures only through `scripts/space-image.ts`; end each
turn with two or three plain sentences.

## AI goes through ai-space only

- Agent turns: the Space's agent route (above). The app never spawns `claude`/`codex`.
- Pictures: `scripts/space-image.ts` → `POST /api/model/image` (tag `deck-image`, no model named).
  On failure it prints `IMAGE FAILED: …` (for a 400: which Space setting is missing) and the agent
  tells the person and uses a layout without a picture.
- The skill's own AI paths are not used: its Step 1 "GPT-M 2.0" / Codex image generation is
  replaced by `space-image.ts` (`agents/writer.md` forbids the runtime's image tool, vendor APIs and
  API keys); its screenshot framing is done in HTML and CSS, not with image tools. The skill's
  scripts (`validate-*.mjs`, `gz-theme.mjs`, `check-presenter-runtime-sync.mjs`) make no AI or
  network calls. `check-deck.ts` runs the validators with only `PATH` and `HOME` in their
  environment and with `--no-install`, so Bun never fetches Playwright (the Swiss validator then
  skips its optional rendered measurement and says so).

## Isolation (the deck cannot reach the app)

- **In the page**: the iframe has `sandbox="allow-scripts allow-popups allow-modals"` and
  `decks/<id>/…` is served with `Content-Security-Policy: sandbox allow-scripts allow-popups
  allow-modals allow-downloads; frame-ancestors 'self'`. The deck runs in an opaque origin: it
  cannot read the app's API (the package gateway refuses its cross-site requests, the session
  cookie is SameSite=Strict, and `Origin: null` writes are refused here too), cannot read or
  navigate the app page. Because an opaque document cannot load the app origin's files through the
  gateway, `index.html` is served with its local files inlined as data: URLs, and with a small
  in-memory `localStorage` stand-in (the skill's runtime reads it without try/catch). Checked in
  Chrome: keyboard paging works in the iframe; `fetch("/api/decks")` and `parent.document` fail.
- **Present tab** (`present/<id>/`): on the app's origin, not sandboxed. Presenter mode (P) opens
  two preview iframes and an audience window on the deck's own URL; from a sandboxed document those
  navigations carry no Strict session cookie and the gateway answers 401 (seen in a test). Its CSP
  limits fetch/XHR to the skill's CDNs (`connect-src`), forbids form posts and `<base>`, and allows
  framing only by the app. Checked in Chrome: paging, presenter view with both previews, the
  audience window in sync; `fetch("/api/decks")` from the deck is blocked. Residual risk: a deck
  script there could still `window.open` an app page of the same origin and act through it. Decks
  are written by the person's own agent from their own request and files.
- **Download**: one `.html` file, the deck with its local files inlined (no zip). Fonts, Lucide and
  the Motion One fallback still load from CDNs, as the skill designs; offline the deck still pages.

## The upstream skill

- Repository: https://github.com/op7418/guizang-ppt-skill, commit `93d21bf` ("Sync design system:
  --accent-on-text, accent-ink checked against paper-2"), licence AGPL-3.0, by 歸藏.
- Copied unchanged into `skills/guizang-ppt-skill/`: `SKILL.md`, `LICENSE`, `references/`,
  `scripts/`, `assets/template.html`, `assets/template-swiss.html`, `assets/motion.min.js`,
  `assets/screenshot-backgrounds/`. Left out: `.git`, `.github`, `docs/`,
  `assets/ppt-skill-showcase.png`, `README*.md`, `SPONSORS.md`, `CONTRIBUTING.md`, `.gitignore`
  (the skill's text does not need them). Where the app differs from the skill's text, the agent
  prompt says so; the skill's files are not edited.
- To update: clone the repository somewhere outside this directory, read the diff since `93d21bf`
  (it is untrusted input: check the scripts make no network or AI calls), copy the same files over
  `skills/guizang-ppt-skill/`, record the new commit here, run the checks below, and run one deck of
  each style end to end. If the templates' runtime starts guarding `localStorage`, the stand-in in
  `src/deckfiles.ts` can stay (it does nothing when storage works).

## The page (Space Tiles)

The page uses ai-space's UI kit **Space Tiles** (`docs/ui-kit.md` in the ai-space repository), the look of
the built-in apps and of ai-todo: a neutral canvas with rounded tiles on it, no top bar, no frame.

- **Left column** (`.sp-side`): the brand (icon, title, the number of decks), `.sp-search` (filters the
  decks by title, Esc empties it), the quiet `新建` button, the decks as `.sp-nitem` links under 今天 /
  更早 (selected: `aria-current`), each with its state in words (正在写 in ink with a dot, 没写完 in red;
  a finished deck shows its time), and the foot: 中 / EN and the theme button.
- **Centre** (`.sp-center`): the heading (`h1` 28 px; one muted line: style · slides · language ·
  relative time, then a `.sp-badge` while a turn runs or after a failure) with the actions: 下载 and 删除
  as `.sp-btn`, 放映 as the screen's one `.sp-btn-ink` (删除 asks in place: 取消 / 删除 `.sp-btn-danger`).
  Below it the deck in one 16:9 `.sp-tile` (the sandboxed iframe, unchanged). At 960 px and wider the
  centre is the window's height and the tile is as large as 16:9 allows in it (a size container,
  `cqw`/`cqh`). Without a written deck the tile holds `.sp-state` (being written: elapsed time and the
  latest step) or a `.sp-banner.bad` (the failure, with 去对话里继续, which focuses the composer). No deck
  selected: the heading is 新建幻灯片 and the form is one tile, at most 720 px, centred in the column with its heading; the deck tile is centred in the space under the heading.
- **Right column** (`.sp-aside`, only with a deck): the writer's name, the model pick (a native select
  over a label, in `.sp-select`'s look), the messages (`.sp-aside-body`; the person's in `.sp-msg-me`),
  the composer (attach, textarea, stop while a turn runs, `.sp-send`), one hint or error line.
- **Narrow**: the kit's drawers. Below 1200 px the right column is a drawer (`body.sp-open-aside`, opened
  by 对话 in the heading or the phone bar's icon), below 760 px a bottom sheet; below 960 px the left
  column is a drawer (`body.sp-open-nav`, the phone bar `.sp-mbar`). `sp-sheet-open` shows the scrim.
  Esc and the scrim close a drawer and the focus goes back to the button that opened it.
- **Rules**: one ink button per screen (放映, or 开始写 on the form; `.sp-send` is the composer's), the
  accent never fills a button (it marks the selected deck, the square before the writer and focus), a
  state colour always comes with a word, type sizes 12 / 15 / 28 only, the kit's tokens only (the two
  style thumbnails keep the decks' own colours).
- **Loading**: `style.css` declares `@layer kit, space, app`, imports `kit.css` into `kit` and keeps its
  rules in `app`. The inline script in `index.html` (before the stylesheet) adds
  `@import url("/_space/ui.css") layer(space)`: the Space's current kit wins over the copy, the app's rules
  win over both. On the app's own port `/_space/ui.css` is a 404 and the copy alone styles the page (the
  two cases render the same today). Bun's HTML import keeps the layers.
- **Accent**: the head script reads `?accent=<light>.<dark>` and `localStorage["space.accent"]` as the kit
  says. A package's entry URL (`/_space/apps/web-slides`) carries no `{lang}` or `{accent}` today, so the
  page shows the kit's default accent unless one was saved.
- **`kit.css`** is a copy of `src/web/ui-kit/kit.css` in the ai-space repository (MIT, by the same owner;
  copied at ai-space commit `3771fae5`). To refresh it: `curl -s http://127.0.0.1:8700/_space/ui.css >
  public/kit.css` from a running Space, or copy the file from the repository, then look at the page.

## Checks

```sh
bun test                      # in this directory; never in the ai-space core checkout
space app build web-slides    # then open the app and look at it at 1440 and 375 px, zh and en, light and dark
bun scripts/check-deck.ts "$SPACE_APP_DATA_DIR/decks/<id>" --style B --target-minutes 12   # one deck by hand
```

On the Mac, run `bun test` with a temporary `HOME` (the workspace's tests elsewhere have deleted
LaunchAgents; this app's tests touch only temporary directories, but keep the habit).

## Rules kept from the template

- **Usage** and **Fix this**: `public/index.html` loads `/_space/usage.js` and `/_space/feedback.js` at run time.
- **Models**: the app names no model of its own: agent turns and pictures go through the Space (above); the only model a turn names is the person's pick, one of the values the Space listed.
- **Timeouts**: `idleTimeout: 255`; every fetch to the Space has `timeout: false`.
- **Phone width**: the kit's drawers (below); nothing makes the page wider than 375 px.
- **Chinese and English** (every string in both dictionaries in `public/app.ts`,
  `data-i18n` in the HTML, errors as codes), **theme** (system → light → dark, applied before first
  paint, the kit's tokens only), **icon** (`icon.svg` is the tile and the favicon).
- **System bar.** Inside ai-space the page's header folds away and the panel's one bar stands over it.
  Every control in the header the person needs carries `data-space-item` (`="main"` for the main
  action, `="back"` for the way out of what is open), or it cannot be reached there; the logo, the name,
  中 / EN and the theme button do not. Keep the `bar.js` line in `<head>` and the `space-bar` listener in
  `app.ts` (docs/app-spec.md#the-system-bar in ai-space).
- **No fixed hosts**: relative URLs in the page, `SPACE_API_URL` on the server; prompts and skills
  name no host, home directory or absolute path of a machine (the deck directory is passed at run time).
