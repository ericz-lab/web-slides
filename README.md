# Web Slides（网页幻灯片）

Describe a talk and an agent writes a web slide deck you can present, in a magazine or a Swiss style.

说说你要讲什么，智能体按杂志风或瑞士风写一份可以直接放映的网页幻灯片。

An app for [ai-space](https://github.com/ericz-lab/ai-space): an open-source agent skill with a page, so the work happens in a window instead of a terminal.

## Skill source

This app is built on work by other people. The skill is theirs; this repository adds the page and the server around it.

| Skill | Author | Licence | Commit used | Where it is here | Changes |
| --- | --- | --- | --- | --- | --- |
| [guizang-ppt-skill](https://github.com/op7418/guizang-ppt-skill) | op7418 | AGPL-3.0 | `93d21bf` | skills/guizang-ppt-skill/ | unchanged copy |

The upstream licence file is kept with each copy. Every AI capability (the agent, text, pictures, speech) goes through the Space's own interfaces; the app holds no model key.

## Install

```sh
space app install web-slides
```

or from the app catalog in the Space's panel.

## What it needs

An agent runtime on the Space (Claude Code or Codex). Pictures in a deck need a picture model on the Space. Decks load fonts and a few libraries from CDNs.

## Develop

`AGENTS.md` describes the files, the data layout and the checks. `bun test` runs the tests.

## Licence

AGPL-3.0. See `LICENSE`.
