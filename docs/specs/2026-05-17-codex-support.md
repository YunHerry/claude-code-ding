# agent-ding v0.2.0 — Codex Support + Rename

**Date:** 2026-05-17
**Status:** Implemented
**Predecessor:** [`2026-05-17-design.md`](./2026-05-17-design.md) — v0.1.0 spec (frozen)

## Goal

Extend the plugin to support OpenAI Codex CLI alongside Claude Code, in a single repo, with the same audio behavior and a unified config surface. Rename `claude-code-ding` → `agent-ding` to reflect the broader scope.

## Non-goals

- A separate `codex-ding` package — single repo, single source of truth.
- Per-agent config files — one config serves both agents.
- Codex-specific slash commands — Codex's plugin system does not ship custom slash commands as plugin content, so this is out of reach.
- Custom audio pipelines for Codex — reuse the existing `scripts/play.mjs` + `scripts/play-win.ps1` end-to-end.

## Key decisions

### Single repo, subdirectory plugin layout

The repo becomes a small marketplace that lists exactly one plugin. The plugin source lives under `plugins/agent-ding/`, NOT at the marketplace root. This non-empty subdirectory path is a hard requirement of Codex's marketplace loader — it rejects entries with `path: "./"` or other empty paths.

Two marketplace index files at the marketplace root:

- `.claude-plugin/marketplace.json` — Claude Code format, `"source": "./plugins/agent-ding"`
- `.agents/plugins/marketplace.json` — Codex format with `policy.installation = "AVAILABLE"` and `policy.authentication = "ON_INSTALL"`, `source.path = "./plugins/agent-ding"`

Both Claude Code's `/plugin marketplace add` and Codex's `codex plugin marketplace add` accept the same repo root (local path or GitHub URL) and discover their respective index.

### Event alias: PermissionRequest → Notification

Claude Code fires `Notification` when requesting permission; Codex fires `PermissionRequest`. These are semantically the same event from the user's perspective ("the agent needs you"). The plugin treats `PermissionRequest` as a synonym for `Notification` at the script layer, so:

- `KNOWN_EVENTS` (events the script will accept from hooks): `["Notification", "Stop", "PermissionRequest"]`
- `CONFIG_EVENTS` (events that appear in the user-facing config schema): `["Notification", "Stop"]`
- `EVENT_ALIASES = { PermissionRequest: "Notification" }` — applied at config read/write boundaries

Result: users see only `Notification` and `Stop` in their config file. `/ding-off PermissionRequest` writes to `cfg.events.Notification`. Internal debug logs include a `resolved=<canonical>` tag when the input event name differs from the canonical form, so PostHook investigation is unambiguous.

### XDG-style config and state paths

Old: `~/.claude/claude-code-ding.config.json` — Claude Code-biased, awkward for Codex users.

New, via `getConfigDir()` / `getStateDir()` helpers:

| Platform      | Config                                                                  | State / log                                                          |
| ------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------- |
| macOS / Linux | `$XDG_CONFIG_HOME/agent-ding/config.json` (or `~/.config/agent-ding/config.json`) | `$XDG_STATE_HOME/agent-ding/agent-ding.log` (or `~/.local/state/agent-ding/agent-ding.log`) |
| Windows       | `%APPDATA%\agent-ding\config.json`                                      | `%LOCALAPPDATA%\agent-ding\agent-ding.log`                           |

Escape hatches via `AGENT_DING_CONFIG_DIR` / `AGENT_DING_STATE_DIR` env vars (used by tests; available to power users).

### Plugin root resolution

Codex sets both `PLUGIN_ROOT` (native) and `CLAUDE_PLUGIN_ROOT` (compat shim) when invoking plugin hooks. `getPluginRoot()` checks `CLAUDE_PLUGIN_ROOT` first for backward compatibility with existing Claude Code installs, then falls back to `PLUGIN_ROOT`, then to `resolve(SCRIPT_DIR, "..")` for direct invocation (tests, CLI).

## Architecture

```
agent-ding/                            # repo root = marketplace root
├── .agents/plugins/marketplace.json   # Codex marketplace index
├── .claude-plugin/marketplace.json    # Claude Code marketplace index
├── plugins/
│   └── agent-ding/                    # the plugin itself
│       ├── .claude-plugin/plugin.json # Claude Code manifest
│       ├── .codex-plugin/plugin.json  # Codex manifest with `interface` block + `hooks: ./hooks/codex.json`
│       ├── hooks/
│       │   ├── hooks.json             # Claude Code: Notification + PermissionRequest + Stop
│       │   └── codex.json             # Codex: PermissionRequest + Stop
│       ├── commands/                  # Claude Code slash commands (no Codex equivalent)
│       ├── scripts/
│       │   ├── play.mjs               # Core: paths, events, playback, config, logging
│       │   ├── play.test.mjs          # 40 unit tests
│       │   └── play-win.ps1           # Windows MCI helper
│       ├── assets/orb.wav             # Default sound
│       └── config.example.json
├── docs/specs/                        # design spec history
├── .github/workflows/test.yml         # 3-OS × 2-Node CI matrix
├── package.json                       # name: agent-ding, version: 0.2.0
├── README.md / README.zh-CN.md        # Bilingual, dual-agent docs
└── LICENSE
```

### Why hooks are split into two files

Codex strictly validates hook event names. The Claude Code-specific `Notification` event has no Codex equivalent, and including it in a hooks file Codex reads would risk Codex silently dropping the plugin during cache refresh. The split is:

- `hooks/hooks.json` (default, Claude Code reads it) — `Notification`, `Stop`
- `hooks/codex.json` (Codex reads it via the explicit `hooks` field in `.codex-plugin/plugin.json`) — `PermissionRequest`, `Stop`

`scripts/play.mjs` accepts all three event names; `PermissionRequest` is resolved to `Notification` internally so the user-facing config has a single surface (`events.Notification`).

### Codex marketplace discovery requirements

Empirically discovered during v0.2.0 bring-up; not all of these are explicitly documented:

1. **Non-empty `source.path`** — `"./"` is rejected with `local plugin source path must not be empty`. The plugin must live in a subdirectory.
2. **`policy.authentication` is required** — without it, the plugin entry is silently dropped from the discovered list, producing the misleading `configured non-curated plugin no longer exists in discovered marketplaces` warning on subsequent scans.
3. **`interface.displayName` (recommended)** — published plugins all have an `interface` block. We include `displayName`, `shortDescription`, `longDescription`, `category`, `developerName`. Skipping `interface` may correlate with silent rejection (not 100% confirmed but consistent with observed behavior).
4. **`plugin_hooks` feature flag** — Codex hides plugin hooks behind this under-development flag. Users must `codex features enable plugin_hooks` once before any plugin hooks register.
5. **`/hooks` trust review** — every plugin-bundled hook starts in `Review` state and must be approved by the user before it fires. There is no "trust on install" shortcut.

## Code-level changes from v0.1.0

| File | Change |
|---|---|
| `plugins/agent-ding/.claude-plugin/plugin.json` | Moved from root, renamed `claude-code-ding` → `agent-ding`, bumped to 0.2.0, added `codex` / `agent-cli` keywords. |
| `.claude-plugin/marketplace.json` | Stays at root, `source` now `./plugins/agent-ding`. |
| `plugins/agent-ding/.codex-plugin/plugin.json` | New: Codex-format manifest, `interface` block, `"hooks": "./hooks/codex.json"`. |
| `.agents/plugins/marketplace.json` | New: Codex marketplace index, `policy.installation = AVAILABLE`, `policy.authentication = ON_INSTALL`, `source.path = ./plugins/agent-ding`. |
| `package.json` | Mirror rename + URL updates, `test` script path updated to `plugins/agent-ding/scripts/play.test.mjs`. |
| `hooks/hooks.json` | Added `PermissionRequest` entry alongside existing `Notification` + `Stop`. |
| `scripts/play.mjs` | New exports: `getPluginRoot`, `getConfigDir`, `getStateDir`, `resolveEvent`. New constants `EVENT_ALIASES` + `CONFIG_EVENTS`. `playSound` applies `resolveEvent` before config lookup; debug logs include `resolved=` tag when alias was applied. `cmdOn` / `cmdOff` / `cmdToggle` resolve alias before writing. `cmdMute` / `cmdUnmute` iterate `CONFIG_EVENTS` (not `KNOWN_EVENTS`) to avoid writing alias keys to disk. |
| `scripts/play.test.mjs` | Added `resolveEvent` describe block, `isKnownEvent("PermissionRequest")` test, `getConfigDir` + `getStateDir` describe blocks covering env-var overrides. Total: 37 tests, all green. |
| `README.md` / `README.zh-CN.md` | Full bilingual rewrite: vendor-neutral tagline, Supported Agents table, separate Install sections per agent, Codex-users-without-slash-commands section, all paths updated to XDG. |

## Codex-specific install flow

1. `codex features enable plugin_hooks` — writes `[features].plugin_hooks = true` to `~/.codex/config.toml`.
2. `codex plugin marketplace add YunHerry/agent-ding` — registers the marketplace.
3. Start Codex TUI; in `/plugins`, select Install on **Agent Ding**.
4. Open `/hooks`; both `PermissionRequest` and `Stop` entries show `Review` status. Approve each. Hooks won't fire until trusted.
5. Subsequent sessions show a warning about under-development features enabled. Users can silence it with `suppress_unstable_features_warning = true` in `config.toml`.

## Test impact

- Unit tests: 28 → 40 (added 12 for alias + XDG paths + `debug` config field).
- All cross-platform (Windows / macOS / Linux × Node 20 / 22) green.
- CI workflow path updated to `plugins/agent-ding/scripts/play.test.mjs`.
- No Codex-specific CI smoke test added — Codex CLI install in GitHub Actions is not yet straightforward; defer until needed.

## Open items (post-v0.2.0)

- **GitHub repo rename** (`claude-code-ding` → `agent-ding`) — user action, GitHub auto-redirects from old URL. Not blocking v0.2.0 tag.
- **Intermittent ding failure investigation** — user reported sporadic silence on Claude Code, temporarily fixed by `/reload-plugins`. Diagnostic logging now configurable via `cfg.debug` (no env var needed). Triage continues once log evidence available.
- **Codex `/hooks` UX** — first-fire trust prompt does surprise users; documented in README install steps.
- **Slash command parity for Codex** — currently no way to ship them as plugin content. Watch Codex changelog for changes; revisit if/when supported.

## Decisions not taken

- **Separate `~/.codex/agent-ding.config.json` for Codex users** — rejected. Single XDG-style location avoids confusion when a user runs both agents.
- **A `scripts/configure.mjs` CLI wrapper for Codex users** — rejected (user preference). Direct config-file editing is sufficient and documented.
- **Per-agent volume/event settings** — rejected. The unified-config-surface design treats "the agent" as one concept; differentiation would add config complexity for marginal value.
- **Plugin at marketplace root (no `plugins/` subdir)** — attempted first; rejected after empirical discovery that Codex's marketplace loader rejects `source.path = "./"` with "local plugin source path must not be empty".
