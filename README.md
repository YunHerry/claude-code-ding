# claude-code-ding

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Linux-blue)](#platforms)
[![Claude Code Plugin](https://img.shields.io/badge/Claude%20Code-Plugin-7c3aed)](https://docs.claude.com/en/docs/claude-code)

**English** | [简体中文](README.zh-CN.md)

A Claude Code plugin that plays a short Minecraft-style "ding" sound the moment Claude needs you — whether it is asking permission for a tool call or has finished its response. Stay in flow, look out the window, read docs in another tab, and the ding pulls you back when (and only when) it matters.

It runs entirely on Claude Code's built-in hook system. No daemon, no background process, no extra dependencies beyond Node.js.

- **Repository:** [github.com/YunHerry/claude-code-ding](https://github.com/YunHerry/claude-code-ding)
- **Inspired by:** the [iChunUtil Ding mod](https://github.com/iChunIndustries/Ding-mod-jam), which adds the same sound to Minecraft itself.

## Why claude-code-ding?

Long-running Claude Code sessions create a familiar rhythm: kick off an edit, wander away, come back five minutes later to check progress. Two things break that rhythm:

1. Claude finishes early and you didn't notice — minutes wasted.
2. Claude is blocked waiting for permission on a tool call you forgot to allowlist — also minutes wasted.

A small audio cue closes that loop. You can leave the terminal entirely and trust that you'll hear about it the moment Claude is ready for you.

The plugin keeps the integration deliberately small:

- Two hooks: `Notification` (Claude needs you) and `Stop` (Claude finished).
- One Node.js script that picks the right OS player and plays one short sound.
- Seven slash commands that mutate a single JSON config file.

## How it works

```
┌──────────────────────────────────────────────────────────────┐
│ Claude Code                                                  │
│   ├─ hook: Notification / Stop  ─────┐                       │
│   └─ slash command: /ding-volume 0.3 │                       │
└──────────────────────────────────────│───────────────────────┘
                                       │
                                       ▼
                           node scripts/play.mjs
                                       │
                       ┌───────────────┴───────────────┐
                       ▼                               ▼
              read config →                 mutate ~/.claude/
              build OS command →            claude-code-ding.config.json
              spawn player                  (volume / events / sound)
```

`hooks/hooks.json` wires the two Claude Code events to a single Node entry point — `scripts/play.mjs`. The same script handles slash-command-driven config edits, so there is exactly one place to read when you want to understand or modify behavior.

## Features

- Plays on two events out of the box — `Notification` (permission requests) and `Stop` (response complete).
- Per-event toggles, so you can hear only one of the two if that fits you better.
- Global mute / unmute for meetings or focused listening sessions.
- Configurable volume from `0.0` to `1.0`.
- Replace the bundled sound with any audio file you own via `config.sound`.
- Cross-platform: Windows (PowerShell + MCI), macOS (`afplay`), Linux (`paplay` / `ffplay` / `aplay`).
- Silent failure mode for hooks — never blocks or pollutes Claude Code's output.
- Zero runtime dependencies; ships only standard Node.js and a 33 KB WAV file.

## Requirements

- **Node.js ≥ 18** — Claude Code itself runs on Node, so if `claude` works in your terminal you're already covered.
- **An OS audio player** — built-in on Windows (PowerShell + MCI) and macOS (`afplay`). On Linux you need one of `paplay` (PulseAudio, default on most distros), `ffplay`, or `aplay` — install whichever is missing.

## Install

From the public marketplace:

```
/plugin marketplace add YunHerry/claude-code-ding
/plugin install claude-code-ding@claude-code-ding
```

Or from a local clone (handy while hacking on the plugin):

```
/plugin marketplace add <path-to-your-clone>
/plugin install claude-code-ding@claude-code-ding
```

After install, run `/ding-test` to confirm audio works. Then trigger any permission prompt or wait for Claude to finish a response — you should hear the ding.

## Quick start

```text
/ding-test                  # confirm audio works
/ding-volume 0.3            # quieter
/ding-off Notification      # only ding when Claude stops, not when it asks
/ding-mute                  # silence everything (e.g. for a meeting)
/ding-unmute                # restore both events
/ding-config                # show current config
```

## Slash commands

| Command                  | Effect                                                       |
| ------------------------ | ------------------------------------------------------------ |
| `/ding-volume <0..1>`    | Set volume. Clamped to `[0.0, 1.0]`.                         |
| `/ding-on <Event>`       | Enable ding for `Notification` or `Stop`.                    |
| `/ding-off <Event>`      | Disable ding for `Notification` or `Stop`.                   |
| `/ding-mute`             | Set both events to disabled.                                 |
| `/ding-unmute`           | Set both events to enabled.                                  |
| `/ding-test`             | Play once with the current config, regardless of toggles.    |
| `/ding-config`           | Print the current config as JSON.                            |

**Events**

- `Notification` — Claude is requesting your attention (typically a permission prompt).
- `Stop` — Claude finished responding and is awaiting your next message.

## Config

Lives at `~/.claude/claude-code-ding.config.json`. Slash commands write it for you, but it is plain JSON and safe to edit directly:

```json
{
  "volume": 0.5,
  "events": {
    "Notification": true,
    "Stop": true
  },
  "sound": null
}
```

| Key                   | Type                | Default | Notes                                                                                                          |
| --------------------- | ------------------- | ------- | -------------------------------------------------------------------------------------------------------------- |
| `volume`              | `number` `[0..1]`   | `0.5`   | Out-of-range values are clamped.                                                                               |
| `events.Notification` | `boolean`           | `true`  | Plays when Claude requests permission.                                                                         |
| `events.Stop`         | `boolean`           | `true`  | Plays when Claude finishes a response.                                                                         |
| `sound`               | `string \| null`    | `null`  | Absolute path to override the bundled sound. Falls back to bundled if the file is missing or unreadable.       |

## Platforms

The play script auto-detects the OS and picks the first available player.

| Platform | Player                                                            | Notes                                                                                                       |
| -------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Windows  | PowerShell + MCI (`mciSendString`)                                | No extra install. Bundled with all supported Windows versions.                                              |
| macOS    | `afplay`                                                          | Built into macOS.                                                                                           |
| Linux    | `paplay` → `ffplay` → `aplay` (first one found on `PATH`)         | Install any one of them. PulseAudio (`paplay`) is the most common default.                                  |

The plugin ships `assets/orb.wav` (33 KB). WAV is chosen for universal playback — no codec dependencies on Windows.

## Failure mode

Hooks must never block Claude Code or pour noise into its output. So every play-mode failure path degrades silently and exits `0`:

- Missing or invalid config file → use defaults.
- Missing sound file → exit silently.
- Unknown platform or no player on `PATH` (Linux) → exit silently.
- Spawn errors of any kind → exit silently.

Slash commands behave the opposite way — you invoked them, you want feedback. They print clear errors to `stderr` and exit non-zero on bad arguments (invalid volume, unknown event, write failure).

## Troubleshooting

- **No sound at all** — run `/ding-test`. If it errors, the message will tell you which player is missing (Linux) or which file is unreadable.
- **`/ding-test` works but events don't** — check `/ding-config`. The relevant event under `events` may be `false`.
- **Sound is too loud or too quiet** — `/ding-volume 0.2` (or any value in `[0.0, 1.0]`).
- **Want a different sound** — drop your file somewhere on disk, then edit `~/.claude/claude-code-ding.config.json` and set `"sound": "/absolute/path/to/your.wav"`.
- **Debug what the hook builds** — `node "$CLAUDE_PLUGIN_ROOT/scripts/play.mjs" --dry-run Notification` prints the platform-specific player command without spawning audio. Useful in bug reports so the maintainer can see what your platform resolved to.
- **Enable structured debug logging** — set the env var `CLAUDE_CODE_DING_DEBUG=1` and re-trigger the hook. Each invocation appends one line to `~/.claude/claude-code-ding.log` describing the decision (played, skipped, unknown event, missing file, spawn error). Paste this log into bug reports. Delete the file when you're done.
  - **macOS / Linux:** add `export CLAUDE_CODE_DING_DEBUG=1` to `~/.bashrc` or `~/.zshrc`, then restart your shell so Claude Code inherits it.
  - **Windows (PowerShell):** `[Environment]::SetEnvironmentVariable("CLAUDE_CODE_DING_DEBUG", "1", "User")`, then restart Claude Code.
  - **Windows (cmd):** `setx CLAUDE_CODE_DING_DEBUG 1`, then restart Claude Code.

## Credits & license

The plugin code is **MIT-licensed** — see [LICENSE](LICENSE).

The bundled audio (`assets/orb.wav`) is derived from Minecraft's `entity.experience_orb.pickup` sound, copyright Mojang Studios. **The audio is NOT covered by the MIT license.** If you do not own a copy of Minecraft, point `config.sound` at a sound you do own outright.

## Where to go next

- [Slash commands](#slash-commands) — the day-to-day surface.
- [Config](#config) — every tunable, in one table.
- [Platforms](#platforms) — what plays the sound on each OS.
- [Troubleshooting](#troubleshooting) — when the ding goes quiet.
