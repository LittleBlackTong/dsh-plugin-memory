# dsh-plugin-memory

**English** ｜ [中文](README.zh.md)

<p align="center">
  <a href="https://github.com/LittleBlackTong/dsh-plugin-memory"><img alt="GitHub" src="https://img.shields.io/badge/GitHub-LittleBlackTong%2Fdsh--plugin--memory-blue?logo=github"></a>
  <a href="https://github.com/LittleBlackTong/dsh-plugin-memory/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/LittleBlackTong/dsh-plugin-memory/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://www.npmjs.com/package/dsh-plugin-memory"><img alt="npm" src="https://img.shields.io/npm/v/dsh-plugin-memory?logo=npm"></a>
  <img alt="license" src="https://img.shields.io/badge/license-MIT-blue">
  <img alt="node" src="https://img.shields.io/badge/node-%3E%3D18-green">
</p>

> Long-term memory for DeepSeek Harness — a portable markdown memory store with a soul, injected at every session start.

**macOS · Windows · Linux** · Node ≥ 18 · DSH `^0.2.1-rc.5` / `^0.2.2-rc.2` / `^0.3.0-rc.1` / `^0.4.0-rc.1` · MIT

> **⚠️ Using DSH 0.2.2-rc.2 or newer? Upgrade the plugin to 0.19.2+ first.** Early 0.19.x reads `ctx.agents.roots()`, which rc.2 replaced with `list()`; the resulting throw happens inside the **serial** `agent/created` listener, which rejects agent registration — the visible symptom is **sessions can no longer be created while the plugin is enabled**. 0.19.2 reads the registry compatibly (never throws) and the change needs a **full DSH restart** to take effect `/memory` and the panel stay offline-safe meanwhile. **Using DSH 0.3.0-rc.1? Upgrade to 0.22.2+** (`engines.dsh` covers `^0.3.0-rc.1`; older builds are skipped by the compatibility gate). We recommend upgrading to the latest version. **Using DSH 0.4.0-rc.1? Upgrade to 0.22.4+** (`engines.dsh` covers `^0.4.0-rc.1`).

> **Compatibility is two-way.** 0.19.2+ reads the agent registry with `agents.roots()` first and falls back to `agents.list()`, so the same build runs on legacy hosts (0.2.1-rc.5 … 0.2.2-rc.1) *and* on rc.2. Upgrading the plugin never breaks an older DSH install, and rc.2 support does not drop older versions.

## What it does

A Cordis plugin that gives DSH agents **persistent, cross-session, migratable memory**: plain markdown + git (the *LLM Wiki* pattern), a `SOUL.md` persona, and a boot block **auto-injected through runtime context** — a hard guarantee, not a hope that the model decides to call a skill.

## Quickstart

```sh
# 1. install
dsh plugin --profile <profile> add dsh-plugin-memory
```

Or install from a **plugin index**: enable *Custom plugin indexes* under **Plugins → Experimental**, open **Discover → Add index source**, paste

```
https://raw.githubusercontent.com/LittleBlackTong/dsh-plugin-memory/main/docs/market/index.json
```

then install **Memory** from the list. (A JSON index in the official format, served from this repo.)

2. **Restart the app.** In the first session the agent starts the **soul-forging** conversation itself (or skip it: **Settings → Memory → Basic soul**, one save).
3. **Verify:** `dsh-memory doctor`, or open **Settings → Memory** for the health dashboard and hot settings.

## Features

- **Remembering across sessions** — boot block = SOUL + MEMORY protocol + `index.md` + recent activity, with a per-file budget so the index tail is not truncated first.
- **A soul, not just storage** — SOUL + BOOTSTRAP forging; a quick-setup card writes a managed block; persona names are read from SOUL, never hard-coded.
- **You stay in control** — per-session switch (chip / `/memory on|off` / panel) and `disabledWorkspaces` defaults.
- **A companion** — digest nudge, proactive recall, weekly growth recap, context-sensitive tone; shared speech floor with other proactive plugins.
- **Portable** — plain markdown + git, `pack`/`unpack`, optional auto-commit.
- **Memory graph** — interactive 3D sphere: rotate / zoom / drag nodes, search-to-focus, hover or click to light up neighbours; select a node → **Reveal in Finder** or **Copy path**; **double-click a node to open its file in the DSH sidebar** (falls back to the OS file manager).
- **On-demand retrieval** — a dependency-free BM25F index over the pages (Chinese 2/3/4-grams + EN/CN synonyms) injects only the 2-3 pages related to your latest message, on top of the boot block; exposed as `GET /api/memory/search` and `dsh-memory search`. Greetings/acknowledgements and low-signal chat are skipped (two-term coverage + minimum score); `salience: 3`, `superseded`/`archived` and `archive/` pages are down-weighted; add store-local aliases in `.synonyms.json` (`{"key": ["alias"]}`). Off with one switch in Settings.
- **Duplicate radar** — `checkup` flags near-duplicate pages (token-set similarity) and points at the merge candidates.
- **Timeline** — the same store as an event log with a density overview bar: pick last 7 days / last 30 days / all, search by title/date/kind, filter by event type, click a day bar to jump; double-click an event to open its page (falls back to `log.md`); follows the light/dark DSH theme.
- **Health tools** — dashboard, `checkup`, `lint`, `doctor`, automatic `last_access` stamping of pages actually recalled (boot content pages + retrieval hits, never index links).
- **Zero build, bilingual panel, hot-editable config.**

## Screenshots

**Basic soul (quick forging)** — set the agent's name, what it calls you and a baseline persona in one save; the next session uses it, no restart. Chat-forged souls are echoed back from `SOUL.md`.

![Basic soul card](https://raw.githubusercontent.com/LittleBlackTong/dsh-plugin-memory/main/assets/soul-card.png)

**Memory graph (3D)** — a live projection of the store: rotate / wheel-zoom / drag nodes to arrange, search-to-focus (the camera flies to the hit), hover or click to light up the neighbourhood. Select a node to **Reveal in Finder** or **Copy path**; double-click empty space to reset.

![Memory graph](https://raw.githubusercontent.com/LittleBlackTong/dsh-plugin-memory/main/assets/memory-graph.png)

**Settings panel** — sixteen settings apply immediately (per-session switch, boot gates, recall cadence, tone, disabled workspaces…). The health dashboard and the graph sit right below.

![Memory settings panel](https://raw.githubusercontent.com/LittleBlackTong/dsh-plugin-memory/main/assets/settings-panel.png)

## Cross-platform

**macOS, Windows and Linux are supported.** Path settings expand `~`, `~\`, `%USERPROFILE%` and `$HOME`; CRLF files are parsed as LF and **written back with their own newline style**; *Reveal in Finder* maps to `open -R` (macOS), `explorer /select,` (Windows, space-safe argv) and `xdg-open` (Linux); `disabledWorkspaces` matching is case-insensitive on Windows. Details: [docs/CONFIGURATION.md](docs/CONFIGURATION.md).

## Configuration

Eighteen hot keys edit live under **Settings → Memory** — including `bootSnapshot` (`live` by default; `session` freezes the boot block for the session so mid-session writes can't invalidate the prompt-prefix cache). The full table, boot-budget rules and composition overrides are in [docs/CONFIGURATION.md](docs/CONFIGURATION.md).

## CLI

```sh
dsh-memory init [dir]        # scaffold the store
dsh-memory search <query>    # full-text search
dsh-memory checkup           # one prioritised health report
dsh-memory doctor            # environment check-up
dsh-memory graph --suggest   # who should link to whom (report only)
dsh-memory search <query>    # BM25 over memory pages (+ literal fallback)
dsh-memory similar [page]    # near-duplicate pages / neighbours
dsh-memory episodes          # structured log events
dsh-memory consolidate       # dry-run: archive cold pages, merge duplicates
dsh-memory pack / unpack     # move the store between machines
```

Store resolution: `$MEMORY_DIR` → `./.memory` → `~/.memory`.

## Docs

[Configuration](docs/CONFIGURATION.md) · [Design notes](docs/DESIGN.md) · [Migration](docs/MIGRATION.md) · [Proactive protocol](docs/PROACTIVE-PROTOCOL.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)

## FAQ

**Does it burn tokens every request?** No — runtime context is deduplicated by projection; an unchanged payload is injected once.
**File skill vs plugin?** The file skill is a soft guarantee (only its blurb is injected); this plugin is a hard one. They coexist (the file skill ranks higher); remove any hand-written persona to avoid double injection.
**Where should the store live?** `~/.memory` by default; point `memoryDir` inside a project for isolation.

## Development

```sh
git clone https://github.com/LittleBlackTong/dsh-plugin-memory.git
cd dsh-plugin-memory
node scripts/memory.mjs --self-test   # smoke test, nothing to install
node --test                          # full suite
```

Zero build: `lib/` is runtime code as-is. CI runs both commands.

## Roadmap

- [x] On-demand BM25F retrieval (0.22.0)
- [ ] MCP server for non-DSH agents
- [ ] Encrypted store option
- [ ] TypeScript rewrite

## Feedback & community

- **Bugs / features / PRs**: [open an issue](https://github.com/LittleBlackTong/dsh-plugin-memory/issues) — that is where feedback and questions are tracked.
- **Community group**「dsh-plugin-memory 插件沟通」: ideas, requests and bugs about dsh-plugin-memory all belong here — scan below (QR codes expire every ~7 days; open an issue if it no longer works).
  - **How to report**: leave a message in the group with your plugin version, Harness version and reproduction steps.
  - **Reply pace**: the maintainer is also a working developer — messages are not answered instantly; they get read and fixed in batches. Please don't ping repeatedly.
  - **⚠️ Compatibility**: on Harness 0.2.2-rc.2 or newer you need dsh-plugin-memory 0.19.2 or later; **0.3.0-rc.1 needs 0.22.2+; 0.4.0-rc.1 needs 0.22.4+**. Upgrade to the latest version.
  - **🆕 Latest 0.22.4**: 0.22.0 adds on-demand retrieval (inject only the memories relevant to your question) + a duplicate-page radar + CLI (similar / episodes / consolidate); 0.21.0 redesigns the timeline (overview bar + event list); 0.22.1 fixes 4 issues (48-char summaries, hot boot budgets, Chinese page paths, no interpolation of memory text); 0.22.2 supports DSH 0.3.0-rc.1; 0.22.3 fixes CRLF frontmatter parsing (#19) and keeps memory injected during an in-flight turn (#12); 0.22.4 supports DSH 0.4.0-rc.1.

![dsh-plugin-memory community group](https://raw.githubusercontent.com/LittleBlackTong/dsh-plugin-memory/main/assets/wechat-group.png)

## License

[MIT](LICENSE)
